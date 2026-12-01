package com.urbanshop.api.coupons;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

import com.urbanshop.api.common.error.ApiException;

class CouponServiceTest {

    private CouponService with(Document coupon) {
        MongoTemplate mongo = mock(MongoTemplate.class);
        when(mongo.findOne(any(Query.class), eq(Document.class), eq("coupons"))).thenReturn(coupon);
        return new CouponService(mongo);
    }

    private static Document base(String type, long value) {
        return new Document("code", "TESTE10").append("type", type).append("value", value).append("active", true)
                .append("usedCount", 0L).append("usedBy", List.of());
    }

    @Test
    void percentual() {
        CouponService.Applied a = with(base("PERCENT", 10)).validate("teste10", "u1", 20_000);
        assertEquals(2_000, a.discountCents());
    }

    @Test
    void fixoNaoPassaDoSubtotal() {
        assertEquals(5_000, with(base("FIXED", 9_000)).validate("TESTE10", "u1", 5_000).discountCents());
    }

    @Test
    void freteGratis() {
        assertTrue(with(base("FREE_SHIPPING", 0)).validate("TESTE10", "u1", 5_000).freeShipping());
    }

    @Test
    void regras() {
        assertThrows(ApiException.class, () -> with(null).validate("NAOEXISTE", "u1", 10_000));
        assertThrows(ApiException.class,
                () -> with(base("PERCENT", 10).append("minSubtotalCents", 30_000L)).validate("TESTE10", "u1", 10_000));
        assertThrows(ApiException.class,
                () -> with(base("PERCENT", 10).append("validUntil", new Date(0))).validate("TESTE10", "u1", 10_000));
        assertThrows(ApiException.class,
                () -> with(base("PERCENT", 10).append("userId", "outro")).validate("TESTE10", "u1", 10_000));
        assertThrows(ApiException.class, () -> with(base("PERCENT", 10).append("maxUses", 1L).append("usedCount", 1L))
                .validate("TESTE10", "u1", 10_000));
        assertThrows(ApiException.class, () -> with(base("PERCENT", 10).append("oneUsePerCustomer", true)
                .append("usedBy", List.of("u1"))).validate("TESTE10", "u1", 10_000));
    }
}
