import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable, Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LANGUAGES, setAppLanguage, useAppLanguage, type AppLanguage } from '@/lib/language';
import { api } from '@/lib/api';

export default function LanguageScreen() {
  const currentLanguage = useAppLanguage();
  const [selectedLanguage, setSelectedLanguage] = useState(currentLanguage);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const selectedOption = LANGUAGES.find(({ code }) => code === selectedLanguage);

  async function saveLanguage() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const profile = (await api('PATCH', '/users/me', {
        preferred_language: selectedLanguage,
      })) as { preferred_language?: AppLanguage };
      setAppLanguage(profile.preferred_language ?? selectedLanguage);
      setMessage('Idioma guardado');
    } catch {
      setError('No se ha podido guardar el idioma. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/profile' as Href);
          }}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="chevron-left" size={28} color={C.text} />
        </Pressable>

        <Text style={styles.title} accessibilityRole="header">
          IDIOMA
        </Text>
        <Text style={styles.subtitle}>Selecciona el idioma de la aplicación</Text>

        <View style={styles.options}>
          {LANGUAGES.map(({ code, label }) => {
            const selected = code === selectedLanguage;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                onPress={() => setSelectedLanguage(code)}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.selectedOption,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.optionLabel}>{label}</Text>
                <View style={[styles.radio, selected && styles.radioSelected]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {selectedOption && !selectedOption.translated ? (
          <Text style={styles.note}>
            Valenciano, polaco y ruso aún no están traducidos; la interfaz se mostrará en español.
          </Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={() => void saveLanguage()}
          style={({ pressed }) => [styles.saveButton, (pressed || saving) && styles.pressed]}>
          <Text style={styles.saveButtonText}>{saving ? 'Guardando...' : 'Guardar idioma'}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const FONT = 'Aspekta';

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
    gap: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  title: {
    marginTop: 16,
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '700',
    lineHeight: 42,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 16,
    color: C.secondary,
  },
  options: { gap: 12, marginTop: 24 },
  option: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 36,
    backgroundColor: C.surface,
  },
  selectedOption: { borderColor: C.accent },
  optionLabel: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '500',
    color: C.text,
  },
  radio: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: C.secondary,
    borderRadius: 13,
  },
  radioSelected: { borderColor: C.accent },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.accent },
  note: {
    marginTop: 8,
    fontFamily: FONT,
    fontSize: 13,
    lineHeight: 19,
    color: C.secondary,
  },
  error: { fontFamily: FONT, fontSize: 13, color: C.error },
  message: { fontFamily: FONT, fontSize: 13, color: C.accent },
  saveButton: {
    alignSelf: 'center',
    marginTop: 28,
    paddingHorizontal: 26,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: C.accent,
    borderRadius: 28,
    backgroundColor: C.surface,
  },
  saveButtonText: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '500',
    color: C.text,
  },
  pressed: { opacity: 0.72 },
});
