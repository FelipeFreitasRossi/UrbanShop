import { useEffect, useRef } from 'react';
import { fetchUserState, type UserState } from '../services/userState';

type Options<T> = {
  userId: string | null;
  /** O estado salvo no aparelho já foi carregado. */
  ready: boolean;
  items: T[];
  setItems: (items: T[]) => void;
  pick: (state: UserState) => T[];
  merge: (local: T[], server: T[]) => T[];
  save: (items: T[]) => Promise<unknown>;
};

/**
 * Mantém uma lista (favoritos ou sacola) igual no aparelho e na conta:
 * ao entrar, junta o que estava no aparelho com o que está no servidor;
 * depois, cada mudança é enviada (com uma pequena espera para agrupar cliques).
 * Sem internet, tudo continua funcionando no aparelho.
 */
export function useAccountSync<T>({ userId, ready, items, setItems, pick, merge, save }: Options<T>) {
  const synced = useRef<string | null>(null);
  const lastSent = useRef<string>('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ setItems, pick, merge, save });
  latest.current = { setItems, pick, merge, save };
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // 1) Ao entrar: junta aparelho + conta.
  useEffect(() => {
    synced.current = null;
    if (!userId || !ready) return;
    let alive = true;
    fetchUserState(userId)
      .then((state) => {
        if (!alive) return;
        const server = latest.current.pick(state);
        const merged = latest.current.merge(itemsRef.current, server);
        lastSent.current = JSON.stringify(server);
        synced.current = userId;
        latest.current.setItems(merged);
      })
      .catch(() => {
        // Sem conexão: segue só no aparelho e tenta enviar as próximas mudanças.
        if (alive) synced.current = userId;
      });
    return () => {
      alive = false;
    };
  }, [userId, ready]);

  // 2) Mudanças depois de sincronizado: envia para a conta.
  useEffect(() => {
    if (!userId || synced.current !== userId) return;
    const body = JSON.stringify(items);
    if (body === lastSent.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      latest.current
        .save(items)
        .then(() => {
          lastSent.current = body;
        })
        .catch(() => undefined);
    }, 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [items, userId]);
}
