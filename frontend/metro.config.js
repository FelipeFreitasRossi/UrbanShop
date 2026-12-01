// Configuração do Metro (empacotador do Expo).
// Na versão publicada (build de produção), remove console.log/info/debug do código,
// para nada de depuração aparecer no F12. Erros e avisos continuam.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.transformer.minifierConfig = {
  ...config.transformer.minifierConfig,
  compress: {
    ...(config.transformer.minifierConfig && config.transformer.minifierConfig.compress),
    pure_funcs: ['console.log', 'console.info', 'console.debug'],
  },
};

module.exports = config;
