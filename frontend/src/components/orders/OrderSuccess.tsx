import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { onDark } from '../../theme/palettes';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';

type Props = {
  visible: boolean;
  variant: 'placed' | 'paid' | 'delivered';
  orderNumber: string;
  onClose: () => void;
};

const COPY = {
  placed: {
    eyebrow: 'Pedido confirmado',
    title: 'Pedido recebido!',
    text: 'Agora é só pagar com PIX ou cartão para a loja começar a separar suas peças.',
    button: 'Ir para o pagamento',
  },
  paid: {
    eyebrow: 'Pagamento aprovado',
    title: 'Pagamento aprovado!',
    text: 'Recebemos seu pagamento. A loja já foi avisada e vai separar suas peças.',
    button: 'Acompanhar pedido',
  },
  delivered: {
    eyebrow: 'Entrega concluída',
    title: 'Pedido entregue!',
    text: 'Suas peças chegaram. Obrigado por comprar na UrbanShop — bom uso!',
    button: 'Ver detalhes',
  },
} as const;

const RING = 112;
const ARM = 5;
const PARTICLES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2 + (i % 2 ? 0.18 : -0.12);
  return { angle, distance: 92 + (i % 3) * 26, size: i % 4 === 0 ? 9 : 6, gold: i % 3 !== 1 };
});

/**
 * Order Success Confirmation: anel dourado, check desenhado em duas etapas
 * e explosão de partículas. Usado ao finalizar a compra e quando o pedido é entregue.
 */
export function OrderSuccess({ visible, variant, orderNumber, onClose }: Props) {
  const styles = useStyles();
  const reduce = useReducedMotion();
  const backdrop = useSharedValue(0);
  const ring = useSharedValue(0);
  const shortArm = useSharedValue(0);
  const longArm = useSharedValue(0);
  const burst = useSharedValue(0);
  const texts = useSharedValue(0);
  const copy = COPY[variant];

  useEffect(() => {
    if (!visible) return;
    if (reduce) {
      [backdrop, ring, shortArm, longArm, texts].forEach((v) => v.set(1));
      burst.set(1);
      return;
    }
    backdrop.set(0);
    ring.set(0);
    shortArm.set(0);
    longArm.set(0);
    burst.set(0);
    texts.set(0);
    const ease = Easing.bezier(0.65, 0, 0.35, 1);
    backdrop.set(withTiming(1, { duration: 260 }));
    ring.set(withDelay(120, withSpring(1, { damping: 11, stiffness: 140 })));
    shortArm.set(withDelay(420, withTiming(1, { duration: 170, easing: ease })));
    longArm.set(withDelay(590, withTiming(1, { duration: 260, easing: ease })));
    burst.set(withDelay(560, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
    texts.set(withDelay(700, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) })));
  }, [visible, reduce, backdrop, ring, shortArm, longArm, burst, texts]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.get() }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, ring.get() * 1.5),
    transform: [{ scale: 0.4 + ring.get() * 0.6 }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: (1 - burst.get()) * 0.55,
    transform: [{ scale: 1 + burst.get() * 0.9 }],
  }));
  const shortStyle = useAnimatedStyle(() => ({ width: `${shortArm.get() * 100}%` }));
  const longStyle = useAnimatedStyle(() => ({ height: `${longArm.get() * 100}%` }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: texts.get(),
    transform: [{ translateY: (1 - texts.get()) * 18 }],
  }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={styles.center} pointerEvents="box-none">
          <View style={styles.stage} accessibilityRole="image" accessibilityLabel={copy.title}>
            {PARTICLES.map((p, i) => (
              <Particle key={i} progress={burst} {...p} />
            ))}
            <Animated.View style={[styles.halo, haloStyle]} />
            <Animated.View style={[styles.ring, ringStyle]}>
              <View style={styles.check}>
                <Animated.View style={[styles.armShort, shortStyle]} />
                <Animated.View style={[styles.armLong, longStyle]} />
              </View>
            </Animated.View>
          </View>

          <Animated.View style={[styles.texts, textStyle]}>
            <UText variant="eyebrow" align="center">
              {copy.eyebrow}
            </UText>
            <UText variant="h2" align="center" color={onDark.text}>
              {copy.title}
            </UText>
            <UText variant="body" align="center" color={onDark.textMuted} style={styles.lead}>
              {copy.text}
            </UText>
            <View style={styles.numberBox}>
              <UText variant="caption" color={onDark.textMuted}>
                Pedido
              </UText>
              <UText variant="title" color={onDark.text} selectable>
                {orderNumber}
              </UText>
            </View>
            <Button label={copy.button} variant="gold" size="lg" fullWidth onPress={onClose} />
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

function Particle({
  progress,
  angle,
  distance,
  size,
  gold,
}: {
  progress: SharedValue<number>;
  angle: number;
  distance: number;
  size: number;
  gold: boolean;
}) {
  const colors = useColors();
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p === 0 ? 0 : Math.max(0, 1 - p * p),
      transform: [
        { translateX: Math.cos(angle) * distance * p },
        { translateY: Math.sin(angle) * distance * p },
        { scale: 1 - p * 0.5 },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', width: size, height: size, borderRadius: size / 2 },
        { backgroundColor: gold ? colors.gold : '#FFFFFF' },
        style,
      ]}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.86)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  stage: { width: 260, height: 220, alignItems: 'center', justifyContent: 'center' },
  halo: {
    position: 'absolute',
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    backgroundColor: colors.gold,
  },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.gold,
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  // "L" girado 45° = ✓. O braço curto cresce primeiro, depois o longo sobe.
  check: { width: 24, height: 46, marginTop: -8, transform: [{ rotate: '45deg' }] },
  armShort: { position: 'absolute', left: 0, bottom: 0, height: ARM, borderRadius: ARM, backgroundColor: '#0A0A0A' },
  armLong: { position: 'absolute', right: 0, bottom: 0, width: ARM, borderRadius: ARM, backgroundColor: '#0A0A0A' },
  texts: { width: '100%', maxWidth: 420, gap: spacing.xs, alignItems: 'center' },
  lead: { marginTop: spacing.xs, marginBottom: spacing.md },
  numberBox: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
    marginBottom: spacing.lg,
  },
}));
