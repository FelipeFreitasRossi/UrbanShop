/**
 * Comunicação DIRETA do app com o Mercado Pago, usada só para o cartão.
 *
 * O número do cartão, a validade e o CVV vão do aparelho do cliente direto para o
 * Mercado Pago (HTTPS), que devolve um "token" de uso único. O servidor da UrbanShop
 * recebe só esse token — nunca os dados do cartão.
 * Aqui só se usa a Public Key (que é pública); o Access Token fica no servidor.
 */
const MP = 'https://api.mercadopago.com';

export type PayerCost = { installments: number; recommendedMessage: string; totalAmount: number };

export type CardInfo = {
  paymentMethodId: string;
  issuerId: string | null;
  brand: string;
  thumbnail: string | null;
  paymentType: string;
  payerCosts: PayerCost[];
};

export class CardError extends Error {
  field?: 'number' | 'expiry' | 'cvv' | 'name' | 'cpf';
  constructor(message: string, field?: CardError['field']) {
    super(message);
    this.field = field;
  }
}

async function getJson(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    throw new CardError('Não foi possível falar com o Mercado Pago. Verifique sua internet.');
  } finally {
    clearTimeout(timer);
  }
}

/** Bandeira, emissor e parcelas a partir dos 6 a 8 primeiros dígitos do cartão. */
export async function lookupCard(publicKey: string, bin: string, amount: number): Promise<CardInfo | null> {
  const params = new URLSearchParams({
    public_key: publicKey,
    bin,
    amount: amount.toFixed(2),
    locale: 'pt-BR',
  });
  const { ok, data } = await getJson(`${MP}/v1/payment_methods/installments?${params}`);
  if (!ok || !Array.isArray(data) || data.length === 0) return null;
  const option = data.find((d: { payment_type_id?: string }) => d.payment_type_id === 'credit_card') ?? data[0];
  return {
    paymentMethodId: String(option.payment_method_id ?? ''),
    issuerId: option.issuer?.id != null ? String(option.issuer.id) : null,
    brand: String(option.issuer?.name ?? option.payment_method_id ?? ''),
    thumbnail: option.issuer?.secure_thumbnail ?? null,
    paymentType: String(option.payment_type_id ?? ''),
    payerCosts: Array.isArray(option.payer_costs)
      ? option.payer_costs.map((c: { installments: number; recommended_message: string; total_amount: number }) => ({
          installments: c.installments,
          recommendedMessage: c.recommended_message,
          totalAmount: c.total_amount,
        }))
      : [],
  };
}

export type CardData = {
  number: string;
  holderName: string;
  expMonth: number;
  expYear: number;
  cvv: string;
  cpf: string;
};

/** Cria o token de uso único do cartão no Mercado Pago. */
export async function createCardToken(publicKey: string, card: CardData): Promise<string> {
  const { ok, data } = await getJson(`${MP}/v1/card_tokens?public_key=${encodeURIComponent(publicKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      card_number: card.number,
      security_code: card.cvv,
      expiration_month: card.expMonth,
      expiration_year: card.expYear,
      cardholder: { name: card.holderName, identification: { type: 'CPF', number: card.cpf } },
    }),
  });
  if (ok && data?.id) return String(data.id);
  const text = JSON.stringify(data ?? {}).toLowerCase();
  if (text.includes('card_number')) throw new CardError('Número do cartão inválido.', 'number');
  if (text.includes('security_code')) throw new CardError('Código de segurança inválido.', 'cvv');
  if (text.includes('expiration')) throw new CardError('Validade inválida.', 'expiry');
  if (text.includes('identification')) throw new CardError('CPF do titular inválido.', 'cpf');
  if (text.includes('public_key')) throw new CardError('Pagamento com cartão mal configurado na loja (Public Key).');
  throw new CardError('Não foi possível validar o cartão. Confira os dados.');
}

// ------------------------------------------------------------------ validações locais

export const digits = (value: string) => value.replace(/\D/g, '');

/** Algoritmo de Luhn: pega erros de digitação no número do cartão. */
export function luhn(number: string) {
  const d = digits(number);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Bandeira só para o visual do cartão (a oficial vem do Mercado Pago). */
export function guessBrand(number: string) {
  const d = digits(number);
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^(606282|3841)/.test(d)) return 'Hipercard';
  if (/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(d)) return 'Elo';
  return '';
}

export function formatCardNumber(value: string) {
  const d = digits(value).slice(0, 19);
  return d.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatExpiry(value: string) {
  const d = digits(value).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

export function parseExpiry(value: string): { month: number; year: number } | null {
  const d = digits(value);
  if (d.length !== 4) return null;
  const month = Number(d.slice(0, 2));
  const year = 2000 + Number(d.slice(2));
  if (month < 1 || month > 12) return null;
  const now = new Date();
  const endOfMonth = new Date(year, month, 0, 23, 59, 59);
  return endOfMonth >= now ? { month, year } : null;
}
