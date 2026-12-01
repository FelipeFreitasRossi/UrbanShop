package com.urbanshop.api.loyalty;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.common.error.ApiException;

/**
 * Urban Club do cliente logado: saldo, nível, extrato e resgate de recompensas.
 *
 * Resgate de desconto/frete grátis gera um cupom só dele (UC-XXXX-XXXX), válido por 90 dias e
 * usado no checkout. Brinde e experiência ficam "aguardando a loja", que combina com o cliente.
 */
@RestController
@RequestMapping("/api/loyalty")
public class LoyaltyController {

    static final String CARDS = "loyalty_cards";
    static final String REWARDS = "loyalty_rewards";
    static final String TRANSACTIONS = "loyalty_transactions";
    static final String REDEMPTIONS = "loyalty_redemptions";
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    public record Movement(String type, long points, String description, String at) {
    }

    public record Redemption(String id, String rewardTitle, String type, long points, String couponCode,
            String status, String couponStatus, String validUntil, String at) {
    }

    public record MeResponse(String cardNumber, String tier, long pointsBalance, long lifetimePoints,
            double multiplier, String nextTier, long pointsToNextTier, long nextTierAt, List<Movement> history,
            List<Redemption> redemptions) {
    }

    public record RedeemResponse(String message, Redemption redemption, long pointsBalance) {
    }

    private final MongoTemplate mongo;
    private final TransactionTemplate transaction;

