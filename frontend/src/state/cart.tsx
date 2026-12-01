import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useAuth } from './auth';
import { useAccountSync } from './useAccountSync';
import { usePersistentState } from './usePersistentState';
import { saveCart } from '../services/userState';

/**
 * Sacola de compras — somente para clientes cadastrados.
 *
 * Fica salva no aparelho, separada por conta. Preço, estoque e total final
 * são SEMPRE recalculados pelo servidor no checkout (Etapa 6): o app nunca
 * define o valor que será cobrado.
 */
export type CartItem = {
  /** productId + tamanho */
  key: string;
  productId: string;
  slug: string;
  name: string;
  image?: string;
  /** Preço unitário exibido (o servidor confirma no checkout). */
  unitPrice: number;
  size: string | null;
  /** Cor escolhida (quando o produto tem mais de uma). */
  color?: string | null;
  quantity: number;
  /** Limite de unidades (estoque informado pela API). */
  maxQuantity: number;
};

type AddInput = Omit<CartItem, 'key' | 'quantity'> & { quantity?: number };

type CartContextValue = {
  items: CartItem[];
  /** Total de unidades na sacola. */
  count: number;
  subtotal: number;
  enabled: boolean;
  add: (item: AddInput) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const MAX_PER_ITEM = 10;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [items, setItems, ready] = usePersistentState<CartItem[]>(user ? `urbanshop.cart.${user.id}` : null, []);

  // Sacola igual no celular e no computador (salva na conta).
  useAccountSync<CartItem>({
    userId: user?.id ?? null,
    ready,
    items,
    setItems,
    pick: (state) => state.cart ?? [],
    merge: (local, server) => {
      const byKey = new Map<string, CartItem>();
      for (const i of [...server, ...local]) {
        const prev = byKey.get(i.key);
        byKey.set(i.key, prev ? { ...i, quantity: Math.min(i.maxQuantity, Math.max(prev.quantity, i.quantity)) } : i);
      }
      return [...byKey.values()].slice(0, 30);
    },
    save: saveCart,
  });

  const add = useCallback(
    (input: AddInput) => {
      if (!user) return;
      const key = `${input.productId}::${input.size ?? 'unico'}${input.color ? `::${input.color}` : ''}`;
      const limit = Math.max(1, Math.min(MAX_PER_ITEM, input.maxQuantity));
      setItems((prev) => {
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) =>
            i.key === key ? { ...i, quantity: Math.min(limit, i.quantity + (input.quantity ?? 1)) } : i,
          );
        }
        return [
          { ...input, key, maxQuantity: limit, quantity: Math.min(limit, input.quantity ?? 1) },
          ...prev,
        ];
      });
    },
    [user, setItems],
  );

  const setQuantity = useCallback(
    (key: string, quantity: number) =>
      setItems((prev) =>
        prev.map((i) =>
          i.key === key ? { ...i, quantity: Math.max(1, Math.min(i.maxQuantity, quantity)) } : i,
        ),
      ),
    [setItems],
  );

  const remove = useCallback(
    (key: string) => setItems((prev) => prev.filter((i) => i.key !== key)),
    [setItems],
  );
  const clear = useCallback(() => setItems([]), [setItems]);

  const value = useMemo(() => {
    const count = items.reduce((n, i) => n + i.quantity, 0);
    const subtotal = items.reduce((n, i) => n + i.quantity * i.unitPrice, 0);
    return { items, count, subtotal, enabled: !!user, add, setQuantity, remove, clear };
  }, [items, user, add, setQuantity, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart precisa estar dentro de <CartProvider>.');
  return ctx;
}
