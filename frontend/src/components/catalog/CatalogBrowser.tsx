import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowUpDown, Check, SlidersHorizontal, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { CATEGORIES } from '../../config/navigation';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import type { ProductQuery, ProductSort } from '../../services/products';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import { ProductList } from '../product/ProductList';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';

const CLOTHES = ['PP', 'P', 'M', 'G', 'GG', 'XG'];
const SHOES = ['36', '37', '38', '39', '40', '41', '42', '43', '44'];

const PRICES = [
  { key: 'ate-100', label: 'Até R$ 100', min: undefined, max: 100 },
  { key: '100-200', label: 'R$ 100 a R$ 200', min: 100, max: 200 },
  { key: '200-300', label: 'R$ 200 a R$ 300', min: 200, max: 300 },
  { key: '300-mais', label: 'Acima de R$ 300', min: 300, max: undefined },
] as const;

const SORTS: { key: ProductSort; label: string }[] = [
  { key: 'relevance', label: 'Relevância' },
  { key: 'newest', label: 'Novidades' },
  { key: 'price-asc', label: 'Menor preço' },
  { key: 'price-desc', label: 'Maior preço' },
  { key: 'best-sellers', label: 'Mais vendidos' },
];

type Params = { categoria?: string; tamanho?: string; preco?: string; promo?: string; ordem?: string };

type Props = {
  /** Filtros fixos da página (ex.: categoria da página de categoria, gênero, coleção). */
  base: ProductQuery;
  /** Mostra o filtro de categoria (só na página "Produtos"). */
  allowCategory?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
};

/**
 * Catálogo com filtros (categoria, tamanho, preço, promoção), ordenação e "Carregar mais".
 * Computador: barra lateral de filtros + grade. Celular: botões "Filtros" e "Ordenar" abrem painéis.
 * Os filtros ficam na URL, então dá para compartilhar o link já filtrado.
 */