    public LoyaltyController(MongoTemplate mongo, PlatformTransactionManager transactionManager) {
        this.mongo = mongo;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    @GetMapping("/me")
    public MeResponse me(@AuthenticationPrincipal Jwt jwt) {
        String userId = jwt.getSubject();
        Document card = card(userId);
        LoyaltyTier tier = LoyaltyRules.parse(card.get("tier"));
        long lifetime = number(card.get("lifetimePoints"));
        LoyaltyTier next = LoyaltyRules.next(tier);
        long nextAt = next == null ? 0 : LoyaltyRules.threshold(next);

        List<Movement> history = mongo.find(new Query(Criteria.where("userId").is(userId))
                .with(Sort.by(Sort.Direction.DESC, "createdAt")).limit(30), Document.class, TRANSACTIONS)
                .stream()
                .map(t -> new Movement(t.getString("type"), number(t.get("points")), t.getString("description"),
                        iso(t.get("createdAt"))))
                .toList();

        List<Redemption> redemptions = mongo.find(new Query(Criteria.where("userId").is(userId))
                .with(Sort.by(Sort.Direction.DESC, "createdAt")).limit(30), Document.class, REDEMPTIONS)
                .stream().map(this::toRedemption).toList();

        return new MeResponse(card.getString("cardNumber"), tier.name(), number(card.get("pointsBalance")), lifetime,
                LoyaltyRules.multiplier(tier), next == null ? null : next.name(), next == null ? 0 : Math.max(0, nextAt - lifetime),
                nextAt, history, redemptions);
    }

    @PostMapping("/rewards/{rewardId}/redeem")
    public RedeemResponse redeem(@AuthenticationPrincipal Jwt jwt, @PathVariable String rewardId) {
        String userId = jwt.getSubject();
        if (!ObjectId.isValid(rewardId)) {
            throw ApiException.notFound("Recompensa não encontrada.");
        }
        Document result = transaction.execute(status -> {
            Date now = new Date();
            Document reward = mongo.findOne(new Query(Criteria.where("_id").is(new ObjectId(rewardId))), Document.class,
                    REWARDS);
            if (reward == null || !Boolean.TRUE.equals(reward.get("active"))) {
                throw ApiException.notFound("Esta recompensa não está mais disponível.");
            }
            if (reward.get("validUntil") instanceof Date until && until.before(now)) {
                throw ApiException.badRequest("Esta recompensa expirou.");
            }
            long cost = number(reward.get("pointsCost"));
            if (cost <= 0) {
                throw ApiException.badRequest("Recompensa inválida.");
            }
            Document card = card(userId);
            LoyaltyTier tier = LoyaltyRules.parse(card.get("tier"));
            LoyaltyTier min = LoyaltyRules.parse(reward.get("minTier"));
            if (tier.ordinal() < min.ordinal()) {
                throw ApiException.badRequest("Esta recompensa é para clientes a partir do nível "
                        + label(min) + ".");
            }

            // Desconta os pontos só se o saldo ainda for suficiente.
            UpdateResult debit = mongo.updateFirst(
                    new Query(Criteria.where("userId").is(userId).and("pointsBalance").gte(cost)),
                    new Update().inc("pointsBalance", -cost).inc("version", 1).set("updatedAt", now), CARDS);
            if (debit.getModifiedCount() == 0) {
                throw ApiException.badRequest("Você ainda não tem pontos suficientes para esta recompensa.");
            }
            // Baixa a quantidade disponível (quando a loja limitou).
            Criteria stockWhere = Criteria.where("_id").is(reward.getObjectId("_id"));
            Update rewardUpdate = new Update().inc("redeemedCount", 1);
            if (reward.get("stock") instanceof Number) {
                stockWhere = stockWhere.and("stock").gt(0);
                rewardUpdate = rewardUpdate.inc("stock", -1);
            }
            if (mongo.updateFirst(new Query(stockWhere), rewardUpdate, REWARDS).getModifiedCount() == 0) {
                throw ApiException.badRequest("Esta recompensa acabou de esgotar.");
            }

            String type = reward.getString("type");
            String couponType = switch (type == null ? "" : type) {
                case "DESCONTO_PERCENTUAL" -> "PERCENT";
                case "DESCONTO_FIXO" -> "FIXED";
                case "FRETE_GRATIS" -> "FREE_SHIPPING";
                default -> null;
            };
            String code = null;
            Date validUntil = null;
            if (couponType != null) {
                code = newCode();
                validUntil = Date.from(Instant.now().plus(90, ChronoUnit.DAYS));
                mongo.insert(new Document("code", code)
                        .append("type", couponType)
                        .append("value", number(reward.get("value")))
                        .append("minSubtotalCents", 0L)
                        .append("maxUses", 1L)
                        .append("usedCount", 0L)
                        .append("usedBy", List.of())
                        .append("oneUsePerCustomer", true)
                        .append("userId", userId)
                        .append("validUntil", validUntil)
                        .append("active", true)
                        .append("source", "URBAN_CLUB")
                        .append("description", reward.getString("title"))
                        .append("createdAt", now)
                        .append("updatedAt", now), "coupons");
            }

            Document redemption = new Document("userId", userId)
                    .append("rewardId", rewardId)
                    .append("rewardTitle", reward.getString("title"))
                    .append("type", type)
                    .append("points", cost)
                    .append("couponCode", code)
                    .append("validUntil", validUntil)
                    // Cupom: já pode usar. Brinde/experiência: a loja entra em contato e marca como entregue no painel.
                    .append("status", code != null ? "ISSUED" : "PENDING")
                    .append("createdAt", now)
                    .append("updatedAt", now);
            mongo.insert(redemption, REDEMPTIONS);
            mongo.insert(new Document("userId", userId)
                    .append("type", "REDEEM")
                    .append("points", -cost)
                    .append("description", "Resgate: " + reward.getString("title"))
                    .append("redemptionId", redemption.getObjectId("_id").toHexString())
                    .append("createdAt", now), TRANSACTIONS);
            return redemption;
        });

        Document card = card(userId);
        Redemption out = toRedemption(result);
        String message = out.couponCode() != null
                ? "Resgate feito! Use o cupom " + out.couponCode() + " no checkout."
                : "Resgate feito! A loja vai entrar em contato para combinar a entrega.";
        return new RedeemResponse(message, out, number(card.get("pointsBalance")));
    }

    // ------------------------------------------------------------------ apoio

    private Document card(String userId) {
        Document card = mongo.findOne(new Query(Criteria.where("userId").is(userId)), Document.class, CARDS);
        if (card == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Seu cartão Urban Club não foi encontrado.");
        }
        return card;
    }

    private Redemption toRedemption(Document d) {
        String code = d.getString("couponCode");
        String couponStatus = null;
        if (code != null) {
            Document coupon = mongo.findOne(new Query(Criteria.where("code").is(code)), Document.class, "coupons");
            if (coupon == null || !Boolean.TRUE.equals(coupon.get("active"))) {
                couponStatus = "CANCELED";
            } else if (number(coupon.get("usedCount")) > 0) {
                couponStatus = "USED";
            } else if (coupon.get("validUntil") instanceof Date until && until.before(new Date())) {
                couponStatus = "EXPIRED";
            } else {
                couponStatus = "AVAILABLE";
            }
        }
        Object id = d.get("_id");
        return new Redemption(id instanceof ObjectId oid ? oid.toHexString() : String.valueOf(id),
                d.getString("rewardTitle"), d.getString("type"), number(d.get("points")), code, d.getString("status"),
                couponStatus, iso(d.get("validUntil")), iso(d.get("createdAt")));
    }

    private static String label(LoyaltyTier tier) {
        return switch (tier) {
            case URBAN_BASIC -> "Urban Basic";
            case URBAN_SILVER -> "Urban Silver";
            case URBAN_GOLD -> "Urban Gold";
            case URBAN_BLACK -> "Urban Black";
        };
    }

    private String newCode() {
        String code;
        do {
            StringBuilder b = new StringBuilder("UC-");
            for (int i = 0; i < 8; i++) {
                if (i == 4) {
                    b.append('-');
                }
                b.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            code = b.toString();
        } while (mongo.exists(new Query(Criteria.where("code").is(code)), "coupons"));
        return code;
    }

    private static long number(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    private static String iso(Object value) {
        return value instanceof Date d ? d.toInstant().toString() : null;
    }
}
