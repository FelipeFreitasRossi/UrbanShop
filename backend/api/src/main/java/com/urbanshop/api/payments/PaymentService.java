package com.urbanshop.api.payments;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.NumberFormat;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.common.error.ApiException;
import com.urbanshop.api.config.AppProperties;
import com.urbanshop.api.notifications.MailService;
import com.urbanshop.api.orders.OrderDtos.OrderResponse;
import com.urbanshop.api.orders.OrderService;

/**
 * Pagamento dos pedidos pelo Mercado Pago.
 *
 * - PIX: cria o pagamento na API e devolve o QR Code + "copia e cola" para o app.
 * - Cartão: cria uma preferência do Checkout Pro e devolve o link de pagamento.
 *
 * A aprovação NUNCA vem do app: o servidor consulta o Mercado Pago (pelo número do
 * pedido) e só marca como pago se o valor aprovado for exatamente o total do pedido.
 */
@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    private static final String ORDERS = "orders";
    private static final String NUMBER_PATTERN = "URB-[0-9]{6}-[A-Z0-9]{5}";
    private static final DateTimeFormatter MP_DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSXXX");
    private static final NumberFormat BRL = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR"));

    public record PixResponse(String qrCode, String qrCodeBase64, String expiresAt, double amount) {
    }

    public record CheckoutResponse(String url) {
    }

    /** Dados do pagamento com cartão. O app nunca envia o número do cartão: só o token criado no Mercado Pago. */
    public record CardRequest(String token, String paymentMethodId, String issuerId, int installments, String cpf,
            String requestId) {
    }

    /** approved | rejected | in_process, com uma mensagem pronta para mostrar ao cliente. */
    public record CardResult(String status, String message, OrderResponse order) {
    }

    public record PaymentConfig(String publicKey, boolean testMode, int maxInstallments) {
    }

    private final MongoTemplate mongo;
    private final MercadoPagoClient mercadoPago;
    private final OrderService orders;
    private final MailService mail;
    private final String apiUrl;
    private final String frontendUrl;
    private final String webhookSecret;
    private final String publicKey;
    private static final int MAX_INSTALLMENTS = 6;

    public PaymentService(MongoTemplate mongo, MercadoPagoClient mercadoPago, OrderService orders, MailService mail,
            AppProperties properties, @Value("${app.mercadopago.webhook-secret:}") String webhookSecret,
            @Value("${app.mercadopago.public-key:}") String publicKey) {
        this.mongo = mongo;
        this.mercadoPago = mercadoPago;
        this.orders = orders;
        this.mail = mail;
        this.apiUrl = trimSlash(properties.apiUrl());
        this.frontendUrl = trimSlash(properties.frontendUrl());
        this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
        this.publicKey = MercadoPagoClient.normalize(publicKey);
    }

    /** A Public Key é pública por definição: serve para o app criar o token do cartão direto no Mercado Pago. */
    public PaymentConfig config() {
        return new PaymentConfig(publicKey, mercadoPago.testMode(), MAX_INSTALLMENTS);
    }

    // ------------------------------------------------------------------ Cartão dentro do app (Checkout Transparente)

    public CardResult payCard(String userId, String number, CardRequest request) {
        Document order = payableOrder(userId, number);
        if (publicKey.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Pagamento com cartão ainda não configurado pela loja.");
        }
        String token = request.token() == null ? "" : request.token().trim();
        String method = request.paymentMethodId() == null ? "" : request.paymentMethodId().trim();
        String issuer = request.issuerId() == null ? "" : request.issuerId().trim();
        String cpf = request.cpf() == null ? "" : request.cpf().replaceAll("\\D", "");
        if (!token.matches("[A-Za-z0-9]{16,64}") || !method.matches("[a-z_]{2,30}")
                || (!issuer.isEmpty() && !issuer.matches("[0-9]{1,12}"))) {
            throw ApiException.badRequest("Dados do cartão inválidos. Confira e tente de novo.");
        }
        if (request.installments() < 1 || request.installments() > MAX_INSTALLMENTS) {
            throw ApiException.badRequest("Escolha de 1 a " + MAX_INSTALLMENTS + " parcelas.");
        }
        if (!com.urbanshop.api.common.validation.BrazilianDocuments.isValidCpf(cpf)) {
            throw ApiException.badRequest("CPF do titular do cartão inválido.");
        }

        long total = cents(order.get("totalCents"));
        Document customer = sub(order, "customer");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("transaction_amount", reais(total));
        body.put("token", token);
        body.put("description", "Pedido " + number + " · UrbanShop");
        body.put("installments", request.installments());
        body.put("payment_method_id", method);
        if (!issuer.isEmpty()) {
            body.put("issuer_id", Long.parseLong(issuer));
        }
        body.put("external_reference", number);
        body.put("statement_descriptor", "URBANSHOP");
        body.put("binary_mode", true); // resposta imediata: aprovado ou recusado
        body.put("payer", Map.of(
                "email", customer.getString("email"),
                "identification", Map.of("type", "CPF", "number", cpf)));
        notificationUrl().ifPresent(url -> body.put("notification_url", url));

        String attempt = request.requestId() != null && request.requestId().matches("[A-Za-z0-9-]{8,64}")
                ? request.requestId() : UUID.randomUUID().toString();
        Map<String, Object> payment = mercadoPago.createPayment(body, number + "-card-" + attempt);
        String status = str(payment.get("status"));

        if ("approved".equals(status)) {
            tryApprove(findMine(userId, number), payment);
            return new CardResult("approved", "Pagamento aprovado!", orders.get(userId, number));
        }
        if ("in_process".equals(status) || "pending".equals(status)) {
            return new CardResult("in_process",
                    "Pagamento em análise pelo emissor do cartão. Avisaremos assim que for aprovado.",
                    orders.get(userId, number));
        }
        return new CardResult("rejected", rejectionMessage(str(payment.get("status_detail"))), orders.get(userId, number));
    }

    private static String rejectionMessage(String detail) {
        if (detail == null) {
            return "Pagamento recusado. Tente outro cartão ou pague com PIX.";
        }
        return switch (detail) {
            case "cc_rejected_bad_filled_card_number" -> "Confira o número do cartão.";
            case "cc_rejected_bad_filled_date" -> "Confira a validade do cartão.";
            case "cc_rejected_bad_filled_security_code" -> "Confira o código de segurança (CVV).";
            case "cc_rejected_bad_filled_other" -> "Confira os dados do cartão.";
            case "cc_rejected_insufficient_amount" -> "Limite insuficiente. Tente outro cartão ou pague com PIX.";
            case "cc_rejected_call_for_authorize" -> "O banco pediu autorização. Ligue para o emissor do cartão e tente de novo.";
            case "cc_rejected_card_disabled" -> "Cartão desativado. Fale com o banco ou use outro cartão.";
            case "cc_rejected_duplicated_payment" -> "Já existe um pagamento igual. Aguarde alguns minutos antes de tentar de novo.";
            case "cc_rejected_max_attempts" -> "Limite de tentativas atingido. Use outro cartão ou PIX.";
            case "cc_rejected_high_risk", "cc_rejected_blacklist" -> "Pagamento recusado por segurança. Use outro cartão ou PIX.";
            case "cc_rejected_invalid_installments" -> "Esse cartão não aceita essa quantidade de parcelas.";
            default -> "Pagamento recusado. Tente outro cartão ou pague com PIX.";
        };
    }

    // ------------------------------------------------------------------ PIX

    public PixResponse startPix(String userId, String number) {
        Document order = payableOrder(userId, number);
        long total = cents(order.get("totalCents"));
        Document payment = sub(order, "payment");
        Document pix = sub(payment, "pix");

        // Reaproveita o QR Code enquanto ele ainda vale (evita gerar vários PIX para o mesmo pedido).
        Object expires = pix.get("expiresAt");
        if (pix.getString("qrCode") != null && expires instanceof Date date
                && date.getTime() - System.currentTimeMillis() > 60_000 && cents(pix.get("amountCents")) == total) {
            return new PixResponse(pix.getString("qrCode"), pix.getString("qrCodeBase64"),
                    date.toInstant().toString(), total / 100.0);
        }

        OffsetDateTime expiresAt = OffsetDateTime.now(ZoneOffset.ofHours(-3)).plusMinutes(30);
        Document customer = sub(order, "customer");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("transaction_amount", reais(total));
        body.put("description", "Pedido " + number + " · UrbanShop");
        body.put("payment_method_id", "pix");
        body.put("external_reference", number);
        body.put("date_of_expiration", expiresAt.format(MP_DATE));
        body.put("payer", Map.of("email", customer.getString("email"), "first_name", firstName(customer.getString("name"))));
        notificationUrl().ifPresent(url -> body.put("notification_url", url));

        Map<String, Object> created = mercadoPago.createPayment(body, UUID.randomUUID().toString());
        Map<String, Object> data = map(map(created.get("point_of_interaction")).get("transaction_data"));
        String qrCode = str(data.get("qr_code"));
        String qrBase64 = str(data.get("qr_code_base64"));
        if (qrCode == null) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "O Mercado Pago não gerou o PIX. Tente de novo.");
        }

        mongo.updateFirst(new Query(Criteria.where("_id").is(order.getObjectId("_id"))),
                new Update()
                        .set("payment.method", "MERCADO_PAGO")
                        .set("payment.pix", new Document("paymentId", str(created.get("id")))
                                .append("qrCode", qrCode)
                                .append("qrCodeBase64", qrBase64)
                                .append("amountCents", total)
                                .append("expiresAt", Date.from(expiresAt.toInstant())))
                        .currentDate("updatedAt"),
                ORDERS);
        return new PixResponse(qrCode, qrBase64, expiresAt.toInstant().toString(), total / 100.0);
    }

    // ------------------------------------------------------------------ Cartão (Checkout Pro)

    public CheckoutResponse startCheckout(String userId, String number) {
        Document order = payableOrder(userId, number);
        long total = cents(order.get("totalCents"));
        Document customer = sub(order, "customer");
        String back = apiUrl + "/api/payments/return?order=" + number + "&r=";

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("items", List.of(Map.of(
                "id", number,
                "title", "Pedido " + number + " · UrbanShop",
                "quantity", 1,
                "currency_id", "BRL",
                "unit_price", reais(total))));
        body.put("payer", Map.of("email", customer.getString("email"), "name", firstName(customer.getString("name"))));
        body.put("external_reference", number);
        body.put("statement_descriptor", "URBANSHOP");
        body.put("back_urls", Map.of("success", back + "ok", "pending", back + "pendente", "failure", back + "erro"));
        if (apiUrl.startsWith("https://")) {
            body.put("auto_return", "approved");
        }
        body.put("payment_methods", Map.of(
                "excluded_payment_types", List.of(Map.of("id", "ticket")), // sem boleto
                "installments", 6));
        notificationUrl().ifPresent(url -> body.put("notification_url", url));

        Map<String, Object> created = mercadoPago.createPreference(body);
        String url = mercadoPago.testMode() && created.get("sandbox_init_point") != null
                ? str(created.get("sandbox_init_point"))
                : str(created.get("init_point"));
        if (url == null) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "O Mercado Pago não gerou o link de pagamento.");
        }
        mongo.updateFirst(new Query(Criteria.where("_id").is(order.getObjectId("_id"))),
                new Update().set("payment.method", "MERCADO_PAGO")
                        .set("payment.preferenceId", str(created.get("id")))
                        .currentDate("updatedAt"),
                ORDERS);
        return new CheckoutResponse(url);
    }

    // ------------------------------------------------------------------ confirmação

    /** Chamado pelo app enquanto o cliente paga: confere no Mercado Pago e devolve o pedido atualizado. */
    public OrderResponse sync(String userId, String number) {
        Document order = findMine(userId, number);
        if ("PENDING_PAYMENT".equals(order.getString("status")) && mercadoPago.configured()) {
            for (Map<String, Object> payment : mercadoPago.searchByReference(number)) {
                if (tryApprove(order, payment)) {
                    break;
                }
            }
        }
        return orders.get(userId, number);
    }

    /** Usado antes de cancelar um pedido vencido: se o Mercado Pago aprovou, confirma em vez de cancelar. */
    public boolean approveIfPaid(Document order) {
        if (!mercadoPago.configured()) {
            return false;
        }
        try {
            for (Map<String, Object> payment : mercadoPago.searchByReference(order.getString("number"))) {
                if (tryApprove(order, payment)) {
                    return true;
                }
            }
        } catch (RuntimeException e) {
            log.warn("Não foi possível conferir o pagamento do pedido {}: {}", order.getString("number"), e.getMessage());
            return true; // na dúvida, não cancela agora; tenta de novo na próxima rodada
        }
        return false;
    }

    /** Notificação do Mercado Pago (produção, com endereço HTTPS público). */
    public void webhook(String type, String dataId, String signature, String requestId) {
        if (!"payment".equals(type) || dataId == null || !dataId.matches("[0-9]{1,20}")) {
            return;
        }
        if (!webhookSecret.isBlank() && !validSignature(dataId, signature, requestId)) {
            log.warn("Webhook do Mercado Pago com assinatura inválida (pagamento {}).", dataId);
            return;
        }
        // Nunca confia no corpo recebido: busca o pagamento direto na API.
        Map<String, Object> payment = mercadoPago.getPayment(dataId);
        String reference = str(payment.get("external_reference"));
        if (reference == null || !reference.matches(NUMBER_PATTERN)) {
            return;
        }
        Document order = mongo.findOne(new Query(Criteria.where("number").is(reference)), Document.class, ORDERS);
        if (order != null) {
            tryApprove(order, payment);
        }
    }

    private boolean tryApprove(Document order, Map<String, Object> payment) {
        if (!"approved".equals(str(payment.get("status")))) {
            return false;
        }
        String number = order.getString("number");
        long total = cents(order.get("totalCents"));
        long paid = new BigDecimal(String.valueOf(payment.get("transaction_amount")))
                .multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP).longValue();
        if (!number.equals(str(payment.get("external_reference"))) || paid != total
                || !"BRL".equals(str(payment.get("currency_id")))) {
            log.warn("Pagamento {} ignorado: não confere com o pedido {} (valor {} x {}).",
                    payment.get("id"), number, paid, total);
            return false;
        }

        String method = "pix".equals(str(payment.get("payment_method_id"))) ? "PIX" : "cartão";
        Date now = new Date();
        UpdateResult result = mongo.updateFirst(
                new Query(Criteria.where("_id").is(order.getObjectId("_id")).and("status").is("PENDING_PAYMENT")),
                new Update()
                        .set("status", "PAID")
                        .set("updatedAt", now)
                        .set("payment.status", "CONFIRMED")
                        .set("payment.mpPaymentId", str(payment.get("id")))
                        .set("payment.paidWith", str(payment.get("payment_method_id")))
                        .set("payment.approvedAt", now)
                        .set("salesCounted", true)
                        .set("seenByStore", false)
                        .push("statusHistory", new Document("status", "PAID").append("at", now)
                                .append("by", "mercadopago").append("note", "Pagamento aprovado (" + method + ")")),
                ORDERS);
        if (result.getModifiedCount() == 0) {
            return true; // outra requisição já confirmou
        }

        // Alimenta "Mais vendidos" (o painel não conta de novo porque salesCounted = true).
        for (Object raw : listOf(order.get("items"))) {
            if (raw instanceof Document item && ObjectId.isValid(str(item.get("productId")))) {
                mongo.updateFirst(new Query(Criteria.where("_id").is(new ObjectId(item.getString("productId")))),
                        new Update().inc("salesCount", (int) cents(item.get("quantity"))), "products");
            }
        }
        Document customer = sub(order, "customer");
        mail.sendPaymentApproved(customer.getString("email"), customer.getString("name"), number,
                BRL.format(total / 100.0), method, frontendUrl + "/pedido/" + number);
        log.info("Pedido {} pago pelo Mercado Pago ({}).", number, method);
        return true;
    }

    private boolean validSignature(String dataId, String signature, String requestId) {
        if (signature == null || requestId == null) {
            return false;
        }
        String ts = null;
        String v1 = null;
        for (String part : signature.split(",")) {
            String[] kv = part.trim().split("=", 2);
            if (kv.length == 2 && kv[0].equals("ts")) {
                ts = kv[1];
            } else if (kv.length == 2 && kv[0].equals("v1")) {
                v1 = kv[1];
            }
        }
        if (ts == null || v1 == null) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(webhookSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String manifest = "id:" + dataId + ";request-id:" + requestId + ";ts:" + ts + ";";
            String expected = HexFormat.of().formatHex(mac.doFinal(manifest.getBytes(StandardCharsets.UTF_8)));
            return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), v1.getBytes(StandardCharsets.UTF_8));
        } catch (java.security.GeneralSecurityException e) {
            return false;
        }
    }

    // ------------------------------------------------------------------ apoio

    private Document payableOrder(String userId, String number) {
        Document order = findMine(userId, number);
        if (!"PENDING_PAYMENT".equals(order.getString("status"))) {
            throw new ApiException(HttpStatus.CONFLICT, "Este pedido não está aguardando pagamento.");
        }
        if (!mercadoPago.configured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "O pagamento online ainda não foi configurado pela loja.");
        }
        return order;
    }

    private Document findMine(String userId, String number) {
        if (number == null || !number.matches(NUMBER_PATTERN)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Pedido não encontrado.");
        }
        Document order = mongo.findOne(new Query(Criteria.where("number").is(number).and("userId").is(userId)),
                Document.class, ORDERS);
        if (order == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Pedido não encontrado.");
        }
        return order;
    }

    private java.util.Optional<String> notificationUrl() {
        // O Mercado Pago só consegue avisar um endereço público em HTTPS (produção).
        return apiUrl.startsWith("https://") ? java.util.Optional.of(apiUrl + "/api/payments/webhook")
                : java.util.Optional.empty();
    }

    private static BigDecimal reais(long cents) {
        return BigDecimal.valueOf(cents, 2);
    }

    private static long cents(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    private static Document sub(Document parent, String key) {
        return parent.get(key) instanceof Document d ? d : new Document();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static List<?> listOf(Object value) {
        return value instanceof List<?> list ? list : new ArrayList<>();
    }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static String firstName(String name) {
        return name == null || name.isBlank() ? "Cliente" : name.trim().split("\\s+")[0];
    }

    private static String trimSlash(String value) {
        return value == null ? "" : value.replaceAll("/+$", "");
    }
}
