import { Image } from 'expo-image';
import { Link, useLocalSearchParams } from 'expo-router';
import {
  Heart,
  Minus,
  PackageSearch,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Container } from '../../components/layout/Container';
import { useHeaderHeight } from '../../components/layout/Header';
import { Screen } from '../../components/layout/Screen';
import { Section } from '../../components/layout/Section';
import { ProductCard } from '../../components/product/ProductCard';
import { ShippingEstimate } from '../../components/product/ShippingEstimate';
import { Reviews } from '../../components/product/Reviews';
import { Stars } from '../../components/product/Stars';
import { SizePicker, stockFor } from '../../components/product/SizePicker';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { UText } from '../../components/ui/UText';
import { sized } from '../../config/media';
import { getCategory } from '../../config/navigation';
import { guideFor } from '../../config/sizeGuide';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useRequest } from '../../hooks/useRequest';
import { measureRect, useFly } from '../../motion/FlyLayer';
import { Reveal } from '../../motion/Reveal';
import { ApiError, friendlyError } from '../../services/api';
import { getProductBySlug, getRelatedProducts } from '../../services/products';
import { useAuth } from '../../state/auth';
import { useRequireAuth } from '../../state/authPrompt';
import { useCart } from '../../state/cart';
import { useFavorites } from '../../state/favorites';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import type { Product } from '../../types/product';
import { discountPercent, formatPrice } from '../../utils/format';

/**
 * Página do produto.
 * Computador: galeria com miniaturas e zoom ao passar o mouse à esquerda; quadro de compra fixo à direita.
 * Celular: fotos deslizando, miniaturas e quadro de compra embaixo.
 */
export default function ProductPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const request = useRequest(() => getProductBySlug(String(slug)), [slug]);
  const colors = useColors();

  if (request.status === 'error') {
    const notFound = request.error instanceof ApiError && request.error.status === 404;
    return (
      <Screen title="Produto" noIndex>
        <Section tight>
          <Container>
            <EmptyState
              icon={notFound ? PackageSearch : RefreshCw}
              title={notFound ? 'Produto não encontrado' : 'Não foi possível carregar'}
              message={notFound ? 'Ele pode ter saído da loja. Veja outras peças.' : friendlyError(request.error)}
              action={notFound ? { label: 'Ver produtos', href: '/produtos' } : { label: 'Tentar de novo', onPress: request.reload }}
            />
          </Container>
        </Section>
      </Screen>
    );
  }

  if (request.status !== 'success') {
    return (
      <Screen title="Produto" noIndex>
        <Section tight>
          <Container>
            <View style={{ height: 520, borderRadius: radius.lg, backgroundColor: colors.surface }} />
          </Container>
        </Section>
      </Screen>
    );
  }

  return <ProductView key={request.data.id} product={request.data} />;
}

