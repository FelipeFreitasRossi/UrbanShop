package com.urbanshop.api.shipping;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

class ShippingServiceTest {

    private ShippingService service(Document settings) {
        MongoTemplate mongo = mock(MongoTemplate.class);
        when(mongo.findOne(any(Query.class), eq(Document.class), eq("settings"))).thenReturn(settings);
        return new ShippingService(mongo);
    }

    @Test
    void regiaoPeloEstado() {
        assertEquals("SUDESTE", ShippingService.regionOf("sp"));
        assertEquals("NORTE", ShippingService.regionOf("AM"));
        assertEquals("NORDESTE", ShippingService.regionOf("BA"));
    }

    @Test
    void valoresPadraoEFreteGratis() {
        ShippingService s = service(null);
        assertEquals(1990, s.quote("SP", 10_000).priceCents());
        assertEquals(3490, s.quote("AM", 10_000).priceCents());
        ShippingService.Quote free = s.quote("AM", 30_000);
        assertTrue(free.free());
        assertEquals(0, free.priceCents());
    }

    @Test
    void usaTabelaDoPainel() {
        Document settings = new Document("freeFromCents", 50_000L)
                .append("regions", new Document("SUL", new Document("priceCents", 1500L).append("minDays", 2).append("maxDays", 4)));
        ShippingService.Quote q = service(settings).quote("RS", 40_000);
        assertEquals(1500, q.priceCents());
        assertEquals("2 a 4 dias úteis", q.deliveryText());
    }
}
