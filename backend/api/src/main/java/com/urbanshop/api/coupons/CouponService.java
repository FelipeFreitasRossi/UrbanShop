package com.urbanshop.api.coupons;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.mongodb.client.result.UpdateResult;
import com.urbanshop.api.common.error.ApiException;

/**
 * Cupons de desconto: criados pelo lojista no painel ou gerados ao resgatar uma
 * recompensa do Urban Club (esses só valem para o cliente que resgatou).
 *
 * Tipos: PERCENT (value = %), FIXED (value = centavos), FREE_SHIPPING.
 */
@Service
public class CouponService {

    public static final String COLLECTION = "coupons";

    /** Resultado da validação: desconto em centavos sobre os produtos e se zera o frete. */
    public record Applied(String code, String type, long discountCents, boolean freeShipping, String label) {
    }

    private final MongoTemplate mongo;

    public CouponService(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    public static String normalize(String code) {
        return code == null ? "" : code.trim().toUpperCase().replaceAll("[^A-Z0-9-]", "");
    }

    /** Confere o cupom para este cliente e este valor de produtos. Lança erro com a explicação. */
    public Applied validate(String rawCode, String userId, long subtotalCents) {
        String code = normalize(rawCode);
        if (code.length() < 3 || code.length() > 30) {
            throw ApiException.badRequest("Cupom inválido.");
        }
        Document c = mongo.findOne(new Query(Criteria.where("code").is(code)), Document.class, COLLECTION);
        if (c == null || !Boolean.TRUE.equals(c.get("active"))) {
            throw ApiException.badRequest("Cupom não encontrado ou desativado.");
        }
        Date now = new Date();
        if (c.get("validUntil") instanceof Date until && until.before(now)) {
            throw ApiException.badRequest("Este cupom expirou.");
        }
        if (c.get("validFrom") instanceof Date from && from.after(now)) {
            throw ApiException.badRequest("Este cupom ainda não começou a valer.");
        }
        String owner = c.getString("userId");
        if (owner != null && !owner.equals(userId)) {
            throw ApiException.badRequest("Este cupom pertence a outra conta.");
        }
        long maxUses = number(c.get("maxUses"), -1);
        long used = number(c.get("usedCount"), 0);
        if (maxUses >= 0 && used >= maxUses) {
            throw ApiException.badRequest("Este cupom já foi usado o máximo de vezes.");
        }
        if (Boolean.TRUE.equals(c.get("oneUsePerCustomer")) && c.get("usedBy") instanceof List<?> usedBy
                && usedBy.contains(userId)) {
            throw ApiException.badRequest("Você já usou este cupom.");
        }
        long min = number(c.get("minSubtotalCents"), 0);
        if (subtotalCents < min) {
            throw ApiException.badRequest(String.format("Cupom válido para compras a partir de R$ %.2f.", min / 100.0)
                    .replace('.', ','));
        }

        String type = String.valueOf(c.get("type"));
        long value = number(c.get("value"), 0);
        return switch (type) {
            case "PERCENT" -> {
                long pct = Math.max(1, Math.min(90, value));
                yield new Applied(code, type, subtotalCents * pct / 100, false, pct + "% de desconto");
            }
            case "FIXED" -> {
                long off = Math.min(subtotalCents, Math.max(0, value));
                yield new Applied(code, type, off, false,
                        String.format("R$ %.2f de desconto", off / 100.0).replace('.', ','));
            }
            case "FREE_SHIPPING" -> new Applied(code, type, 0, true, "Frete grátis");
            default -> throw ApiException.badRequest("Cupom inválido.");
        };
    }

    /** Marca o uso no pedido (conferindo de novo o limite, para dois pedidos ao mesmo tempo não passarem). */
    public void consume(String code, String userId, boolean oneUsePerCustomer) {
        Criteria where = Criteria.where("code").is(code).and("active").is(true)
                .orOperator(Criteria.where("maxUses").is(null),
                        Criteria.where("$expr").is(new Document("$lt", List.of("$usedCount", "$maxUses"))));
        if (oneUsePerCustomer) {
            where = where.and("usedBy").ne(userId);
        }
        UpdateResult result = mongo.updateFirst(new Query(where),
                new Update().inc("usedCount", 1).push("usedBy", userId).currentDate("updatedAt"), COLLECTION);
        if (result.getModifiedCount() == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "O cupom acabou de esgotar. Remova o cupom e tente de novo.");
        }
    }

    public boolean oneUsePerCustomer(String code) {
        Document c = mongo.findOne(new Query(Criteria.where("code").is(code)), Document.class, COLLECTION);
        return c != null && (Boolean.TRUE.equals(c.get("oneUsePerCustomer")) || c.getString("userId") != null);
    }

    private static long number(Object value, long fallback) {
        return value instanceof Number n ? n.longValue() : fallback;
    }
}
