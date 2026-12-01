import { LogIn } from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Container } from '../components/layout/Container';
import { Screen } from '../components/layout/Screen';
import { Section } from '../components/layout/Section';
import { OrdersList } from '../components/orders/OrdersList';
import { EmptyState } from '../components/ui/EmptyState';
import { UText } from '../components/ui/UText';
import { Reveal } from '../motion/Reveal';
import { useAuth } from '../state/auth';
import { makeStyles, useColors } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';

/** Lista de pedidos do cliente. */
export default function OrdersPage() {
  const styles = useStyles();
  const colors = useColors();
  const { status, user } = useAuth();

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
          {status === 'loading' ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.gold} />
            </View>
          ) : !user ? (
            <EmptyState icon={LogIn} title="Entre para ver seus pedidos" action={{ label: 'Entrar', href: '/entrar' }} />
          ) : (
            <OrdersList userId={user.id} />
          )}
        </Container>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  loading: { paddingVertical: 140, alignItems: 'center' },
  title: { marginTop: spacing.sm, marginBottom: spacing.xl },
}));
