/**
 * Faz a página abrir sempre do começo quando o cliente troca de aba
 * (barra de baixo, menu, cabeçalho, rodapé, logo).
 *
 * O Expo Router reaproveita a página que já estava aberta, então ela voltava
 * na posição em que o cliente tinha parado. Agora:
 * - ao tocar num link de navegação, a página de destino é marcada para voltar ao topo;
 * - ao tocar na aba em que já está, a página sobe suavemente até o começo.
 * Voltar (botão/gesto de voltar) continua mantendo a posição — útil para listas.
 */
type Active = { path: string; toTop: (animated: boolean) => void };

let pending: string | null = null;
let active: Active | null = null;

function clean(href: string) {
  const path = href.split('?')[0].split('#')[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** Chamado pelos links de navegação, antes de navegar. */
export function requestScrollTop(href: string) {
  const path = clean(href);
  if (active && active.path === path) {
    active.toTop(true);
    pending = null;
    return;
  }
  pending = path;
}

/** Chamado pela página quando ela aparece na tela. */
export function takeScrollTop(path: string) {
  if (pending !== null && pending === clean(path)) {
    pending = null;
    return true;
  }
  return false;
}

/** A página em foco se registra para responder a "toque na aba atual". */
export function setActiveScroller(path: string, toTop: (animated: boolean) => void) {
  const entry = { path: clean(path), toTop };
  active = entry;
  return () => {
    if (active === entry) active = null;
  };
}
