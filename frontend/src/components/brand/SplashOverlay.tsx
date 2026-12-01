import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { easeInOut, easeOutExpo } from '../../motion/easing';
import { onDark } from '../../theme/palettes';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { UText } from '../ui/UText';
import { Logo } from './Logo';

type SplashOverlayProps = {
  /** true quando fontes e recursos essenciais terminaram de carregar. */
  ready: boolean;
  onFinish: () => void;
};

const LINE_WIDTH = 180;
const LOGO_HEIGHT = 46;

/**
 * Tela de carregamento.
 * 1. Enquanto carrega: fundo preto e linha dourada com reflexo correndo.
 * 2. Pronto: a logo sobe por trás de uma "máscara", o slogan aparece e a linha se completa.
 * 3. Saída: a tela sobe como uma cortina e revela a loja.
 * Não há espera artificial: tudo acompanha o carregamento real.
 */
export function SplashOverlay({ ready, onFinish }: SplashOverlayProps) {
  const styles = useStyles();
  const colors = useColors();
  const reduce = useReducedMotion();
  const { height } = useWindowDimensions();
  const line = useSharedValue(0);
  const shimmer = useSharedValue(0);
  const logo = useSharedValue(0);
  const tagline = useSharedValue(0);
  const exit = useSharedValue(0);
  const finishing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  // Web: remove o pré-carregamento em HTML puro (do +html.tsx) assim que o app assume.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.getElementById('us-boot')?.remove();
    }
  }, []);

  // Fase 1: carregando.
  useEffect(() => {
    line.set(withTiming(0.7, { duration: reduce ? 0 : 1800, easing: easeOutExpo }));
    if (!reduce) shimmer.set(withRepeat(withTiming(1, { duration: 1300, easing: easeInOut }), -1, false));
  }, [line, shimmer, reduce]);

  // Fases 2 e 3: pronto → logo → cortina.
  useEffect(() => {
    if (!ready || finishing.current) return;
    finishing.current = true;
    if (reduce) {
      logo.set(1);
      tagline.set(1);
      line.set(1);
      exit.set(withDelay(250, withTiming(1, { duration: 200 })));
      timer.current = setTimeout(() => onFinishRef.current(), 500);
      return;
    }
    logo.set(withTiming(1, { duration: 700, easing: easeOutExpo }));
    tagline.set(withDelay(260, withTiming(1, { duration: 600, easing: easeOutExpo })));
    line.set(withTiming(1, { duration: 420, easing: easeInOut }));
    const hold = 950;
    const curtain = 620;
    exit.set(withDelay(hold, withTiming(1, { duration: curtain, easing: easeInOut })));
    timer.current = setTimeout(() => onFinishRef.current(), hold + curtain + 40);
  }, [ready, reduce, line, logo, tagline, exit]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      finishing.current = false;
    },
    [],
  );

  const container = useAnimatedStyle(() => {
    const e = exit.get();
    return reduce
      ? { opacity: 1 - e }
      : { transform: [{ translateY: -height * e }], borderBottomLeftRadius: e * 40, borderBottomRightRadius: e * 40 };
  });
  const content = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, exit.get() * 1.6),
    transform: [{ translateY: exit.get() * -40 }, { scale: 1 - exit.get() * 0.04 }],
  }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(logo.get(), [0, 1], [LOGO_HEIGHT, 0]) }],
  }));
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: tagline.get(),
    letterSpacing: interpolate(tagline.get(), [0, 1], [10, 5]),
  }));
  const lineStyle = useAnimatedStyle(() => ({ width: line.get() * LINE_WIDTH }));
  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: ready ? 0 : 1,
    transform: [{ translateX: interpolate(shimmer.get(), [0, 1], [-60, LINE_WIDTH]) }],
  }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, container]}
      accessibilityRole="progressbar"
      accessibilityLabel="Carregando UrbanShop"
    >
      <Animated.View style={[styles.center, content]}>
        {/* A logo sobe por trás de uma máscara (só aparece com a fonte da marca pronta). */}
        <View style={styles.mask}>
          <Animated.View style={logoStyle}>{ready ? <Logo size={36} /> : null}</Animated.View>
        </View>
        {ready ? <Animated.Text style={[styles.tagline, taglineStyle]}>STREETWEAR PREMIUM</Animated.Text> : <View style={styles.taglineSpace} />}
        <View style={styles.track}>
          <Animated.View style={[styles.line, lineStyle]} />
          <Animated.View style={[styles.shimmer, shimmerStyle]} />
        </View>
        {!ready ? (
          <UText variant="caption" color={onDark.textMuted} style={styles.hint}>
            Carregando a loja…
          </UText>
        ) : null}
      </Animated.View>
      <View style={[styles.goldEdge, { backgroundColor: colors.gold }]} />
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: {
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    overflow: 'hidden',
  },
  center: { alignItems: 'center' },
  mask: { height: LOGO_HEIGHT, overflow: 'hidden', justifyContent: 'flex-end' },
  tagline: {
    marginTop: 10,
    color: 'rgba(244,243,239,0.55)',
    fontSize: 10,
    fontFamily: 'Manrope_600SemiBold',
    textAlign: 'center',
  },
  track: {
    width: LINE_WIDTH,
    height: 1.5,
    marginTop: 26,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    borderRadius: 2,
  },
  line: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.gold },
  shimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 60,
    backgroundColor: 'rgba(255,236,190,0.75)',
  },
  taglineSpace: { height: 24 },
  hint: { marginTop: 16, letterSpacing: 1 },
  // Fio dourado na borda de baixo: aparece quando a cortina sobe.
  goldEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, opacity: 0.6 },
}));
