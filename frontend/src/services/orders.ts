import { apiRequest } from './api';

/**
 * Pedidos. O servidor recalcula preço, frete e estoque: o app só envia
 * produto, tamanho e quantidade.
 */
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'PREPARING' | 'SHIPPED' | 'DELIVERED' | 'CANCELED';

export type OrderItemInput = { productId: string; size: string | null; quantity: number };

export type QuoteItem = {
  productId: string;
  name: string;
  image: string | null;
  size: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  available: number;
  problem: string | null;
};

export type Quote = {
  items: QuoteItem[];
  subtotal: number;
  shipping: number;
  total: number;
  freeShippingFrom: number;
  canCheckout: boolean;
};

export type OrderItem = {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  size: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type Order = {
  number: string;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: string;
  address: {
    label?: string | null;
    zipCode: string;
    street: string;
    number: string;
    complement?: string | null;
    neighborhood: string;
    city: string;
    state: string;
  };
  history: { status: OrderStatus; at: string; note?: string | null }[];
  tracking: { carrier?: string | null; code?: string | null; url?: string | null } | null;
  notes?: string | null;
};

export type OrderSummary = {
  number: string;
  status: OrderStatus;
  createdAt: string;
  itemCount: number;
  total: number;
  coverImage: string | null;
};

export function quoteOrder(items: OrderItemInput[]) {
  return apiRequest<Quote>('/api/orders/quote', { method: 'POST', body: { items } });
}

export function createOrder(payload: { items: OrderItemInput[]; addressId?: string; notes?: string; requestId: string }) {
  return apiRequest<Order>('/api/orders', { method: 'POST', body: payload, timeoutMs: 20000 });
}

export function listMyOrders() {
  return apiRequest<OrderSummary[]>('/api/orders');
}

export function getMyOrder(number: string) {
  return apiRequest<Order>(`/api/orders/${encodeURIComponent(number)}`);
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Aguardando pagamento',
  PAID: 'Pagamento confirmado',
  PREPARING: 'Em preparação',
  SHIPPED: 'Saiu para entrega',
  DELIVERED: 'Entregue',
  CANCELED: 'Cancelado',
};

export const STATUS_FLOW: OrderStatus[] = ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'];

export function formatDateTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
