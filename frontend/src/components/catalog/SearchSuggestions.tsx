import { Image } from 'expo-image';
import { Link } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { sized } from '../../config/media';
import { suggestProducts, type ProductSuggestion } from '../../services/products';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { UText } from '../ui/UText';

/** Produtos sugeridos enquanto o cliente digita (antes de apertar Enter). */
export function SearchSuggestions({ text, onPick }: { text: string; onPick?: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [items, setItems] = useState<ProductSuggestion[]>([]);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) {
      setItems([]);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      suggestProducts(q)
        .then((r) => alive && setItems(r))
        .catch(() => alive && setItems([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [text]);

  if (items.length === 0) return null;

  return (
    <View style={styles.box} accessibilityRole="list" accessibilityLabel="Sugestões de produtos">
      {items.map((p) => {
        const price = p.promotionalPrice ?? p.price;
        return (
          <Link key={p.slug} href={`/produto/${p.slug}`} asChild onPress={onPick}>
            <Pressable
              accessibilityRole="link"
              style={({ hovered, focused }: { hovered?: boolean; focused?: boolean }) => [
                styles.item,
                (hovered || focused) && styles.itemHover,
              ]}
            >
              <View style={styles.thumb}>
                {p.image ? <Image source={{ uri: sized(p.image, 160) }} style={styles.img} contentFit="cover" /> : null}
              </View>
              <UText variant="body" numberOfLines={1} style={{ flex: 1 }}>
                {p.name}
              </UText>
              <UText variant="price" color={p.promotionalPrice ? colors.gold : colors.text}>
                {formatPrice(price)}
              </UText>
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: {
    marginTop: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, paddingRight: spacing.md },
  itemHover: { backgroundColor: colors.surfaceRaised },
  thumb: { width: 44, height: 54, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  img: { width: '100%', height: '100%' },
}));
