import type { Page, Product, ProductCollection } from '../types/product';
import { apiRequest } from './api';

export type ProductSort = 'relevance' | 'newest' | 'price-asc' | 'price-desc' | 'best-sellers';

export type ProductQuery = {
  category?: string;
  gender?: 'masculino' | 'feminino';
  collection?: ProductCollection;
  q?: string;
  sort?: ProductSort;
  /** Só produtos com estoque neste tamanho. */
  tamanho?: string;
  /** Faixa de preço em reais (considera promoção). */
  minPrice?: number;
  maxPrice?: number;
  onSale?: boolean;
  page?: number;
  size?: number;
};

function toQueryString(query: ProductQuery) {
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return params.length ? `?${params.join('&')}` : '';
}

/** Lista produtos publicados (GET /api/products). */
export function listProducts(query: ProductQuery = {}) {
  return apiRequest<Page<Product>>(`/api/products${toQueryString({ size: 12, ...query })}`);
}

/** Produto pela URL amigável (GET /api/products/slug/{slug}). */
export function getProductBySlug(slug: string) {
  return apiRequest<Product>(`/api/products/slug/${encodeURIComponent(slug)}`);
}

/** Produtos parecidos (GET /api/products/slug/{slug}/related). */
export function getRelatedProducts(slug: string) {
  return apiRequest<Product[]>(`/api/products/slug/${encodeURIComponent(slug)}/related`);
}

export type ProductSuggestion = {
  slug: string;
  name: string;
  image: string | null;
  price: number;
  promotionalPrice: number | null;
  category: string;
};

/** Sugestões enquanto o cliente digita (GET /api/products/suggest). */
export function suggestProducts(q: string) {
  return apiRequest<ProductSuggestion[]>(`/api/products/suggest?q=${encodeURIComponent(q.trim())}`, { timeoutMs: 6000 });
}
