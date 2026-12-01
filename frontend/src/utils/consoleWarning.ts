import { Platform } from 'react-native';

/**
 * Aviso no console (F12) da versão web publicada, como fazem grandes sites.
 * Golpistas pedem para a vítima "colar um código" no console para roubar a conta;
 * este aviso alerta a pessoa. Em desenvolvimento não aparece.
 */
export function showConsoleWarning() {
  if (__DEV__ || Platform.OS !== 'web' || typeof window === 'undefined') return;
  const title = 'color:#C8A75E;font-size:32px;font-weight:900;';
  const text = 'color:#F4F3EF;font-size:14px;line-height:1.5;';
  console.warn('%cPare!', title);
  console.warn(
    '%cEsta área é para desenvolvedores. Se alguém pediu para você copiar e colar algo aqui, ' +
      'é golpe: isso pode dar acesso à sua conta UrbanShop. Feche esta janela.',
    text,
  );
}