function ProductView({ product }: { product: Product }) {
  const styles = useStyles();
  const colors = useColors();
  const { isDesktop } = useBreakpoint();
  const headerHeight = useHeaderHeight();
  const { user } = useAuth();
  const requireAuth = useRequireAuth();
  const favorites = useFavorites();
  const cart = useCart();
  const fly = useFly();
  const imageRef = useRef<View>(null);

  const images = product.images.length ? product.images : [''];
  const category = getCategory(product.category);
  const sale = discountPercent(product.price, product.promotionalPrice);
  const unitPrice = product.promotionalPrice && sale > 0 ? product.promotionalPrice : product.price;

  const [size, setSize] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(product.colors.length === 1 ? product.colors[0].name : null);
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (product.sizes.length === 1 && stockFor(product, product.sizes[0]) > 0) setSize(product.sizes[0]);
  }, [product]);

  const available = stockFor(product, size);
  const maxQty = Math.max(1, Math.min(10, available));
  const soldOut = (product.stock ?? 0) <= 0;
  const fav = favorites.isFavorite(product.id);

  const addToCart = () =>
    requireAuth('buy', async () => {
      if (product.sizes.length > 0 && !size) return setError('Escolha um tamanho.');
      if (product.colors.length > 1 && !color) return setError('Escolha uma cor.');
      if (available <= 0) return setError('Esse tamanho esgotou.');
      setError(null);
      const from = await measureRect(imageRef.current);
      cart.add({
        productId: product.id,
        slug: product.slug,
        name: product.name,
        image: product.images[0],
        unitPrice,
        size,
        color,
        quantity: qty,
        maxQuantity: maxQty,
      });
      fly('cart', from, { kind: 'image', uri: product.images[0] });
      setAdded(true);
      setTimeout(() => setAdded(false), 2200);
    });

  const buyPanel = (
    <View style={styles.buy}>
      <View style={styles.breadcrumb}>
        <Link href="/" asChild>
          <Pressable accessibilityRole="link">
            <UText variant="caption">Início</UText>
          </Pressable>
        </Link>
        <UText variant="caption">/</UText>
        <Link href={category ? `/categoria/${category.slug}` : '/produtos'} asChild>
          <Pressable accessibilityRole="link">
            <UText variant="caption">{category?.title ?? 'Produtos'}</UText>
          </Pressable>
        </Link>
      </View>

      <UText variant="h2" accessibilityRole="header">
        {product.name}
      </UText>
      {product.ratingCount && product.ratingAvg ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Stars value={product.ratingAvg} />
          <UText variant="caption">
            {product.ratingAvg.toLocaleString('pt-BR', { minimumFractionDigits: 1 })} · {product.ratingCount}{' '}
            {product.ratingCount === 1 ? 'avaliação' : 'avaliações'}
          </UText>
        </View>
      ) : null}

      <View style={styles.prices}>
        <UText variant="h3" color={sale > 0 ? colors.gold : colors.text}>
          {formatPrice(unitPrice)}
        </UText>
        {sale > 0 ? (
          <>
            <UText variant="body" style={styles.oldPrice}>
              {formatPrice(product.price)}
            </UText>
            <View style={styles.badge}>
              <UText style={styles.badgeText}>-{sale}%</UText>
            </View>
          </>
        ) : null}
      </View>
      <UText variant="caption">PIX ou cartão em até 6x pelo Mercado Pago</UText>

      {product.colors.length > 0 ? (
        <View style={styles.group}>
          <UText variant="label">Cor{color ? ` · ${color}` : ''}</UText>
          <View style={styles.colors}>
            {product.colors.map((c) => {
              const active = c.name === color;
              return (
                <Pressable
                  key={c.name}
                  onPress={() => {
                    setColor(c.name);
                    setError(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  accessibilityLabel={c.name}
                  style={[styles.swatchRing, active && styles.swatchRingOn]}
                >
                  <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {product.sizes.length > 0 ? (
        <SizePicker
          sizes={product.sizes}
          stockBySize={product.stockBySize}
          value={size}
          onChange={(s) => {
            setSize(s);
            setQty(1);
            setError(null);
          }}
          onGuide={() => setGuideOpen(true)}
        />
      ) : null}

      {!soldOut ? (
        <View style={styles.group}>
          <UText variant="label">Quantidade</UText>
          <View style={styles.qty}>
            <Pressable
              onPress={() => setQty((q) => Math.max(1, q - 1))}
              disabled={qty <= 1}
              style={[styles.qtyBtn, qty <= 1 && styles.disabled]}
              accessibilityLabel="Diminuir quantidade"
            >
              <Minus size={16} color={colors.text} />
            </Pressable>
            <UText variant="title" style={styles.qtyValue}>
              {qty}
            </UText>
            <Pressable
              onPress={() => setQty((q) => Math.min(maxQty, q + 1))}
              disabled={qty >= maxQty}
              style={[styles.qtyBtn, qty >= maxQty && styles.disabled]}
              accessibilityLabel="Aumentar quantidade"
            >
              <Plus size={16} color={colors.text} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {error ? (
        <UText variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </UText>
      ) : null}

      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button
            label={soldOut ? 'Esgotado' : added ? 'Adicionado à sacola ✓' : 'Adicionar à sacola'}
            variant="gold"
            size="lg"
            fullWidth
            disabled={soldOut}
            onPress={addToCart}
          />
        </View>
        <Pressable
          onPress={() => requireAuth('like', () => favorites.toggle(product))}
          accessibilityRole="button"
          accessibilityLabel={fav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
          style={[styles.heart, fav && styles.heartOn]}
        >
          <Heart size={22} color={fav ? colors.gold : colors.text} fill={fav ? colors.gold : 'transparent'} />
        </Pressable>
      </View>
      {added && user ? (
        <Link href="/carrinho" asChild>
          <Pressable accessibilityRole="link">
            <UText variant="small" color={colors.gold} style={styles.underline}>
              Ver sacola e finalizar →
            </UText>
          </Pressable>
        </Link>
      ) : null}

      <ShippingEstimate subtotal={unitPrice * qty} />

      <View style={styles.perks}>
        <Perk icon={RotateCcw} text="Troca ou devolução em até 7 dias após o recebimento" />
        <Perk icon={ShieldCheck} text="Pagamento seguro: PIX ou cartão pelo Mercado Pago" />
        <Perk icon={Truck} text="Acompanhe a entrega pelo app, etapa por etapa" />
      </View>
    </View>
  );

  return (
    <Screen title={product.name} description={product.description.slice(0, 155)} image={images[0]}>
      <Section tight>
        <Container>
          <View style={[styles.layout, { flexDirection: isDesktop ? 'row' : 'column' }]}>
            <View ref={imageRef} collapsable={false} style={isDesktop ? styles.galleryCol : styles.full}>
              <Gallery images={images} name={product.name} desktop={isDesktop} />
            </View>
            <View
              style={
                isDesktop
                  ? [styles.buyCol, Platform.OS === 'web' ? ({ position: 'sticky', top: headerHeight + 24 } as object) : null]
                  : styles.full
              }
            >
              {buyPanel}
            </View>
          </View>

          <Reveal>
            <View style={[styles.details, { flexDirection: isDesktop ? 'row' : 'column' }]}>
              <View style={styles.flex}>
                <UText variant="eyebrow">Sobre a peça</UText>
                <UText variant="bodyLg" style={styles.description}>
                  {product.description}
                </UText>
              </View>
              <View style={[styles.specs, isDesktop && { width: 340 }]}>
                <Spec label="Categoria" value={category?.title ?? product.category} />
                {product.colors.length ? <Spec label="Cores" value={product.colors.map((c) => c.name).join(', ')} /> : null}
                {product.sizes.length ? <Spec label="Tamanhos" value={product.sizes.join(' · ')} /> : null}
                <Spec label="Código" value={product.sku} />
                <Pressable onPress={() => setGuideOpen(true)} style={styles.guideLink} accessibilityRole="button">
                  <Ruler size={16} color={colors.gold} />
                  <UText variant="small" color={colors.gold}>
                    Ver guia de medidas
                  </UText>
                </Pressable>
              </View>
            </View>
          </Reveal>

          <Reviews productId={product.id} sizes={product.sizes} />

          <Related slug={product.slug} />
        </Container>
      </Section>

      <SizeGuideModal visible={guideOpen} category={product.category} onClose={() => setGuideOpen(false)} />
    </Screen>
  );
}

// ------------------------------------------------------------------ galeria

function Gallery({ images, name, desktop }: { images: string[]; name: string; desktop: boolean }) {
  const styles = useStyles();
  const { width } = useBreakpoint();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const scroller = useRef<ScrollView>(null);
  const slideWidth = Math.min(width, 900) - 0; // celular: largura da tela

  const go = (i: number) => {
    setIndex(i);
    if (!desktop) scroller.current?.scrollTo({ x: i * slideWidth, animated: true });
  };

  if (desktop) {
    return (
      <View style={styles.galleryDesktop}>
        <View style={styles.thumbsColumn}>
          {images.map((uri, i) => (
            <Pressable
              key={uri + i}
              onPress={() => go(i)}
              onHoverIn={() => setIndex(i)}
              accessibilityRole="button"
              accessibilityLabel={`Foto ${i + 1} de ${images.length}`}
              style={[styles.thumb, i === index && styles.thumbOn]}
            >
              <Image source={{ uri: sized(uri, 200) }} style={styles.fill} contentFit="cover" />
            </Pressable>
          ))}
        </View>
        <View
          style={styles.mainImage}
          // Zoom ao passar o mouse (computador): a foto amplia seguindo o cursor.
          {...({
            onMouseMove: (e: { nativeEvent: { offsetX: number; offsetY: number }; currentTarget: { offsetWidth: number; offsetHeight: number } }) => {
              const t = e.currentTarget;
              setZoom({ x: (e.nativeEvent.offsetX / t.offsetWidth) * 100, y: (e.nativeEvent.offsetY / t.offsetHeight) * 100 });
            },
            onMouseLeave: () => setZoom(null),
          } as object)}
          accessibilityLabel={`${name}, foto ${index + 1}`}
        >
          <Image
            source={{ uri: sized(images[index], 1400) }}
            style={[
              styles.fill,
              zoom
                ? ({ transform: [{ scale: 2 }], transformOrigin: `${zoom.x}% ${zoom.y}%` } as object)
                : null,
            ]}
            contentFit="cover"
            transition={180}
            pointerEvents="none"
          />
        </View>
      </View>
    );
  }

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    if (i !== index) setIndex(i);
  };

  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        onScroll={Platform.OS === 'web' ? onScroll : undefined}
        scrollEventThrottle={64}
        style={styles.mobileGallery}
      >
        {images.map((uri, i) => (
          <View key={uri + i} style={{ width: slideWidth, aspectRatio: 4 / 5 }}>
            <Image source={{ uri: sized(uri, 1000) }} style={styles.fill} contentFit="cover" accessibilityLabel={`${name}, foto ${i + 1}`} />
          </View>
        ))}
      </ScrollView>
      {images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbsRow}>
          {images.map((uri, i) => (
            <Pressable key={uri + i} onPress={() => go(i)} style={[styles.thumbSmall, i === index && styles.thumbOn]}>
              <Image source={{ uri: sized(uri, 200) }} style={styles.fill} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ relacionados

function Related({ slug }: { slug: string }) {
  const styles = useStyles();
  const { pick } = useBreakpoint();
  const request = useRequest(() => getRelatedProducts(slug), [slug]);
  if (request.status !== 'success' || request.data.length === 0) return null;
  const cols = pick(2, 3, 4);
  const items = request.data.slice(0, cols * (cols === 2 ? 2 : 1));
  const gap = pick(12, 20, 24);
  return (
    <View style={styles.related}>
      <UText variant="eyebrow">Combina com</UText>
      <UText variant="h3" style={styles.relatedTitle}>
        Você também pode gostar
      </UText>
      <View style={[styles.relatedGrid, { marginHorizontal: -gap / 2, rowGap: gap * 1.5 }]}>
        {items.map((p, i) => (
          <View key={p.id} style={{ width: `${100 / cols}%` as `${number}%`, paddingHorizontal: gap / 2 }}>
            <ProductCard product={p} index={i % cols} />
          </View>
        ))}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ guia de medidas

function SizeGuideModal({ visible, category, onClose }: { visible: boolean; category: string; onClose: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const guide = guideFor(category);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fechar guia">
        <Pressable style={styles.guideBox} onPress={() => {}}>
          <View style={styles.guideHead}>
            <View>
              <UText variant="eyebrow">Guia de medidas</UText>
              <UText variant="h3">{guide.title}</UText>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fechar">
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.table}>
            <View style={[styles.tr, styles.thRow]}>
              {guide.columns.map((c) => (
                <UText key={c} variant="caption" style={styles.td}>
                  {c}
                </UText>
              ))}
            </View>
            {guide.rows.map((row) => (
              <View key={row[0]} style={styles.tr}>
                {row.map((cell, i) => (
                  <UText key={i} variant={i === 0 ? 'title' : 'body'} style={styles.td}>
                    {cell}
                  </UText>
                ))}
              </View>
            ))}
          </View>
          <UText variant="small">{guide.note}</UText>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Perk({ icon: Icon, text }: { icon: typeof Truck; text: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.perk}>
      <Icon size={16} color={colors.gold} strokeWidth={1.7} />
      <UText variant="small" style={styles.flex}>
        {text}
      </UText>
    </View>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.spec}>
      <UText variant="caption">{label}</UText>
      <UText variant="body">{value}</UText>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  layout: { gap: spacing.xxl, alignItems: 'flex-start' },
  full: { width: '100%' },
  galleryCol: { flex: 1.25, minWidth: 0 },
  buyCol: { flex: 1, minWidth: 0, maxWidth: 480 },
  fill: { width: '100%', height: '100%' },
  galleryDesktop: { flexDirection: 'row', gap: spacing.sm },
  thumbsColumn: { width: 76, gap: spacing.xs },
  thumb: { width: 76, aspectRatio: 4 / 5, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent', opacity: 0.6 },
  thumbOn: { borderColor: colors.gold, opacity: 1 },
  mainImage: { flex: 1, aspectRatio: 4 / 5, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface, cursor: 'zoom-in' } as object,
  mobileGallery: { marginHorizontal: -spacing.lg, backgroundColor: colors.surface },
  thumbsRow: { gap: spacing.xs, paddingTop: spacing.sm },
  thumbSmall: { width: 56, aspectRatio: 4 / 5, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent', opacity: 0.6 },
  buy: { gap: spacing.md },
  breadcrumb: { flexDirection: 'row', gap: 8 },
  prices: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  oldPrice: { textDecorationLine: 'line-through', color: colors.textMuted },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: colors.gold },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.black },
  group: { gap: spacing.sm },
  colors: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  swatchRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchRingOn: { borderColor: colors.gold },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.lineStrong },
  qty: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md },
  qtyBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  qtyValue: { minWidth: 32, textAlign: 'center' },
  disabled: { opacity: 0.35 },
  actions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.xs },
  flex: { flex: 1, minWidth: 0 },
  heart: { width: 56, height: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  heartOn: { borderColor: colors.gold },
  underline: { textDecorationLine: 'underline' },
  perks: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.line },
  perk: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  details: { gap: spacing.xxl, marginTop: spacing.xxxl, paddingTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.line },
  description: { marginTop: spacing.sm, lineHeight: 28 },
  specs: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  spec: { gap: 2 },
  guideLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  related: { marginTop: spacing.xxxl },
  relatedTitle: { marginTop: spacing.xs, marginBottom: spacing.lg },
  relatedGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  guideBox: { width: '100%', maxWidth: 560, gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  guideHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  table: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line },
  thRow: { borderTopWidth: 0, backgroundColor: colors.surfaceRaised },
  td: { flex: 1, paddingVertical: 10, paddingHorizontal: 12 },
}));
