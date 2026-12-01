package com.urbanshop.api.orders;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.config.AppProperties;
import com.urbanshop.api.notifications.MailService;
import com.urbanshop.api.payments.PaymentService;

/**
 * Cancela sozinho os pedidos que não foram pagos dentro do prazo e devolve as peças ao estoque.
 * Antes de cancelar, confere no Mercado Pago se o pagamento não foi aprovado.
 * Roda a cada 5 minutos.
 */
@Component
public class OrderExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(OrderExpiryJob.class);

    private final MongoTemplate mongo;
    private final PaymentService payments;
    private final MailService mail;
    private final Duration timeout;
    private final String frontendUrl;

    public OrderExpiryJob(MongoTemplate mongo, PaymentService payments, MailService mail, AppProperties properties,
            @Value("${app.orders.payment-timeout-hours:24}") long timeoutHours) {
        this.mongo = mongo;
        this.payments = payments;
        this.mail = mail;
        this.timeout = Duration.ofHours(Math.max(1, timeoutHours));
        this.frontendUrl = properties.frontendUrl() == null ? "" : properties.frontendUrl().replaceAll("/+$", "");
    }

    @Scheduled(fixedDelay = 5 * 60 * 1000, initialDelay = 60 * 1000)
    public void cancelExpired() {
        Date limit = Date.from(Instant.now().minus(timeout));
        List<Document> expired = mongo.find(
                new Query(Criteria.where("status").is("PENDING_PAYMENT").and("createdAt").lt(limit)).limit(50),
                Document.class, OrderService.ORDERS);
        for (Document order : expired) {
            try {
                if (payments.approveIfPaid(order)) {
                    continue;
                }
                cancel(order);
            } catch (RuntimeException e) {
                log.warn("Falha ao cancelar o pedido vencido {}: {}", order.getString("number"), e.getMessage());
            }
        }
    }

    private void cancel(Document order) {
        Date now = new Date();
        UpdateResult result = mongo.updateFirst(
                new Query(Criteria.where("_id").is(order.getObjectId("_id")).and("status").is("PENDING_PAYMENT")),
                new Update().set("status", "CANCELED").set("updatedAt", now).set("canceledReason", "PAYMENT_TIMEOUT")
                        .push("statusHistory", new Document("status", "CANCELED").append("at", now).append("by", "sistema")
                                .append("note", "Cancelado automaticamente: pagamento não recebido no prazo")),
                OrderService.ORDERS);
        if (result.getModifiedCount() == 0) {
            return;
        }
        // Devolve as peças ao estoque (total e do tamanho).
        if (order.get("items") instanceof List<?> items) {
            for (Object raw : items) {
                if (raw instanceof Document item && ObjectId.isValid(String.valueOf(item.get("productId")))) {
                    int qty = item.get("quantity") instanceof Number n ? n.intValue() : 0;
                    Update restock = new Update().inc("stock", qty);
                    String size = item.getString("size");
                    if (size != null && !size.contains(".") && !size.startsWith("$")) {
                        Document product = mongo.findOne(new Query(Criteria.where("_id").is(new ObjectId(item.getString("productId")))),
                                Document.class, OrderService.PRODUCTS);
                        if (product != null && OrderService.hasSizeStock(product, size)) {
                            restock = restock.inc("stockBySize." + size, qty);
                        }
                    }
                    mongo.updateFirst(new Query(Criteria.where("_id").is(new ObjectId(item.getString("productId")))),
                            restock, OrderService.PRODUCTS);
                }
            }
        }
        OrderHooks.afterCancel(mongo, order);
        Document customer = order.get("customer") instanceof Document c ? c : new Document();
        mail.sendOrderExpired(customer.getString("email"), customer.getString("name"), order.getString("number"),
                frontendUrl + "/produtos");
        log.info("Pedido {} cancelado por falta de pagamento.", order.getString("number"));
    }
}
