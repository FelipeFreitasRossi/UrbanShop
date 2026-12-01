import { Image } from 'expo-image';
import { Check, Lock } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { friendlyError } from '../../services/api';
import {
  CardError,
  createCardToken,
  digits,
  formatCardNumber,
  formatExpiry,
  guessBrand,
  lookupCard,
  luhn,
  parseExpiry,
  type CardInfo,
} from '../../services/mercadopago';
import { getPaymentConfig, payWithCard, type Order, type PaymentConfig } from '../../services/orders';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { formatCPF, isValidCPF } from '../../utils/validators';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';

type Props = {
  orderNumber: string;
  total: number;
  onPaid: (order: Order) => void;
  onPending: () => void;
};

type Field = 'number' | 'name' | 'expiry' | 'cvv' | 'cpf';

/**
 * Cartão digitado dentro do app (sem sair para o site do Mercado Pago).
 * Os dados do cartão vão direto para o Mercado Pago, que devolve um token;
 * só esse token chega ao servidor da UrbanShop.
 */
export function CardForm({ orderNumber, total, onPaid, onPending }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [cpf, setCpf] = useState('');
  const [info, setInfo] = useState<CardInfo | null>(null);
  const [installments, setInstallments] = useState(1);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    getPaymentConfig()
      .then((c) => (c.publicKey ? setConfig(c) : setConfigError('Pagamento com cartão ainda não configurado pela loja.')))
      .catch((e) => setConfigError(friendlyError(e)));
  }, []);

  // Descobre bandeira e parcelas quando o cliente termina os 8 primeiros dígitos.
  const bin = digits(number).slice(0, 8);
  useEffect(() => {
    if (!config || bin.length < 8) {
      setInfo(null);
      return;
    }
    let alive = true;
    lookupCard(config.publicKey, bin, total)
      .then((result) => {
        if (!alive) return;
        setInfo(result);
        setInstallments(1);
      })
      .catch(() => alive && setInfo(null));
    return () => {
      alive = false;
    };
  }, [config, bin, total]);

  // Os dados do cartão nunca ficam guardados: somem ao sair da tela.
  useEffect(
    () => () => {
      setNumber('');
      setCvv('');
    },
    [],
  );

  function validate() {
    const next: Partial<Record<Field, string>> = {};
    if (!luhn(number)) next.number = 'Número do cartão inválido.';
    if (name.trim().split(/\s+/).length < 2) next.name = 'Escreva o nome como está no cartão.';
    if (!parseExpiry(expiry)) next.expiry = 'Validade inválida ou vencida.';
    if (!/^\d{3,4}$/.test(cvv)) next.cvv = 'CVV de 3 ou 4 dígitos.';
    if (!isValidCPF(cpf)) next.cpf = 'CPF do titular inválido.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function pay() {
    if (!config || busy) return;
    setMessage(null);
    if (!validate()) return;
    if (!info) {
      setMessage({ text: 'Não reconhecemos esse cartão. Confira o número.', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      const exp = parseExpiry(expiry)!;
      const token = await createCardToken(config.publicKey, {
        number: digits(number),
        holderName: name.trim().toUpperCase(),
        expMonth: exp.month,
        expYear: exp.year,
        cvv,
        cpf: digits(cpf),
      });
      setCvv(''); // o CVV não é reaproveitado
      const result = await payWithCard(orderNumber, {
        token,
        paymentMethodId: info.paymentMethodId,
        issuerId: info.issuerId,
        installments,
        cpf: digits(cpf),
        requestId: attempt.current,
      });
      if (result.status === 'approved') {
        setNumber('');
        onPaid(result.order);
        return;
      }
      attempt.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      if (result.status === 'in_process') {
        setMessage({ text: result.message, tone: 'info' });
        onPending();
      } else {
        setMessage({ text: result.message, tone: 'error' });
      }
    } catch (e) {
      if (e instanceof CardError) {
        if (e.field) setErrors((prev) => ({ ...prev, [e.field as Field]: e.message }));
        setMessage({ text: e.message, tone: 'error' });
      } else {
        setMessage({ text: friendlyError(e), tone: 'error' });
      }
    } finally {
      setBusy(false);
    }
  }

  if (configError) {
    return (
      <UText variant="small" color={colors.danger}>
        {configError}
      </UText>
    );
  }

  const brand = info?.brand || guessBrand(number);
  const costs = (info?.payerCosts ?? []).filter((c) => c.installments <= (config?.maxInstallments ?? 6));

  return (
    <View style={styles.wrap}>
      {/* Prévia do cartão */}
      <View style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.cardTop}>
          <View style={styles.chip} />
          {info?.thumbnail ? (
            <Image source={{ uri: info.thumbnail }} style={styles.brandImg} contentFit="contain" />
          ) : (
            <UText variant="label" color={colors.gold}>
              {brand || 'CARTÃO'}
            </UText>
          )}
        </View>
        <UText variant="title" color="#F4F3EF" style={styles.cardNumber}>
          {number ? maskForPreview(number) : '•••• •••• •••• ••••'}
        </UText>
        <View style={styles.cardBottom}>
          <View style={styles.flex}>
            <UText variant="caption" color="rgba(244,243,239,0.5)">
              Titular
            </UText>
            <UText variant="small" color="#F4F3EF" numberOfLines={1}>
              {name.trim().toUpperCase() || 'SEU NOME'}
            </UText>
          </View>
          <View>
            <UText variant="caption" color="rgba(244,243,239,0.5)">
              Validade
            </UText>
            <UText variant="small" color="#F4F3EF">
              {expiry || 'MM/AA'}
            </UText>
          </View>
        </View>
      </View>

      <TextField
        label="Número do cartão"
        value={number}
        onChangeText={setNumber}
        mask={formatCardNumber}
        keyboardType="number-pad"
        autoComplete="cc-number"
        textContentType="creditCardNumber"
        maxLength={23}
        error={errors.number}
      />
      <TextField
        label="Nome impresso no cartão"
        value={name}
        onChangeText={setName}
        autoCapitalize="characters"
        autoComplete="name"
        maxLength={40}
        error={errors.name}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField
            label="Validade"
            value={expiry}
            onChangeText={setExpiry}
            mask={formatExpiry}
            placeholder="MM/AA"
            keyboardType="number-pad"
            autoComplete="cc-exp"
            maxLength={5}
            error={errors.expiry}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="CVV"
            value={cvv}
            onChangeText={(v) => setCvv(digits(v).slice(0, 4))}
            keyboardType="number-pad"
            autoComplete="cc-csc"
            secureTextEntry
            maxLength={4}
            error={errors.cvv}
          />
        </View>
      </View>
      <TextField
        label="CPF do titular do cartão"
        value={cpf}
        onChangeText={setCpf}
        mask={formatCPF}
        keyboardType="number-pad"
        maxLength={14}
        error={errors.cpf}
      />

      {costs.length > 0 ? (
        <View style={styles.installments} accessibilityRole="radiogroup">
          <UText variant="label">Parcelas</UText>
          {costs.map((c) => {
            const selected = c.installments === installments;
            return (
              <Pressable
                key={c.installments}
                onPress={() => setInstallments(c.installments)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.option, selected && styles.optionOn]}
              >
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <Check size={12} color={colors.black} strokeWidth={3} /> : null}
                </View>
                <UText variant="small" color={selected ? colors.text : colors.textMuted} style={styles.flex}>
                  {c.recommendedMessage}
                </UText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {message ? (
        <UText variant="small" color={message.tone === 'error' ? colors.danger : colors.gold} accessibilityRole="alert">
          {message.text}
        </UText>
      ) : null}

      <Button
        label={`Pagar ${formatPrice(installments > 1 ? costs.find((c) => c.installments === installments)?.totalAmount ?? total : total)}`}
        variant="gold"
        size="lg"
        fullWidth
        loading={busy}
        disabled={!config || busy}
        onPress={pay}
      />

      <View style={styles.secure}>
        <Lock size={13} color={colors.textDim} strokeWidth={1.8} />
        <UText variant="caption" style={styles.flex}>
          Os dados do cartão vão criptografados direto para o Mercado Pago. A UrbanShop não vê nem guarda o número
          do cartão. Não precisa ter conta no Mercado Pago.
        </UText>
      </View>
      {config?.testMode ? (
        <UText variant="caption" color={colors.gold}>
          Modo de teste: use um cartão de teste do Mercado Pago e o nome APRO para aprovar.
        </UText>
      ) : null}
    </View>
  );
}

/** Mostra só os 4 últimos dígitos na prévia. */
function maskForPreview(value: string) {
  const d = digits(value);
  const masked = d
    .split('')
    .map((c, i) => (i < d.length - 4 ? '•' : c))
    .join('');
  return masked.replace(/(.{4})(?=.)/g, '$1 ');
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: spacing.md },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: colors.goldLine,
    aspectRatio: 1.586,
    maxWidth: 360,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'space-between',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: { width: 38, height: 28, borderRadius: 6, backgroundColor: colors.gold, opacity: 0.85 },
  brandImg: { width: 48, height: 28 },
  cardNumber: { letterSpacing: 2, fontSize: 18 },
  cardBottom: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-end' },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  installments: { gap: spacing.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  optionOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  secure: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },
}));
