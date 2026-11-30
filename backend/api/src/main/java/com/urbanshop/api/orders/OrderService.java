package com.urbanshop.api.orders;

import java.security.SecureRandom;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.addresses.Address;
import com.urbanshop.api.addresses.AddressRepository;
import com.urbanshop.api.common.error.ApiException;
import com.urbanshop.api.config.AppProperties;
import com.urbanshop.api.notifications.MailService;
import com.urbanshop.api.orders.OrderDtos.AddressSnapshot;
import com.urbanshop.api.orders.OrderDtos.CreateOrderRequest;
import com.urbanshop.api.orders.OrderDtos.ItemRequest;
import com.urbanshop.api.orders.OrderDtos.OrderItem;
import com.urbanshop.api.orders.OrderDtos.OrderResponse;
import com.urbanshop.api.orders.OrderDtos.OrderSummary;
import com.urbanshop.api.orders.OrderDtos.QuoteItem;
import com.urbanshop.api.orders.OrderDtos.QuoteResponse;
import com.urbanshop.api.orders.OrderDtos.StatusEvent;
import com.urbanshop.api.orders.OrderDtos.Tracking;
import com.urbanshop.api.payments.MercadoPagoClient;
import com.urbanshop.api.users.User;
import com.urbanshop.api.users.UserRepository;

/**
 * Pedidos. O servidor SEMPRE recalcula preço, frete e estoque: o app só informa
 * quais produtos, tamanhos e quantidades o cliente quer.
 *
 * Situações: PENDING_PAYMENT → PAID → PREPARING → SHIPPED → DELIVERED (ou CANCELED).
 * A loja muda a situação pelo painel (backend/dashboard).
 */
@Service
public class OrderService {

    static final String ORDERS = "orders";
    static final String PRODUCTS = "products";
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final NumberFormat BRL = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR"));

    private final MongoTemplate mongo;
    private final UserRepository users;
    private final AddressRepository addresses;
    private final MailService mail;
    private final MercadoPagoClient mercadoPago;
    private final TransactionTemplate transaction;
    private final String frontendUrl;
    private final String dashboardUrl;
    private final String storeEmail;
    private final long shippingCents;
    private final long freeShippingFromCents;

    public OrderService(MongoTemplate mongo, UserRepository users, AddressRepository addresses, MailService mail,
            MercadoPagoClient mercadoPago, PlatformTransactionManager transactionManager, AppProperties properties,
            @Value("${app.dashboard-url:http://localhost:8000}") String dashboardUrl,
            @Value("${app.orders.notify-email:}") String storeEmail,
            @Value("${app.shipping.flat-cents:2490}") long shippingCents,
            @Value("${app.shipping.free-from-cents:29900}") long freeShippingFromCents) {
        this.mongo = mongo;
        this.users = users;
        this.addresses = addresses;
        this.mail = mail;
        this.mercadoPago = mercadoPago;
        this.transaction = new TransactionTemplate(transactionManager);
        this.frontendUrl = trimSlash(properties.frontendUrl());
        this.dashboardUrl = trimSlash(dashboardUrl);
        this.storeEmail = storeEmail == null ? "" : storeEmail.trim();
        this.shippingCents = Math.max(0, shippingCents);
        this.freeShippingFromCents = Math.max(0, freeShippingFromCents);
    }

    // ------------------------------------------------------------------ cálculo

    private record Line(String productId, String size, int quantity, Document product, long unitCents, int available,
            String problem) {
    }

    private record Priced(List<Line> lines, long subtotalCents, long shippingCents, boolean ok) {
        long totalCents() {
            return subtotalCents + shippingCents;
        }
    }

