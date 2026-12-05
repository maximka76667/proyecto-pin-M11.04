import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ToastTone } from '@/components/toast';
import { LoadingIndicator } from '@/components/loading-indicator';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { Palette } from '@/constants/onboarding';
import { api, errorMessage, type Member } from '@/lib/api';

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

export function personasText(count: number) {
  return count === 1 ? '1 persona' : `${count} personas`;
}

export function roleText(household: HouseholdInfo) {
  return household.is_admin ? 'Administras' : 'Miembro';
}

type Options = {
  // Después de dar el rol, para volver a cargar el perfil
  onChanged: () => void;
  // Mensaje para el Snackbar de la pantalla
  onNotice: (text: string, tone?: ToastTone) => void;
};

// UT1017 · Menú ⋮ de la casa en el perfil: dar el rol de administrador y abandonar la casa.
// open() se llama al tocar la casa; `element` (el menú, el selector y las confirmaciones) va
// en la pantalla
export function useHouseholdActions({ onChanged, onNotice }: Options) {
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [newAdmin, setNewAdmin] = useState<Member | null>(null);
  const [giving, setGiving] = useState(false);

  const open = (info: HouseholdInfo) => {
    setHousehold(info);
    setMenuOpen(true);
  };

  const leave = () => {
    if (!household) return;
    setMenuOpen(false);
    // PA-1017.04: el administrador no sale sin dar antes su rol a otro miembro
    if (household.is_admin && household.members_count > 1) {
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
        // Una persona solo vive en un piso: sin casa no queda nada que hacer en las pestañas.
        // Va directo a crear un hogar o unirse a otro, que no enseña la barra de abajo
        router.replace({ pathname: '/household', params: { left: household.name } });
      })
      .catch((e: unknown) => onNotice(errorMessage(e), 'error'))
      .finally(() => {
        setLeaving(false);
        setConfirmLeave(false);
      });
  };

  // PA-1017.05: elige a quién darle el rol entre los demás miembros
  const chooseNewAdmin = () => {
    if (!household) return;
    setMenuOpen(false);
    setMembers(null);
    setPickerOpen(true);
    void (
      api('GET', `/apartments/${encodeURIComponent(household.id)}/members`) as Promise<Member[]>
    )
      .then((list) => setMembers(list.filter((member) => !member.isCurrentUser)))
      .catch((e: unknown) => {
        setPickerOpen(false);
        onNotice(errorMessage(e), 'error');
      });
  };

  const pick = (member: Member) => {
    setPickerOpen(false);
    setNewAdmin(member);
  };

  const giveRole = () => {
    if (!household || !newAdmin) return;
    setGiving(true);
    void api('POST', `/apartments/${encodeURIComponent(household.id)}/admin`, {
      user_id: newAdmin.id,
    })
      .then(() => {
        onNotice(`${newAdmin.full_name} ahora administra la casa`);
        onChanged();
      })
      .catch((e: unknown) => onNotice(errorMessage(e), 'error'))
      .finally(() => {
        setGiving(false);
        setNewAdmin(null);
      });
  };

  const element = (
    <>
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        {household ? (
          <>
            <Text style={styles.title}>{household.name}</Text>
            <Text style={styles.subtitle}>
              {personasText(household.members_count)} · {roleText(household)}
            </Text>
            {/* Solo el administrador ve esta opción, y solo si hay alguien más en la casa */}
            {household.is_admin && household.members_count > 1 ? (
              <Action
                icon="account-key-outline"
                label="Dar rol de administrador"
                onPress={chooseNewAdmin}
              />
            ) : null}
            <Action icon="logout" label="Abandonar" destructive onPress={leave} />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={pickerOpen} onClose={() => setPickerOpen(false)}>
        <Text style={styles.title}>Dar rol de administrador</Text>
        <Text style={styles.subtitle}>Elige quién administrará {household?.name}.</Text>
        {members === null ? (
          <LoadingIndicator size="medium" color={Palette.primary} style={styles.loading} />
        ) : members.length === 0 ? (
          <Text style={styles.subtitle}>No hay nadie más en la casa.</Text>
        ) : (
          <ScrollView style={styles.memberList} showsVerticalScrollIndicator={false}>
            {members.map((member) => (
              <Pressable
                key={member.id}
                onPress={() => pick(member)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.member, pressed && styles.pressed]}>
                {member.avatar_url ? (
                  <Image source={{ uri: member.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {member.full_name.trim().charAt(0).toUpperCase() || '?'}
                    </Text>
                  </View>
                )}
                <Text style={styles.memberName} numberOfLines={1}>
                  {member.full_name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </Sheet>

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

      <ConfirmDialog
        visible={newAdmin !== null}
        tone="primary"
        title={`¿Dar el rol de administrador a ${newAdmin?.full_name ?? ''}?`}
        message="Dejarás de administrar esta casa."
        confirmLabel="Dar rol"
        icon="account-key-outline"
        loading={giving}
        onCancel={() => setNewAdmin(null)}
        onConfirm={giveRole}
      />
    </>
  );

  // leave() abre directamente «Abandonar la casa» con la casa indicada (menú ⋮ del Perfil)
  const leaveFrom = (info: HouseholdInfo) => {
    setHousehold(info);
    if (info.is_admin && info.members_count > 1) {
      onNotice(ANTES_DA_EL_ROL, 'info');
      return;
    }
    setConfirmLeave(true);
  };

  return { open, leave: leaveFrom, element };
}

// Hoja que sube desde abajo, como la de los gastos (expense-sheet.tsx)
function Sheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <View style={styles.handle} />
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Action({
  icon,
  label,
  destructive,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <View style={[styles.itemIcon, destructive && styles.itemIconDanger]}>
        <MaterialCommunityIcons
          name={icon}
          size={20}
          color={destructive ? Palette.error : Palette.primary}
        />
      </View>
      <Text style={[styles.itemText, destructive && styles.itemTextDanger]}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={21} color={Palette.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(31,42,36,0.45)',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '90%',
    gap: 8,
    padding: 24,
    paddingTop: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: Palette.background,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    marginBottom: 16,
    borderRadius: 999,
    backgroundColor: Palette.border,
  },
  title: { fontSize: 19, fontWeight: '800', color: Palette.text },
  subtitle: { fontSize: 14, color: Palette.textSecondary, marginBottom: 8 },
  loading: { marginVertical: 16 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: Palette.surface,
  },
  itemIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: Palette.mint,
  },
  itemIconDanger: { backgroundColor: '#F9E4E0' },
  itemText: { flex: 1, fontSize: 16, fontWeight: '700', color: Palette.text },
  itemTextDanger: { color: Palette.error },
  memberList: { maxHeight: 320 },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 14,
    backgroundColor: Palette.surface,
  },
  avatar: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: Palette.peach,
  },
  avatarText: { fontSize: 14, fontWeight: '700', color: Palette.text },
  memberName: { flex: 1, fontSize: 15, fontWeight: '700', color: Palette.text },
  pressed: { opacity: 0.7 },
});
