import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Check, Copy, Gift, Percent, Sparkles, Truck } from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useRequest } from '../../hooks/useRequest';
import { friendlyError } from '../../services/api';
import { getMyLoyalty, listRewards, redeemReward, type LoyaltyMe, type Redemption, type Reward } from '../../services/loyalty';
import { useAuth } from '../../state/auth';
import { useCart } from '../../state/cart';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { LoyaltyCardVisual, TIER_LABEL } from '../loyalty/LoyaltyCardVisual';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';
import { Notice, Panel } from './Panel';

const ICONS = {
  DESCONTO_PERCENTUAL: Percent,
  DESCONTO_FIXO: Percent,
  FRETE_GRATIS: Truck,
  PRODUTO_BRINDE: Gift,
  EXPERIENCIA: Sparkles,
} as const;

const TIER_ORDER = ['URBAN_BASIC', 'URBAN_SILVER', 'URBAN_GOLD', 'URBAN_BLACK'] as const;

function detail(r: Reward) {
  if (r.type === 'DESCONTO_PERCENTUAL' && r.value) return `${r.value}% de desconto`;
  if (r.type === 'DESCONTO_FIXO' && r.value) return `${formatPrice(r.value / 100)} de desconto`;
  if (r.type === 'FRETE_GRATIS') return 'Frete grátis em uma compra';
  return null;
}

function shortDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
}