    private Priced price(List<ItemRequest> requested) {
        // Junta itens repetidos (mesmo produto e tamanho).
        Map<String, ItemRequest> merged = new LinkedHashMap<>();
        for (ItemRequest item : requested) {
            String size = item.size() == null || item.size().isBlank() ? null : item.size().trim();
            String key = item.productId() + "::" + size;
            ItemRequest previous = merged.get(key);
            int quantity = Math.min(10, item.quantity() + (previous == null ? 0 : previous.quantity()));
            merged.put(key, new ItemRequest(item.productId(), size, quantity));
        }

        List<ObjectId> ids = merged.values().stream()
                .map(ItemRequest::productId)
                .filter(ObjectId::isValid)
                .map(ObjectId::new)
                .distinct()
                .toList();
        Map<String, Document> products = new LinkedHashMap<>();
        if (!ids.isEmpty()) {
            Query query = new Query(Criteria.where("_id").in(ids).and("status").is("PUBLISHED"));
            for (Document p : mongo.find(query, Document.class, PRODUCTS)) {
                products.put(p.getObjectId("_id").toHexString(), p);
            }
        }

        List<Line> lines = new ArrayList<>();
        long subtotal = 0;
        boolean ok = true;
        for (ItemRequest item : merged.values()) {
            Document p = products.get(item.productId());
            if (p == null) {
                lines.add(new Line(item.productId(), item.size(), item.quantity(), null, 0, 0, "Produto indisponível."));
                ok = false;
                continue;
            }
            int stock = (int) number(p.get("stock"));
            long unit = Boolean.TRUE.equals(p.get("onSale")) && p.get("promoPriceCents") instanceof Number promo
                    ? promo.longValue()
                    : number(p.get("priceCents"));
            List<String> sizes = strings(p.get("sizes"));
            String problem = null;
            if (!sizes.isEmpty() && (item.size() == null || !sizes.contains(item.size()))) {
                problem = "Escolha um tamanho disponível.";
            } else if (stock <= 0) {
                problem = "Esgotado.";
            } else if (item.quantity() > stock) {
                problem = stock == 1 ? "Só resta 1 unidade." : "Só restam " + stock + " unidades.";
            } else if (unit <= 0) {
                problem = "Produto sem preço.";
            }
            if (problem != null) {
                ok = false;
            } else {
                subtotal += unit * item.quantity();
            }
            lines.add(new Line(item.productId(), item.size(), item.quantity(), p, unit, Math.max(0, stock), problem));
        }
        long shipping = subtotal == 0 || subtotal >= freeShippingFromCents ? 0 : shippingCents;
        return new Priced(lines, subtotal, shipping, ok && !lines.isEmpty());
    }

    public QuoteResponse quote(List<ItemRequest> items) {
        Priced priced = price(items);
        List<QuoteItem> out = priced.lines().stream().map(line -> new QuoteItem(
                line.productId(),
                line.product() == null ? "Produto" : line.product().getString("name"),
                line.product() == null ? null : first(strings(line.product().get("images"))),
                line.size(),
                line.quantity(),
                line.unitCents() / 100.0,
                line.unitCents() * line.quantity() / 100.0,
                line.available(),
                line.problem())).toList();
        return new QuoteResponse(out, priced.subtotalCents() / 100.0, priced.shippingCents() / 100.0,
                priced.totalCents() / 100.0, freeShippingFromCents / 100.0, priced.ok());
    }

    // ------------------------------------------------------------------ criar

    public OrderResponse create(String userId, CreateOrderRequest request) {
        User user = users.findById(userId).orElseThrow(() -> ApiException.unauthorized("Entre novamente."));
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Sua conta está desativada.");
        }
        if (!user.isEmailVerified()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Confirme seu e-mail para finalizar a compra.");
        }

        String requestId = request.requestId() == null || request.requestId().isBlank() ? null : request.requestId().trim();
        if (requestId != null) {
            Document existing = mongo.findOne(
                    new Query(Criteria.where("userId").is(userId).and("requestId").is(requestId)), Document.class, ORDERS);
            if (existing != null) {
                return toResponse(existing); // o app reenviou o mesmo pedido: devolve o que já foi criado
            }
        }

        Address address = pickAddress(userId, request.addressId());

