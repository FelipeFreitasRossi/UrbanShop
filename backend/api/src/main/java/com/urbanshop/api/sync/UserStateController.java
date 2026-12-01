package com.urbanshop.api.sync;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Favoritos e sacola guardados na conta: o cliente vê os mesmos itens no celular e no computador.
 * São só uma "lista de lembrança" — preço e estoque continuam sendo conferidos no checkout.
 *
 * GET /api/me/state            favoritos e sacola
 * PUT /api/me/state/favorites  substitui os favoritos
 * PUT /api/me/state/cart       substitui a sacola
 */
@RestController
@RequestMapping("/api/me/state")
public class UserStateController {

    static final String COLLECTION = "user_state";

    public record FavoriteItem(
            @NotBlank @Size(max = 40) String id,
            @Size(max = 120) String slug,
            @Size(max = 160) String name,
            @Size(max = 2) List<@Size(max = 600) String> images,
            @Min(0) @Max(1_000_000) double price,
            @Min(0) @Max(1_000_000) Double promotionalPrice,
            @Size(max = 40) String category) {
    }

    public record CartItem(
            @NotBlank @Size(max = 120) String key,
            @NotBlank @Size(max = 40) String productId,
            @Size(max = 120) String slug,
            @Size(max = 160) String name,
            @Size(max = 600) String image,
            @Min(0) @Max(1_000_000) double unitPrice,
            @Size(max = 10) String size,
            @Size(max = 30) String color,
            @Min(1) @Max(10) int quantity,
            @Min(1) @Max(10) int maxQuantity) {
    }

    public record StateResponse(List<FavoriteItem> favorites, List<CartItem> cart, String updatedAt) {
    }

    public record FavoritesRequest(@NotNull @Size(max = 200) List<@Valid FavoriteItem> items) {
    }

    public record CartRequest(@NotNull @Size(max = 30) List<@Valid CartItem> items) {
    }

    private final MongoTemplate mongo;

    public UserStateController(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    @GetMapping
    public StateResponse get(@AuthenticationPrincipal Jwt jwt) {
        Document d = mongo.findOne(new Query(Criteria.where("_id").is(jwt.getSubject())), Document.class, COLLECTION);
        if (d == null) {
            return new StateResponse(List.of(), List.of(), null);
        }
        List<FavoriteItem> favorites = list(d, "favorites").stream()
                .map(f -> mongo.getConverter().read(FavoriteItem.class, f)).toList();
        List<CartItem> cart = list(d, "cart").stream().map(c -> mongo.getConverter().read(CartItem.class, c)).toList();
        return new StateResponse(favorites, cart,
                d.get("updatedAt") instanceof Date u ? u.toInstant().toString() : null);
    }

    @PutMapping("/favorites")
    public void favorites(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody FavoritesRequest request) {
        save(jwt.getSubject(), "favorites", request.items());
    }

    @PutMapping("/cart")
    public void cart(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CartRequest request) {
        save(jwt.getSubject(), "cart", request.items());
    }

    private void save(String userId, String field, List<?> items) {
        mongo.upsert(new Query(Criteria.where("_id").is(userId)),
                new Update().set(field, items).set("updatedAt", new Date()), COLLECTION);
    }

    private static List<Document> list(Document d, String field) {
        if (!(d.get(field) instanceof List<?> raw)) {
            return List.of();
        }
        return raw.stream().filter(Document.class::isInstance).map(Document.class::cast).toList();
    }
}
