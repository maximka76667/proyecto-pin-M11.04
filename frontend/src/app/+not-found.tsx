import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '@/components/localized-ui';
import { PrimaryButton } from '@/components/form-kit';
import { ExpensePalette as C } from '@/constants/expense-palette';

// Una dirección que no existe en la app. Antes salía la «Unmatched Route» de Expo, en inglés y
// con otro estilo (H27)
export default function NotFoundScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <MaterialCommunityIcons name="map-marker-question-outline" size={48} color={C.accent} />
        <Text accessibilityRole="header" style={styles.title}>
          Esta página no existe
        </Text>
        <Text style={styles.text}>
          Puede que el enlace esté mal copiado o que la página ya no exista.
        </Text>
        <View style={styles.button}>
          <PrimaryButton label="Ir al inicio" onPress={() => router.replace('/' as Href)} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 28,
  },
  title: {
    fontFamily: 'Aspekta',
    fontSize: 24,
    fontWeight: '700',
    color: C.text,
    textAlign: 'center',
  },
  text: {
    fontFamily: 'Aspekta',
    fontSize: 15,
    lineHeight: 22,
    color: C.secondary,
    textAlign: 'center',
  },
  button: { alignSelf: 'stretch', maxWidth: 360, width: '100%', marginTop: 8 },
});
