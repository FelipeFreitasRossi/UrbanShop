import { apiRequest } from './api';
import { onlyDigits } from '../utils/validators';

export type ShippingQuote = {
  cep: string;
  city: string;
  state: string;
  /** Valor do frete em reais (0 quando grátis). */
  price: number;
  free: boolean;
  /** A partir de quanto (em reais) o frete fica grátis. 0 = não há frete grátis. */
  freeFrom: number;
  minDays: number;
  maxDays: number;
  deliveryText: string;
};

/** Calcula o frete pelo CEP. O valor depende da região e do total dos produtos. */
export function quoteShipping(cep: string, subtotal: number) {
  const digits = onlyDigits(cep);
  return apiRequest<ShippingQuote>(
    `/api/shipping/quote?cep=${digits}&subtotal=${Math.max(0, Math.round(subtotal * 100) / 100)}`,
  );
}
