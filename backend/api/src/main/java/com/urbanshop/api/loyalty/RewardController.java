package com.urbanshop.api.loyalty;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/loyalty/rewards — recompensas ativas do Urban Club (cadastradas no painel Python).
 * O resgate com desconto de pontos será feito pelo servidor na Etapa 7.
 */
@RestController
@RequestMapping("/api/loyalty/rewards")
public class RewardController {

    public record RewardResponse(
            String id,
            String title,
            String description,
            String type,
            Long value,
            long pointsCost,
            String minTier,
            Long remaining,
            String validUntil,
            String imageUrl) {
    }

    private final MongoTemplate mongo;

    public RewardController(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    @GetMapping
    public ResponseEntity<List<RewardResponse>> list() {
        Date now = new Date();
        Query query = new Query(new Criteria().andOperator(
                Criteria.where("active").is(true),
                new Criteria().orOperator(
                        Criteria.where("validUntil").is(null),
                        Criteria.where("validUntil").gte(now)),
                new Criteria().orOperator(
                        Criteria.where("stock").is(null),
                        Criteria.where("stock").gt(0))))
                .with(Sort.by(Sort.Direction.ASC, "pointsCost"))
                .limit(50);

        List<RewardResponse> rewards = new ArrayList<>();
        for (Document d : mongo.find(query, Document.class, "loyalty_rewards")) {
            Object id = d.get("_id");
            Object value = d.get("value");
            Object stock = d.get("stock");
            Object until = d.get("validUntil");
            rewards.add(new RewardResponse(
                    id instanceof ObjectId oid ? oid.toHexString() : String.valueOf(id),
                    d.getString("title"),
                    d.getString("description"),
                    d.getString("type"),
                    value instanceof Number v ? v.longValue() : null,
                    d.get("pointsCost") instanceof Number p ? p.longValue() : 0L,
                    d.getString("minTier"),
                    stock instanceof Number s ? s.longValue() : null,
                    until instanceof Date date ? date.toInstant().toString() : null,
                    d.getString("imageUrl")));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofSeconds(60)).cachePublic()).body(rewards);
    }
}
