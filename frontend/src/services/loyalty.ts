import { apiRequest } from './api';

export type RewardType =
  | 'DESCONTO_PERCENTUAL'
  | 'DESCONTO_FIXO'
  | 'FRETE_GRATIS'
  | 'PRODUTO_BRINDE'
  | 'EXPERIENCIA';

/** Recompensa do Urban Club cadastrada no painel do lojista. */
export type Reward = {
  id: string;
  title: string;
  description: string;
  type: RewardType;
  /** % (desconto percentual) ou centavos (desconto fixo). */
  value: number | null;
  pointsCost: number;
  minTier: 'URBAN_BASIC' | 'URBAN_SILVER' | 'URBAN_GOLD' | 'URBAN_BLACK';
  remaining: number | null;
  validUntil: string | null;
  imageUrl: string | null;
};

/** GET /api/loyalty/rewards — recompensas ativas. */
export function listRewards() {
  return apiRequest<Reward[]>('/api/loyalty/rewards');
}

export type LoyaltyTierName = 'URBAN_BASIC' | 'URBAN_SILVER' | 'URBAN_GOLD' | 'URBAN_BLACK';

export type LoyaltyMovement = { type: 'EARN' | 'REDEEM' | 'REFUND' | string; points: number; description: string; at: string };

export type Redemption = {
  id: string;
  rewardTitle: string;
  type: RewardType;
  points: number;
  couponCode: string | null;
  /** ISSUED (cupom gerado), PENDING (loja vai entregar), DONE, CANCELED. */
  status: string;
  /** Situação do cupom: AVAILABLE, USED, EXPIRED, CANCELED. */
  couponStatus: string | null;
  validUntil: string | null;
  at: string;
};

/** Cartão Urban Club do cliente logado (dados reais do servidor). */
export type LoyaltyMe = {
  cardNumber: string;
  tier: LoyaltyTierName;
  pointsBalance: number;
  lifetimePoints: number;
  multiplier: number;
  nextTier: LoyaltyTierName | null;
  pointsToNextTier: number;
  nextTierAt: number;
  history: LoyaltyMovement[];
  redemptions: Redemption[];
};

export function getMyLoyalty() {
  return apiRequest<LoyaltyMe>('/api/loyalty/me');
}

export function redeemReward(rewardId: string) {
  return apiRequest<{ message: string; redemption: Redemption; pointsBalance: number }>(
    `/api/loyalty/rewards/${encodeURIComponent(rewardId)}/redeem`,
    { method: 'POST' },
  );
}