export function CatalogBrowser({ base, allowCategory = false, emptyTitle, emptyMessage }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const { isDesktop } = useBreakpoint();
  const params = useLocalSearchParams<Params>();
  const [sheet, setSheet] = useState<'filters' | 'sort' | null>(null);

  const one = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  const categoria = allowCategory ? one(params.categoria) : base.category;
  const tamanho = one(params.tamanho);
  const preco = PRICES.find((p) => p.key === one(params.preco));
  const promo = one(params.promo) === '1';
  const ordem = (SORTS.find((s) => s.key === one(params.ordem))?.key ?? 'relevance') as ProductSort;

  const set = (patch: Partial<Params>) => router.setParams(patch as Record<string, string>);
  const clear = () =>
    set({ ...(allowCategory ? { categoria: undefined } : {}), tamanho: undefined, preco: undefined, promo: undefined } as Params);

  const activeCount = [allowCategory && categoria, tamanho, preco, promo].filter(Boolean).length;

  const sizes = categoria === 'tenis' ? SHOES : categoria === 'bones' ? ['Único'] : categoria ? CLOTHES : [...CLOTHES, ...SHOES];

  const query: ProductQuery = {
    ...base,
    category: categoria,
    tamanho,
    minPrice: preco?.min,
    maxPrice: preco?.max,
    onSale: promo || undefined,
    sort: ordem,
    size: isDesktop ? 24 : 20,
  };

  const panel = (
    <View style={styles.panel}>
      {allowCategory ? (
        <Group title="Categoria">
          <Chip label="Todas" active={!categoria} onPress={() => set({ categoria: undefined, tamanho: undefined })} />
          {CATEGORIES.map((c) => (
            <Chip
              key={c.slug}
              label={c.label}
              active={categoria === c.slug}
              onPress={() => set({ categoria: categoria === c.slug ? undefined : c.slug, tamanho: undefined })}
            />
          ))}
        </Group>
      ) : null}
      <Group title="Tamanho">
        {sizes.map((s) => (
          <Chip key={s} label={s} compact active={tamanho === s} onPress={() => set({ tamanho: tamanho === s ? undefined : s })} />
        ))}
      </Group>
      <Group title="Preço">
        {PRICES.map((p) => (
          <Chip
            key={p.key}
            label={p.label}
            active={preco?.key === p.key}
            onPress={() => set({ preco: preco?.key === p.key ? undefined : p.key })}
          />
        ))}
      </Group>
      <Group title="Ofertas">
        <Chip label="Só promoções" active={promo} onPress={() => set({ promo: promo ? undefined : '1' })} />
      </Group>
      {activeCount > 0 ? (
        <Pressable onPress={clear} accessibilityRole="button" style={styles.clear}>
          <X size={14} color={colors.textMuted} />
          <UText variant="small">Limpar filtros</UText>
        </Pressable>
      ) : null}
    </View>
  );

  const list = (
    <ProductList
      key={JSON.stringify(query)}
      query={query}
      columns={{ mobile: 2, tablet: 3, desktop: 3 }}
      paginate
      showCount
      emptyTitle={activeCount > 0 ? 'Nenhum produto com esses filtros' : emptyTitle ?? 'Nenhum produto publicado ainda'}
      emptyMessage={
        activeCount > 0
          ? 'Tente outro tamanho ou faixa de preço, ou limpe os filtros.'
          : emptyMessage ?? 'Assim que novas peças forem publicadas, elas aparecem aqui.'
      }
    />
  );

  if (isDesktop) {
    return (
      <View style={styles.desktop}>
        <View style={styles.sidebar} accessibilityLabel="Filtros">
          <View style={styles.sidebarHead}>
            <SlidersHorizontal size={16} color={colors.text} />
            <UText variant="title">Filtros</UText>
          </View>
          {panel}
        </View>
        <View style={styles.main}>
          <View style={styles.sortRow} accessibilityRole="tablist">
            <UText variant="caption" style={styles.sortLabel}>
              Ordenar
            </UText>
            {SORTS.map((s) => (
              <Chip key={s.key} label={s.label} small active={ordem === s.key} onPress={() => set({ ordem: s.key === 'relevance' ? undefined : s.key })} />
            ))}
          </View>
          {list}
        </View>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.toolbar}>
        <Pressable onPress={() => setSheet('filters')} style={styles.toolButton} accessibilityRole="button">
          <SlidersHorizontal size={16} color={colors.text} />
          <UText variant="title">Filtros{activeCount ? ` (${activeCount})` : ''}</UText>
        </Pressable>
        <Pressable onPress={() => setSheet('sort')} style={styles.toolButton} accessibilityRole="button">
          <ArrowUpDown size={16} color={colors.text} />
          <UText variant="title" numberOfLines={1}>
            {SORTS.find((s) => s.key === ordem)?.label}
          </UText>
        </Pressable>
      </View>
      {list}

      <BottomSheet visible={sheet === 'filters'} onClose={() => setSheet(null)}>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
          <UText variant="h3" style={styles.sheetTitle}>
            Filtros
          </UText>
          {panel}
        </ScrollView>
        <View style={styles.sheetFooter}>
          <Button label="Ver produtos" variant="gold" size="lg" fullWidth onPress={() => setSheet(null)} />
        </View>
      </BottomSheet>

      <BottomSheet visible={sheet === 'sort'} onClose={() => setSheet(null)}>
        <View style={styles.sheetContent}>
          <UText variant="h3" style={styles.sheetTitle}>
            Ordenar por
          </UText>
          {SORTS.map((s) => (
            <Pressable
              key={s.key}
              onPress={() => {
                set({ ordem: s.key === 'relevance' ? undefined : s.key });
                setSheet(null);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: ordem === s.key }}
              style={styles.sortItem}
            >
              <UText variant="bodyLg" color={ordem === s.key ? colors.gold : colors.text}>
                {s.label}
              </UText>
              {ordem === s.key ? <Check size={18} color={colors.gold} /> : null}
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <UText variant="label">{title}</UText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
  compact = false,
  small = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  compact?: boolean;
  small?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ hovered }: { hovered?: boolean }) => [
        styles.chip,
        compact && styles.chipCompact,
        small && styles.chipSmall,
        hovered && !active && styles.chipHover,
        active && styles.chipActive,
      ]}
    >
      <UText style={[styles.chipText, small && styles.chipTextSmall, { color: active ? colors.black : colors.text }]}>{label}</UText>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  desktop: { flexDirection: 'row', gap: spacing.xl, alignItems: 'flex-start' },
  sidebar: {
    width: 260,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  sidebarHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  main: { flex: 1, minWidth: 0 },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.lg },
  sortLabel: { marginRight: spacing.xs, textTransform: 'uppercase', letterSpacing: 1 },
  panel: { gap: spacing.lg },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCompact: { minWidth: 44, paddingHorizontal: 10 },
  chipSmall: { height: 32, paddingHorizontal: 12 },
  chipHover: { borderColor: colors.text },
  chipActive: { backgroundColor: colors.white, borderColor: colors.white },
  chipText: { fontFamily: fonts.bodySemiBold, fontSize: 13, lineHeight: 16 },
  chipTextSmall: { fontSize: 12 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  toolbar: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  toolButton: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingHorizontal: spacing.sm,
  },
  sheetScroll: { maxHeight: 520 },
  sheetContent: { padding: spacing.lg, gap: spacing.sm },
  sheetTitle: { marginBottom: spacing.sm },
  sheetFooter: { padding: spacing.lg, paddingTop: 0 },
  sortItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
}));
