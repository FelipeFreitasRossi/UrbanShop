import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Check, CreditCard, QrCode, ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { friendlyError } from '../../services/api';
import { startPix, type Order, type PixPayment } from '../../services/orders';
import { CardForm } from './CardForm';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatPrice } from '../../utils/format';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';

type Props = {
  orderNumber: string;
  total: number;
  /** Chamado quando o cliente começa a pagar: a página passa a conferir o pagamento com frequência. */
  onPaymentStarted: () => void;
  /** Cartão aprovado na hora: a página mostra a animação de pagamento aprovado. */
  onPaid: (order: Order) => void;
};

type Method = 'pix' | 'card';

/** Pagamento pelo Mercado Pago: PIX (QR Code / copia e cola) ou cartão (Checkout Pro). */
export function PaymentPanel({ orderNumber, total, onPaymentStarted, onPaid }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const [method, setMethod] = useState<Method>('pix');
  const [pix, setPix] = useState<PixPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const remaining = useCountdown(pix?.expiresAt);

  async function generatePix() {
    setBusy(true);
    setError(null);
    try {
      setPix(await startPix(orderNumber));
      onPaymentStarted();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!pix) return;
    try {
      await Clipboard.setStringAsync(pix.qrCode);
      setCopied(true);
      setError(null);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Navegador sem permissão (ex.: site em http durante o desenvolvimento).
      setError('Não deu para copiar automaticamente. Toque e segure no código para copiar.');
    }
  }

  const expired = pix !== null && remaining <= 0;

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <UText variant="h3">Pagamento</UText>
        <UText variant="price" color={colors.gold}>
          {formatPrice(total)}
        </UText>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        <MethodTab label="PIX" icon={QrCode} active={method === 'pix'} onPress={() => setMethod('pix')} />
        <MethodTab label="Cartão" icon={CreditCard} active={method === 'card'} onPress={() => setMethod('card')} />
      </View>

      {method === 'pix' ? (
        pix && !expired ? (
          <View style={styles.pix}>
            {pix.qrCodeBase64 ? (
              <View style={styles.qrBox}>
                <Image
                  source={{ uri: `data:image/png;base64,${pix.qrCodeBase64}` }}
                  style={styles.qr}
                  contentFit="contain"
                  accessibilityLabel="QR Code do PIX"
                />
              </View>
            ) : null}
            <UText variant="small" align="center">
              Abra o app do seu banco, escolha <UText variant="small" color={colors.text}>PIX copia e cola</UText> e
              cole o código abaixo (ou escaneie o QR Code).
            </UText>
            <Pressable
              onPress={copyCode}
              style={styles.codeBox}
              accessibilityRole="button"
              accessibilityLabel="Copiar código PIX"
            >
              <UText variant="caption" color={colors.textDim}>
                Código PIX copia e cola
              </UText>
              <UText variant="small" color={colors.text} numberOfLines={3} selectable style={styles.code}>
                {pix.qrCode}
              </UText>
            </Pressable>
            <Button
              label={copied ? 'Código copiado!' : 'Copiar código PIX'}
              variant={copied ? 'outline' : 'gold'}
              fullWidth
              onPress={copyCode}
            />
            <UText variant="caption" align="center">
              Válido por {formatRemaining(remaining)} · depois de pagar, a confirmação aparece aqui sozinha
            </UText>
          </View>
        ) : (
          <View style={styles.body}>
            <UText variant="small">
              {expired
                ? 'O PIX anterior expirou. Gere um novo código para pagar.'
                : 'Aprovação na hora. Geramos um QR Code e um código copia e cola válidos por 30 minutos.'}
            </UText>
            <Button label={expired ? 'Gerar novo PIX' : 'Gerar PIX'} variant="gold" fullWidth loading={busy} onPress={generatePix} />
          </View>
        )
      ) : (
        <CardForm orderNumber={orderNumber} total={total} onPaid={onPaid} onPending={onPaymentStarted} />
      )}

      {error ? (
        <UText variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </UText>
      ) : null}

      <View style={styles.secure}>
        <ShieldCheck size={14} color={colors.textDim} strokeWidth={1.6} />
        <UText variant="caption">Pagamento processado com segurança pelo Mercado Pago.</UText>
      </View>
    </View>
  );
}

function MethodTab({
  label,
  icon: Icon,
  active,
  onPress,
}: {
  label: string;
  icon: typeof QrCode;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={[styles.tab, active && styles.tabActive]}
    >
      <Icon size={18} color={active ? colors.gold : colors.textMuted} strokeWidth={1.7} />
      <UText variant="title" color={active ? colors.text : colors.textMuted}>
        {label}
      </UText>
      {active ? <Check size={14} color={colors.gold} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}

function useCountdown(iso?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)) : 0;
}

function formatRemaining(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const useStyles = makeStyles((colors) => ({
  panel: {
    width: '100%',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabActive: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  body: { gap: spacing.md },
  pix: { gap: spacing.md, alignItems: 'center' },
  qrBox: { padding: spacing.sm, borderRadius: radius.md, backgroundColor: '#FFFFFF' },
  qr: { width: 208, height: 208 },
  codeBox: {
    width: '100%',
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.goldLine,
    backgroundColor: colors.black,
  },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 12 },
  secure: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
}));
