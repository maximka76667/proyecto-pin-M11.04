import { router, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/localized-ui';
import { BackButton } from '@/components/back-button';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { hasAuthToken } from '@/lib/api';

const FONT = 'Aspekta';

// M11 · Política de privacidad. La piden el RGPD, Google Play y la App Store. Se abre sin sesión
// (desde el registro) y con ella (desde Perfil): está en PUBLIC_PATHS (lib/navigation.ts).
//
// BORRADOR: el texto lo escribió Claude a partir de lo que guarda el backend (schema.prisma) y
// lo tiene que revisar el equipo antes de publicar la app en las tiendas, sobre todo quién es el
// responsable y cómo contactar con él
const SECCIONES: { titulo: string; parrafos: string[] }[] = [
  {
    titulo: 'Qué datos guardamos',
    parrafos: [
      'Tu cuenta: nombre, correo, la contraseña cifrada (nunca en claro) y, si la pones, tu foto.',
      'Tu casa: su nombre, su dirección y quién vive en ella.',
      'Lo que haces en la app: tareas, turnos y puntos, gastos y pagos, documentos y notas que subes, tu disponibilidad y tus preferencias de tareas.',
      'Si conectas Google Calendar, las horas en las que estás ocupado, para no darte tareas a esas horas.',
      'Los avisos que te mandamos y, en el móvil, el identificador para enviarte notificaciones.',
    ],
  },
  {
    titulo: 'Para qué los usamos',
    parrafos: [
      'Solo para que la app funcione: repartir las tareas, calcular quién debe a quién, guardar los documentos de la casa y avisarte de lo que te toca.',
      'No los usamos para publicidad ni los vendemos.',
    ],
  },
  {
    titulo: 'Quién puede verlos',
    parrafos: [
      'Las personas de tu casa ven lo que compartes en ella: tu nombre y tu foto, tus tareas, los gastos en los que participas, los documentos y las notas.',
      'Para funcionar usamos estos servicios: Supabase (base de datos y archivos), Vercel (la versión web), Expo (notificaciones en el móvil), Google (entrar con Google y el calendario, si lo eliges) y Gmail (los correos de la app).',
    ],
  },
  {
    titulo: 'Cuánto tiempo',
    parrafos: [
      'Mientras tengas cuenta. Si sales de una casa, tus gastos y turnos antiguos se quedan en ella, porque forman parte de las cuentas de los demás.',
    ],
  },
  {
    titulo: 'Tus derechos',
    parrafos: [
      'Puedes ver y corregir tus datos en Perfil, y cambiar tu correo y tu contraseña.',
      'Puedes eliminar tu cuenta en Perfil → «Eliminar mi cuenta» (antes tienes que salir de tu casa). Se borran tu correo, tu foto, tus sesiones, tus avisos, tu calendario y tus notas; en los gastos y turnos antiguos de la casa saldrás como «Usuario eliminado».',
    ],
  },
];

export default function PrivacyScreen() {
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace((hasAuthToken() ? '/profile' : '/auth') as Href);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.column}>
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" style={styles.title}>
            Política de privacidad
          </Text>
          <Text style={styles.updated}>Última actualización: diciembre de 2026</Text>
          {SECCIONES.map((seccion) => (
            <View key={seccion.titulo} style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {seccion.titulo}
              </Text>
              {seccion.parrafos.map((parrafo) => (
                <Text key={parrafo} style={styles.text}>
                  {parrafo}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 16 },
  title: { fontFamily: FONT, fontSize: 28, fontWeight: '600', color: C.text, marginTop: 8 },
  updated: { fontFamily: FONT, fontSize: 13, color: C.textSecondary },
  section: { gap: 8 },
  sectionTitle: { fontFamily: FONT, fontSize: 18, fontWeight: '600', color: C.text },
  text: { fontFamily: FONT, fontSize: 15, lineHeight: 22, color: C.secondary },
});
