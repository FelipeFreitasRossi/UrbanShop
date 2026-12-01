import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * Documento HTML base da versão web (somente na exportação estática).
 * Define idioma, cor do tema, fundo preto antes do JS carregar e estilos globais.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="theme-color" content="#000000" />
        <meta name="color-scheme" content="dark" />
        <link rel="preconnect" href="https://images.unsplash.com" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: globalCss }} />
      </head>
      <body>
        {/* Pré-carregamento em HTML puro: aparece na hora, antes do JavaScript.
            Evita a "tela preta" enquanto o app baixa; o app remove este bloco ao abrir. */}
        <div id="us-boot" role="progressbar" aria-label="Carregando UrbanShop">
          <div className="us-boot-track">
            <div className="us-boot-line" />
          </div>
          <p className="us-boot-hint">Carregando a loja…</p>
          <p className="us-boot-slow">Primeira abertura pode levar alguns segundos.</p>
        </div>
        <noscript>
          <p style={{ color: '#F4F3EF', textAlign: 'center', padding: 40, fontFamily: 'sans-serif' }}>
            Ative o JavaScript do navegador para usar a UrbanShop.
          </p>
        </noscript>
        {children}
      </body>
    </html>
  );
}

const globalCss = `
html, body { background-color: #000; color: #F4F3EF; }
body { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
::selection { background: #C8A75E; color: #000; }
* { -webkit-tap-highlight-color: transparent; }
a { text-decoration: none; }
:focus-visible { outline: 1px solid #C8A75E; outline-offset: 3px; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: #000; }
::-webkit-scrollbar-thumb { background: #222; border-radius: 10px; border: 2px solid #000; }
::-webkit-scrollbar-thumb:hover { background: #8E7339; }
@media (prefers-reduced-motion: reduce) {
  * { scroll-behavior: auto !important; }
}
#us-boot { position: fixed; inset: 0; z-index: 2000; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: #000; font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; overflow: hidden; }
.us-boot-track { position: relative; width: 180px; height: 1.5px; margin-top: 96px; background: rgba(255,255,255,.08); overflow: hidden; border-radius: 2px; }
.us-boot-line { position: absolute; top: 0; bottom: 0; left: -60px; width: 60px; background: linear-gradient(90deg, transparent, #C8A75E, rgba(255,236,190,.9)); animation: us-boot-run 1.3s ease-in-out infinite; }
.us-boot-hint { margin: 16px 0 0; color: rgba(244,243,239,.55); font-size: 12px; letter-spacing: 1px; }
.us-boot-slow { margin: 6px 0 0; color: rgba(244,243,239,.35); font-size: 11px; opacity: 0; animation: us-boot-show .6s ease 6s forwards; }
@keyframes us-boot-run { to { transform: translateX(240px); } }
@keyframes us-boot-show { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .us-boot-line { animation: none; left: 0; width: 70%; } }
`;
