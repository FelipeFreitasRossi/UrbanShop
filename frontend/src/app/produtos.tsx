import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { CatalogBrowser } from '../components/catalog/CatalogBrowser';
import { Container } from '../components/layout/Container';
import { Screen } from '../components/layout/Screen';
import { Section } from '../components/layout/Section';
import { UText } from '../components/ui/UText';
import { getCategory } from '../config/navigation';
import { Reveal } from '../motion/Reveal';
import { spacing } from '../theme/tokens';
import { makeStyles } from '../theme/ThemeProvider';


/**
 * Todos os produtos com filtros (categoria, tamanho, preço, promoção) e ordenação.
 * Os filtros ficam na URL (?categoria=tenis&tamanho=42) para poder ser compartilhados.
 * Tocar em um produto abre o popup com os detalhes.
 */
export default function ProductsPage() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ categoria?: string }>();
  const selected = getCategory(typeof params.categoria === 'string' ? params.categoria : undefined);

  return (
    <Screen
      title={selected ? `Produtos · ${selected.title}` : 'Produtos'}
      description="Todos os produtos UrbanShop: camisetas oversized, moletons, shorts, tênis, bonés, corta-ventos e calças."
    >
      <Section tight>
        <Container>
          <Reveal variant="fade">
            <UText variant="eyebrow">Catálogo</UText>
          </Reveal>
          <Reveal delay={80}>
            <UText variant="h1" style={styles.title}>
              {selected ? selected.title : 'Produtos'}
            </UText>
          </Reveal>
        </Container>

        <Container>
          <View style={styles.spacer} />
          <CatalogBrowser base={{}} allowCategory />
        </Container>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  title: { marginTop: spacing.sm },
  spacer: { height: spacing.xl },
}));
