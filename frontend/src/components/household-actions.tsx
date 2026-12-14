import { router } from 'expo-router';
import { useState } from 'react';

import { ConfirmDialog } from '@/components/confirm-dialog';
import type { ToastTone } from '@/components/toast';
import { setCurrentSessionIds, USER_ID } from '@/constants/dev-session';
import { api, errorMessage } from '@/lib/api';
import { rememberLeftHousehold } from '@/lib/left-household';

// La casa del usuario tal como la devuelve GET /apartments (UT1017). members_count cuenta
// también al usuario
export type HouseholdInfo = {
  id: string;
  name: string;
  members_count: number;
  is_admin: boolean;
  address?: string;
  // Quién administra la casa (UT1701), para enseñar el rol de cada miembro
  admin_id?: string | null;
};

// PA-1017.04. El backend responde 409 con el mismo texto si alguien se salta la app. Si es la
// única persona de la casa sí puede salir: la casa se elimina
const ANTES_DA_EL_ROL = 'Antes de salir, da el rol de administrador a otro miembro';

type Options = {
  // Mensaje para el aviso de la pantalla
  onNotice: (text: string, tone?: ToastTone) => void;
};

// UT1017 · Abandonar la casa, desde el menú ⋮ del Perfil. leave() abre la confirmación;
// `element` (el diálogo) va en la pantalla. Dar el rol de administrador está en Miembros
export function useHouseholdActions({ onNotice }: Options) {
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // PA-1017.04: el administrador no sale sin dar antes su rol a otro miembro
  const leave = (info: HouseholdInfo) => {
    setHousehold(info);
    if (info.is_admin && info.members_count > 1) {
      onNotice(ANTES_DA_EL_ROL, 'info');
      return;
    }
    setConfirmLeave(true);
  };

  // PA-1017.02. Si tiene deudas pendientes el backend responde 409 con el motivo (PA-1017.03)
  const confirmLeaving = () => {
    if (!household) return;
    setLeaving(true);
    void api('POST', `/apartments/${encodeURIComponent(household.id)}/leave`)
      .then(() => {
        setConfirmLeave(false);
        // Sin esperar al siguiente /auth/me: las pantallas dejan de usar el id de la casa (F7)
        setCurrentSessionIds(USER_ID);
        // Una persona solo vive en un piso: sin casa no queda nada que hacer en las pestañas.
        // Va directo a crear un hogar o unirse a otro, que no enseña la barra de abajo
        rememberLeftHousehold(household.name);
        router.replace('/household');
      })
      .catch((e: unknown) => onNotice(errorMessage(e), 'error'))
      .finally(() => {
        setLeaving(false);
        setConfirmLeave(false);
      });
  };

  const element = (
    <ConfirmDialog
      visible={confirmLeave}
      title={`Abandonar ${household?.name ?? 'la casa'}`}
      message={
        household?.members_count === 1
          ? 'Eres la única persona de la casa: se eliminará con todas sus tareas, gastos e historial. ¿Seguro que quieres abandonarla?'
          : '¿Seguro que quieres abandonar esta casa?'
      }
      confirmLabel="Abandonar"
      icon="logout"
      loading={leaving}
      onCancel={() => setConfirmLeave(false)}
      onConfirm={confirmLeaving}
    />
  );

  return { leave, element };
}
