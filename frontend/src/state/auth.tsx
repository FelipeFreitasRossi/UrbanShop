import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, IS_WEB, setAuthToken, setRefreshHandler, setUnauthorizedHandler } from '../services/api';
import * as authApi from '../services/auth';
import type { LoginResponse, User } from '../services/auth';
import { clearUserStateCache } from '../services/userState';
import { storage } from '../utils/storage';

type AuthStatus = 'loading' | 'guest' | 'authenticated';

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string, remember?: boolean) => Promise<User>;
  logout: () => Promise<void>;
  /** Recarrega os dados do cliente (ex.: depois de editar o perfil). */
  refresh: () => Promise<void>;
  /** Atualiza os dados já recebidos do servidor (ex.: resposta de "salvar endereço"). */
  setUser: (user: User) => void;
  /** Encerra a sessão só neste aparelho, sem chamar o servidor (ex.: conta excluída). */
  clear: () => Promise<void>;
};

/** Celular: refresh token no armazenamento seguro (Keychain/Keystore). */
const REFRESH_KEY = 'urbanshop.refresh';
/** Navegador: só um aviso de que existe sessão; o refresh token fica num cookie HttpOnly. */
const WEB_FLAG = 'urbanshop.web-session';
/** Versões antigas guardavam o token de acesso aqui: é apagado. */
const LEGACY_KEY = 'urbanshop.session';

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Sessão do cliente.
 * - Token de acesso (15 min) só na memória; renovado sozinho antes de vencer.
 * - Refresh token: cookie HttpOnly no navegador (o JavaScript não lê, nem um script malicioso)
 *   e armazenamento seguro do sistema no celular. Ele troca a cada renovação.
 * - Pontuação, pedidos e dados sensíveis nunca são definidos pelo app: tudo vem do backend.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiresAt = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const clearSession = useCallback(async () => {
    clearTimer();
    clearUserStateCache();
    setAuthToken(null);
    setUserState(null);
    setStatus('guest');
    await Promise.all([storage.remove(REFRESH_KEY), storage.remove(WEB_FLAG)]);
  }, []);

  /** Guarda a sessão recebida do servidor e agenda a próxima renovação. */
  const apply = useCallback(async (result: LoginResponse) => {
    setAuthToken(result.accessToken);
    if (IS_WEB) await storage.set(WEB_FLAG, '1');
    else if (result.refreshToken) await storage.set(REFRESH_KEY, result.refreshToken);
    setUserState(result.user);
    setStatus('authenticated');

    const seconds = Math.max(60, result.expiresIn || 900);
    expiresAt.current = Date.now() + seconds * 1000;
    clearTimer();
    // Renova 1 minuto antes de vencer.
    timer.current = setTimeout(() => {
      renewRef.current().catch(() => undefined);
    }, (seconds - 60) * 1000);
  }, []);

  /** Pede um novo token de acesso. Devolve o token ou null (sessão acabou). */
  const renew = useCallback(async (): Promise<string | null> => {
    const stored = IS_WEB ? await storage.get(WEB_FLAG) : await storage.get(REFRESH_KEY);
    if (!stored) return null;
    const attempt = () => authApi.refreshSession(IS_WEB ? null : stored);
    try {
      let result: LoginResponse;
      try {
        result = await attempt();
      } catch (e) {
        // Duas abas renovando juntas: a outra já trocou o cookie. Tenta de novo uma vez.
        if (IS_WEB && e instanceof ApiError && e.status === 401) {
          await new Promise((r) => setTimeout(r, 600));
          result = await attempt();
        } else {
          throw e;
        }
      }
      await apply(result);
      return result.accessToken;
    } catch (e) {
      // Sem internet: mantém a sessão para tentar depois. Recusado pelo servidor: sai.
      if (e instanceof ApiError && e.code === 'HTTP' && (e.status === 401 || e.status === 403)) {
        await clearSession();
      }
      return null;
    }
  }, [apply, clearSession]);

  const renewRef = useRef(renew);
  renewRef.current = renew;

  // Restaura a sessão ao abrir o app.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await storage.remove(LEGACY_KEY);
      const token = await renew();
      if (!cancelled && !token) {
        setAuthToken(null);
        setStatus('guest');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [renew]);

  // Pedidos que recebem 401 tentam renovar a sessão antes de desistir.
  useEffect(() => {
    setRefreshHandler(() => renewRef.current());
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => {
      setRefreshHandler(null);
      setUnauthorizedHandler(null);
    };
  }, [clearSession]);

  const login = useCallback(
    async (email: string, password: string, remember = false) => {
      const result = await authApi.login(email, password, remember);
      await apply(result);
      return result.user;
    },
    [apply],
  );

  const logout = useCallback(async () => {
    const refreshToken = IS_WEB ? null : await storage.get(REFRESH_KEY);
    try {
      await authApi.logoutRequest(refreshToken);
    } catch {
      // Mesmo sem resposta do servidor, a sessão local é encerrada.
    }
    await clearSession();
  }, [clearSession]);

  const refresh = useCallback(async () => {
    const current = await authApi.me();
    setUserState(current);
  }, []);

  // Voltou para o app (ex.: depois de confirmar o e-mail no navegador): renova se preciso e atualiza.
  useEffect(() => {
    if (status !== 'authenticated') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const soon = expiresAt.current - Date.now() < 90_000;
      (soon ? renew() : Promise.resolve(null)).then(() => refresh()).catch(() => undefined);
    });
    return () => sub.remove();
  }, [status, refresh, renew]);

  useEffect(() => clearTimer, []);

  const value = useMemo(
    () => ({ status, user, login, logout, refresh, setUser: setUserState, clear: clearSession }),
    [status, user, login, logout, refresh, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>.');
  return ctx;
}
