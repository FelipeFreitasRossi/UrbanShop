import { ClipboardList, CreditCard, House, PackageOpen, Truck, X } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { STATUS_FLOW, STATUS_LABEL, formatDateTime, type Order } from '../../services/orders';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { UText } from '../ui/UText';

const ICONS = {
  PENDING_PAYMENT: ClipboardList,
  PAID: CreditCard,
  PREPARING: PackageOpen,
  SHIPPED: Truck,
  DELIVERED: House,
} as const;

const HINTS = {
  PENDING_PAYMENT: 'Recebemos seu pedido. A loja vai confirmar o pagamento com você.',
  PAID: 'Pagamento confirmado pela loja.',
  PREPARING: 'Suas peças estão sendo separadas e embaladas.',
  SHIPPED: 'Seu pedido está a caminho.',
  DELIVERED: 'Pedido entregue. Bom uso!',
} as const;

/** Linha do tempo do pedido, com a etapa atual pulsando em dourado. */
export function OrderTimeline({ order }: { order: Order }) {
  const styles = useStyles();
  const colors = useColors();
  const canceled = order.status === 'CANCELED';
  const reached = canceled
    ? Math.max(...order.history.map((h) => STATUS_FLOW.indexOf(h.status)), 0)
    : STATUS_FLOW.indexOf(order.status);
  const when = (status: string) => order.history.find((h) => h.status === status)?.at;

  return (
    <View style={styles.list}>
      {STATUS_FLOW.map((status, i) => {
        const Icon = ICONS[status as keyof typeof ICONS];
        const done = i <= reached;
        const current = !canceled && i === reached && status !== 'DELIVERED';
        const last = i === STATUS_FLOW.length - 1;
        return (
          <View key={status} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, done && styles.dotDone]}>
                {current ? <Pulse /> : null}
                <Icon size={16} color={done ? colors.black : colors.textDim} strokeWidth={1.8} />
              </View>
              {!last ? <View style={[styles.line, i < reached && styles.lineDone]} /> : null}
            </View>
            <View style={styles.texts}>
              <UText variant="title" color={done ? colors.text : colors.textDim}>
                {STATUS_LABEL[status]}
              </UText>
              {done ? (
                <UText variant="caption">{formatDateTime(when(status))}</UText>
              ) : null}
              {current ? (
                <UText variant="small" style={styles.hint}>
                  {HINTS[status as keyof typeof HINTS]}
                </UText>
              ) : null}
            </View>
          </View>
        );
      })}
      {canceled ? (
        <View style={styles.row}>
          <View style={styles.rail}>
            <View style={[styles.dot, styles.dotCanceled]}>
              <X size={16} color={colors.white} strokeWidth={2} />
            </View>
          </View>
          <View style={styles.texts}>
            <UText variant="title" color={colors.danger}>
              Pedido cancelado
            </UText>
            <UText variant="caption">{formatDateTime(when('CANCELED'))}</UText>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Pulse() {
  const styles = useStyles();
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    p.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false));
  }, [p, reduce]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.6 * (1 - p.get()),
    transform: [{ scale: 1 + p.get() * 0.9 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.pulse, style]} />;
}

const DOT = 36;

const useStyles = makeStyles((colors) => ({
  list: { gap: 0 },
  row: { flexDirection: 'row', gap: spacing.md },
  rail: { alignItems: 'center', width: DOT },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: colors.gold, borderColor: colors.gold },
  dotCanceled: { backgroundColor: colors.danger, borderColor: colors.danger },
  pulse: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.gold,
  },
  line: { width: 2, flex: 1, minHeight: 28, backgroundColor: colors.lineStrong, marginVertical: 4 },
  lineDone: { backgroundColor: colors.gold },
  texts: { flex: 1, paddingTop: 6, paddingBottom: spacing.lg, gap: 2 },
  hint: { marginTop: 2 },
}));
