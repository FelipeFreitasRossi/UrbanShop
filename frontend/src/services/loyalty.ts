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
