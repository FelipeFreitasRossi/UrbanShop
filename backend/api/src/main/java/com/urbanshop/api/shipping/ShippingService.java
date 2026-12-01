package com.urbanshop.api.shipping;

import java.util.Map;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

/**
 * Frete por região do Brasil. Os valores e prazos são definidos pelo lojista no painel
 * (página "Frete"), na coleção settings, documento "shipping".
 * Enquanto o lojista não salvar a tabela, valem os valores iniciais abaixo.
 */
@Service
public class ShippingService {

    public record Rate(long priceCents, int minDays, int maxDays) {
    }

    public record Quote(String region, long priceCents, int minDays, int maxDays, boolean free, long freeFromCents) {
        public String deliveryText() {
            return minDays == maxDays ? minDays + " dias úteis" : minDays + " a " + maxDays + " dias úteis";
        }
    }

    private static final Map<String, String> REGION_BY_UF = Map.ofEntries(
            Map.entry("SP", "SUDESTE"), Map.entry("RJ", "SUDESTE"), Map.entry("MG", "SUDESTE"), Map.entry("ES", "SUDESTE"),
            Map.entry("PR", "SUL"), Map.entry("SC", "SUL"), Map.entry("RS", "SUL"),
            Map.entry("DF", "CENTRO_OESTE"), Map.entry("GO", "CENTRO_OESTE"), Map.entry("MT", "CENTRO_OESTE"),
            Map.entry("MS", "CENTRO_OESTE"),
            Map.entry("BA", "NORDESTE"), Map.entry("SE", "NORDESTE"), Map.entry("AL", "NORDESTE"), Map.entry("PE", "NORDESTE"),
            Map.entry("PB", "NORDESTE"), Map.entry("RN", "NORDESTE"), Map.entry("CE", "NORDESTE"), Map.entry("PI", "NORDESTE"),
            Map.entry("MA", "NORDESTE"),
            Map.entry("PA", "NORTE"), Map.entry("AM", "NORTE"), Map.entry("AP", "NORTE"), Map.entry("RR", "NORTE"),
            Map.entry("RO", "NORTE"), Map.entry("AC", "NORTE"), Map.entry("TO", "NORTE"));

    /** Valores iniciais (o lojista ajusta no painel). */
    private static final Map<String, Rate> DEFAULTS = Map.of(
            "SUDESTE", new Rate(1990, 3, 6),
            "SUL", new Rate(2490, 4, 8),
            "CENTRO_OESTE", new Rate(2790, 5, 9),
            "NORDESTE", new Rate(2990, 6, 12),
            "NORTE", new Rate(3490, 8, 15));
    private static final long DEFAULT_FREE_FROM = 29900;

    private final MongoTemplate mongo;
    private volatile Document cached;
    private volatile long cachedAt;

    public ShippingService(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    public static String regionOf(String uf) {
        return uf == null ? "SUDESTE" : REGION_BY_UF.getOrDefault(uf.trim().toUpperCase(), "SUDESTE");
    }

    /** Frete para a UF e o valor dos produtos (já com desconto). */
    public Quote quote(String uf, long subtotalCents) {
        Document settings = settings();
        String region = regionOf(uf);
        Rate rate = DEFAULTS.get(region);
        if (settings.get("regions") instanceof Document regions && regions.get(region) instanceof Document r) {
            rate = new Rate(number(r.get("priceCents"), rate.priceCents()), (int) number(r.get("minDays"), rate.minDays()),
                    (int) number(r.get("maxDays"), rate.maxDays()));
        }
        long freeFrom = number(settings.get("freeFromCents"), DEFAULT_FREE_FROM);
        boolean free = freeFrom > 0 && subtotalCents >= freeFrom;
        return new Quote(region, subtotalCents <= 0 || free ? 0 : rate.priceCents(), rate.minDays(), rate.maxDays(), free, freeFrom);
    }

    private Document settings() {
        long now = System.currentTimeMillis();
        if (cached == null || now - cachedAt > 60_000) {
            Document doc = mongo.findOne(new Query(Criteria.where("_id").is("shipping")), Document.class, "settings");
            cached = doc == null ? new Document() : doc;
            cachedAt = now;
        }
        return cached;
    }

    private static long number(Object value, long fallback) {
        return value instanceof Number n ? n.longValue() : fallback;
    }
}
