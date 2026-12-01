/**
 * Cliente HTTP da UrbanShop.
 *
 * A URL da API Java vem da variável de ambiente EXPO_PUBLIC_API_URL
 * (arquivo .env na pasta frontend). Nunca coloque senhas ou chaves secretas
 * em variáveis EXPO_PUBLIC_: elas ficam visíveis no app.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Endereço da API.
 *
 * No celular (Expo Go), "localhost" seria o próprio celular. Por isso, em
 * desenvolvimento, "localhost" é trocado automaticamente pelo IP do computador
 * que está rodando o Expo (o mesmo de "exp://192.168.x.x:8081").
 */
function resolveApiUrl(raw: string) {
  let url = raw.trim().replace(/\/+$/, '');
  if (!url) return '';
  // Vale também no teste de velocidade (npx expo start --no-dev), que roda pelo Expo.
  if (Platform.OS !== 'web') {
    const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
    if (devHost) url = url.replace(/\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, `//${devHost}`);
  }
  if (__DEV__ && /:8081(\/|$)/.test(url)) {
    console.warn(
      '[UrbanShop] EXPO_PUBLIC_API_URL está usando a porta 8081, que é a do Expo. A API Java usa a porta 8080.',
    );
  }
  return url;
}

export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL ?? '');

if (__DEV__) {
  console.log(`[UrbanShop] API: ${API_URL || '(não configurada)'}`);
}

/** Endereços que só existem dentro da sua casa/rede (computador e celular no mesmo Wi-Fi). */
function isPrivateHost(url: string) {
  const host = url.replace(/^https?:\/\//, '').split(/[:/]/)[0];
  return (
    host === 'localhost' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/**
 * Segurança: na versão publicada a API só é aceita em HTTPS, para senhas e tokens
 * nunca trafegarem sem criptografia. A exceção é a rede local (testes no seu Wi-Fi,
 * inclusive com "npx expo start --no-dev").
 */
const INSECURE_API = !__DEV__ && API_URL.startsWith('http://') && !isPrivateHost(API_URL);

// ---------- Token de acesso (JWT) ----------
// Fica só na memória. Ele dura 15 minutos; quando vence, o app pede outro com o refresh token
// (no navegador, um cookie HttpOnly que o JavaScript não lê; no celular, o armazenamento seguro).
let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
let refresher: (() => Promise<string | null>) | null = null;
let refreshing: Promise<string | null> | null = null;

export const IS_WEB = Platform.OS === 'web';

/** Definido pelo AuthProvider após o login (e limpo no logout). */
export function setAuthToken(token: string | null) {
  authToken = token;
}

/** Chamado quando o servidor responde 401 e não foi possível renovar a sessão. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

/** Função que renova o token de acesso (definida pelo AuthProvider). */
export function setRefreshHandler(handler: (() => Promise<string | null>) | null) {
  refresher = handler;
}

/** Renova uma única vez, mesmo que várias telas peçam ao mesmo tempo. */
export function refreshAccessToken(): Promise<string | null> {
  if (!refresher) return Promise.resolve(null);
  if (!refreshing) {
    refreshing = refresher()
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export type ApiErrorCode = 'NOT_CONFIGURED' | 'NETWORK' | 'TIMEOUT' | 'HTTP' | 'PARSE';

export class ApiError extends Error {
  code: ApiErrorCode;
  status: number;
  /** Erros por campo enviados pelo backend (ex.: { cpf: 'CPF já cadastrado' }). */
  fieldErrors?: Record<string, string>;

  constructor(code: ApiErrorCode, message: string, status = 0, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  timeoutMs?: number;
  /** false: não envia o token de acesso (login, renovação e saída). */
  auth?: boolean;
  /** Uso interno: já tentou renovar a sessão. */
  retried?: boolean;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new ApiError(
      'NOT_CONFIGURED',
      'A conexão com o servidor ainda não foi configurada (EXPO_PUBLIC_API_URL).',
    );
  }
  if (INSECURE_API) {
    throw new ApiError('NOT_CONFIGURED', 'A API precisa usar HTTPS em produção.');
  }

  const { body, timeoutMs = 12000, headers, auth = true, retried = false, ...init } = options;
  const sentToken = auth ? authToken : null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        // O site se identifica: assim a API guarda a sessão num cookie HttpOnly.
        ...(IS_WEB ? { 'X-UrbanShop-Client': 'web' } : {}),
        ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
        ...headers,
      },
      // O cookie da sessão só vai para as rotas de autenticação.
      credentials: IS_WEB && path.startsWith('/api/auth/') ? 'include' : 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('TIMEOUT', 'O servidor demorou para responder. Tente novamente.');
    }
    throw new ApiError('NETWORK', 'Não foi possível conectar ao servidor. Verifique sua conexão.');
  }
  clearTimeout(timer);

  if (response.status === 401 && sentToken) {
    // Token de acesso venceu: renova a sessão e repete o pedido uma vez.
    if (!retried) {
      const fresh = await refreshAccessToken();
      if (fresh) return apiRequest<T>(path, { ...options, retried: true });
    }
    onUnauthorized?.();
  }

  if (!response.ok) {
    let message = 'Não foi possível concluir a solicitação.';
    let fieldErrors: Record<string, string> | undefined;
    try {
      const data = await response.json();
      if (data && typeof data.message === 'string') message = data.message;
      if (data && data.fieldErrors && typeof data.fieldErrors === 'object') fieldErrors = data.fieldErrors;
    } catch {
      // resposta sem JSON
    }
    if (response.status === 429) message = 'Muitas tentativas. Aguarde um pouco e tente novamente.';
    throw new ApiError('HTTP', message, response.status, fieldErrors);
  }

  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError('PARSE', 'Resposta inválida do servidor.', response.status);
  }
}

/** Mensagem amigável para exibir ao cliente. */
export function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_CONFIGURED') return 'Os produtos estarão disponíveis em breve.';
    return error.message;
  }
  return 'Algo deu errado. Tente novamente.';
}
