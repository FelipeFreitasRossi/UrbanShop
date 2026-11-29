import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ChevronRight, CircleAlert, LogIn, Package } from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Container } from '../components/layout/Container';
import { Screen } from '../components/layout/Screen';
import { Section } from '../components/layout/Section';
import { EmptyState } from '../components/ui/EmptyState';
import { UText } from '../components/ui/UText';
import { sized } from '../config/media';
import { useRequest } from '../hooks/useRequest';
import { Reveal } from '../motion/Reveal';
import { friendlyError } from '../services/api';
import { STATUS_LABEL, formatDateTime, listMyOrders, type OrderStatus } from '../services/orders';
import { useAuth } from '../state/auth';
import { makeStyles, useColors } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';
import { formatPrice } from '../utils/format';

/** Lista de pedidos do cliente. */
export default function OrdersPage() {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const { status, user } = useAuth();
  const orders = useRequest(() => (user ? listMyOrders() : Promise.resolve([])), [user?.id]);

  const tone = (s: OrderStatus) =>
    s === 'DELIVERED' ? colors.success : s === 'CANCELED' ? colors.danger : colors.gold;

  return (
    <Screen title="Meus pedidos" noIndex>
      <Section tight>
        <Container>
          <Reveal variant="fade">
            <UText variant="eyebrow">Minha conta</UText>
          </Reveal>
          <Reveal delay={80}>
            <UText variant="h1" style={styles.title}>
              Meus pedidos
            </UText>
          </Reveal>

          {status === 'loading' || (user && orders.status === 'loading') ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.gold} />
            </View>
          ) : !user ? (
            <EmptyState icon={LogIn} title="Entre para ver seus pedidos" action={{ label: 'Entrar', href: '/entrar' }} />
          ) : orders.status === 'error' ? (
            <EmptyState
              icon={CircleAlert}
              title="Não foi possível carregar"
              message={friendlyError(orders.error)}
              action={{ label: 'Tentar de novo', onPress: orders.reload }}
            />
          ) : orders.data && orders.data.length > 0 ? (
            <View style={styles.list}>
              {orders.data.map((o, i) => (
                <Reveal key={o.number} delay={Math.min(i, 6) * 50}>
                  <Pressable
                    onPress={() => router.push(`/pedido/${o.number}`)}
                    accessibilityRole="link"
                    accessibilityLabel={`Pedido ${o.number}, ${STATUS_LABEL[o.status]}`}
                    style={({ hovered }: { hovered?: boolean }) => [styles.card, hovered && styles.cardHover]}
                  >
                    <View style={styles.thumb}>
                      {o.coverImage ? (
                        <Image source={{ uri: sized(o.coverImage, 300) }} style={styles.thumbImage} contentFit="cover" />
                      ) : null}
                    </View>
                    <View style={styles.flex}>
                      <UText variant="title">{o.number}</UText>
                      <UText variant="small">
                        {formatDateTime(o.createdAt)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'itens'}
                      </UText>
                      <UText variant="label" color={tone(o.status)} style={styles.status}>
                        {STATUS_LABEL[o.status]}
                      </UText>
                    </View>
                    <UText variant="price">{formatPrice(o.total)}</UText>
                    <ChevronRight size={18} color={colors.textDim} />
                  </Pressable>
                </Reveal>
              ))}
            </View>
          ) : (
            <EmptyState
              icon={Package}
              title="Você ainda não fez pedidos"
              message="Quando você finalizar uma compra, acompanha cada etapa da entrega por aqui."
              action={{ label: 'Ver produtos', href: '/produtos' }}
            />
          )}
        </Container>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  loading: { paddingVertical: 140, alignItems: 'center' },
  title: { marginTop: spacing.sm, marginBottom: spacing.xl },
  list: { gap: spacing.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  cardHover: { borderColor: colors.goldLine },
  thumb: { width: 56, height: 70, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  thumbImage: { width: '100%', height: '100%' },
  flex: { flex: 1, gap: 2 },
  status: { marginTop: spacing.xxs, fontSize: 11 },
}));
