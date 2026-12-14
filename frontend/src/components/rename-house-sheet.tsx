import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import {
  FieldInput,
  FieldLabel,
  FormError,
  FormHeader,
  PrimaryButton,
} from '@/components/form-kit';
import { ApiError, api, errorMessage } from '@/lib/api';
import {
  HOUSEHOLD_NAME_MESSAGE,
  isValidHouseholdName,
  normalizeHouseholdName,
} from '@/lib/household-name';

// M6 · El administrador cambia el nombre de la casa (PATCH /apartments/:id, que solo deja al
// admin). Antes no había forma: quien se equivocaba al crearla se quedaba con el nombre
export function RenameHouseSheet({
  visible,
  apartmentId,
  currentName,
  onClose,
  onRenamed,
}: {
  visible: boolean;
  apartmentId: string;
  currentName: string;
  onClose: () => void;
  onRenamed: (name: string) => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} label="Cambiar el nombre de la casa" keyboard>
      {visible ? (
        <RenameHouseForm
          apartmentId={apartmentId}
          currentName={currentName}
          onClose={onClose}
          onRenamed={onRenamed}
        />
      ) : null}
    </BottomSheet>
  );
}

function RenameHouseForm({
  apartmentId,
  currentName,
  onClose,
  onRenamed,
}: {
  apartmentId: string;
  currentName: string;
  onClose: () => void;
  onRenamed: (name: string) => void;
}) {
  const [name, setName] = useState(currentName);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const next = normalizeHouseholdName(name);
    if (!isValidHouseholdName(next)) return setError(HOUSEHOLD_NAME_MESSAGE);
    if (next === currentName) return onClose();
    setSaving(true);
    setError('');
    try {
      await api('PATCH', `/apartments/${encodeURIComponent(apartmentId)}`, { name: next });
      onRenamed(next);
    } catch (e) {
      // El administrador ya tiene otra casa con ese nombre (índice único landlord + nombre)
      setError(
        e instanceof ApiError && e.status === 409
          ? 'Ya tienes una casa con ese nombre'
          : errorMessage(e),
      );
      setSaving(false);
    }
  };

  return (
    <View style={styles.body}>
      <FormHeader eyebrow="CASA" title="Cambiar nombre" onClose={onClose} disabled={saving} />
      <View style={styles.field}>
        <FieldLabel>Nombre de la casa</FieldLabel>
        <FieldInput
          value={name}
          onChangeText={(text) => {
            setName(text);
            if (error) setError('');
          }}
          maxLength={50}
          placeholder="Casa de María-José"
          accessibilityLabel="Nombre de la casa"
          onSubmitEditing={() => void save()}
        />
      </View>
      <FormError>{error}</FormError>
      <PrimaryButton label="Guardar nombre" onPress={() => void save()} loading={saving} />
    </View>
  );
}

const styles = StyleSheet.create({
  // BottomSheet no pone relleno: el margen lo da cada hoja (igual que el formulario de tareas)
  body: { gap: 16, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28 },
  field: { gap: 8 },
});
