import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Heart,
  LogOut,
  MailWarning,
  MapPin,
  Package,
  Settings,
  ShieldCheck,
  KeyRound,
  UserRound,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { Reveal } from '../../motion/Reveal';
import { useAuth } from '../../state/auth';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { OrdersList } from '../orders/OrdersList';
import { UText } from '../ui/UText';
import { AddressesSection } from './AddressesSection';
import { LoyaltySection } from './LoyaltySection';
import { Panel } from './Panel';
import { PrivacySection } from './PrivacySection';
import { ProfileSection } from './ProfileSection';
import { SecuritySection } from './SecuritySection';

type Tab = 'club' | 'pedidos' | 'dados' | 'enderecos' | 'seguranca' | 'privacidade';

const TABS: { key: Tab; label: string; hint: string; icon: typeof Package }[] = [
  { key: 'club', label: 'Urban Club', hint: 'Pontos, nível e recompensas', icon: Crown },
  { key: 'pedidos', label: 'Pedidos', hint: 'Acompanhe suas compras', icon: Package },
  { key: 'dados', label: 'Meus dados', hint: 'Nome e celular', icon: UserRound },
  { key: 'enderecos', label: 'Endereços', hint: 'Onde entregamos', icon: MapPin },
  { key: 'seguranca', label: 'Segurança', hint: 'Senha e aparelhos', icon: KeyRound },
  { key: 'privacidade', label: 'Privacidade', hint: 'Seus dados (LGPD)', icon: ShieldCheck },
];

const isTab = (v: unknown): v is Tab => typeof v === 'string' && TABS.some((t) => t.key === v);

/**
 * Área "Minha conta": no computador, menu lateral fixo + conteúdo; no celular,
 * lista de seções que abre cada uma em tela própria (com "voltar").
 */
export function AccountArea() {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ aba?: string }>();
  const { user, logout } = useAuth();
  const { isDesktop } = useBreakpoint();
  const [leaving, setLeaving] = useState(false);
  if (!user) return null;

  const selected: Tab | null = isTab(params.aba) ? params.aba : isDesktop ? 'club' : null;
  const firstName = user.name.split(' ')[0];

  const doLogout = async () => {
    setLeaving(true);
    await logout();
    router.replace('/');
  };

  const content = (tab: Tab) => {
    switch (tab) {
      case 'club':
        return <LoyaltySection />;
      case 'pedidos':
        return (
          <Panel title="Meus pedidos">
            <OrdersList userId={user.id} />
          </Panel>
        );
      case 'dados':
        return <ProfileSection />;
      case 'enderecos':
        return <AddressesSection />;
      case 'seguranca':
        return <SecuritySection />;
      case 'privacidade':
        return <PrivacySection />;
    }
  };

  const warning = !user.emailVerified ? (
    <View style={styles.warning}>
      <MailWarning size={18} color={colors.gold} />
      <UText variant="small" color={colors.text} style={styles.flex}>
        Confirme seu e-mail pelo link que enviamos para {user.email}.
      </UText>
    </View>
  ) : null;

  const extraLinks = (
    <>
      <MenuLink icon={Heart} label="Favoritos" href="/favoritos" />
      <MenuLink icon={Settings} label="Configurações" href="/configuracoes" />
      <Pressable onPress={doLogout} disabled={leaving} accessibilityRole="button" style={styles.logout}>
        <LogOut size={18} color={colors.danger} />
        <UText variant="label" color={colors.danger}>
          {leaving ? 'Saindo…' : 'Sair da conta'}
        </UText>
      </Pressable>
    </>
  );

  // ---------- Computador ----------
  if (isDesktop) {
    return (
      <View>
        <Reveal variant="fade">
          <UText variant="eyebrow">Minha conta</UText>
        </Reveal>
        <UText variant="h1" style={styles.title}>
          Olá, {firstName}
        </UText>
        {warning}
        <View style={styles.desktop}>
          <View style={[styles.sidebar, Platform.OS === 'web' ? ({ position: 'sticky', top: 96 } as object) : null]} accessibilityRole="menu">
            {TABS.map((t) => (
              <SideItem key={t.key} tab={t} active={selected === t.key} />
            ))}
            <View style={styles.sideDivider} />
            {extraLinks}
          </View>
          <View style={styles.content}>{selected ? content(selected) : null}</View>
        </View>
      </View>
    );
  }

  // ---------- Celular: seção aberta ----------
  if (selected) {
    const tab = TABS.find((t) => t.key === selected)!;
    return (
      <View style={{ gap: spacing.lg }}>
        <Link href="/perfil" asChild>
          <Pressable accessibilityRole="link" style={styles.back} hitSlop={8}>
            <ChevronLeft size={18} color={colors.gold} />
            <UText variant="label" color={colors.gold}>
              Minha conta
            </UText>
          </Pressable>
        </Link>
        <UText variant="h2">{tab.label}</UText>
        {content(selected)}
      </View>
    );
  }

  // ---------- Celular: menu ----------
  return (
    <View style={{ gap: spacing.lg }}>
      <View>
        <UText variant="eyebrow">Minha conta</UText>
        <UText variant="h1" style={styles.title}>
          Olá, {firstName}
        </UText>
      </View>
      {warning}
      <View style={styles.menu}>
        {TABS.map((t, i) => (
          <Reveal key={t.key} delay={i * 40}>
            <Link href={`/perfil?aba=${t.key}`} asChild>
              <Pressable accessibilityRole="link" style={styles.menuItem}>
                <t.icon size={20} color={colors.gold} strokeWidth={1.6} />
                <View style={styles.flex}>
                  <UText variant="title">{t.label}</UText>
                  <UText variant="caption">{t.hint}</UText>
                </View>
                <ChevronRight size={18} color={colors.textDim} />
              </Pressable>
            </Link>
          </Reveal>
        ))}
      </View>
      <View style={styles.menuExtras}>{extraLinks}</View>
    </View>
  );
}

function SideItem({ tab, active }: { tab: (typeof TABS)[number]; active: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const Icon = tab.icon;
  return (
    <Link href={`/perfil?aba=${tab.key}`} asChild>
      <Pressable
        accessibilityRole="menuitem"
        accessibilityState={{ selected: active }}
        style={({ hovered }: { hovered?: boolean }) => [styles.sideItem, hovered && !active && styles.sideHover, active && styles.sideActive]}
      >
        <Icon size={18} color={active ? colors.gold : colors.textMuted} strokeWidth={1.7} />
        <UText variant="title" color={active ? colors.gold : colors.text}>
          {tab.label}
        </UText>
      </Pressable>
    </Link>
  );
}

function MenuLink({ icon: Icon, label, href }: { icon: typeof Package; label: string; href: '/favoritos' | '/configuracoes' }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        style={({ hovered }: { hovered?: boolean }) => [styles.sideItem, hovered && styles.sideHover]}
      >
        <Icon size={18} color={colors.textMuted} strokeWidth={1.7} />
        <UText variant="body">{label}</UText>
      </Pressable>
    </Link>
  );
}

const useStyles = makeStyles((colors) => ({
  title: { marginTop: spacing.sm },
  flex: { flex: 1, gap: 2 },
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
  desktop: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.xl, alignItems: 'flex-start' },
  sidebar: {
    width: 260,
    gap: 4,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  sideHover: { backgroundColor: colors.surfaceRaised },
  sideActive: { backgroundColor: colors.goldSoft },
  sideDivider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.xs },
  content: { flex: 1, minWidth: 0, gap: spacing.lg },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  menu: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  menuExtras: { gap: 4 },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignSelf: 'flex-start',
  },
}));