        boolean onlinePayment = mercadoPago.configured();
        Document order = transaction.execute(status -> {
            Priced priced = price(request.items());
            if (!priced.ok()) {
                Line bad = priced.lines().stream().filter(l -> l.problem() != null).findFirst().orElse(null);
                String name = bad == null || bad.product() == null ? "Um item" : "“" + bad.product().getString("name") + "”";
                throw new ApiException(HttpStatus.CONFLICT,
                        name + ": " + (bad == null ? "indisponível." : bad.problem()) + " Revise sua sacola.");
            }

            // Reserva o estoque (só baixa se ainda houver unidades suficientes).
            for (Line line : priced.lines()) {
                UpdateResult result = mongo.updateFirst(
                        new Query(Criteria.where("_id").is(new ObjectId(line.productId()))
                                .and("status").is("PUBLISHED")
                                .and("stock").gte(line.quantity())),
                        new Update().inc("stock", -line.quantity()).currentDate("updatedAt"),
                        PRODUCTS);
                if (result.getModifiedCount() == 0) {
                    throw new ApiException(HttpStatus.CONFLICT,
                            "“" + line.product().getString("name") + "” acabou de esgotar. Revise sua sacola.");
                }
            }

            Date now = new Date();
            List<Document> items = new ArrayList<>();
            for (Line line : priced.lines()) {
                items.add(new Document("productId", line.productId())
                        .append("slug", line.product().getString("slug"))
                        .append("name", line.product().getString("name"))
                        .append("image", first(strings(line.product().get("images"))))
                        .append("size", line.size())
                        .append("quantity", line.quantity())
                        .append("unitPriceCents", line.unitCents())
                        .append("totalCents", line.unitCents() * line.quantity()));
            }

            Document doc = new Document("number", newNumber())
                    .append("userId", userId)
                    .append("customer", new Document("name", user.getName()).append("email", user.getEmail()))
                    .append("items", items)
                    .append("subtotalCents", priced.subtotalCents())
                    .append("shippingCents", priced.shippingCents())
                    .append("totalCents", priced.totalCents())
                    .append("shippingAddress", new Document("label", address.getLabel())
                            .append("zipCode", address.getZipCode())
                            .append("street", address.getStreet())
                            .append("number", address.getNumber())
                            .append("complement", address.getComplement())
                            .append("neighborhood", address.getNeighborhood())
                            .append("city", address.getCity())
                            .append("state", address.getState())
                            .append("country", address.getCountry()))
                    .append("payment", new Document("method", onlinePayment ? "MERCADO_PAGO" : "A_COMBINAR")
                            .append("status", "PENDING"))
                    .append("notes", blankToNull(request.notes()))
                    .append("status", "PENDING_PAYMENT")
                    .append("statusHistory", List.of(new Document("status", "PENDING_PAYMENT")
                            .append("at", now).append("by", "cliente").append("note", "Pedido recebido")))
                    .append("tracking", null)
                    .append("seenByStore", false)
                    .append("salesCounted", false)
                    .append("requestId", requestId)
                    .append("createdAt", now)
                    .append("updatedAt", now);
            mongo.insert(doc, ORDERS);
            return doc;
        });

