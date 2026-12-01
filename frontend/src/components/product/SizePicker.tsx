import React from 'react';
import { Pressable, View } from 'react-native';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import { UText } from '../ui/UText';

type Props = {
  sizes: string[];
  /** Estoque de cada tamanho. Sem ele, todos aparecem disponíveis. */
  stockBySize?: Record<string, number> | null;
  value: string | null;
  onChange: (size: string) => void;
  label?: boolean;
  /** Abre o guia de medidas. */
  onGuide?: () => void;
};

/** Quantas unidades existem no tamanho (ou no produto todo, quando não há estoque por tamanho). */
export function stockFor(product: { stock?: number; stockBySize?: Record<string, number> | null }, size: string | null) {
  if (size && product.stockBySize && size in product.stockBySize) return product.stockBySize[size] ?? 0;
  return product.stock ?? 0;
}

/** Escolha de tamanho: tamanhos esgotados aparecem riscados e não podem ser escolhidos. */
export function SizePicker({ sizes, stockBySize, value, onChange, label = true, onGuide }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const left = value && stockBySize ? stockBySize[value] : undefined;

  return (
    <View style={styles.wrap}>
      {label ? (
        <View style={styles.head}>
          <UText variant="label">Tamanho{value ? ` · ${value}` : ''}</UText>
          {onGuide ? (
            <Pressable onPress={onGuide} accessibilityRole="button" hitSlop={8}>
              <UText variant="caption" color={colors.gold} style={styles.guide}>
                Guia de medidas
              </UText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.chips} accessibilityRole="radiogroup">
        {sizes.map((s) => {
          const qty = stockBySize ? stockBySize[s] ?? 0 : 1;
          const out = qty <= 0;
          const active = s === value;
          return (
            <Pressable
              key={s}
              disabled={out}
              onPress={() => onChange(s)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled: out }}
              accessibilityLabel={out ? `${s}, esgotado` : s}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.chip,
                hovered && !out && !active && styles.chipHover,
                active && styles.chipActive,
                out && styles.chipOut,
              ]}
            >
              <UText style={[styles.text, active && { color: colors.black }, out && styles.textOut]}>{s}</UText>
              {out ? <View style={styles.strike} pointerEvents="none" /> : null}
            </Pressable>
          );
        })}
      </View>
      {left !== undefined && left > 0 && left <= 3 ? (
        <UText variant="caption" color={colors.gold}>
          {left === 1 ? 'Última unidade neste tamanho!' : `Últimas ${left} unidades neste tamanho`}
        </UText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  guide: { textDecorationLine: 'underline' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    minWidth: 48,
    height: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  chipHover: { borderColor: colors.text },
  chipActive: { backgroundColor: colors.white, borderColor: colors.white },
  chipOut: { opacity: 0.38 },
  text: { fontFamily: fonts.bodySemiBold, fontSize: 13, lineHeight: 16, color: colors.text },
  textOut: { color: colors.textMuted },
  strike: {
    position: 'absolute',
    width: '140%',
    height: 1,
    backgroundColor: colors.textMuted,
    transform: [{ rotate: '-28deg' }],
  },
}));
