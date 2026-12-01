import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { sized } from '../../config/media';
import { CATEGORIES } from '../../config/navigation';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import { UText } from '../ui/UText';

type Props = {
  /** '/masculino' ou '/feminino' */
  base: string;
  label: string;
  top: number;
  onHoverIn: () => void;
  onHoverOut: () => void;
  onNavigate: () => void;
};

const FEATURED = ['camisetas', 'moletons', 'tenis'] as const;

/** Menu ampliado do computador: categorias da coleção + atalhos com foto. */
export function MegaMenu({ base, label, top, onHoverIn, onHoverOut, onNavigate }: Props) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={[styles.wrap, { top }]}>
      <Pressable accessible={false} onHoverIn={onHoverIn} onHoverOut={onHoverOut} style={styles.panel}>
        <View style={styles.column}>
          <UText variant="eyebrow">{label}</UText>
          {CATEGORIES.map((c) => (
            <Link key={c.slug} href={`${base}?categoria=${c.slug}`} asChild onPress={onNavigate}>
              <Pressable
                accessibilityRole="link"
                style={({ hovered, focused }: { hovered?: boolean; focused?: boolean }) => [
                  styles.link,
                  (hovered || focused) && styles.linkHover,
                ]}
              >
                {({ hovered }: { hovered?: boolean }) => (
                  <UText style={[styles.linkText, hovered && { color: colors.text }]}>{c.title}</UText>
                )}
              </Pressable>
            </Link>
          ))}
          <Link href={base} asChild onPress={onNavigate}>
            <Pressable accessibilityRole="link" style={styles.all}>
              <UText variant="label" color={colors.gold}>
                Ver tudo de {label}
              </UText>
              <ArrowRight size={14} color={colors.gold} />
            </Pressable>
          </Link>
        </View>
        <View style={styles.tiles}>
          {FEATURED.map((slug) => {
            const c = CATEGORIES.find((x) => x.slug === slug)!;
            return (
              <Link key={slug} href={`${base}?categoria=${slug}`} asChild onPress={onNavigate}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`${label}: ${c.title}`}
                  style={({ hovered }: { hovered?: boolean }) => [styles.tile, hovered && styles.tileHover]}
                >
                  <Image source={{ uri: sized(c.image, 600) }} style={styles.tileImage} contentFit="cover" transition={200} />
                  <View style={styles.tileShade} />
                  <UText style={styles.tileText}>{c.title}</UText>
                </Pressable>
              </Link>
            );
          })}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 28, zIndex: 60 },
  panel: {
    width: '100%',
    maxWidth: 1180,
    flexDirection: 'row',
    gap: spacing.xl,
    padding: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 20 },
  },
  column: { width: 240, gap: 2 },
  link: { paddingVertical: 7, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.sm, borderRadius: radius.md },
  linkHover: { backgroundColor: colors.surfaceRaised },
  linkText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.textMuted },
  all: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  tiles: { flex: 1, flexDirection: 'row', gap: spacing.md },
  tile: { flex: 1, height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  tileHover: { transform: [{ translateY: -3 }] },
  tileImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%', backgroundColor: 'rgba(0,0,0,0.45)' },
  tileText: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    fontFamily: fonts.heading,
    fontSize: 18,
    color: '#fff',
  },
}));
