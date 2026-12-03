import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ReceiptEditor,
  ReceiptItem,
  ReceiptItemInput,
  receiptTotals,
  toReceiptItems,
} from '@/components/receipt-editor';
import { receiptErrorMessage, ReceiptSplit } from '@/components/receipt-split';
import { TicketScanner } from '@/components/ticket-scanner';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Theme as Jomis } from '@/constants/theme';
import { errorMessage, ScannedTicket } from '@/lib/api';

const FONT = 'Aspekta';
type StepView = 'scan' | 'ticket' | 'edit';

export default function ScanReceiptScreen() {
  const insets = useSafeAreaInsets();
  const { items: encodedItems } = useLocalSearchParams<{ items?: string }>();
  const initialItems = parseItems(encodedItems);

  const [items, setItems] = useState<ReceiptItem[]>(initialItems);
  const [merchant, setMerchant] = useState<string | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [view, setView] = useState<StepView>(() => (initialItems.length > 0 ? 'ticket' : 'scan'));
  const [openedEditFromTicket, setOpenedEditFromTicket] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  // Shown when the backup OCR reader was used
  const [notice, setNotice] = useState('');

  const { sharedItems, total, missingPrices } = receiptTotals(items);

  const goToExpenses = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/transactions');
  };

  // A new scan replaces the list: it is a different (or retaken) photo of the ticket
  const onScanned = (ticket: ScannedTicket, image: ImagePicker.ImagePickerAsset) => {
    if (ticket.items.length === 0) {
      setError('No hemos encontrado productos. Prueba con otra foto o añádelos a mano.');
      return;
    }
    setItems(toReceiptItems(ticket.items));
    setMerchant(ticket.comercio?.trim() || null);
    setImageUri(image.uri || null);
    setError('');
    setNotice(
      ticket.provider === 'openrouter'
        ? 'Hemos usado el lector de respaldo: revisa bien los nombres y los precios.'
        : '',
    );
    setOpenedEditFromTicket(false);
    setView('ticket');
  };

  const onScanError = (e: unknown) => setError(errorMessage(e));
  // Stable: ReceiptSplit reloads the members when its callbacks change
  const onSplitError = useCallback((e: unknown) => setError(receiptErrorMessage(e)), []);

  const openManual = () => {
    setError('');
    setNotice('');
    setImageUri(null);
    setMerchant(null);
    setOpenedEditFromTicket(false);
    setView('edit');
  };

  const openEditFromTicket = () => {
    setError('');
    setOpenedEditFromTicket(true);
    setView('edit');
  };

  const continueToTicket = () => {
    if (items.length === 0) {
      setError('Añade al menos un producto con un precio válido.');
      return;
    }
    // Unshared products without a price don't matter: they are not sent
    if (missingPrices > 0) {
      setError('Toca los productos marcados en rojo para completar su precio.');
      return;
    }
    if (sharedItems.length === 0 || total <= 0) {
      setError('Marca al menos un producto para compartir.');
      return;
    }
    setError('');
    setOpenedEditFromTicket(false);
    setView('ticket');
  };

  const handleBackFromTicket = () => {
    setError('');
    if (imageUri) {
      setItems([]);
      setMerchant(null);
      setImageUri(null);
      setNotice('');
      setView('scan');
    } else {
      setOpenedEditFromTicket(false);
      setView('edit');
    }
  };

  const handleBackFromEdit = () => {
    setError('');
    if (openedEditFromTicket && items.length > 0) {
      setOpenedEditFromTicket(false);
      setView('ticket');
    } else {
      setItems([]);
      setMerchant(null);
      setImageUri(null);
      setNotice('');
      setView('scan');
    }
  };

  // --- TICKET VIEW (Bellas Artes mockup 2) ---
  if (view === 'ticket') {
    return (
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={[
            styles.ticketScroll,
            { paddingBottom: Math.max(insets.bottom + 28, 36) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.ticketColumn}>
            {imageUri ? (
              <View style={[styles.receiptBanner, { height: 240 + insets.top }]}>
                <Image
                  source={{ uri: imageUri }}
                  style={styles.receiptBannerImage}
                  resizeMode="cover"
                />
                <View style={styles.receiptBannerFade} />
              </View>
            ) : null}

            <View
              style={[
                styles.ticketSheet,
                imageUri
                  ? styles.ticketSheetOverPhoto
                  : { paddingTop: Math.max(insets.top + 14, 21) },
              ]}>
              <BackButton onPress={handleBackFromTicket} />

              <View style={styles.header}>
                <Text style={styles.title}>TICKET</Text>
                <Text style={styles.subtitle}>Divide los gastos entre tus JOMIS y tú</Text>
              </View>

              {notice ? <Text style={styles.notice}>{notice}</Text> : null}

              <View style={styles.ticketBody}>
                <ReceiptSplit
                  apartmentId={APARTMENT_ID}
                  items={items}
                  title={merchant}
                  missingPrices={missingPrices}
                  onEditItems={openEditFromTicket}
                  onCreated={() =>
                    router.replace({ pathname: '/transactions', params: { notice: 'receipt' } })
                  }
                  onError={onSplitError}
                />
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- EDIT / MANUAL PRODUCTS VIEW (dark JOMIS theme) ---
  if (view === 'edit') {
    return (
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={[
            styles.container,
            {
              paddingTop: Math.max(insets.top + 14, 21),
              paddingBottom: Math.max(insets.bottom + 28, 36),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <BackButton onPress={handleBackFromEdit} />

          <View style={styles.header}>
            <Text style={styles.title}>PRODUCTOS</Text>
            <Text style={styles.subtitle}>
              Añade lo que falte o toca un producto para modificarlo
            </Text>
          </View>

          <TicketScanner compact onScanned={onScanned} onError={onScanError} />
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <ReceiptEditor items={items} onChange={setItems} />

          <Pressable
            accessibilityRole="button"
            onPress={continueToTicket}
            style={({ pressed }) => [styles.continueButton, pressed && styles.pressed]}>
            <Text style={styles.continueButtonText}>Continuar y repartir</Text>
            <MaterialCommunityIcons name="arrow-right" size={18} color={Jomis.onLime} />
          </Pressable>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </View>
    );
  }

  // --- ESCANER VIEW (Bellas Artes mockup 1) ---
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 14, 21),
            paddingBottom: Math.max(insets.bottom + 28, 36),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <BackButton onPress={goToExpenses} />

        <View style={styles.header}>
          <Text style={styles.title}>ESCANER</Text>
          <Text style={styles.subtitle}>Digitaliza y divide tickets</Text>
        </View>

        <View style={styles.scannerActions}>
          <TicketScanner
            onScanned={onScanned}
            onError={onScanError}
            onScanningChange={setScanning}
          />

          {!scanning ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Añadir gastos a mano"
              onPress={openManual}
              style={({ pressed }) => [styles.manualButton, pressed && styles.pressed]}>
              <Text style={styles.manualButtonText}>+ Añadir gastos a mano</Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {!scanning ? (
          <View style={styles.guideCard}>
            <View style={styles.guideFrame}>
              <View style={[styles.guideCorner, styles.guideCornerTL]} />
              <View style={[styles.guideCorner, styles.guideCornerTR]} />
              <View style={[styles.guideCorner, styles.guideCornerBL]} />
              <View style={[styles.guideCorner, styles.guideCornerBR]} />
              <MaterialCommunityIcons name="receipt-text-outline" size={24} color={Jomis.lime} />
            </View>
            <View style={styles.guideCopy}>
              <Text style={styles.guideTitle}>Encuadra el ticket completo</Text>
              <Text style={styles.guideText}>
                Colócalo plano y con buena luz para leer todos los precios con precisión.
              </Text>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Volver"
      onPress={onPress}
      hitSlop={12}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <MaterialCommunityIcons name="chevron-left" size={20} color={C.text} />
    </Pressable>
  );
}

function parseItems(encodedItems?: string): ReceiptItem[] {
  if (!encodedItems) return [];
  try {
    return toReceiptItems(JSON.parse(encodedItems) as ReceiptItemInput[]);
  } catch {
    return [];
  }
}

const GUIDE_CORNER = 10;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Jomis.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    gap: 16,
  },
  back: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.backButtonBackground,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  header: { marginTop: 4 },
  title: {
    fontFamily: FONT,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '500',
    letterSpacing: 0,
    color: C.text,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
    color: C.secondary,
  },
  scannerActions: {
    marginTop: 42,
    gap: 20,
  },
  manualButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  manualButtonText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '400',
    color: C.text,
  },
  guideCard: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  guideFrame: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideCorner: {
    position: 'absolute',
    width: GUIDE_CORNER,
    height: GUIDE_CORNER,
    borderColor: 'rgba(231, 254, 84, 0.7)',
  },
  guideCornerTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 4 },
  guideCornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 4,
  },
  guideCornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 4,
  },
  guideCornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 4,
  },
  guideCopy: { flex: 1, gap: 2 },
  guideTitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '500',
    color: C.text,
  },
  guideText: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 17,
    color: C.secondary,
  },
  // TICKET layout with top receipt photo + overlapping rounded dark sheet
  ticketScroll: {
    flexGrow: 1,
    width: '100%',
    alignItems: 'center',
  },
  ticketColumn: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
  },
  receiptBanner: {
    width: '100%',
    backgroundColor: '#2B2B2B',
    overflow: 'hidden',
  },
  receiptBannerImage: {
    width: '100%',
    height: '100%',
  },
  receiptBannerFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
    backgroundColor: 'rgba(26, 26, 26, 0.25)',
  },
  ticketSheet: {
    flexGrow: 1,
    paddingHorizontal: 20,
    gap: 14,
    backgroundColor: Jomis.background,
  },
  ticketSheetOverPhoto: {
    marginTop: -28,
    paddingTop: 22,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  ticketBody: {
    marginTop: 14,
  },
  continueButton: {
    alignSelf: 'center',
    minWidth: 210,
    height: 48,
    paddingHorizontal: 24,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Jomis.limeBorder,
    backgroundColor: Jomis.lime,
    ...LIME_GLOW,
  },
  continueButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: Jomis.onLime,
  },
  notice: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 18,
    color: C.secondary,
  },
  error: {
    fontFamily: FONT,
    fontSize: 13,
    lineHeight: 19,
    color: C.error,
  },
  pressed: { opacity: 0.78 },
});
