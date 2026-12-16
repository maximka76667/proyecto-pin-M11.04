import { router, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/localized-ui';
import { BackButton } from '@/components/back-button';
import { PrimaryButton } from '@/components/form-kit';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { hasAuthToken } from '@/lib/api';

const FONT = 'Aspekta';

// M11 · Política de privacidad. La piden el RGPD (art. 13: hay que informar antes de recoger los
// datos), Google Play y la App Store. Se abre sin sesión (desde el registro) y con ella (desde
// Perfil): está en PUBLIC_PATHS (lib/navigation.ts).
//
// Redactada a partir de lo que guarda y envía el backend (schema.prisma, escáner, calendario,
// eliminar la cuenta). Si cambia lo que se guarda o a quién se envía, hay que cambiar esto también
// y la fecha de «Última actualización». Cada frase es, tal cual, una clave de traducción
// (lib/i18n/es-keys.ts y los otros cinco idiomas): si cambia una coma, hay que cambiarla allí
const INTRO =
  'Esta política informa sobre el tratamiento de los datos personales de quienes utilizan JOMIS, conforme al Reglamento (UE) 2016/679, General de Protección de Datos (RGPD), y a la Ley Orgánica 3/2018, de Protección de Datos Personales y garantía de los derechos digitales (LOPDGDD).';

const SECCIONES: { titulo: string; parrafos: string[] }[] = [
  {
    titulo: 'Responsable del tratamiento',
    parrafos: [
      'El responsable del tratamiento de los datos personales es el equipo de desarrollo de JOMIS.',
      'Para cualquier cuestión relacionada con la privacidad o con el ejercicio de sus derechos, el usuario puede escribir a jomis.hogar@gmail.com.',
    ],
  },
  {
    titulo: 'Datos que se tratan',
    parrafos: [
      'Datos de identificación y contacto: nombre, dirección de correo electrónico, credenciales de acceso, fotografía de perfil si el usuario la añade y, si inicia sesión con Google, el identificador de su cuenta de Google.',
      'Datos del hogar: nombre y dirección del hogar y relación de sus miembros.',
      'Datos de uso del servicio: tareas, turnos y puntuaciones; gastos, deudas y pagos; documentos y notas incorporados al hogar; disponibilidad horaria y preferencias de tareas; y notificaciones enviadas.',
      'Datos de Google Calendar, solo si el usuario conecta su calendario: fecha, hora y título de sus eventos. El título solo lo ve el propio usuario; para los demás miembros del hogar, esos intervalos únicamente figuran como no disponibles.',
      'Imágenes de tiques de compra, solo si el usuario utiliza el escáner: se procesan para extraer los productos y los importes y no se conservan.',
      'Identificador del dispositivo para el envío de notificaciones, solo si el usuario las autoriza.',
      'Datos técnicos de conexión, como la dirección IP, que se utilizan de forma temporal para proteger el servicio frente a usos abusivos.',
    ],
  },
  {
    titulo: 'Finalidades y base jurídica',
    parrafos: [
      'Prestar el servicio que el usuario solicita al registrarse: gestionar su cuenta y su hogar, organizar el reparto de tareas, calcular los gastos compartidos, conservar los documentos del hogar y enviar las comunicaciones propias del servicio, como la verificación del correo, la recuperación de la contraseña y los avisos de seguridad. La base jurídica es la ejecución del contrato de prestación del servicio (art. 6.1.b del RGPD).',
      'Ofrecer las funciones opcionales: la conexión con Google Calendar, el escáner de tiques y las notificaciones en el dispositivo. La base jurídica es el consentimiento del usuario (art. 6.1.a del RGPD), que se presta al activar o utilizar cada función y puede retirarse en cualquier momento desconectando el calendario, dejando de utilizar el escáner o revocando el permiso de notificaciones, sin que ello afecte a la licitud del tratamiento previo.',
      'Garantizar la seguridad del servicio y prevenir usos abusivos. La base jurídica es el interés legítimo del responsable (art. 6.1.f del RGPD).',
      'Los datos no se utilizan con fines publicitarios ni se ceden a terceros con fines comerciales.',
    ],
  },
  {
    titulo: 'Destinatarios y encargados del tratamiento',
    parrafos: [
      'Los demás miembros del hogar pueden consultar la información que se comparte en él: nombre y fotografía, tareas y turnos, gastos en los que el usuario participa, documentos y notas.',
      'Para prestar el servicio, JOMIS recurre a proveedores que tratan los datos por cuenta del responsable, en calidad de encargados del tratamiento: Supabase (base de datos y almacenamiento de archivos), Vercel (alojamiento de la versión web), Expo (envío de notificaciones) y Google (inicio de sesión con Google, Google Calendar y envío de correos electrónicos mediante Gmail).',
      'Cuando el usuario utiliza el escáner de tiques, la imagen se envía a Google Gemini para extraer su contenido y, si este servicio no está disponible, a OpenRouter, que la remite a un proveedor de modelos de inteligencia artificial.',
      'Fuera de estos supuestos, los datos solo se comunicarán a terceros cuando exista una obligación legal.',
    ],
  },
  {
    titulo: 'Transferencias internacionales',
    parrafos: [
      'Algunos de estos proveedores tienen su sede en Estados Unidos o pueden tratar los datos fuera del Espacio Económico Europeo. Estas transferencias se realizan con las garantías previstas en el RGPD: la adhesión del proveedor al Marco de Privacidad de Datos UE-EE. UU. o, en su defecto, las cláusulas contractuales tipo aprobadas por la Comisión Europea.',
    ],
  },
  {
    titulo: 'Plazo de conservación',
    parrafos: [
      'Los datos se conservan mientras la cuenta del usuario permanezca activa.',
      'Cuando el usuario abandona un hogar, los gastos, pagos y turnos en los que participó, así como los documentos que incorporó, se mantienen en él, ya que forman parte de la gestión común de los demás miembros.',
      'Cuando el usuario elimina su cuenta, se suprimen su correo electrónico, su fotografía, sus sesiones, la conexión con su calendario, su disponibilidad, sus preferencias, sus notificaciones y sus notas. Sus gastos, pagos y turnos anteriores se conservan sin su nombre ni su correo, con la mención «Usuario eliminado», para no alterar las cuentas de los demás miembros del hogar.',
    ],
  },
  {
    titulo: 'Derechos del usuario',
    parrafos: [
      'El usuario puede ejercer en cualquier momento los derechos de acceso, rectificación, supresión, oposición, limitación del tratamiento y portabilidad de sus datos, así como retirar el consentimiento prestado.',
      'Desde el apartado Perfil de la aplicación puede consultar y rectificar sus datos y eliminar su cuenta. Para ejercer cualquier otro derecho, puede escribir a jomis.hogar@gmail.com indicando el derecho que desea ejercer.',
      'Si considera que el tratamiento de sus datos no se ajusta a la normativa, puede presentar una reclamación ante la Agencia Española de Protección de Datos (www.aepd.es).',
    ],
  },
  {
    titulo: 'Edad mínima',
    parrafos: [
      'Para registrarse en JOMIS es necesario tener al menos 14 años, conforme al artículo 7 de la LOPDGDD. Los menores de esa edad solo pueden utilizar el servicio con el consentimiento de quien ejerza su patria potestad o tutela.',
    ],
  },
  {
    titulo: 'Seguridad',
    parrafos: [
      'JOMIS aplica las medidas técnicas y organizativas adecuadas para proteger los datos personales frente a su pérdida, uso indebido o acceso no autorizado.',
    ],
  },
  {
    titulo: 'Cambios en esta política',
    parrafos: [
      'Esta política puede actualizarse para reflejar cambios en el servicio o en la normativa aplicable. La fecha de la última actualización figura al principio de este documento.',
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
          <Text style={styles.updated}>Última actualización: 16 de diciembre de 2026</Text>
          <Text style={styles.text}>{INTRO}</Text>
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
          {/* Al acabar de leer, sin tener que subir hasta la flecha de arriba */}
          <View style={styles.footer}>
            <PrimaryButton label="Volver" onPress={goBack} />
          </View>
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
  footer: { marginTop: 16 },
  sectionTitle: { fontFamily: FONT, fontSize: 18, fontWeight: '600', color: C.text },
  text: { fontFamily: FONT, fontSize: 15, lineHeight: 22, color: C.secondary },
});
