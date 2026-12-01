import React, { useState } from 'react';
import { View } from 'react-native';
import { ApiError, friendlyError } from '../../services/api';
import { updateProfile } from '../../services/auth';
import { useAuth } from '../../state/auth';
import { spacing } from '../../theme/tokens';
import { formatPhone, isFullName, isValidPhone, onlyDigits } from '../../utils/validators';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { Notice, Panel } from './Panel';

/** Dados pessoais. E-mail e CPF não mudam por aqui (são a identidade da conta). */
export function ProfileSection() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(formatPhone(user?.phone ?? ''));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  if (!user) return null;

  const save = async () => {
    const next: Record<string, string> = {};
    if (!isFullName(name)) next.name = 'Informe nome e sobrenome.';
    if (!isValidPhone(phone)) next.phone = 'Informe um celular válido com DDD.';
    setErrors(next);
    setNotice(null);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const updated = await updateProfile({ name: name.trim(), phone: onlyDigits(phone) });
      setUser(updated);
      setNotice({ kind: 'ok', text: 'Dados atualizados.' });
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(e.fieldErrors);
      setNotice({ kind: 'error', text: friendlyError(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Meus dados" description="Usados na entrega e na nota fiscal.">
      <TextField label="Nome completo" value={name} onChangeText={setName} error={errors.name} autoComplete="name" />
      <TextField
        label="Celular"
        value={phone}
        onChangeText={setPhone}
        mask={formatPhone}
        keyboardType="phone-pad"
        error={errors.phone}
        autoComplete="tel"
      />
      <TextField label="E-mail" value={user.email} onChangeText={() => undefined} editable={false} hint="Para trocar o e-mail, fale com o atendimento." />
      {user.cpfMasked ? (
        <TextField label="CPF" value={user.cpfMasked} onChangeText={() => undefined} editable={false} />
      ) : null}
      <Notice kind={notice?.kind ?? 'ok'} text={notice?.text} />
      <View style={{ alignItems: 'flex-start', marginTop: spacing.xs }}>
        <Button label="Salvar alterações" variant="gold" loading={saving} onPress={save} />
      </View>
    </Panel>
  );
}
