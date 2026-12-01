package com.urbanshop.api.loyalty;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class LoyaltyRulesTest {

    @Test
    void niveisEmOrdem() {
        assertEquals(LoyaltyTier.URBAN_SILVER, LoyaltyRules.next(LoyaltyTier.URBAN_BASIC));
        assertEquals(LoyaltyTier.URBAN_BLACK, LoyaltyRules.next(LoyaltyTier.URBAN_GOLD));
        assertNull(LoyaltyRules.next(LoyaltyTier.URBAN_BLACK));
    }

    @Test
    void limitesEMultiplicadoresIguaisAoPainel() {
        // Mesmos valores de backend/dashboard/app/loyalty.py
        assertEquals(1_000, LoyaltyRules.threshold(LoyaltyTier.URBAN_SILVER));
        assertEquals(3_000, LoyaltyRules.threshold(LoyaltyTier.URBAN_GOLD));
        assertEquals(7_000, LoyaltyRules.threshold(LoyaltyTier.URBAN_BLACK));
        assertEquals(2.0, LoyaltyRules.multiplier(LoyaltyTier.URBAN_BLACK));
    }

    @Test
    void nivelDesconhecidoViraBasic() {
        assertEquals(LoyaltyTier.URBAN_BASIC, LoyaltyRules.parse("QUALQUER"));
        assertEquals(LoyaltyTier.URBAN_BASIC, LoyaltyRules.parse(null));
    }
}
