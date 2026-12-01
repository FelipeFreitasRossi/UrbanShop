import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { Truck } from 'lucide-react-native';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { fonts, radius, spacing } from '../../theme/tokens';
import { UText } from '../ui/UText';
import { quoteShipping, type ShippingQuote } from '../../services/shipping';
import { friendlyError } from '../../services/api';
import { formatPrice } from '../../utils/format';
import { formatCEP, onlyDigits } from '../../utils/validators';

let lastCep = '';

/** "Calcular frete" da página do produto: o cliente digita o CEP e vê preço e prazo. */
export function ShippingEstimate({ subtotal }: { subtotal: number }) {
  const styles = useStyles();
  const colors = useColors();
  const [cep, setCep] = useState(lastCep);
  const [state, setState] = useState<
    { status: 'idle' } | { status: 'loading' } | { status: 'ok'; quote: ShippingQuote } | { status: 'error'; message: string }
  >({ status: 'idle' });
  const asked = useRef<string | null>(null);

  const run = async (value = cep) => {
    const digits = onlyDigits(value);
    if (digits.length !== 8) {
      setState({ status: 'error', message: 'Digite um CEP com 8 números.' });
      return;
    }
    asked.current = digits;
    lastCep = formatCEP(digits);
    setState({ status: 'loading' });
    try {
      const quote = await quoteShipping(digits, subtotal);
      if (asked.current === digits) setState({ status: 'ok', quote });
    } catch (e) {
      if (asked.current === digits) setState({ status: 'error', message: friendlyError(e) });
    }
  };

  // Se o cliente mudar a quantidade depois de calcular, o frete (grátis ou não) é recalculado.
  useEffect(() => {
    if (state.status === 'ok') run(state.quote.cep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal]);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Truck size={16} color={colors.gold} />
        <UText variant="label">Calcular frete</UText>
      </View>
      <View style={styles.row}>
        <TextInput
          value={cep}
          onChangeText={(t) => setCep(formatCEP(t))}
          onSubmitEditing={() => run()}
          placeholder="00000-000"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          maxLength={9}
          inputMode="numeric"
          autoComplete="postal-code"
          accessibilityLabel="CEP para calcular o frete"
          style={styles.input}
        />
        <Pressable
          onPress={() => run()}
          accessibilityRole="button"
          disabled={state.status === 'loading'}
          style={({ hovered }: { hovered?: boolean }) => [styles.button, hovered && styles.buttonHover]}
        >
          {state.status === 'loading' ? (
            <ActivityIndicator size="small" color={colors.black} />
          ) : (
            <UText style={styles.buttonText}>Calcular</UText>
          )}
        </Pressable>
      </View>

      {state.status === 'ok' ? (
        <View style={styles.result} accessibilityLiveRegion="polite">
          <View style={{ flex: 1 }}>
            <UText style={styles.place}>
              {state.quote.city} · {state.quote.state}
            </UText>
            <UText variant="caption" color={colors.textMuted}>
              {state.quote.deliveryText}
            </UText>
          </View>
          <UText style={[styles.price, state.quote.free && { color: colors.gold }]}>
            {state.quote.free ? 'Grátis' : formatPrice(state.quote.price)}
          </UText>
        </View>
      ) : null}
      {state.status === 'ok' && !state.quote.free && state.quote.freeFrom > 0 ? (
        <UText variant="caption" color={colors.textMuted}>
          Frete grátis para compras a partir de {formatPrice(state.quote.freeFrom)}.
        </UText>
      ) : null}
      {state.status === 'error' ? (
        <UText variant="caption" color={colors.danger}>
          {state.message}
        </UText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.xs },
  input: {
    flex: 1,
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    color: colors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
  },
  button: {
    height: 44,
    minWidth: 104,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonHover: { opacity: 0.88 },
  buttonText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.black },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.xs },
  place: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.text },
  price: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.text },
}));
