import {
  Archivo_300Light,
  Archivo_700Bold,
  Archivo_800ExtraBold,
  Archivo_900Black,
} from '@expo-google-fonts/archivo';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SplashOverlay } from '../components/brand/SplashOverlay';
import { CookieNotice } from '../components/legal/CookieNotice';
import { BreakpointProvider } from '../hooks/useBreakpoint';
import { FlyProvider } from '../motion/FlyLayer';
import { AuthProvider } from '../state/auth';
import { AuthPromptProvider } from '../state/authPrompt';
import { CartProvider } from '../state/cart';
import { FavoritesProvider } from '../state/favorites';
import { QuickAddProvider } from '../state/quickAdd';
import { QuickViewProvider } from '../state/quickView';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { showConsoleWarning } from '../utils/consoleWarning';

// Mantém a splash nativa (preta) até a tela de carregamento animada assumir.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <ThemeProvider>
      <BreakpointProvider>
        <AuthProvider>
          <FavoritesProvider>
            <CartProvider>
              {/* Camadas sobre o app: voo das peças > convite de cadastro > compra rápida. */}
              <FlyProvider>
                <AuthPromptProvider>
                  <QuickViewProvider>
                    <QuickAddProvider>
                      <AppShell />
                    </QuickAddProvider>
                  </QuickViewProvider>
                </AuthPromptProvider>
              </FlyProvider>
            </CartProvider>
          </FavoritesProvider>
        </AuthProvider>
      </BreakpointProvider>
    </ThemeProvider>
  );
}

function AppShell() {
  const { colors, scheme } = useTheme();
  const [fontsLoaded, fontError] = useFonts({
    Archivo_300Light,
    Archivo_700Bold,
    Archivo_800ExtraBold,
    Archivo_900Black,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (fontError) console.warn('[UrbanShop] Falha ao carregar fontes:', fontError);
  }, [fontError]);

  // Rede lenta: depois de 6 s a loja abre mesmo sem as fontes da marca (nunca fica presa no carregamento).
  const [fontTimeout, setFontTimeout] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFontTimeout(true), 6000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    showConsoleWarning();
  }, []);

  const finishSplash = useCallback(() => setShowSplash(false), []);

  // As páginas só são desenhadas depois das fontes. Se fossem desenhadas antes,
  // o celular mediria cada texto com a fonte do sistema e, ao trocar para a
  // fonte da marca (mais larga), cortaria as últimas letras ("Cont", "Sacol").
  const fontsReady = fontsLoaded || !!fontError || fontTimeout;

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
      {fontsReady ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.black },
            // Transição suave entre páginas: a nova página sobe levemente enquanto aparece.
            animation: 'fade_from_bottom',
            animationDuration: 320,
          }}
        />
      ) : null}
      {fontsReady && !showSplash ? <CookieNotice /> : null}
      {showSplash ? <SplashOverlay ready={fontsReady} onFinish={finishSplash} /> : null}
    </View>
  );
}
