/**
 * Formato dos produtos retornados pela API Java (Spring Boot).
 * Os produtos são cadastrados no painel do lojista (backend/dashboard, Python).
 */
export type ProductStatus = 'PUBLISHED' | 'DRAFT' | 'ARCHIVED';

export type ProductColor = {
  name: string;
  hex: string;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  subcategory?: string | null;
  gender?: 'masculino' | 'feminino' | 'unissex' | '';
  /** Marcado como destaque no painel do lojista. */
  featured?: boolean;
  images: string[];
  /** Preço em reais (ex.: 189.9). */
  price: number;
  promotionalPrice?: number | null;
  sizes: string[];
  colors: ProductColor[];
  stock: number;
  /** Estoque de cada tamanho (ex.: { P: 3, M: 0 }). */
  stockBySize?: Record<string, number> | null;
  sku: string;
  status: ProductStatus;
  createdAt: string;
  /** Nota média das avaliações publicadas (sem avaliações: null). */
  ratingAvg?: number | null;
  ratingCount?: number;
};

export type Page<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

/** Listas de destaque da home. */
export type ProductCollection = 'best-sellers' | 'new' | 'sale' | 'recommended';
