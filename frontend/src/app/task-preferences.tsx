import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast, useToast } from '@/components/toast';
import { BackButton } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Theme } from '@/constants/theme';
import { api, errorMessage, getCurrentUser, hasAuthToken } from '@/lib/api';
import { useChoreIcons } from '@/lib/chore-icons';

const FONT = 'Aspekta';

type PreferenceType = 'prefer' | 'indifferent' | 'avoid';

type TaskWithPreference = {
  id: string;
  apartment_id: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  category: string;
  priority: string;
  frequency: string;
  preference: PreferenceType;
};

function getChoreIcon(
  title: string,
  category?: string,
): keyof typeof MaterialCommunityIcons.glyphMap {
  const t = title.toLowerCase();
  if (t.includes('cocin') || t.includes('comid')) return 'pot-steam-outline';
  if (t.includes('plat') || t.includes('lavar') || t.includes('vajill'))
    return 'silverware-fork-knife';
  if (t.includes('baño') || t.includes('ducha') || t.includes('aseo')) return 'bathtub-outline';
  if (t.includes('barr') || t.includes('freg') || t.includes('suelo')) return 'broom';
  if (t.includes('basur') || t.includes('recicl')) return 'trash-can-outline';
  if (category === 'cleaning') return 'broom';
  if (category === 'maintenance') return 'tools';
  if (category === 'shopping') return 'cart-outline';
  return 'dots-horizontal';
}

const PREFERENCE_OPTIONS: { value: PreferenceType; label: string }[] = [
  { value: 'prefer', label: 'Prefiero' },
  { value: 'indifferent', label: 'Indiferente' },
  { value: 'avoid', label: 'Prefiero evitar' },
];

export type TaskPreferencesViewProps = {
  apartmentId?: string;
  onBack?: () => void;
  showBackButton?: boolean;
};

