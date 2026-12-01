import { apiRequest } from './api';

export type ReviewItem = {
  id: string;
  author: string;
  rating: number;
  title: string | null;
  text: string;
  size: string | null;
  createdAt: string;
};

export type ReviewPage = {
  average: number;
  count: number;
  /** Quantidade de avaliações com 1, 2, 3, 4 e 5 estrelas. */
  distribution: number[];
  items: ReviewItem[];
  page: number;
  hasMore: boolean;
};

export type ReviewEligibility = {
  canReview: boolean;
  reason: string | null;
  mine: { rating: number; title: string | null; text: string; size: string | null; status: 'PENDING' | 'APPROVED' | 'REJECTED' } | null;
};

export function listReviews(productId: string, page = 1) {
  return apiRequest<ReviewPage>(`/api/products/${encodeURIComponent(productId)}/reviews?page=${page}`);
}

export function myReviewStatus(productId: string) {
  return apiRequest<ReviewEligibility>(`/api/products/${encodeURIComponent(productId)}/reviews/me`);
}

export function submitReview(productId: string, data: { rating: number; title?: string; text: string; size?: string | null }) {
  return apiRequest<ReviewEligibility>(`/api/products/${encodeURIComponent(productId)}/reviews`, {
    method: 'POST',
    body: data,
  });
}
