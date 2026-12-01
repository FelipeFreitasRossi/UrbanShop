package com.urbanshop.api.reviews;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.common.error.ApiException;
import com.urbanshop.api.users.User;
import com.urbanshop.api.users.UserRepository;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Avaliações de produtos. Só quem COMPROU e RECEBEU o produto pode avaliar (compra verificada),
 * e cada avaliação passa pela aprovação da loja no painel antes de aparecer.
 *
 * GET  /api/products/{id}/reviews      avaliações aprovadas + resumo (público)
 * GET  /api/products/{id}/reviews/me   o cliente pode avaliar? (e a avaliação dele)
 * POST /api/products/{id}/reviews      envia/edita a avaliação (volta para aprovação)
 */
@RestController
@RequestMapping("/api/products/{productId}/reviews")
public class ReviewController {

    static final String COLLECTION = "reviews";
    private static final int PAGE_SIZE = 10;

    public record ReviewItem(String id, String author, int rating, String title, String text, String size,
            String createdAt) {
    }

    public record ReviewPage(double average, int count, int[] distribution, List<ReviewItem> items, int page,
            boolean hasMore) {
    }

    public record MyReview(int rating, String title, String text, String size, String status) {
    }

    public record Eligibility(boolean canReview, String reason, MyReview mine) {
    }

    public record ReviewRequest(
            @Min(value = 1, message = "Escolha de 1 a 5 estrelas.") @Max(value = 5, message = "Escolha de 1 a 5 estrelas.") int rating,
            @Size(max = 80, message = "Título muito longo.") String title,
            @NotBlank(message = "Conte o que achou do produto.")
            @Size(min = 10, max = 1000, message = "Escreva entre 10 e 1000 caracteres.") String text,
            @Size(max = 10) String size) {
    }

    private final MongoTemplate mongo;
    private final UserRepository users;

    public ReviewController(MongoTemplate mongo, UserRepository users) {
        this.mongo = mongo;
        this.users = users;
    }

    @GetMapping
    public ReviewPage list(@PathVariable String productId, @RequestParam(defaultValue = "1") int page) {
        check(productId);
        int safePage = Math.max(1, Math.min(page, 100));
        Criteria approved = Criteria.where("productId").is(productId).and("status").is("APPROVED");
        int[] dist = new int[5];
        long sum = 0;
        int count = 0;
        for (Document d : mongo.find(new Query(approved).limit(5000), Document.class, COLLECTION)) {
            int r = (int) number(d.get("rating"));
            if (r >= 1 && r <= 5) {
                dist[r - 1]++;
                sum += r;
                count++;
            }
        }
        List<ReviewItem> items = mongo.find(new Query(approved).with(Sort.by(Sort.Direction.DESC, "createdAt"))
                .skip((long) (safePage - 1) * PAGE_SIZE).limit(PAGE_SIZE), Document.class, COLLECTION).stream()
                .map(d -> new ReviewItem(d.getObjectId("_id").toHexString(), d.getString("authorName"),
                        (int) number(d.get("rating")), d.getString("title"), d.getString("text"), d.getString("size"),
                        d.get("createdAt") instanceof Date c ? c.toInstant().toString() : null))
                .toList();
        double average = count == 0 ? 0 : Math.round(sum * 10.0 / count) / 10.0;
        return new ReviewPage(average, count, dist, items, safePage, (long) safePage * PAGE_SIZE < count);
    }

    @GetMapping("/me")
    public Eligibility me(@PathVariable String productId, @AuthenticationPrincipal Jwt jwt) {
        check(productId);
        if (jwt == null) {
            return new Eligibility(false, "Entre na sua conta para avaliar.", null);
        }
        Document mine = mongo.findOne(new Query(Criteria.where("productId").is(productId).and("userId").is(jwt.getSubject())),
                Document.class, COLLECTION);
        MyReview my = mine == null ? null
                : new MyReview((int) number(mine.get("rating")), mine.getString("title"), mine.getString("text"),
                        mine.getString("size"), mine.getString("status"));
        boolean bought = purchased(jwt.getSubject(), productId);
        return new Eligibility(bought, bought ? null : "Só quem comprou e recebeu este produto pode avaliar.", my);
    }

    @PostMapping
    public Eligibility submit(@PathVariable String productId, @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ReviewRequest request) {
        check(productId);
        String userId = jwt.getSubject();
        if (!purchased(userId, productId)) {
            throw ApiException.forbidden("Só quem comprou e recebeu este produto pode avaliar.");
        }
        User user = users.findById(userId).orElseThrow(() -> ApiException.unauthorized("Entre novamente."));
        Date now = new Date();
        mongo.upsert(new Query(Criteria.where("productId").is(productId).and("userId").is(userId)),
                new Update()
                        .set("rating", request.rating())
                        .set("title", clean(request.title(), 80))
                        .set("text", clean(request.text(), 1000))
                        .set("size", clean(request.size(), 10))
                        .set("authorName", shortName(user.getName()))
                        .set("status", "PENDING")
                        .set("updatedAt", now)
                        .setOnInsert("createdAt", now)
                        .setOnInsert("verifiedPurchase", true),
                COLLECTION);
        return me(productId, jwt);
    }

    private boolean purchased(String userId, String productId) {
        return mongo.exists(new Query(Criteria.where("userId").is(userId).and("status").is("DELIVERED")
                .and("items.productId").is(productId)), "orders");
    }

    private void check(String productId) {
        if (!ObjectId.isValid(productId)) {
            throw ApiException.notFound("Produto não encontrado.");
        }
    }

    /** "Ana Souza Lima" → "Ana L." (protege a privacidade de quem avaliou). */
    static String shortName(String name) {
        if (name == null || name.isBlank()) {
            return "Cliente";
        }
        String[] parts = name.trim().split("\\s+");
        return parts.length == 1 ? parts[0] : parts[0] + " " + parts[parts.length - 1].charAt(0) + ".";
    }

    private static String clean(String value, int max) {
        if (value == null) {
            return null;
        }
        String v = value.replaceAll("[\\p{Cntrl}&&[^\\n]]", "").trim();
        return v.isEmpty() ? null : v.length() > max ? v.substring(0, max) : v;
    }

    private static long number(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }
}
