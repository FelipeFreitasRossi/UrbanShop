import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { CircleAlert, ExternalLink, LogIn, Truck } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { Container } from '../../components/layout/Container';
import { Screen } from '../../components/layout/Screen';
import { Section } from '../../components/layout/Section';
import { OrderSuccess } from '../../components/orders/OrderSuccess';
import { PaymentPanel } from '../../components/orders/PaymentPanel';
import { OrderTimeline } from '../../components/orders/OrderTimeline';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { UText } from '../../components/ui/UText';
import { sized } from '../../config/media';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { Reveal } from '../../motion/Reveal';
import { friendlyError } from '../../services/api';
import { STATUS_LABEL, formatDateTime, getMyOrder, syncPayment, type Order } from '../../services/orders';
import { useAuth } from '../../state/auth';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { storage } from '../../utils/storage';

const REFRESH_MS = 20000;
/** Enquanto o cliente paga, confere o Mercado Pago com mais frequência. */
const PAYING_REFRESH_MS = 5000;

/** Acompanhamento do pedido. Atualiza sozinho enquanto o pedido está em andamento. */
export default function OrderPage() {
  const styles = useStyles();
  const colors = useColors();
  const { numero, novo } = useLocalSearchParams<{ numero: string; novo?: string }>();
  const { status: authStatus, user } = useAuth();
  const { isDesktop } = useBreakpoint();

  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState<'placed' | 'paid' | 'delivered' | null>(null);
  const [paying, setPaying] = useState(false);
  const placedShown = useRef(false);
  const lastStatus = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      // Pedido aguardando pagamento: o servidor confere no Mercado Pago antes de responder.
      const pending = lastStatus.current === null || lastStatus.current === 'PENDING_PAYMENT';
      const data = pending ? await syncPayment(String(numero)) : await getMyOrder(String(numero));
      if (lastStatus.current === 'PENDING_PAYMENT' && data.status === 'PAID') setSuccess('paid');
      lastStatus.current = data.status;
      setOrder(data);
      setError(null);
    } catch (e) {
      // Sem Mercado Pago configurado ou instável: mostra o pedido mesmo assim.
      try {
        const data = await getMyOrder(String(numero));
        lastStatus.current = data.status;
        setOrder(data);
        setError(null);
      } catch (inner) {
        setError(inner);
      }
    }
  }, [numero]);

  useEffect(() => {
    if (!user || !numero) return;
    load();
  }, [user, numero, load]);

  // Atualiza a cada 20 s até o pedido terminar.
  const finished = order?.status === 'DELIVERED' || order?.status === 'CANCELED';
  useEffect(() => {
    if (!user || !order || finished) return;
    const every = paying && order.status === 'PENDING_PAYMENT' ? PAYING_REFRESH_MS : REFRESH_MS;
    const timer = setInterval(load, every);
    return () => clearInterval(timer);
  }, [user, order, finished, load, paying]);

  // Efeito de sucesso: ao finalizar a compra e, uma única vez, quando o pedido é entregue.
  useEffect(() => {
    if (!order) return;
    if (novo === '1' && !placedShown.current && order.status !== 'DELIVERED') {
      placedShown.current = true;
      setSuccess('placed');
      return;
    }
    if (order.status !== 'DELIVERED') return;
    const key = `urbanshop.delivered.${order.number}`;
    let alive = true;
    storage.get(key).then((seen) => {
      if (alive && !seen) {
        setSuccess('delivered');
        storage.set(key, '1');
      }
    });
    return () => {
      alive = false;
    };
  }, [order, novo]);

  const title = `Pedido ${numero ?? ''}`;

  if (authStatus === 'loading' || (user && !order && !error)) {
    return (
      <Screen title={title} noIndex>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.gold} />
        </View>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen title={title} noIndex>
        <Section tight>
          <Container>
            <EmptyState icon={LogIn} title="Entre para ver seu pedido" action={{ label: 'Entrar', href: '/entrar' }} />
          </Container>
        </Section>
      </Screen>
    );
  }

  if (!order) {
    return (
      <Screen title={title} noIndex>
        <Section tight>
          <Container>
            <EmptyState
              icon={CircleAlert}
              title="Não foi possível abrir o pedido"
              message={friendlyError(error)}
              action={{ label: 'Meus pedidos', href: '/pedidos' }}
            />
          </Container>
        </Section>
      </Screen>
    );
  }

  const a = order.address;
  return (
    <Screen title={title} noIndex>
      <Section tight>
        <Container>
          <Reveal variant="fade">
            <UText variant="eyebrow">Acompanhe seu pedido</UText>
          </Reveal>
          <Reveal delay={80}>
            <UText variant="h1" style={styles.title} selectable>
              {order.number}
            </UText>
            <UText variant="small">
              Feito em {formatDateTime(order.createdAt)} · {STATUS_LABEL[order.status]}
            </UText>
          </Reveal>

          <View style={[styles.layout, { flexDirection: isDesktop ? 'row' : 'column' }]}>
            <Reveal delay={140} style={[styles.side, isDesktop && { flex: 1 }]}>
              {order.status === 'PENDING_PAYMENT' ? (
                <PaymentPanel
                  orderNumber={order.number}
                  total={order.total}
                  onPaymentStarted={() => setPaying(true)}
                  onPaid={(paid) => {
                    lastStatus.current = paid.status;
                    setOrder(paid);
                    setSuccess('paid');
                  }}
                />
              ) : null}
              <View style={styles.panel}>
              <UText variant="h3" style={styles.panelTitle}>
                Situação
              </UText>
              <OrderTimeline order={order} />
              {order.tracking && (order.tracking.code || order.tracking.url) ? (
                <View style={styles.tracking}>
                  <Truck size={18} color={colors.gold} strokeWidth={1.6} />
                  <View style={styles.flex}>
                    <UText variant="title">{order.tracking.carrier || 'Rastreio'}</UText>
                    {order.tracking.code ? (
                      <UText variant="small" selectable>
                        Código: {order.tracking.code}
                      </UText>
                    ) : null}
                  </View>
                  {order.tracking.url ? (
                    <Pressable
                      onPress={() => Linking.openURL(order.tracking!.url!)}
                      accessibilityRole="link"
                      accessibilityLabel="Abrir rastreio"
                      hitSlop={8}
                    >
                      <ExternalLink size={18} color={colors.gold} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {!finished ? (
                <UText variant="caption" style={styles.auto}>
                  Esta página se atualiza sozinha.
                </UText>
              ) : null}
              </View>
            </Reveal>

            <Reveal delay={200} style={[styles.side, isDesktop && { flex: 1 }]}>
              <View style={styles.panel}>
                <UText variant="h3" style={styles.panelTitle}>
                  Itens
                </UText>
                {order.items.map((item) => (
                  <View key={`${item.productId}-${item.size}`} style={styles.item}>
                    <View style={styles.thumb}>
                      {item.image ? (
                        <Image source={{ uri: sized(item.image, 300) }} style={styles.thumbImage} contentFit="cover" />
                      ) : null}
                    </View>
                    <View style={styles.flex}>
                      <UText variant="title" numberOfLines={2}>
                        {item.name}
                      </UText>
                      <UText variant="small">
                        {item.size ? `Tamanho ${item.size} · ` : ''}
                        {item.color ? `${item.color} · ` : ''}
                        {item.quantity} × {formatPrice(item.unitPrice)}
                      </UText>
                    </View>
                    <UText variant="price">{formatPrice(item.total)}</UText>
                  </View>
                ))}
                <View style={styles.divider} />
                <Row label="Subtotal" value={formatPrice(order.subtotal)} />
                {order.discount ? (
                  <Row label={`Cupom ${order.couponCode ?? ''}`.trim()} value={`− ${formatPrice(order.discount)}`} />
                ) : null}
                <Row label="Frete" value={order.shipping === 0 ? 'Grátis' : formatPrice(order.shipping)} />
                {order.deliveryText && order.status !== 'DELIVERED' && order.status !== 'CANCELED' ? (
                  <UText variant="caption">Prazo de entrega: {order.deliveryText} após a confirmação do pagamento.</UText>
                ) : null}
                <Row label="Total" value={formatPrice(order.total)} strong />
              </View>

              <View style={styles.panel}>
                <UText variant="h3" style={styles.panelTitle}>
                  Entrega
                </UText>
                <UText variant="body">
                  {a.street}, {a.number}
                  {a.complement ? ` – ${a.complement}` : ''}
                </UText>
                <UText variant="body">
                  {a.neighborhood} · {a.city}/{a.state} · CEP {a.zipCode}
                </UText>
              </View>

              <Button label="Ver todos os pedidos" variant="outline" href="/pedidos" fullWidth />
            </Reveal>
          </View>
        </Container>
      </Section>

      <OrderSuccess
        visible={success !== null}
        variant={success ?? 'placed'}
        orderNumber={order.number}
        onClose={() => setSuccess(null)}
      />
    </Screen>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <UText variant={strong ? 'title' : 'body'}>{label}</UText>
      <UText variant={strong ? 'h3' : 'price'}>{value}</UText>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  loading: { paddingVertical: 160, alignItems: 'center' },
  title: { marginTop: spacing.sm, marginBottom: spacing.xxs },
  layout: { gap: spacing.lg, marginTop: spacing.xl, alignItems: 'flex-start' },
  side: { gap: spacing.lg, width: '100%' },
  panel: {
    width: '100%',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  panelTitle: { marginBottom: spacing.sm },
  tracking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  auto: { marginTop: spacing.sm },
  flex: { flex: 1, gap: 2 },
  item: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  thumb: { width: 56, height: 70, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  thumbImage: { width: '100%', height: '100%' },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
}));
