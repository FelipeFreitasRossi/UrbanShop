import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { UText } from '../ui/UText';

/** Bloco padrão da área "Minha conta". */
export function Panel({
  title,
  description,
  children,
  right,
  style,
}: {
  title?: string;
  description?: string;
  children?: React.ReactNode;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.panel, style]}>
      {title ? (
        <View style={styles.head}>
          <View style={styles.flex}>
            <UText variant="h3">{title}</UText>
            {description ? <UText variant="small">{description}</UText> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Mensagem de sucesso/erro dentro dos formulários. */
export function Notice({ kind, text }: { kind: 'ok' | 'error'; text: string | null | undefined }) {
  const styles = useStyles();
  if (!text) return null;
  return (
    <View style={[styles.notice, kind === 'error' && styles.noticeError]} accessibilityLiveRegion="polite">
      <UText variant="small" style={kind === 'error' ? styles.noticeErrorText : styles.noticeText}>
        {text}
      </UText>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  panel: {
    width: '100%',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  flex: { flex: 1, gap: 4 },
  notice: {
    padding: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.goldSoft,
  },
  noticeText: { color: colors.text },
  noticeError: { borderColor: colors.danger, backgroundColor: 'transparent' },
  noticeErrorText: { color: colors.danger },
}));
