import { apiRequest } from './api';
import type { CartItem } from '../state/cart';
import type { FavoriteItem } from '../state/favorites';

export type UserState = { favorites: FavoriteItem[]; cart: CartItem[]; updatedAt: string | null };

let cache: { userId: string; promise: Promise<UserState> } | null = null;

/** Favoritos e sacola salvos na conta (uma busca só, usada pelos dois). */
export function fetchUserState(userId: string) {
  if (!cache || cache.userId !== userId) {
    const promise = apiRequest<UserState>('/api/me/state');
    cache = { userId, promise };
    promise.catch(() => {
      if (cache?.promise === promise) cache = null;
    });
  }
  return cache.promise;
}

export function clearUserStateCache() {
  cache = null;
}

export function saveFavorites(items: FavoriteItem[]) {
  return apiRequest<void>('/api/me/state/favorites', { method: 'PUT', body: { items: items.slice(0, 200) } });
}

export function saveCart(items: CartItem[]) {
  return apiRequest<void>('/api/me/state/cart', { method: 'PUT', body: { items: items.slice(0, 30) } });
}
