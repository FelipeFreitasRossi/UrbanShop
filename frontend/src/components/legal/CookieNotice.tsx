import { Link } from 'expo-router';
import { Cookie } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import { storage } from '../../utils/storage';
import { UText } from '../ui/UText';

const KEY = 'urbanshop.cookie-notice';

/**
 * Aviso de cookies (só no site). A loja usa apenas armazenamento essencial
 * (sessão, sacola e tema), então é um aviso informativo — sem rastreadores de publicidade.
 */
export function CookieNotice() {
  const styles = useStyles();
  const colors = useColors();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let alive = true;
    storage.get(KEY).then((v) => {
      if (alive && !v) setTimeout(() => alive && setShow(true), 1500);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!show) return null;

  const close = () => {
    setShow(false);
    storage.set(KEY, new Date().toISOString());
  };

  return (
    <Animated.View entering={FadeInDown.duration(380)} exiting={FadeOutDown.duration(240)} style={styles.wrap} pointerEvents="box-none">
      <View style={styles.card} accessibilityRole="alert">
        <Cookie size={20} color={colors.gold} strokeWidth={1.6} />
        <UText variant="small" style={styles.text}>
          Usamos apenas cookies essenciais para manter você conectado, guardar sua sacola e o tema escolhido. Nada de
          publicidade.{' '}
          <Link href="/institucional/privacidade" style={{ color: colors.gold }}>
            Saiba mais
          </Link>
        </UText>
        <Pressable
          onPress={close}
          accessibilityRole="button"
          style={({ hovered }: { hovered?: boolean }) => [styles.button, hovered && { opacity: 0.88 }]}
        >
          <UText style={styles.buttonText}>Entendi</UText>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spacing.lg,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    zIndex: 50,
  },
  card: {
    width: '100%',
    maxWidth: 720,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    padding: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  text: { flex: 1, minWidth: 220 },
  button: {
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
  },
  buttonText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.black },
}));
