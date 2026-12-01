import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AccountArea } from '../components/account/AccountArea';
import { Container } from '../components/layout/Container';
import { Screen } from '../components/layout/Screen';
import { Section } from '../components/layout/Section';
import { LoyaltyCardVisual } from '../components/loyalty/LoyaltyCardVisual';
import { Button } from '../components/ui/Button';
import { UText } from '../components/ui/UText';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { Reveal } from '../motion/Reveal';
import { useAuth } from '../state/auth';
import { makeStyles, useColors } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';

/** Área do cliente: visitante vê o convite para entrar; cliente logado vê sua conta. */
export default function ProfilePage() {
  const styles = useStyles();
  const colors = useColors();
  const { status, user } = useAuth();
  const { isDesktop, pick, width } = useBreakpoint();
  const cardWidth = Math.min(pick(width - 40, 420, 440), 440);

  if (status === 'loading') {
    return (
      <Screen title="Minha conta" noIndex>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.gold} />
        </View>
      </Screen>
    );
  }

  // ---------- Visitante ----------
  if (!user) {
    return (
      <Screen title="Minha conta" noIndex>
        <Section tight>
          <Container>
            <View
              style={[styles.layout, { flexDirection: isDesktop ? 'row' : 'column', gap: pick(40, 48, 80) }]}
            >
              <View style={[styles.texts, isDesktop && { flex: 1 }]}>
                <Reveal variant="fade">
                  <UText variant="eyebrow">Minha conta</UText>
                </Reveal>
                <Reveal delay={80}>
                  <UText variant="h1" style={styles.title}>
                    Sua conta UrbanShop
                  </UText>
                </Reveal>
                <Reveal delay={160}>
                  <UText variant="bodyLg" style={styles.lead}>
                    Com a conta você acompanha pedidos, salva endereços e recebe automaticamente o cartão
                    fidelidade digital para acumular pontos em compras confirmadas.
                  </UText>
                </Reveal>
                <Reveal delay={240}>
                  <View style={[styles.actions, !isDesktop && styles.actionsColumn]}>
                    <Button label="Entrar" href="/entrar" size="lg" fullWidth={!isDesktop} />
                    <Button
                      label="Criar conta"
                      href="/cadastro"
                      variant="outline"
                      size="lg"
                      fullWidth={!isDesktop}
                    />
                  </View>
                </Reveal>
              </View>
              <View style={[styles.card, isDesktop && { flex: 1 }]}>
                <Reveal variant="zoom" delay={120}>
                  <LoyaltyCardVisual width={cardWidth} />
                </Reveal>
              </View>
            </View>
          </Container>
        </Section>
      </Screen>
    );
  }

  // ---------- Cliente logado ----------
  return (
    <Screen title="Minha conta" noIndex>
      <Section tight>
        <Container>
          <AccountArea />
        </Container>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  loading: { paddingVertical: 160, alignItems: 'center' },
  layout: { alignItems: 'center' },
  texts: { maxWidth: 560, width: '100%' },
  title: { marginTop: spacing.sm },
  lead: { marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  actionsColumn: { flexDirection: 'column' },
  card: { alignItems: 'center' },
  flex: { flex: 1 },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.goldSoft,
  },
  panel: {
    width: '100%',
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  infoRow: { gap: 2 },
  infoLabel: { textTransform: 'uppercase', letterSpacing: 1.2 },
  infoValue: { color: colors.text },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  shortcut: {
    flexGrow: 1,
    flexBasis: 140,
    padding: spacing.md,
    gap: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ink,
  },
  shortcutDisabled: { opacity: 0.6 },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
}));
