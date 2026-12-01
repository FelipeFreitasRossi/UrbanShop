import { Link } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { ApiError, friendlyError } from '../../services/api';
import { deleteAccount, exportMyData, updateProfile } from '../../services/auth';
import { useAuth } from '../../state/auth';
import { useColors } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { Checkbox } from '../forms/Checkbox';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';
import { Notice, Panel } from './Panel';

/** LGPD: consentimentos, cópia dos dados e exclusão da conta. */
export function PrivacySection() {
  const colors = useColors();
  const { user, setUser, clear } = useAuth();
  const [consentNotice, setConsentNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string | undefined>>({});
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  if (!user) return null;

  const toggle = async (key: 'marketing' | 'birthdayCampaigns', value: boolean) => {
    setConsentNotice(null);
    try {
      const updated = await updateProfile({
        name: user.name,
        phone: user.phone,
        marketing: key === 'marketing' ? value : !!user.marketing,
        birthdayCampaigns: key === 'birthdayCampaigns' ? value : !!user.birthdayCampaigns,
      });
      setUser(updated);
      setConsentNotice({ kind: 'ok', text: 'Preferência salva.' });
    } catch (e) {
      setConsentNotice({ kind: 'error', text: friendlyError(e) });
    }
  };

  const download = async () => {
    setExporting(true);
    setExportNotice(null);
    try {
      const data = await exportMyData();
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'meus-dados-urbanshop.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: 'Meus dados UrbanShop', message: json });
      }
      setExportNotice({ kind: 'ok', text: 'Cópia dos seus dados gerada.' });
    } catch (e) {
      setExportNotice({ kind: 'error', text: friendlyError(e) });
    } finally {
      setExporting(false);
    }
  };

  const remove = async () => {
    const e: Record<string, string> = {};
    if (!password) e.password = 'Informe sua senha.';
    if (word.trim() !== 'EXCLUIR') e.confirmation = 'Digite EXCLUIR (em maiúsculas).';
    setDeleteErrors(e);
    setDeleteNotice(null);
    if (Object.keys(e).length) return;
    setDeleting(true);
    try {
      await deleteAccount(password);
      await clear();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setDeleteErrors(err.fieldErrors);
      setDeleteNotice(friendlyError(err));
      setDeleting(false);
    }
  };

  return (
    <View style={{ gap: spacing.lg, width: '100%' }}>
      <Panel title="Comunicações" description="Você pode mudar quando quiser.">
        <Checkbox checked={!!user.marketing} onChange={(v) => toggle('marketing', v)} accessibilityLabel="Receber novidades e ofertas por e-mail">
          <UText variant="small">Receber novidades, lançamentos e ofertas por e-mail</UText>
        </Checkbox>
        {user.birthDate ? (
          <Checkbox
            checked={!!user.birthdayCampaigns}
            onChange={(v) => toggle('birthdayCampaigns', v)}
            accessibilityLabel="Usar minha data de nascimento em campanhas de aniversário"
          >
            <UText variant="small">Usar minha data de nascimento para presentes de aniversário</UText>
          </Checkbox>
        ) : null}
        <Notice kind={consentNotice?.kind ?? 'ok'} text={consentNotice?.text} />
      </Panel>

      <Panel
        title="Meus dados"
        description="Baixe uma cópia de tudo o que a UrbanShop guarda sobre você: cadastro, endereços, pedidos e Urban Club."
      >
        <Notice kind={exportNotice?.kind ?? 'ok'} text={exportNotice?.text} />
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button label="Baixar meus dados" variant="outline" loading={exporting} onPress={download} />
          <Link href="/institucional/privacidade">
            <UText variant="small" color={colors.gold}>
              Política de privacidade
            </UText>
          </Link>
        </View>
      </Panel>

      <Panel
        title="Excluir conta"
        description="Apagamos seus dados pessoais, endereços e pontos do Urban Club. Os registros de compra ficam guardados sem seus dados, como exige a lei fiscal."
      >
        {showDelete ? (
          <View style={{ gap: spacing.md }}>
            <UText variant="small" color={colors.danger}>
              Esta ação não pode ser desfeita. Seus pontos e cupons serão perdidos.
            </UText>
            <TextField label="Sua senha" value={password} onChangeText={setPassword} password error={deleteErrors.password} autoComplete="current-password" />
            <TextField
              label='Digite "EXCLUIR" para confirmar'
              value={word}
              onChangeText={setWord}
              autoCapitalize="characters"
              error={deleteErrors.confirmation}
            />
            <Notice kind="error" text={deleteNotice} />
            <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
              <Button label="Excluir minha conta" variant="outline" loading={deleting} onPress={remove} />
              <Button label="Cancelar" variant="ghost" onPress={() => setShowDelete(false)} disabled={deleting} />
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'flex-start' }}>
            <Button label="Quero excluir minha conta" variant="ghost" onPress={() => setShowDelete(true)} />
          </View>
        )}
      </Panel>
    </View>
  );
}
