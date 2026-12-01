import { useLocalSearchParams } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';
import { Container } from '../../components/layout/Container';
import { NotFoundView } from '../../components/layout/NotFoundView';
import { Screen } from '../../components/layout/Screen';
import { Section } from '../../components/layout/Section';
import { UText } from '../../components/ui/UText';
import { legal, legalPage } from '../../config/legal';
import { INSTITUTIONAL } from '../../config/navigation';
import { Reveal } from '../../motion/Reveal';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';

export async function generateStaticParams(): Promise<Record<string, string>[]> {
  return INSTITUTIONAL.map((p) => ({ slug: p.slug }));
}

/**
 * Páginas institucionais. Os textos são montados a partir de config/legal.ts e
 * config/site.ts: dados da empresa que ainda não foram preenchidos não aparecem.
 */
export default function InstitutionalPage() {
  const styles = useStyles();
  const colors = useColors();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const meta = INSTITUTIONAL.find((p) => p.slug === slug);
  const page = meta ? legalPage(meta.slug) : null;
  if (!meta || !page) return <NotFoundView />;

  const updated = new Date(`${legal.updatedAt}T12:00:00`).toLocaleDateString('pt-BR');

  return (
    <Screen title={meta.label}>
      <Section tight>
        <Container>
          <View style={styles.article}>
            <Reveal variant="fade">
              <UText variant="eyebrow">Institucional</UText>
            </Reveal>
            <Reveal delay={80}>
              <UText variant="h1" style={styles.title}>
                {meta.label}
              </UText>
            </Reveal>

            {__DEV__ && page.missing.length > 0 ? (
              <View style={styles.dev}>
                <TriangleAlert size={16} color={colors.gold} />
                <View style={{ flex: 1, gap: 2 }}>
                  <UText variant="label" color={colors.gold}>
                    Só você vê este aviso (modo desenvolvimento). Falta preencher:
                  </UText>
                  {page.missing.map((m) => (
                    <UText key={m} variant="caption">
                      • {m}
                    </UText>
                  ))}
                </View>
              </View>
            ) : null}

            {page.intro ? (
              <UText variant="bodyLg" style={styles.intro}>
                {page.intro}
              </UText>
            ) : null}

            {page.sections.map((s) => (
              <View key={s.title} style={styles.section}>
                <UText variant="h3">{s.title}</UText>
                {s.paragraphs.map((p) => (
                  <UText key={p} variant="body" style={styles.paragraph}>
                    {p}
                  </UText>
                ))}
              </View>
            ))}

            <UText variant="caption" style={styles.updated}>
              Última atualização: {updated}
            </UText>
          </View>
        </Container>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  article: { maxWidth: 760, width: '100%' },
  title: { marginTop: spacing.sm, marginBottom: spacing.lg },
  intro: { marginBottom: spacing.lg },
  section: { gap: spacing.sm, marginTop: spacing.lg },
  paragraph: { color: colors.textMuted },
  updated: { marginTop: spacing.xxl },
  dev: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.goldLine,
  },
}));
