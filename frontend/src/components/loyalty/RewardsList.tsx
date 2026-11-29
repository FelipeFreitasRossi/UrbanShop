import { Gift, Percent, Sparkles, Truck } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';
import { useRequest } from '../../hooks/useRequest';
import { Reveal } from '../../motion/Reveal';
import { listRewards, type Reward } from '../../services/loyalty';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { UText } from '../ui/UText';
import { TIER_LABEL } from './LoyaltyCardVisual';

const ICONS = {
  DESCONTO_PERCENTUAL: Percent,
  DESCONTO_FIXO: Percent,
  FRETE_GRATIS: Truck,
  PRODUTO_BRINDE: Gift,
  EXPERIENCIA: Sparkles,
} as const;

function detail(r: Reward) {
  if (r.type === 'DESCONTO_PERCENTUAL' && r.value) return `${r.value}% de desconto`;
  if (r.type === 'DESCONTO_FIXO' && r.value) return `${formatPrice(r.value / 100)} de desconto`;
  return null;
}

/** Recompensas do Urban Club (vêm do painel do lojista). Não mostra nada se não houver. */
export function RewardsList() {
  const styles = useStyles();
  const colors = useColors();
  const request = useRequest(listRewards, []);

  if (request.status !== 'success' || request.data.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <UText variant="eyebrow">Urban Club</UText>
      <UText variant="h3" style={styles.heading}>
        Troque seus pontos
      </UText>
      <View style={styles.grid}>
        {request.data.map((reward, i) => {
          const Icon = ICONS[reward.type] ?? Gift;
          const extra = detail(reward);
          return (
            <Reveal key={reward.id} delay={i * 60} style={styles.item}>
              <View style={styles.card}>
                <View style={styles.row}>
                  <Icon size={18} color={colors.gold} strokeWidth={1.6} />
                  <UText variant="caption">A partir de {TIER_LABEL[reward.minTier] ?? 'Urban Basic'}</UText>
                </View>
                <UText variant="title" color={colors.text}>
                  {reward.title}
                </UText>
                <UText variant="small">{reward.description}</UText>
                {extra ? <UText variant="small" color={colors.gold}>{extra}</UText> : null}
                <UText variant="price" color={colors.gold} style={styles.points}>
                  {reward.pointsCost.toLocaleString('pt-BR')} pontos
                </UText>
              </View>
            </Reveal>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { marginTop: spacing.xxl },
  heading: { marginTop: spacing.xs, marginBottom: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  item: { flexGrow: 1, flexBasis: 260 },
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    height: '100%',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  points: { marginTop: spacing.sm },
}));