/** Urban Club com dados reais: saldo, nível, progresso, resgate de recompensas e extrato. */
export function LoyaltySection() {
  const styles = useStyles();
  const colors = useColors();
  const { user } = useAuth();
  const { pick, width } = useBreakpoint();
  const me = useRequest(() => getMyLoyalty(), [user?.id]);
  const rewards = useRequest(() => listRewards(), []);

  if (!user) return null;
  if (me.status === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }
  if (me.status === 'error') {
    return (
      <Panel title="Urban Club">
        <Notice kind="error" text={friendlyError(me.error)} />
        <View style={{ alignItems: 'flex-start' }}>
          <Button label="Tentar de novo" variant="outline" onPress={me.reload} />
        </View>
      </Panel>
    );
  }

  const data = me.data;
  const cardWidth = Math.min(pick(width - 72, 400, 400), 420);
  const progress = data.nextTier && data.nextTierAt > 0 ? Math.min(1, data.lifetimePoints / data.nextTierAt) : 1;

  return (
    <View style={styles.wrap}>
      <Panel>
        <View style={[styles.hero, { flexDirection: pick('column', 'row', 'row') }]}>
          <LoyaltyCardVisual
            width={cardWidth}
            tier={data.tier}
            holderName={user.name}
            cardNumber={data.cardNumber}
            points={data.pointsBalance}
          />
          <View style={styles.heroText}>
            <UText variant="eyebrow">Seu nível</UText>
            <UText variant="h2">{TIER_LABEL[data.tier]}</UText>
            <UText variant="small">
              Cada R$ 1,00 em produtos vale {data.multiplier.toLocaleString('pt-BR')}{' '}
              {data.multiplier === 1 ? 'ponto' : 'pontos'}. Os pontos entram quando o pedido é entregue.
            </UText>
            <View style={styles.stats}>
              <Stat label="Saldo" value={data.pointsBalance.toLocaleString('pt-BR')} />
              <Stat label="Acumulados" value={data.lifetimePoints.toLocaleString('pt-BR')} />
            </View>
            {data.nextTier ? (
              <View style={styles.progressWrap}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(3, progress * 100)}%` }]} />
                </View>
                <UText variant="caption">
                  Faltam {data.pointsToNextTier.toLocaleString('pt-BR')} pontos para {TIER_LABEL[data.nextTier]}
                </UText>
              </View>
            ) : (
              <UText variant="caption" color={colors.gold}>
                Você está no nível máximo do Urban Club.
              </UText>
            )}
          </View>
        </View>
      </Panel>

      <RewardsGrid me={data} rewards={rewards.status === 'success' ? rewards.data : []} onRedeemed={me.reload} />

      {data.redemptions.length > 0 ? <MyRedemptions items={data.redemptions} /> : null}

      <Panel title="Extrato de pontos">
        {data.history.length === 0 ? (
          <UText variant="small">Seus pontos aparecem aqui depois da primeira compra entregue.</UText>
        ) : (
          data.history.map((m, i) => (
            <View key={`${m.at}-${i}`} style={styles.movement}>
              <View style={{ flex: 1 }}>
                <UText variant="body">{m.description}</UText>
                <UText variant="caption">{shortDate(m.at)}</UText>
              </View>
              <UText variant="price" color={m.points >= 0 ? colors.success : colors.text}>
                {m.points >= 0 ? '+' : ''}
                {m.points.toLocaleString('pt-BR')}
              </UText>
            </View>
          ))
        )}
      </Panel>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <UText variant="caption">{label}</UText>
      <UText variant="h3">{value}</UText>
    </View>
  );
}

function RewardsGrid({ me, rewards, onRedeemed }: { me: LoyaltyMe; rewards: Reward[]; onRedeemed: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string; code?: string | null } | null>(null);

  if (rewards.length === 0) return null;

  const redeem = async (r: Reward) => {
    setBusy(r.id);
    setResult(null);
    try {
      const out = await redeemReward(r.id);
      setResult({ kind: 'ok', text: out.message, code: out.redemption.couponCode });
      setConfirm(null);
      onRedeemed();
    } catch (e) {
      setResult({ kind: 'error', text: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel title="Troque seus pontos" description="Descontos e frete grátis viram um cupom só seu, válido por 90 dias.">
      {result ? <Notice kind={result.kind} text={result.text} /> : null}
      {result?.code ? <CouponCode code={result.code} /> : null}
      <View style={styles.grid}>
        {rewards.map((r) => {
          const Icon = ICONS[r.type] ?? Gift;
          const tierOk = TIER_ORDER.indexOf(me.tier) >= TIER_ORDER.indexOf(r.minTier);
          const enough = me.pointsBalance >= r.pointsCost;
          const extra = detail(r);
          return (
            <View key={r.id} style={styles.reward}>
              <View style={styles.row}>
                <Icon size={18} color={colors.gold} strokeWidth={1.6} />
                <UText variant="caption">A partir de {TIER_LABEL[r.minTier] ?? 'Urban Basic'}</UText>
              </View>
              <UText variant="title">{r.title}</UText>
              <UText variant="small">{r.description}</UText>
              {extra ? (
                <UText variant="small" color={colors.gold}>
                  {extra}
                </UText>
              ) : null}
              <View style={styles.rewardFoot}>
                <UText variant="price" color={colors.gold}>
                  {r.pointsCost.toLocaleString('pt-BR')} pts
                </UText>
                {!tierOk ? (
                  <UText variant="caption">Nível {TIER_LABEL[r.minTier]}</UText>
                ) : !enough ? (
                  <UText variant="caption">Faltam {(r.pointsCost - me.pointsBalance).toLocaleString('pt-BR')} pts</UText>
                ) : confirm === r.id ? (
                  <View style={styles.row}>
                    <Button label="Confirmar" variant="gold" loading={busy === r.id} onPress={() => redeem(r)} />
                    <Button label="Voltar" variant="ghost" onPress={() => setConfirm(null)} disabled={busy === r.id} />
                  </View>
                ) : (
                  <Button label="Resgatar" variant="outline" onPress={() => setConfirm(r.id)} />
                )}
              </View>
            </View>
          );
        })}
      </View>
    </Panel>
  );
}

const COUPON_STATUS: Record<string, string> = {
  AVAILABLE: 'Disponível',
  USED: 'Usado',
  EXPIRED: 'Expirado',
  CANCELED: 'Cancelado',
};
const REDEMPTION_STATUS: Record<string, string> = {
  PENDING: 'A loja vai entrar em contato',
  DONE: 'Entregue',
  CANCELED: 'Cancelado (pontos devolvidos)',
};

function MyRedemptions({ items }: { items: Redemption[] }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Panel title="Meus resgates">
      {items.map((r) => (
        <View key={r.id} style={styles.movement}>
          <View style={{ flex: 1, gap: 2 }}>
            <UText variant="body">{r.rewardTitle}</UText>
            <UText variant="caption">
              {shortDate(r.at)} · {r.points.toLocaleString('pt-BR')} pontos
              {r.couponCode && r.validUntil && r.couponStatus === 'AVAILABLE' ? ` · vale até ${shortDate(r.validUntil)}` : ''}
            </UText>
          </View>
          {r.couponCode ? (
            r.couponStatus === 'AVAILABLE' ? (
              <CouponCode code={r.couponCode} compact />
            ) : (
              <UText variant="caption">{COUPON_STATUS[r.couponStatus ?? ''] ?? ''}</UText>
            )
          ) : (
            <UText variant="caption" color={r.status === 'PENDING' ? colors.gold : colors.textDim}>
              {REDEMPTION_STATUS[r.status] ?? r.status}
            </UText>
          )}
        </View>
      ))}
    </Panel>
  );
}

/** Código do cupom com "copiar" e atalho para usar no checkout. */
function CouponCode({ code, compact }: { code: string; compact?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const { items } = useCart();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <View style={[styles.coupon, compact && styles.couponCompact]}>
      <UText style={styles.couponCode} selectable>
        {code}
      </UText>
      <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={`Copiar cupom ${code}`} hitSlop={8}>
        {copied ? <Check size={16} color={colors.success} /> : <Copy size={16} color={colors.text} />}
      </Pressable>
      {!compact && items.length > 0 ? (
        <Button label="Usar no checkout" variant="gold" onPress={() => router.push(`/checkout?cupom=${encodeURIComponent(code)}`)} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: spacing.lg, width: '100%' },
  loading: { paddingVertical: 100, alignItems: 'center' },
  hero: { gap: spacing.xl, alignItems: 'center' },
  heroText: { flex: 1, gap: spacing.xs, minWidth: 240, width: '100%' },
  stats: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  stat: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ink,
    gap: 2,
  },
  progressWrap: { gap: 6, marginTop: spacing.sm },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: colors.gold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  reward: {
    flexGrow: 1,
    flexBasis: 240,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ink,
  },
  rewardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 'auto',
    paddingTop: spacing.sm,
    flexWrap: 'wrap',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  movement: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  coupon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flexWrap: 'wrap',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  couponCompact: { padding: spacing.xs, paddingHorizontal: spacing.sm, gap: spacing.sm },
  couponCode: { fontFamily: 'monospace', fontSize: 15, letterSpacing: 1.5, color: colors.text },
}));
