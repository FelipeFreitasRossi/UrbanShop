package com.urbanshop.api.products;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.urbanshop.api.common.error.ApiException;

/**
 * Catálogo público (somente leitura).
 *
 * GET /api/products?category=&gender=&collection=&q=&sort=&page=&size=
 * GET /api/products/slug/{slug}
 *
 * Quem cria e edita produtos é o painel administrativo em Python; aqui a API
 * só lê a coleção "products" e devolve apenas produtos publicados.
 */
@RestController
@RequestMapping("/api/products")
public class ProductController {

    private static final String COLLECTION = "products";
    private static final Set<String> CATEGORIES =
            Set.of("camisetas", "moletons", "shorts", "tenis", "bones", "calcas", "corta-vento");
    private static final CacheControl CACHE = CacheControl.maxAge(java.time.Duration.ofSeconds(30)).cachePublic();

    private final MongoTemplate mongo;

    public ProductController(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    @GetMapping
    public ResponseEntity<PageResponse<ProductResponse>> list(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String gender,
            @RequestParam(required = false) String collection,
            @RequestParam(required = false) String q,
            @RequestParam(required = false, defaultValue = "relevance") String sort,
            @RequestParam(required = false) String tamanho,
            @RequestParam(required = false) Double minPrice,
            @RequestParam(required = false) Double maxPrice,
            @RequestParam(required = false, defaultValue = "false") boolean onSale,
            @RequestParam(required = false, defaultValue = "0") int page,
            @RequestParam(required = false, defaultValue = "12") int size) {

        int safePage = Math.max(0, Math.min(page, 500));
        int safeSize = Math.max(1, Math.min(size, 48));

        List<Criteria> filters = new ArrayList<>();
        filters.add(Criteria.where("status").is("PUBLISHED"));

        if (category != null && CATEGORIES.contains(category)) {
            filters.add(Criteria.where("category").is(category));
        }
        if ("masculino".equals(gender) || "feminino".equals(gender)) {
            filters.add(Criteria.where("gender").in(gender, "unissex"));
        }
        if (q != null && !q.isBlank()) {
            String term = q.trim();
            if (term.length() > 60) {
                term = term.substring(0, 60);
            }
            Pattern pattern = Pattern.compile(Pattern.quote(term), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            filters.add(new Criteria().orOperator(
                    Criteria.where("name").regex(pattern),
                    Criteria.where("category").regex(pattern),
                    Criteria.where("description").regex(pattern)));
        }

        // Tamanho: só produtos com estoque NAQUELE tamanho.
        if (tamanho != null && tamanho.matches("[A-Za-z0-9ÚúÉé]{1,6}")) {
            filters.add(new Criteria().orOperator(
                    Criteria.where("stockBySize." + tamanho).gt(0),
                    new Criteria().andOperator(
                            Criteria.where("stockBySize").exists(false),
                            Criteria.where("sizes").is(tamanho),
                            Criteria.where("stock").gt(0))));
        }
        // Faixa de preço (considera o preço promocional).
        if (minPrice != null && minPrice > 0) {
            filters.add(Criteria.where("effectivePriceCents").gte(Math.round(minPrice * 100)));
        }
        if (maxPrice != null && maxPrice > 0) {
            filters.add(Criteria.where("effectivePriceCents").lte(Math.round(maxPrice * 100)));
        }
        if (onSale) {
            filters.add(Criteria.where("onSale").is(true));
        }

        Sort order = switch (sort) {
            case "newest" -> Sort.by(Sort.Direction.DESC, "createdAt");
            case "price-asc" -> Sort.by(Sort.Direction.ASC, "effectivePriceCents");
            case "price-desc" -> Sort.by(Sort.Direction.DESC, "effectivePriceCents");
            case "best-sellers" -> Sort.by(Sort.Direction.DESC, "salesCount");
            default -> Sort.by(Sort.Order.desc("featured"), Sort.Order.desc("createdAt"));
        };

        if (collection != null) {
            switch (collection) {
                case "best-sellers" -> {
                    filters.add(Criteria.where("salesCount").gt(0));
                    order = Sort.by(Sort.Direction.DESC, "salesCount");
                }
                case "new" -> {
                    filters.add(Criteria.where("createdAt").gte(Date.from(Instant.now().minus(60, ChronoUnit.DAYS))));
                    order = Sort.by(Sort.Direction.DESC, "createdAt");
                }
                case "sale" -> filters.add(Criteria.where("onSale").is(true));
                case "recommended" -> filters.add(Criteria.where("featured").is(true));
                default -> {
                    // coleção desconhecida: ignora o filtro
                }
            }
        }

        Query query = new Query(new Criteria().andOperator(filters.toArray(Criteria[]::new)));
        long total = mongo.count(query, COLLECTION);

        query.with(order.and(Sort.by(Sort.Direction.DESC, "_id")))
                .skip((long) safePage * safeSize)
                .limit(safeSize);

        List<ProductResponse> content = mongo.find(query, Document.class, COLLECTION)
                .stream()
                .map(ProductController::toResponse)
                .toList();

        int totalPages = (int) Math.ceil(total / (double) safeSize);
        return ResponseEntity.ok()
                .cacheControl(CACHE)
                .body(new PageResponse<>(content, safePage, safeSize, total, totalPages));
    }

    @GetMapping("/slug/{slug}")
    public ResponseEntity<ProductResponse> bySlug(@PathVariable String slug) {
        if (slug == null || !slug.matches("[a-z0-9-]{1,90}")) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Produto não encontrado.");
        }
        Query query = new Query(Criteria.where("slug").is(slug).and("status").is("PUBLISHED"));
        Document doc = mongo.findOne(query, Document.class, COLLECTION);
        if (doc == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Produto não encontrado.");
        }
        return ResponseEntity.ok().cacheControl(CACHE).body(toResponse(doc));
    }

    public record Suggestion(String slug, String name, String image, double price, Double promotionalPrice,
            String category) {
    }

    /** Sugestões enquanto o cliente digita na busca (até 6). */
    @GetMapping("/suggest")
    public ResponseEntity<List<Suggestion>> suggest(@RequestParam(required = false) String q) {
        String term = q == null ? "" : q.trim();
        if (term.length() < 2 || term.length() > 60) {
            return ResponseEntity.ok(List.of());
        }
        Pattern pattern = Pattern.compile(Pattern.quote(term), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
        Query query = new Query(Criteria.where("status").is("PUBLISHED").orOperator(
                Criteria.where("name").regex(pattern), Criteria.where("category").regex(pattern)))
                .with(Sort.by(Sort.Order.desc("salesCount"), Sort.Order.desc("featured"), Sort.Order.desc("createdAt")))
                .limit(6);
        List<Suggestion> out = mongo.find(query, Document.class, COLLECTION).stream().map(d -> {
            ProductResponse p = toResponse(d);
            return new Suggestion(p.slug(), p.name(), p.images().isEmpty() ? null : p.images().get(0), p.price(),
                    p.promotionalPrice(), p.category());
        }).toList();
        return ResponseEntity.ok().cacheControl(CACHE).body(out);
    }

    /** Produtos parecidos (mesma categoria), para "Você também pode gostar". */
    @GetMapping("/slug/{slug}/related")
    public ResponseEntity<List<ProductResponse>> related(@PathVariable String slug) {
        if (slug == null || !slug.matches("[a-z0-9-]{1,90}")) {
            return ResponseEntity.ok(List.of());
        }
        Document current = mongo.findOne(new Query(Criteria.where("slug").is(slug).and("status").is("PUBLISHED")),
                Document.class, COLLECTION);
        if (current == null) {
            return ResponseEntity.ok(List.of());
        }
        Query query = new Query(Criteria.where("status").is("PUBLISHED")
                .and("category").is(current.getString("category"))
                .and("slug").ne(slug)
                .and("stock").gt(0))
                .with(Sort.by(Sort.Order.desc("featured"), Sort.Order.desc("salesCount"), Sort.Order.desc("createdAt")))
                .limit(8);
        List<ProductResponse> items = new ArrayList<>(mongo.find(query, Document.class, COLLECTION).stream()
                .map(ProductController::toResponse).toList());
        if (items.size() < 4) { // completa com outros produtos em destaque
            Query more = new Query(Criteria.where("status").is("PUBLISHED").and("slug").ne(slug)
                    .and("category").ne(current.getString("category")).and("stock").gt(0))
                    .with(Sort.by(Sort.Order.desc("featured"), Sort.Order.desc("createdAt"))).limit(8 - items.size());
            mongo.find(more, Document.class, COLLECTION).forEach(d -> items.add(toResponse(d)));
        }
        return ResponseEntity.ok().cacheControl(CACHE).body(items);
    }

    // ------------------------------------------------------------ conversão

    private static ProductResponse toResponse(Document d) {
        long priceCents = number(d.get("priceCents"));
        Object promo = d.get("promoPriceCents");
        boolean onSale = Boolean.TRUE.equals(d.get("onSale")) && promo instanceof Number;
        Double promotional = onSale ? number(promo) / 100.0 : null;

        List<ProductResponse.Color> colors = new ArrayList<>();
        Object rawColors = d.get("colors");
        if (rawColors instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Document c) {
                    colors.add(new ProductResponse.Color(c.getString("name"), c.getString("hex")));
                }
            }
        }

        Object id = d.get("_id");
        Object created = d.get("createdAt");
        return new ProductResponse(
                id instanceof ObjectId oid ? oid.toHexString() : String.valueOf(id),
                d.getString("slug"),
                d.getString("name"),
                text(d.get("description")),
                d.getString("category"),
                null,
                text(d.get("gender")),
                strings(d.get("images")),
                priceCents / 100.0,
                promotional,
                strings(d.get("sizes")),
                colors,
                (int) number(d.get("stock")),
                stockBySize(d),
                text(d.get("sku")),
                text(d.get("status")),
                Boolean.TRUE.equals(d.get("featured")),
                created instanceof Date date ? date.toInstant().toString() : null,
                d.get("ratingAvg") instanceof Number avg && number(d.get("ratingCount")) > 0 ? avg.doubleValue() : null,
                (int) number(d.get("ratingCount")));
    }

    private static java.util.Map<String, Integer> stockBySize(Document d) {
        java.util.Map<String, Integer> out = new java.util.LinkedHashMap<>();
        List<String> sizes = strings(d.get("sizes"));
        if (d.get("stockBySize") instanceof Document bySize) {
            for (String size : sizes) {
                out.put(size, (int) number(bySize.get(size)));
            }
        } else {
            int total = (int) number(d.get("stock")); // produto antigo: estoque único para todos os tamanhos
            for (String size : sizes) {
                out.put(size, total);
            }
        }
        return out;
    }

    private static long number(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString();
    }

    private static List<String> strings(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }
}
