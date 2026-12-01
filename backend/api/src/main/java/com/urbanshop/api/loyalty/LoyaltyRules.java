package com.urbanshop.api.loyalty;

/**
 * Regras do Urban Club (as mesmas do painel Python, em backend/dashboard/app/loyalty.py).
 *
 * - Cada R$ 1,00 em produtos (sem o frete, já com desconto) vale 1 ponto × multiplicador do nível.
 * - Os pontos entram quando o pedido é ENTREGUE.
 * - O nível sobe pelos pontos acumulados na vida (resgatar não faz cair de nível).
 */
public final class LoyaltyRules {

    private LoyaltyRules() {
    }

    public static long threshold(LoyaltyTier tier) {
        return switch (tier) {
            case URBAN_BASIC -> 0;
            case URBAN_SILVER -> 1_000;
            case URBAN_GOLD -> 3_000;
            case URBAN_BLACK -> 7_000;
        };
    }

    public static double multiplier(LoyaltyTier tier) {
        return switch (tier) {
            case URBAN_BASIC -> 1.0;
            case URBAN_SILVER -> 1.25;
            case URBAN_GOLD -> 1.5;
            case URBAN_BLACK -> 2.0;
        };
    }

    /** Próximo nível (null quando já está no topo). */
    public static LoyaltyTier next(LoyaltyTier tier) {
        return switch (tier) {
            case URBAN_BASIC -> LoyaltyTier.URBAN_SILVER;
            case URBAN_SILVER -> LoyaltyTier.URBAN_GOLD;
            case URBAN_GOLD -> LoyaltyTier.URBAN_BLACK;
            case URBAN_BLACK -> null;
        };
    }

    public static LoyaltyTier parse(Object value) {
        try {
            return value == null ? LoyaltyTier.URBAN_BASIC : LoyaltyTier.valueOf(String.valueOf(value));
        } catch (IllegalArgumentException e) {
            return LoyaltyTier.URBAN_BASIC;
        }
    }
}
