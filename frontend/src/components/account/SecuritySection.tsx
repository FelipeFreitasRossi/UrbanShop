import { Check, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';
import { ApiError, friendlyError } from '../../services/api';
import { changePassword, logoutOtherDevices } from '../../services/auth';
import { useColors } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { isStrongPassword, passwordChecks } from '../../utils/validators';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';
import { Notice, Panel } from './Panel';

/** Troca de senha e encerramento das sessões em outros aparelhos. */
export function SecuritySection() {
  const colors = useColors();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [others, setOthers] = useState<{ busy: boolean; text: string | null; kind: 'ok' | 'error' }>({ busy: false, text: null, kind: 'ok' });

  const save = async () => {
    const e: Record<string, string> = {};
    if (!current) e.currentPassword = 'Informe a senha atual.';
    if (!isStrongPassword(next)) e.newPassword = 'A nova senha não atende aos requisitos abaixo.';
    if (next !== confirm) e.confirm = 'As senhas não são iguais.';
    setErrors(e);
    setNotice(null);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setNotice({ kind: 'ok', text: 'Senha alterada. Os outros aparelhos foram desconectados.' });
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      setNotice({ kind: 'error', text: friendlyError(err) });
    } finally {
      setSaving(false);
    }
  };

  const signOutOthers = async () => {
    setOthers({ busy: true, text: null, kind: 'ok' });
    try {
      await logoutOtherDevices();
      setOthers({ busy: false, text: 'Pronto! Só este aparelho continua conectado.', kind: 'ok' });
    } catch (err) {
      setOthers({ busy: false, text: friendlyError(err), kind: 'error' });
    }
  };

  return (
    <View style={{ gap: spacing.lg, width: '100%' }}>
      <Panel title="Alterar senha" description="Ao trocar a senha, você sai automaticamente dos outros aparelhos.">
        <TextField label="Senha atual" value={current} onChangeText={setCurrent} password error={errors.currentPassword} autoComplete="current-password" />
        <TextField label="Nova senha" value={next} onChangeText={setNext} password error={errors.newPassword} autoComplete="new-password" />
        <View style={{ gap: 4 }}>
          {passwordChecks(next).map((c) => (
            <View key={c.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {c.ok ? <Check size={14} color={colors.success} /> : <X size={14} color={colors.textDim} />}
              <UText variant="caption" color={c.ok ? colors.text : colors.textDim}>
                {c.label}
              </UText>
            </View>
          ))}
        </View>
        <TextField label="Repita a nova senha" value={confirm} onChangeText={setConfirm} password error={errors.confirm} autoComplete="new-password" />
        <Notice kind={notice?.kind ?? 'ok'} text={notice?.text} />
        <View style={{ alignItems: 'flex-start' }}>
          <Button label="Salvar nova senha" variant="gold" loading={saving} onPress={save} />
        </View>
      </Panel>

      <Panel
        title="Aparelhos conectados"
        description="Perdeu o celular ou entrou num computador de outra pessoa? Desconecte todos os outros aparelhos."
      >
        <Notice kind={others.kind} text={others.text} />
        <View style={{ alignItems: 'flex-start' }}>
          <Button label="Sair dos outros aparelhos" variant="outline" loading={others.busy} onPress={signOutOthers} />
        </View>
      </Panel>
    </View>
  );
}
