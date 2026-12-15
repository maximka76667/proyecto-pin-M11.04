import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/localized-ui';
import { ScanProgress, ScanStep } from '@/components/scan-progress';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Theme as Jomis } from '@/constants/theme';
import { ApiError, apiUpload, ConnectionError, ScannedTicket } from '@/lib/api';
import { translateText, useAppLanguage } from '@/lib/i18n';

const FONT = 'Aspekta';
type Source = 'camera' | 'library';

export const SCANNER_UNAVAILABLE =
  'No hemos podido leer el ticket ahora mismo. Añade los productos a mano.';

// Sends a receipt photo to POST /scanner/ticket. With a provider only that reader is used;
// without one the backend tries Gemini and then the backup by itself
export function scanTicket(
  asset: ImagePicker.ImagePickerAsset,
  provider?: 'gemini' | 'openrouter',
): Promise<ScannedTicket> {
  const query = provider ? `?provider=${provider}` : '';
  return apiUpload(`/scanner/ticket${query}`, 'image', {
    uri: asset.uri,
    name: asset.fileName ?? 'ticket.jpg',
    type: asset.mimeType ?? 'image/jpeg',
    file: asset.file,
  });
}

// Dos 429 distintos (F16). El del proveedor (Gemini sin cuota) lleva este mensaje del backend
// (scanner.service.ts) y sí merece probar el lector de reserva. El otro es el límite de lecturas
// por persona (20 por hora, scanner.controller.ts): OpenRouter daría el mismo 429, así que se
// avisa sin reintentar
const PROVIDER_LIMIT_MESSAGE =
  'El escáner de tickets ha llegado a su límite por ahora. Inténtalo más tarde';
export const SCANNER_RATE_LIMITED =
  'Has escaneado muchos tickets seguidos. Espera un rato o añade los productos a mano.';

function isAccountLimit(error: unknown) {
  return (
    error instanceof ApiError && error.status === 429 && error.message !== PROVIDER_LIMIT_MESSAGE
  );
}

// The backup only makes sense when the reader is down or overloaded. A 400 means the photo is
// not a readable ticket, and another reader would say the same
function canTryBackup(error: unknown) {
  if (error instanceof ConnectionError) return true;
  return (
    error instanceof ApiError &&
    ((error.status === 429 && !isAccountLimit(error)) || error.status >= 500)
  );
}

// Reads the ticket with Gemini and, if that fails, with the backup reader. The app runs both
// attempts itself (one request each) so onStep can tell the user what is really happening
export async function scanTicketWithFallback(
  asset: ImagePicker.ImagePickerAsset,
  onStep: (step: ScanStep) => void,
): Promise<ScannedTicket> {
  onStep('gemini');
  try {
    return await scanTicket(asset, 'gemini');
  } catch (error) {
    if (isAccountLimit(error)) throw new Error(SCANNER_RATE_LIMITED);
    if (!canTryBackup(error)) throw error;
  }

  onStep('fallback');
  try {
    return await scanTicket(asset, 'openrouter');
  } catch (error) {
    // The backup did read the photo but found no ticket: that message is more useful
    if (error instanceof ApiError && error.status === 400) throw error;
    if (isAccountLimit(error)) throw new Error(SCANNER_RATE_LIMITED);
    throw new Error(SCANNER_UNAVAILABLE);
  }
}

// Camera / gallery buttons that read a receipt.
// compact: one small dark pill bar, for scanning again from the product review or ticket screen
export function TicketScanner({
  onScanned,
  onError,
  onScanningChange,
  compact = false,
}: {
  onScanned: (ticket: ScannedTicket, image: ImagePicker.ImagePickerAsset) => void;
  onError: (e: unknown) => void;
  onScanningChange?: (scanning: boolean) => void;
  compact?: boolean;
}) {
  const language = useAppLanguage();
  // null = not scanning; otherwise which reader the app is waiting for
  const [step, setStep] = useState<ScanStep | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  const pick = async (source: Source) => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          // Si ya se denegó, el móvil no vuelve a preguntar: solo se puede activar en sus ajustes
          if (!permission.canAskAgain && Platform.OS !== 'web') {
            Alert.alert(
              translateText('Permiso de cámara', language),
              translateText(
                'Para hacer la foto del ticket, activa el permiso de la cámara en los ajustes.',
                language,
              ),
              [
                { text: translateText('Cancelar', language), style: 'cancel' },
                {
                  text: translateText('Abrir ajustes', language),
                  onPress: () => void Linking.openSettings(),
                },
              ],
            );
          }
          onError(new Error('Necesitamos permiso para usar la cámara.'));
          return;
        }
      }
      // quality < 1 makes native photos smaller, the backend accepts up to 8 MB
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.8 };
      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const asset = picked.assets?.[0];
      if (picked.canceled || !asset) return;

      setPreviewUri(asset.uri);
      onScanningChange?.(true);
      onScanned(await scanTicketWithFallback(asset, setStep), asset);
    } catch (e) {
      onError(e);
    } finally {
      setStep(null);
      setPreviewUri(null);
      onScanningChange?.(false);
    }
  };

  if (step) return <ScanProgress key={step} step={step} imageUri={previewUri} />;

  if (compact) {
    return (
      <View style={styles.compactRow}>
        <Text style={styles.compactLabel}>Volver a escanear</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => pick('camera')}
          hitSlop={8}
          style={({ pressed }) => [styles.compactButton, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="camera-outline" size={16} color={Jomis.lime} />
          <Text style={styles.compactButtonText}>Foto</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => pick('library')}
          hitSlop={8}
          style={({ pressed }) => [styles.compactButton, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="image-outline" size={16} color={C.text} />
          <Text style={styles.compactGalleryText}>Galería</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.buttons}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hacer foto"
        onPress={() => pick('camera')}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
        <Text style={styles.primaryButtonText}>Hacer foto</Text>
        <View style={styles.primaryIconBadge}>
          <MaterialCommunityIcons name="camera-outline" size={20} color={Jomis.onLime} />
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Elegir de la galería"
        onPress={() => pick('library')}
        style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
        <Text style={styles.secondaryButtonText}>Elegir de la galería</Text>
        <View style={styles.secondaryIconBadge}>
          <MaterialCommunityIcons name="image-outline" size={20} color={C.text} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: 20 },
  primaryButton: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 24,
    paddingRight: 11,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: Jomis.limeBorder,
    backgroundColor: Jomis.lime,
    ...LIME_GLOW,
  },
  primaryButtonText: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '400',
    color: Jomis.onLime,
  },
  primaryIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.65)',
  },
  secondaryButton: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 24,
    paddingRight: 11,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: Jomis.surfaceBehind,
  },
  secondaryButtonText: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '400',
    color: C.text,
  },
  secondaryIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: Jomis.surfaceBehind,
  },
  compactLabel: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 12,
    color: C.secondary,
  },
  compactButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: Jomis.surface,
  },
  compactButtonText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: Jomis.lime,
  },
  compactGalleryText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: C.text,
  },
  pressed: { opacity: 0.78 },
});
