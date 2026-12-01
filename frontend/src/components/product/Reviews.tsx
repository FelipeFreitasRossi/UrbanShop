import { BadgeCheck, MessageSquareText } from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useRequest } from '../../hooks/useRequest';
import { ApiError, friendlyError } from '../../services/api';
import { listReviews, myReviewStatus, submitReview, type ReviewItem } from '../../services/reviews';
import { useAuth } from '../../state/auth';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';
import { Stars } from './Stars';

/** Avaliações de quem comprou e recebeu o produto (publicadas depois da aprovação da loja). */
export function Reviews({ productId, sizes }: { productId: string; sizes: string[] }) {
  const styles = useStyles();
  const colors = useColors();
  const { user } = useAuth();
  const { isDesktop } = useBreakpoint();
  const [page, setPage] = useState(1);
  const [extra, setExtra] = useState<ReviewItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const list = useRequest(() => listReviews(productId, 1), [productId]);
  const mine = useRequest(() => (user ? myReviewStatus(productId) : Promise.resolve(null)), [productId, user?.id]);
  const [writing, setWriting] = useState(false);

  if (list.status === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }
  if (list.status === 'error') return null;

  const data = list.data;
  const items = [...data.items, ...extra];
  const hasMore = extra.length > 0 ? items.length < data.count : data.hasMore;
  const eligibility = mine.status === 'success' ? mine.data : null;

  const more = async () => {
    setLoadingMore(true);
    try {
      const next = await listReviews(productId, page + 1);
      setExtra((prev) => [...prev, ...next.items]);
      setPage(page + 1);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <UText variant="eyebrow">Avaliações</UText>
      <View style={[styles.layout, { flexDirection: isDesktop ? 'row' : 'column' }]}>
        <View style={[styles.summary, isDesktop && { width: 300 }]}>
          {data.count > 0 ? (
            <>
              <View style={styles.row}>
                <UText variant="h1">{data.average.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</UText>
                <View style={{ gap: 4 }}>
                  <Stars value={data.average} size={16} />
                  <UText variant="caption">
                    {data.count} {data.count === 1 ? 'avaliação' : 'avaliações'}
                  </UText>
                </View>
              </View>
              {[5, 4, 3, 2, 1].map((n) => {
                const qty = data.distribution[n - 1] ?? 0;
                return (
                  <View key={n} style={styles.bar}>
                    <UText variant="caption" style={{ width: 14 }}>
                      {n}
                    </UText>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${data.count ? (qty / data.count) * 100 : 0}%` }]} />
                    </View>
                    <UText variant="caption" style={{ width: 24, textAlign: 'right' }}>
                      {qty}
                    </UText>
                  </View>
                );
              })}
            </>
          ) : (
            <View style={{ gap: spacing.xs }}>
              <MessageSquareText size={22} color={colors.gold} strokeWidth={1.6} />
              <UText variant="title">Ainda sem avaliações</UText>
              <UText variant="small">Comprou esta peça? Depois de receber, conte o que achou.</UText>
            </View>
          )}

          {eligibility?.mine ? (
            <View style={styles.mine}>
              <UText variant="label">Sua avaliação</UText>
              <Stars value={eligibility.mine.rating} />
              <UText variant="caption" color={eligibility.mine.status === 'REJECTED' ? colors.danger : colors.gold}>
                {eligibility.mine.status === 'APPROVED'
                  ? 'Publicada'
                  : eligibility.mine.status === 'PENDING'
                    ? 'Aguardando aprovação da loja'
                    : 'Não publicada. Você pode editar e enviar de novo.'}
              </UText>
            </View>
          ) : null}
          {eligibility?.canReview && !writing ? (
            <Button
              label={eligibility.mine ? 'Editar minha avaliação' : 'Avaliar este produto'}
              variant="outline"
              onPress={() => setWriting(true)}
            />
          ) : null}
          <UText variant="caption" style={{ marginTop: spacing.xs }}>
            Só quem comprou e recebeu o produto pode avaliar.
          </UText>
        </View>

        <View style={styles.list}>
          {writing && eligibility?.canReview ? (
            <ReviewForm
              productId={productId}
              sizes={sizes}
              initial={eligibility.mine}
              onDone={() => {
                setWriting(false);
                mine.reload();
              }}
              onCancel={() => setWriting(false)}
            />
          ) : null}
          {items.map((r) => (
            <View key={r.id} style={styles.item}>
              <View style={styles.row}>
                <Stars value={r.rating} />
                <UText variant="caption">{new Date(r.createdAt).toLocaleDateString('pt-BR')}</UText>
              </View>
              {r.title ? <UText variant="title">{r.title}</UText> : null}
              <UText variant="body" style={{ color: colors.textMuted }}>
                {r.text}
              </UText>
              <View style={styles.row}>
                <BadgeCheck size={14} color={colors.success} />
                <UText variant="caption">
                  {r.author} · compra verificada{r.size ? ` · tamanho ${r.size}` : ''}
                </UText>
              </View>
            </View>
          ))}
          {hasMore ? (
            <View style={{ alignItems: 'flex-start' }}>
              <Button label="Ver mais avaliações" variant="ghost" loading={loadingMore} onPress={more} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function ReviewForm({
  productId,
  sizes,
  initial,
  onDone,
  onCancel,
}: {
  productId: string;
  sizes: string[];
  initial: { rating: number; title: string | null; text: string; size: string | null } | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [text, setText] = useState(initial?.text ?? '');
  const [size, setSize] = useState<string | null>(initial?.size ?? null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const e: Record<string, string> = {};
    if (rating < 1) e.rating = 'Escolha de 1 a 5 estrelas.';
    if (text.trim().length < 10) e.text = 'Escreva pelo menos 10 caracteres.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setError(null);
    try {
      await submitReview(productId, { rating, title: title.trim() || undefined, text: text.trim(), size });
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      setError(friendlyError(err));
      setSaving(false);
    }
  };

  return (
    <View style={styles.form}>
      <UText variant="title">Sua avaliação</UText>
      <Stars value={rating} size={28} onChange={setRating} />
      {errors.rating ? (
        <UText variant="caption" color={colors.danger}>
          {errors.rating}
        </UText>
      ) : null}
      {sizes.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' }}>
          <UText variant="caption">Tamanho que você comprou:</UText>
          {sizes.map((s) => (
            <Button key={s} label={s} variant={size === s ? 'gold' : 'outline'} onPress={() => setSize(size === s ? null : s)} />
          ))}
        </View>
      ) : null}
      <TextField label="Título (opcional)" value={title} onChangeText={setTitle} maxLength={80} />
      <TextField
        label="O que você achou?"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1000}
        error={errors.text}
        hint="Fale do caimento, tecido e tamanho. Sua avaliação aparece com seu primeiro nome depois de aprovada."
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />
      {error ? (
        <UText variant="small" color={colors.danger}>
          {error}
        </UText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label="Enviar avaliação" variant="gold" loading={saving} onPress={send} />
        <Button label="Cancelar" variant="ghost" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { marginTop: spacing.xxl, gap: spacing.md },
  loading: { paddingVertical: 60, alignItems: 'center' },
  layout: { gap: spacing.xl, alignItems: 'flex-start' },
  summary: {
    width: '100%',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.gold, borderRadius: 3 },
  mine: { gap: 4, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  list: { flex: 1, width: '100%', gap: spacing.md },
  item: { gap: spacing.xs, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  form: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.surface,
  },
}));
