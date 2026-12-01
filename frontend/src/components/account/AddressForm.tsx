import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import type { Address } from '../../services/auth';
import { lookupCep } from '../../services/viacep';
import { spacing } from '../../theme/tokens';
import { formatCEP, isCompleteCEP, onlyDigits, UFS } from '../../utils/validators';
import { Checkbox } from '../forms/Checkbox';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';

type Props = {
  initial?: Address;
  saving: boolean;
  serverErrors?: Record<string, string>;
  onSubmit: (address: Address) => void;
  onCancel: () => void;
};

/** Formulário de endereço com preenchimento automático pelo CEP. */
export function AddressForm({ initial, saving, serverErrors, onSubmit, onCancel }: Props) {
  const [form, setForm] = useState<Address>(
    initial ?? { label: '', zipCode: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '', country: 'BR', isDefault: false },
  );
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [cepNote, setCepNote] = useState<string | null>(null);
  const lastCep = useRef('');
  const set = (key: keyof Address, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));
  const all = { ...errors, ...(serverErrors ?? {}) };

  const onCep = async (value: string) => {
    const masked = formatCEP(value);
    set('zipCode', masked);
    if (!isCompleteCEP(masked)) return;
    lastCep.current = onlyDigits(masked);
    setCepNote('Buscando endereço…');
    const result = await lookupCep(masked);
    if (lastCep.current !== onlyDigits(masked)) return;
    if (result.status === 'found') {
      setCepNote(null);
      setForm((f) => ({
        ...f,
        street: result.address.street || f.street,
        neighborhood: result.address.neighborhood || f.neighborhood,
        city: result.address.city,
        state: result.address.state,
      }));
    } else {
      setCepNote(result.status === 'not-found' ? 'CEP não encontrado. Confira os números.' : 'Não foi possível buscar o CEP agora; preencha manualmente.');
    }
  };

  const submit = () => {
    const next: Record<string, string> = {};
    if (!isCompleteCEP(form.zipCode)) next.zipCode = 'Informe os 8 números do CEP.';
    if (!form.street.trim()) next.street = 'Informe a rua.';
    if (!form.number.trim()) next.number = 'Informe o número (ou "S/N").';
    if (!form.neighborhood.trim()) next.neighborhood = 'Informe o bairro.';
    if (!form.city.trim()) next.city = 'Informe a cidade.';
    if (!UFS.includes(form.state.toUpperCase())) next.state = 'Use a sigla do estado (ex.: SP).';
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({ ...form, zipCode: onlyDigits(form.zipCode), state: form.state.toUpperCase(), country: 'BR' });
  };

  return (
    <View style={{ gap: spacing.md }}>
      <TextField label="Nome do endereço (opcional)" value={form.label ?? ''} onChangeText={(v) => set('label', v)} placeholder="Casa, Trabalho…" maxLength={40} />
      <TextField label="CEP" value={form.zipCode} onChangeText={onCep} keyboardType="number-pad" maxLength={9} error={all.zipCode ?? all.cep} hint={cepNote ?? undefined} autoComplete="postal-code" />
      <TextField label="Rua" value={form.street} onChangeText={(v) => set('street', v)} error={all.street} maxLength={160} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField label="Número" value={form.number} onChangeText={(v) => set('number', v)} error={all.number} maxLength={20} />
        </View>
        <View style={{ flex: 2 }}>
          <TextField label="Complemento" value={form.complement ?? ''} onChangeText={(v) => set('complement', v)} maxLength={80} />
        </View>
      </View>
      <TextField label="Bairro" value={form.neighborhood} onChangeText={(v) => set('neighborhood', v)} error={all.neighborhood} maxLength={100} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 3 }}>
          <TextField label="Cidade" value={form.city} onChangeText={(v) => set('city', v)} error={all.city} maxLength={100} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="UF" value={form.state} onChangeText={(v) => set('state', v.toUpperCase().slice(0, 2))} error={all.state} autoCapitalize="characters" maxLength={2} />
        </View>
      </View>
      {!initial?.isDefault ? (
        <Checkbox checked={!!form.isDefault} onChange={(v) => set('isDefault', v)} accessibilityLabel="Usar como endereço principal">
          <UText variant="small">Usar como endereço principal</UText>
        </Checkbox>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button label={initial ? 'Salvar endereço' : 'Adicionar endereço'} variant="gold" loading={saving} onPress={submit} />
        <Button label="Cancelar" variant="ghost" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}