export function TaskPreferencesView({
  apartmentId: propApartmentId,
  onBack,
  showBackButton = true,
}: TaskPreferencesViewProps) {
  const customIcons = useChoreIcons();
  const [apartmentId, setApartmentId] = useState<string | null>(propApartmentId ?? null);
  // La casa ya resuelta, fuera de las dependencias de loadPreferences: al guardarla en el estado
  // cambiaba loadPreferences y useFocusEffect repetía el GET (F15)
  const apartmentIdRef = useRef<string | null>(propApartmentId ?? null);
  // Hay cambios sin guardar: al volver a la pantalla, la carga no los pisa (F15)
  const dirtyRef = useRef(false);
  const [tasks, setTasks] = useState<TaskWithPreference[]>([]);
  const [preferences, setPreferences] = useState<Record<string, PreferenceType>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  const loadPreferences = useCallback(async () => {
    if (!hasAuthToken()) {
      router.replace('/auth' as Href);
      return;
    }

    setLoading(true);
    setError('');

    try {
      let targetAptId = propApartmentId ?? apartmentIdRef.current;
      if (!targetAptId) {
        const user = await getCurrentUser();
        targetAptId = user.user_apartments[0]?.apartment_id ?? null;
        apartmentIdRef.current = targetAptId;
        setApartmentId(targetAptId);
      }

      if (!targetAptId) {
        setError('No se ha encontrado ninguna casa asociada a tu cuenta.');
        setLoading(false);
        return;
      }

      const data = (await api(
        'GET',
        `/tasks/preferences?apartment_id=${encodeURIComponent(targetAptId)}`,
      )) as TaskWithPreference[];

      setTasks(data);

      const initialPrefs: Record<string, PreferenceType> = {};
      for (const t of data) {
        initialPrefs[t.id] = t.preference || 'indifferent';
      }
      // Con cambios sin guardar se quedan los elegidos aquí; lo del servidor solo rellena las
      // tareas nuevas
      setPreferences((prev) => {
        if (!dirtyRef.current) return initialPrefs;
        const merged = { ...initialPrefs };
        for (const t of data) {
          if (prev[t.id]) merged[t.id] = prev[t.id];
        }
        return merged;
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [propApartmentId]);

  useFocusEffect(
    useCallback(() => {
      void loadPreferences();
    }, [loadPreferences]),
  );

  const goBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/chores/tasks' as Href);
    }
  };

  const handleSelectPreference = (taskId: string, val: PreferenceType) => {
    dirtyRef.current = true;
    setPreferences((prev) => ({
      ...prev,
      [taskId]: val,
    }));
  };

  const handleSave = async () => {
    if (!apartmentId) return;
    setSaving(true);
    setError('');

    try {
      const payload = {
        apartment_id: apartmentId,
        preferences: Object.entries(preferences).map(([task_id, preference]) => ({
          task_id,
          preference,
        })),
      };

      await api('PUT', '/tasks/preferences', payload);
      dirtyRef.current = false;
      toast.show('Preferencias guardadas correctamente');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          {showBackButton ? <BackButton onPress={goBack} /> : null}
          <Text style={styles.title} accessibilityRole="header">
            PREFERENCIAS
          </Text>
          <Text style={styles.subtitle}>
            Cuéntanos qué te gusta hacer y qué prefieres evitar en casa.
          </Text>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <LoadingIndicator size="large" color={C.accent} />
          </View>
        ) : error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <HoverPressable
              accessibilityRole="button"
              onPress={() => void loadPreferences()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}>
              <Text style={styles.retryBtnText}>Reintentar</Text>
            </HoverPressable>
          </View>
        ) : tasks.length === 0 ? (
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons
              name="checkbox-blank-off-outline"
              size={34}
              color={C.secondary}
            />
            <Text style={styles.emptyTitle}>No hay tareas registradas</Text>
            <Text style={styles.emptySubtitle}>
              Crea tareas para tu casa en la pantalla de Tareas para poder elegir tus preferencias.
            </Text>
          </View>
        ) : (
          <View style={styles.tasksList}>
            {tasks.map((task) => {
              const currentPref = preferences[task.id] ?? 'indifferent';
              const iconName = customIcons[task.id] ?? getChoreIcon(task.title, task.category);

              return (
                <View key={task.id} style={styles.taskCard}>
                  <View style={styles.taskTitleRow}>
                    <View style={styles.taskIconBadge}>
                      <MaterialCommunityIcons name={iconName} size={18} color={C.accent} />
                    </View>
                    <Text style={styles.taskTitle}>{task.title}</Text>
                  </View>

                  <View style={styles.segmentedContainer}>
                    {PREFERENCE_OPTIONS.map((opt) => {
                      const isSelected = currentPref === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          accessibilityRole="button"
                          aria-pressed={isSelected}
                          onPress={() => handleSelectPreference(task.id, opt.value)}
                          style={({ pressed }) => [
                            styles.segmentButton,
                            isSelected && styles.segmentButtonSelected,
                            pressed && styles.pressed,
                          ]}>
                          {isSelected ? (
                            <MaterialCommunityIcons
                              name="check"
                              size={14}
                              color={C.onPrimary}
                              style={styles.checkIcon}
                            />
                          ) : null}
                          <Text
                            style={[
                              styles.segmentButtonText,
                              isSelected && styles.segmentButtonTextSelected,
                            ]}
                            numberOfLines={1}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {tasks.length > 0 && !loading ? (
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Guardar preferencias"
            disabled={saving}
            onPress={() => void handleSave()}
            style={({ pressed, hovered }) => [
              styles.saveButton,
              hovered && !saving && styles.saveButtonHover,
              saving && styles.saveButtonDisabled,
              pressed && styles.pressed,
            ]}>
            {saving ? (
              <LoadingIndicator size="small" color={C.onPrimary} />
            ) : (
              <Text style={styles.saveButtonText}>Guardar preferencias</Text>
            )}
          </HoverPressable>
        ) : null}
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 22 + 32) */}
        <BottomNavSpacer overlap={54} />
      </ScrollView>

      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={3000}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

export default function TaskPreferencesScreen() {
  const { apartment_id: paramApartmentId } = useLocalSearchParams<{ apartment_id?: string }>();
  return <TaskPreferencesView apartmentId={paramApartmentId} />;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 22,
  },
  header: { gap: 6 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    color: C.text,
  },
  tasksList: { gap: 12 },
  taskCard: {
    gap: 12,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  taskTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  taskIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
  },
  taskTitle: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '500',
    color: C.text,
  },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: Theme.surfaceBehind,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  segmentButtonSelected: {
    backgroundColor: C.accent,
  },
  checkIcon: { marginRight: 4 },
  segmentButtonText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: C.secondary,
  },
  segmentButtonTextSelected: {
    color: C.onPrimary,
    fontWeight: '600',
  },
  saveButton: {
    alignSelf: 'center',
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 26,
    borderRadius: 21,
    backgroundColor: C.accent,
  },
  saveButtonHover: { transform: [{ scale: 1.04 }], ...LIME_GLOW },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '600',
    color: C.onPrimary,
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    gap: 12,
    padding: 20,
    alignItems: 'center',
    borderRadius: 18,
    backgroundColor: C.surface,
  },
  errorText: {
    fontFamily: FONT,
    fontSize: 14,
    color: C.error,
    textAlign: 'center',
  },
  retryBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: C.accent,
  },
  retryBtnText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '600',
    color: C.onPrimary,
  },
  emptyBox: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  emptyTitle: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '600',
    color: C.text,
  },
  emptySubtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
    textAlign: 'center',
  },
  pressed: { opacity: 0.75 },
});
