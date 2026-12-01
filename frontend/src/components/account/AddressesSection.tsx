import { MapPin, Pencil, Star, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, friendlyError } from '../../services/api';
import { addAddress, deleteAddress, makeDefaultAddress, updateAddress, type Address, type User } from '../../services/auth';
import { useAuth } from '../../state/auth';
import { makeStyles, useColors } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatCEP } from '../../utils/validators';
import { Button } from '../ui/Button';
import { UText } from '../ui/UText';
import { AddressForm } from './AddressForm';
import { Notice, Panel } from './Panel';

/** Endereços de entrega (até 5). O principal é usado por padrão no checkout. */
export function AddressesSection() {
  const styles = useStyles();
  const colors = useColors();
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  if (!user) return null;

  const run = async (id: string | null, fn: () => Promise<User>, ok: string) => {
    setBusyId(id);
    setNotice(null);
    try {
      setUser(await fn());
      setNotice({ kind: 'ok', text: ok });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setServerErrors(e.fieldErrors);
      setNotice({ kind: 'error', text: friendlyError(e) });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const submit = async (address: Address) => {
    setSaving(true);
    setServerErrors(undefined);
    const isNew = editing === 'new';
    const done = await run(
      null,
      () => (isNew ? addAddress(address) : updateAddress((editing as Address).id!, address)),
      isNew ? 'Endereço adicionado.' : 'Endereço atualizado.',
    );
    setSaving(false);
    if (done) setEditing(null);
  };

  if (editing) {
    return (
      <Panel title={editing === 'new' ? 'Novo endereço' : 'Editar endereço'}>
        <AddressForm
          initial={editing === 'new' ? undefined : editing}
          saving={saving}
          serverErrors={serverErrors}
          onSubmit={submit}
          onCancel={() => {
            setEditing(null);
            setServerErrors(undefined);
          }}
        />
        <Notice kind={notice?.kind ?? 'ok'} text={notice?.kind === 'error' ? notice.text : null} />
      </Panel>
    );
  }

  return (
    <Panel
      title="Endereços"
      description="O endereço principal já vem escolhido no checkout."
      right={
        user.addresses.length < 5 ? (
          <Button label="Novo endereço" variant="outline" onPress={() => setEditing('new')} />
        ) : undefined
      }
    >
      <Notice kind={notice?.kind ?? 'ok'} text={notice?.text} />
      <View style={styles.grid}>
        {user.addresses.map((a) => (
          <View key={a.id} style={[styles.card, a.isDefault && styles.cardDefault]}>
            <View style={styles.row}>
              <MapPin size={16} color={colors.gold} />
              <UText variant="title" style={{ flex: 1 }}>
                {a.label || 'Endereço'}
              </UText>
              {a.isDefault ? (
                <UText variant="caption" color={colors.gold}>
                  Principal
                </UText>
              ) : null}
            </View>
            <UText variant="small">
              {a.street}, {a.number}
              {a.complement ? ` – ${a.complement}` : ''}
              {'\n'}
              {a.neighborhood} · {a.city}/{a.state}
              {'\n'}CEP {formatCEP(a.zipCode)}
            </UText>
            {confirmId === a.id ? (
              <View style={styles.actions}>
                <UText variant="small" color={colors.danger}>
                  Remover este endereço?
                </UText>
                <Button
                  label="Remover"
                  variant="outline"
                  loading={busyId === a.id}
                  onPress={() => run(a.id!, () => deleteAddress(a.id!), 'Endereço removido.').then(() => setConfirmId(null))}
                />
                <Button label="Manter" variant="ghost" onPress={() => setConfirmId(null)} />
              </View>
            ) : (
              <View style={styles.actions}>
                <Action icon={Pencil} label="Editar" onPress={() => setEditing(a)} />
                {!a.isDefault ? (
                  <Action
                    icon={Star}
                    label={busyId === a.id ? 'Salvando…' : 'Tornar principal'}
                    onPress={() => run(a.id!, () => makeDefaultAddress(a.id!), 'Endereço principal alterado.')}
                  />
                ) : null}
                {user.addresses.length > 1 ? (
                  <Action icon={Trash2} label="Remover" danger onPress={() => setConfirmId(a.id!)} />
                ) : null}
              </View>
            )}
          </View>
        ))}
      </View>
    </Panel>
  );
}

function Action({ icon: Icon, label, onPress, danger }: { icon: typeof Pencil; label: string; onPress: () => void; danger?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const color = danger ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      style={({ hovered }: { hovered?: boolean }) => [styles.action, hovered && styles.actionHover]}
    >
      <Icon size={14} color={color} />
      <UText variant="label" color={color}>
        {label}
      </UText>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: {
    flexGrow: 1,
    flexBasis: 260,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ink,
  },
  cardDefault: { borderColor: colors.goldLine },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  actionHover: { borderColor: colors.text },
}));
