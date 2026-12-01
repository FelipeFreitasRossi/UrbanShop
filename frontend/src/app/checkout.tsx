import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleAlert, LogIn, MailWarning, MapPin, ShoppingBag, Tag, X } from 'lucide-react-native';
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Container } from '../components/layout/Container';
import { Screen } from '../components/layout/Screen';
import { Section } from '../components/layout/Section';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { UText } from '../components/ui/UText';
import { sized } from '../config/media';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { useRequest } from '../hooks/useRequest';
import { Reveal } from '../motion/Reveal';
import { ApiError, friendlyError } from '../services/api';
import { createOrder, quoteOrder } from '../services/orders';
import { useAuth } from '../state/auth';
import { useCart } from '../state/cart';
import { makeStyles, useColors } from '../theme/ThemeProvider';
import { fonts, radius, spacing } from '../theme/tokens';
import { formatPrice } from '../utils/format';

/**
 * Fechamento do pedido. Preço, frete e estoque vêm do servidor (quote) e são
 * conferidos de novo na hora de criar o pedido.
 */
export default function CheckoutPage() {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ cupom?: string }>();
  const { status, user } = useAuth();
  const { items, clear } = useCart();
  const { isDesktop } = useBreakpoint();

  const input = useMemo(
    () => items.map((i) => ({ productId: i.productId, size: i.size, color: i.color ?? null, quantity: i.quantity })),
    [items],
  );
  const key = JSON.stringify(input);
  const canQuote = !!user?.emailVerified && input.length > 0;

  const addresses = user?.addresses ?? [];
  const [picked, setAddressId] = useState<string | undefined>();
  const addressId = picked ?? (addresses.find((a) => a.isDefault) ?? addresses[0])?.id;

  // Cupom: vem digitado pelo cliente ou do resgate do Urban Club (?cupom=UC-...).
  const initialCoupon = typeof params.cupom === 'string' ? params.cupom.toUpperCase().slice(0, 30) : '';
  const [couponText, setCouponText] = useState(initialCoupon);
  const [coupon, setCoupon] = useState(initialCoupon);

  const quote = useRequest(
    () => (canQuote ? quoteOrder(input, { addressId, couponCode: coupon || undefined }) : Promise.resolve(null)),
    [key, canQuote, addressId, coupon],
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Mesmo id em novas tentativas: se a internet cair, o servidor não duplica o pedido.
  const requestId = useRef(`${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

  if (status === 'loading') {
    return (
      <Screen title="Finalizar compra" noIndex>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.gold} />
        </View>
      </Screen>
    );
  }

  const blocked = !user
    ? { icon: LogIn, title: 'Entre para finalizar', message: 'As compras são exclusivas para clientes cadastrados.', action: { label: 'Entrar', href: '/entrar' as const } }
    : !user.emailVerified
      ? { icon: MailWarning, title: 'Confirme seu e-mail', message: 'Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, volte para finalizar a compra.', action: { label: 'Voltar para a sacola', href: '/carrinho' as const } }
      : items.length === 0
        ? { icon: ShoppingBag, title: 'Sua sacola está vazia', message: 'Adicione produtos para finalizar uma compra.', action: { label: 'Ver produtos', href: '/produtos' as const } }
        : addresses.length === 0
          ? { icon: MapPin, title: 'Cadastre um endereço', message: 'Precisamos de um endereço de entrega para finalizar.', action: { label: 'Minha conta', href: '/perfil' as const } }
          : null;

  const q = quote.status === 'success' ? quote.data : null;

  async function submit() {
    if (!q || !q.canCheckout || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const order = await createOrder({
        items: input,
        addressId,
        couponCode: q.couponCode ?? undefined,
        requestId: requestId.current,
      });
      clear();
      router.replace(`/pedido/${order.number}?novo=1`);
    } catch (e) {
      setError(friendlyError(e));
      if (e instanceof ApiError && e.status === 409) quote.reload();
      setSubmitting(false);
    }
  }

  return (
    <Screen title="Finalizar compra" noIndex>
      <Section tight>
        <Container>
          <Reveal variant="fade">
            <UText variant="eyebrow">Checkout</UText>
          </Reveal>
          <Reveal delay={80}>
            <UText variant="h1" style={styles.title}>
              Finalizar compra
            </UText>
          </Reveal>

          {blocked ? (
            <EmptyState icon={blocked.icon} title={blocked.title} message={blocked.message} action={blocked.action} />
          ) : quote.status === 'loading' || (quote.status === 'success' && !q) ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.gold} />
              <UText variant="small">Conferindo preços e estoque…</UText>
            </View>
          ) : quote.status === 'error' ? (
            <EmptyState
              icon={CircleAlert}
              title="Não foi possível conferir sua sacola"
              message={friendlyError(quote.error)}
              action={{ label: 'Tentar de novo', onPress: quote.reload }}
            />
          ) : q ? (
            <View style={[styles.layout, { flexDirection: isDesktop ? 'row' : 'column' }]}>
              <View style={[styles.column, isDesktop && { flex: 1.5 }]}>
                <View style={styles.panel}>
                  <UText variant="h3">Entrega</UText>
                  {addresses.map((a) => {
                    const selected = a.id === addressId;
                    return (
                      <Pressable
                        key={a.id ?? a.zipCode}
                        onPress={() => setAddressId(a.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        style={[styles.option, selected && styles.optionSelected]}
                      >
                        <View style={[styles.radio, selected && styles.radioOn]} />
                        <View style={styles.flex}>
                          <UText variant="title">{a.label || 'Endereço'}</UText>
                          <UText variant="small">
                            {a.street}, {a.number}
                            {a.complement ? ` – ${a.complement}` : ''} · {a.neighborhood}
                          </UText>
                          <UText variant="small">
                            {a.city}/{a.state} · CEP {a.zipCode}
                          </UText>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.panel}>
                  <UText variant="h3">Itens</UText>
                  {q.items.map((item) => (
                    <View key={`${item.productId}-${item.size}-${item.color ?? ''}`} style={styles.item}>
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
                        {item.problem ? (
                          <UText variant="small" color={colors.danger}>
                            {item.problem}
                          </UText>
                        ) : null}
                      </View>
                      <UText variant="price">{formatPrice(item.total)}</UText>
                    </View>
                  ))}
                  {!q.canCheckout ? (
                    <Button label="Ajustar sacola" variant="outline" href="/carrinho" />
                  ) : null}
                </View>
              </View>

              <View style={[styles.panel, styles.summary, isDesktop && { flex: 1 }]}>
                <UText variant="h3">Resumo</UText>
                <Row label="Subtotal" value={formatPrice(q.subtotal)} />
                {q.discount > 0 ? <Row label={`Cupom ${q.couponCode}`} value={`− ${formatPrice(q.discount)}`} gold /> : null}
                <Row label="Frete" value={q.shipping === 0 ? 'Grátis' : formatPrice(q.shipping)} />
                {q.deliveryText ? (
                  <UText variant="caption">Entrega estimada: {q.deliveryText} após a confirmação do pagamento.</UText>
                ) : null}
                {q.shipping > 0 && q.freeShippingFrom > 0 ? (
                  <UText variant="caption">
                    Frete grátis a partir de {formatPrice(q.freeShippingFrom)}.
                  </UText>
                ) : null}

                <View style={styles.coupon}>
                  {q.couponCode ? (
                    <View style={styles.couponApplied}>
                      <Tag size={16} color={colors.gold} />
                      <View style={styles.flex}>
                        <UText variant="title">{q.couponCode}</UText>
                        <UText variant="caption">{q.couponLabel}</UText>
                      </View>
                      <Pressable
                        onPress={() => {
                          setCoupon('');
                          setCouponText('');
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Remover cupom"
                        hitSlop={8}
                      >
                        <X size={18} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.couponRow}>
                      <TextInput
                        value={couponText}
                        onChangeText={(t) => setCouponText(t.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30))}
                        onSubmitEditing={() => setCoupon(couponText.trim())}
                        placeholder="Cupom de desconto"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        accessibilityLabel="Cupom de desconto"
                        style={styles.couponInput}
                      />
                      <Button
                        label="Aplicar"
                        variant="outline"
                        disabled={!couponText.trim() || quote.status === 'loading'}
                        onPress={() => setCoupon(couponText.trim())}
                      />
                    </View>
                  )}
                  {q.couponError && coupon ? (
                    <UText variant="caption" color={colors.danger}>
                      {q.couponError}
                    </UText>
                  ) : null}
                </View>

                <View style={styles.divider} />
                <Row label="Total" value={formatPrice(q.total)} strong />

                <View style={styles.payment}>
                  <UText variant="label">Pagamento</UText>
                  <UText variant="small">
                    PIX (aprovação na hora) ou cartão em até 6x, pelo Mercado Pago. Você escolhe na próxima tela,
                    logo depois de confirmar o pedido.
                  </UText>
                </View>

                {error ? (
                  <UText variant="small" color={colors.danger} accessibilityRole="alert">
                    {error}
                  </UText>
                ) : null}
                <Button
                  label="Confirmar pedido"
                  variant="gold"
                  size="lg"
                  fullWidth
                  loading={submitting}
                  disabled={!q.canCheckout || submitting}
                  onPress={submit}
                />
              </View>
            </View>
          ) : null}
        </Container>
      </Section>
    </Screen>
  );
}

function Row({ label, value, strong = false, gold = false }: { label: string; value: string; strong?: boolean; gold?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.row}>
      <UText variant={strong ? 'title' : 'body'}>{label}</UText>
      <UText variant={strong ? 'h3' : 'price'} color={gold ? colors.gold : undefined}>
        {value}
      </UText>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  loading: { paddingVertical: 120, alignItems: 'center', gap: spacing.sm },
  title: { marginTop: spacing.sm, marginBottom: spacing.xl },
  layout: { gap: spacing.lg, alignItems: 'flex-start' },
  column: { gap: spacing.lg, width: '100%' },
  panel: {
    width: '100%',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  summary: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  optionSelected: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.lineStrong, marginTop: 2 },
  radioOn: { borderColor: colors.gold, borderWidth: 6 },
  flex: { flex: 1, gap: 2 },
  item: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  thumb: { width: 64, height: 80, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  thumbImage: { width: '100%', height: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  coupon: { gap: spacing.xs, marginTop: spacing.xs },
  couponRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  couponInput: {
    flex: 1,
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    color: colors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    letterSpacing: 1,
  },
  couponApplied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.goldSoft,
  },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.xs },
  payment: {
    gap: spacing.xxs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
    marginVertical: spacing.sm,
  },
}));