        Objects.requireNonNull(order);
        String number = order.getString("number");
        String total = BRL.format(number(order.get("totalCents")) / 100.0);
        mail.sendOrderReceived(user.getEmail(), user.getName(), number, total, frontendUrl + "/pedido/" + number);
        if (!storeEmail.isBlank()) {
            mail.sendNewOrderToStore(storeEmail, number, user.getName(), total,
                    ((List<?>) order.get("items")).size(), dashboardUrl + "/vendas/" + number);
        }
        return toResponse(order);
    }

    private Address pickAddress(String userId, String addressId) {
        List<Address> list = addresses.findByUserIdOrderByCreatedAtAsc(userId);
        if (list.isEmpty()) {
            throw ApiException.badRequest("Cadastre um endereço de entrega antes de finalizar.");
        }
        if (addressId != null && !addressId.isBlank()) {
            return list.stream().filter(a -> addressId.equals(a.getId())).findFirst()
                    .orElseThrow(() -> ApiException.badRequest("Endereço de entrega inválido."));
        }
        return list.stream().filter(Address::isDefault).findFirst().orElse(list.get(0));
    }

    // ------------------------------------------------------------------ consultar

    public List<OrderSummary> list(String userId) {
        Query query = new Query(Criteria.where("userId").is(userId))
                .with(Sort.by(Sort.Direction.DESC, "createdAt"))
                .limit(50);
        return mongo.find(query, Document.class, ORDERS).stream().map(d -> {
            List<Document> items = documents(d.get("items"));
            int count = items.stream().mapToInt(i -> (int) number(i.get("quantity"))).sum();
            String cover = items.isEmpty() ? null : items.get(0).getString("image");
            return new OrderSummary(d.getString("number"), d.getString("status"), iso(d.get("createdAt")), count,
                    number(d.get("totalCents")) / 100.0, cover);
        }).toList();
    }

    public OrderResponse get(String userId, String number) {
        if (number == null || !number.matches("URB-[0-9]{6}-[A-Z0-9]{5}")) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Pedido não encontrado.");
        }
        Document doc = mongo.findOne(new Query(Criteria.where("number").is(number).and("userId").is(userId)),
                Document.class, ORDERS);
        if (doc == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Pedido não encontrado.");
        }
        return toResponse(doc);
    }

    // ------------------------------------------------------------------ conversão

    private OrderResponse toResponse(Document d) {
        List<OrderItem> items = documents(d.get("items")).stream().map(i -> new OrderItem(
                i.getString("productId"), i.getString("slug"), i.getString("name"), i.getString("image"),
                i.getString("size"), (int) number(i.get("quantity")), number(i.get("unitPriceCents")) / 100.0,
                number(i.get("totalCents")) / 100.0)).toList();

        Document a = d.get("shippingAddress") instanceof Document doc ? doc : new Document();
        AddressSnapshot address = new AddressSnapshot(a.getString("label"), a.getString("zipCode"),
                a.getString("street"), a.getString("number"), a.getString("complement"), a.getString("neighborhood"),
                a.getString("city"), a.getString("state"));

        List<StatusEvent> history = documents(d.get("statusHistory")).stream()
                .map(h -> new StatusEvent(h.getString("status"), iso(h.get("at")), h.getString("note")))
                .toList();

        Tracking tracking = null;
        if (d.get("tracking") instanceof Document t) {
            tracking = new Tracking(t.getString("carrier"), t.getString("code"), t.getString("url"));
        }
        Document payment = d.get("payment") instanceof Document p ? p : new Document();

        return new OrderResponse(d.getString("number"), d.getString("status"), iso(d.get("createdAt")),
                iso(d.get("updatedAt")), items, number(d.get("subtotalCents")) / 100.0,
                number(d.get("shippingCents")) / 100.0, number(d.get("totalCents")) / 100.0,
                payment.getString("method"), payment.getString("status"), payment.getString("paidWith"),
                address, history, tracking, d.getString("notes"));
    }

    private static String newNumber() {
        StringBuilder code = new StringBuilder(5);
        for (int i = 0; i < 5; i++) {
            code.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
        }
        return "URB-" + LocalDate.now(ZoneOffset.ofHours(-3)).format(DateTimeFormatter.ofPattern("yyMMdd")) + "-" + code;
    }

    private static long number(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    private static List<String> strings(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }

    private static List<Document> documents(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().filter(Document.class::isInstance).map(Document.class::cast).toList();
    }

    private static String first(List<String> values) {
        return values.isEmpty() ? null : values.get(0);
    }

    private static String iso(Object value) {
        return value instanceof Date date ? date.toInstant().toString() : null;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String trimSlash(String value) {
        return value == null ? "" : value.replaceAll("/+$", "");
    }
}
