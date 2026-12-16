import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Animated, Easing, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import {
  BottomSheet,
  SheetActionRow,
  SheetCloseButton,
  SheetTitle,
} from '@/components/bottom-sheet';
import { ConfirmDialog } from '@/components/confirm-dialog';
import {
  ChipGroup,
  ChoiceChip,
  FieldInput,
  FieldLabel,
  FormError,
  FormHeader,
  PrimaryButton,
} from '@/components/form-kit';
import { GlassCircle } from '@/components/glass-circle';
import { HoverPressable } from '@/components/hover-pressable';
import { Pressable, Text } from '@/components/localized-ui';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { Toast, useToast } from '@/components/toast';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW_HOVER } from '@/constants/glow';
import { Theme } from '@/constants/theme';
import { api, apiMultipart, errorMessage, type UploadFile } from '@/lib/api';
import {
  ACCEPTED_MIME_TYPES,
  FILE_NOT_ACCEPTED,
  FILE_TOO_BIG,
  LINK_NOT_ACCEPTED,
  MAX_DOCUMENT_BYTES,
  documentDownloadName,
  documentIcon,
  formatDate,
  formatSize,
  isGoogleLink,
  safeDocumentUrl,
  withDownloadParam,
  type ApartmentDocument,
  type DocumentAccess,
} from '@/lib/documents';
import { useAppLanguage, type AppLanguage } from '@/lib/i18n';

const FONT = 'Aspekta';

type Source = 'file' | 'link';

// "Subido por Ana el 3 dic 2026 (1,2 MB)" o "Enlace de Google subido por Ana el 3 dic 2026"
function documentMeta(doc: ApartmentDocument, language: AppLanguage) {
  const who = doc.creator ? ` por ${doc.creator.full_name}` : '';
  const when = ` el ${formatDate(doc.created_at, language)}`;
  if (doc.kind === 'link') return `Enlace de Google subido${who}${when}`;
  const size = formatSize(doc.size_bytes);
  return `Subido${who}${when}${size ? ` (${size})` : ''}`;
}

export default function Documents() {
  const language = useAppLanguage();
  const [docs, setDocs] = useState<ApartmentDocument[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const [menuDoc, setMenuDoc] = useState<ApartmentDocument | null>(null);
  const [editing, setEditing] = useState<ApartmentDocument | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<ApartmentDocument | null>(null);
  const [downloading, setDownloading] = useState(false);
  // 0 en reposo, 1 con el ratón encima o pulsado (el botón «+» de añadir documento)
  const [addActive] = useState(() => new Animated.Value(0));
  const animateAdd = (value: number) =>
    Animated.timing(addActive, {
      toValue: value,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

  const load = useCallback(async () => {
    try {
      setDocs(await api('GET', `/documents?apartment_id=${APARTMENT_ID}`));
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile' as Href));

  const open = async (doc: ApartmentDocument) => {
    // En la web el navegador bloquea las pestañas que se abren tras una petición asíncrona:
    // se abre una en blanco ya, dentro del toque, y se rellena cuando llega el enlace
    const tab = Platform.OS === 'web' ? window.open('', '_blank') : null;
    // Con 'noopener' window.open devuelve null y no se podría rellenar: se corta a mano, para que
    // la página del documento (de fuera de JOMIS) no pueda tocar esta pestaña con window.opener
    if (tab) tab.opener = null;
    try {
      const access: DocumentAccess = await api('GET', `/documents/${doc.id}/access`);
      const url = safeDocumentUrl(access.url);
      if (Platform.OS === 'web') {
        if (tab) tab.location.replace(url);
        else window.location.assign(url);
      } else {
        await WebBrowser.openBrowserAsync(url);
      }
    } catch (e) {
      tab?.close();
      toast.show(errorMessage(e), 'error');
    }
  };

  // Descarga el archivo (usando ?download= en el enlace firmado de Supabase Storage para forzar
  // Content-Disposition: attachment). Si es un enlace de Google, lo abre en el navegador
  const download = async (doc: ApartmentDocument) => {
    if (downloading) return;
    if (doc.kind === 'link') {
      await open(doc);
      return;
    }
    setDownloading(true);
    try {
      const access: DocumentAccess = await api('GET', `/documents/${doc.id}/access`);
      const filename = documentDownloadName(doc);
      const downloadUrl = withDownloadParam(safeDocumentUrl(access.url), filename);
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const anchor = document.createElement('a');
        anchor.href = downloadUrl;
        anchor.download = filename;
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } else {
        await WebBrowser.openBrowserAsync(downloadUrl);
      }
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setDownloading(false);
    }
  };

  const confirmDelete = async () => {
    const doc = toDelete;
    setToDelete(null);
    if (!doc) return;
    try {
      await api('DELETE', `/documents/${doc.id}`);
      toast.show('Documento borrado');
      await load();
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <BackButton onPress={goBack} />
          <View style={styles.headerRow}>
            <Text
              accessibilityRole="header"
              adjustsFontSizeToFit
              numberOfLines={1}
              style={styles.title}>
              DOCUMENTOS
            </Text>
            <HoverPressable
              accessibilityRole="button"
              accessibilityLabel="Añadir documento"
              onPress={() => setEditing('new')}
              onHoverIn={() => animateAdd(1)}
              onHoverOut={() => animateAdd(0)}
              onPressIn={() => animateAdd(1)}
              onPressOut={() => animateAdd(0)}
              style={styles.addButton}>
              {({ hovered }) => (
                <GlassCircle
                  glyph="plus"
                  size={42}
                  active={addActive}
                  style={hovered ? LIME_GLOW_HOVER : undefined}
                />
              )}
            </HoverPressable>
          </View>
          <Text style={styles.subtitle}>
            Los ven y los renombran todos los de la casa; borrarlos o cambiar el archivo, quien los
            subió o el admin. PDF, JPG, PNG o enlaces de Google.
          </Text>
        </View>

        {docs === null && !error ? (
          <Skeleton label="Cargando documentos" style={styles.list}>
            {[0, 1, 2].map((index) => (
              <View key={index} style={[styles.card, styles.skeletonCard]}>
                <SkeletonBlock style={styles.skeletonIcon} />
                <View style={styles.skeletonText}>
                  <SkeletonBlock
                    style={[styles.skeletonTitle, index % 2 === 1 && styles.skeletonTitleShort]}
                  />
                  <SkeletonBlock style={styles.skeletonMeta} />
                </View>
              </View>
            ))}
          </Skeleton>
        ) : error ? (
          <View style={styles.retry}>
            <Text style={styles.error}>{error}</Text>
            <HoverPressable accessibilityRole="button" onPress={() => void load()}>
              {({ hovered }) => (
                <Text style={[styles.retryLink, hovered && styles.retryLinkHover]}>Reintentar</Text>
              )}
            </HoverPressable>
          </View>
        ) : docs?.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="folder-open-outline" size={40} color={C.secondary} />
            <Text style={styles.emptyTitle}>Sin documentos</Text>
            <Text style={styles.emptyText}>
              Sube el contrato, las facturas o las normas de la casa.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {docs?.map((doc) => (
              <View key={doc.id} style={styles.card}>
                <Pressable
                  style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
                  onPress={() => void open(doc)}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir ${doc.name}`}>
                  <View style={styles.iconBox}>
                    <MaterialCommunityIcons name={documentIcon(doc)} size={22} color={C.accent} />
                  </View>
                  <View style={styles.cardText}>
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {doc.name}
                    </Text>
                    <Text style={styles.cardMeta} numberOfLines={2}>
                      {documentMeta(doc, language)}
                    </Text>
                  </View>
                </Pressable>
                <HoverPressable
                  onPress={() => setMenuDoc(doc)}
                  accessibilityRole="button"
                  accessibilityLabel={`Opciones de ${doc.name}`}
                  style={({ pressed, hovered }) => [
                    styles.moreButton,
                    hovered && styles.moreButtonHover,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons name="dots-vertical" size={20} color={C.secondary} />
                </HoverPressable>
              </View>
            ))}
          </View>
        )}

        <BottomNavSpacer overlap={54} />
      </ScrollView>

      <BottomSheet
        visible={menuDoc !== null}
        onClose={() => setMenuDoc(null)}
        label={menuDoc ? `Opciones de ${menuDoc.name}` : 'Opciones del documento'}
        style={styles.menuSheet}
        header={
          menuDoc ? (
            <SheetTitle
              eyebrow="DOCUMENTO"
              title={menuDoc.name}
              subtitle={documentMeta(menuDoc, language)}
            />
          ) : null
        }>
        {menuDoc ? (
          <View style={styles.menuActions}>
            <SheetActionRow
              icon="download-outline"
              label="Descargar"
              disabled={downloading}
              onPress={() => {
                const target = menuDoc;
                setMenuDoc(null);
                void download(target);
              }}
            />
            {/* H39: sin permiso, solo se puede renombrar */}
            <SheetActionRow
              icon="pencil-outline"
              label={canManage(menuDoc) ? 'Modificar' : 'Renombrar'}
              onPress={() => {
                const target = menuDoc;
                setMenuDoc(null);
                setEditing(target);
              }}
            />
            {canManage(menuDoc) ? (
              <SheetActionRow
                icon="trash-can-outline"
                label="Eliminar"
                destructive
                onPress={() => {
                  const target = menuDoc;
                  setMenuDoc(null);
                  setToDelete(target);
                }}
              />
            ) : null}
            <SheetCloseButton onPress={() => setMenuDoc(null)} />
          </View>
        ) : null}
      </BottomSheet>

      <DocumentFormSheet
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(message) => {
          setEditing(null);
          toast.show(message);
          void load();
        }}
      />

      <ConfirmDialog
        visible={toDelete !== null}
        title="¿Eliminar documento?"
        message={`«${toDelete?.name ?? ''}» desaparecerá para todos los de la casa.`}
        confirmLabel="Eliminar"
        icon="trash-can-outline"
        onCancel={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={3500}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

// H39: borrar o cambiar el archivo, quien lo subió o el admin. Sin el dato (servidor antiguo),
// se deja como antes y el servidor decide
const canManage = (doc: ApartmentDocument) => doc.can_manage !== false;

function DocumentFormSheet({
  target,
  onClose,
  onSaved,
}: {
  target: ApartmentDocument | 'new' | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const doc = target && target !== 'new' ? target : null;
  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      label={
        doc ? (canManage(doc) ? 'Modificar documento' : 'Renombrar documento') : 'Nuevo documento'
      }
      style={styles.formSheet}
      keyboard
      animationType="slide">
      {target ? (
        <DocumentFormBody
          key={doc ? doc.id : 'new'}
          doc={doc}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </BottomSheet>
  );
}

function DocumentFormBody({
  doc,
  onClose,
  onSaved,
}: {
  doc: ApartmentDocument | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(doc?.name ?? '');
  const [source, setSource] = useState<Source>(doc?.kind ?? 'file');
  const [picked, setPicked] = useState<UploadFile | null>(null);
  const [link, setLink] = useState(doc?.kind === 'link' ? (doc.url ?? '') : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Sin permiso sobre el archivo (H39) solo se cambia el nombre
  const onlyRename = doc !== null && !canManage(doc);

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ACCEPTED_MIME_TYPES,
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    // Avisar aquí ahorra subir 10 MB para que el servidor lo rechace; el servidor vuelve a comprobarlo
    const type = asset.mimeType ?? '';
    if (!ACCEPTED_MIME_TYPES.includes(type)) {
      setError(FILE_NOT_ACCEPTED);
      return;
    }
    if (asset.size !== undefined && asset.size > MAX_DOCUMENT_BYTES) {
      setError(FILE_TOO_BIG);
      return;
    }
    setError('');
    setPicked({ uri: asset.uri, name: asset.name, type, file: asset.file });
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('Ponle un nombre al documento');
    if (trimmed.length > 80) return setError('El nombre no puede superar los 80 caracteres');

    const isNew = doc === null;
    // Al editar, solo se manda archivo/enlace si se ha cambiado
    const changesLink = source === 'link' && (isNew || link.trim() !== (doc?.url ?? ''));
    if (source === 'file' && (isNew || doc?.kind === 'link') && !picked) {
      return setError('Elige un archivo');
    }
    if (source === 'link' && changesLink && !isGoogleLink(link)) {
      return setError(LINK_NOT_ACCEPTED);
    }

    setSaving(true);
    setError('');
    try {
      const fields: Record<string, string | undefined> = { name: trimmed };
      if (isNew) fields.apartment_id = APARTMENT_ID;
      if (source === 'link' && changesLink) fields.url = link.trim();
      const upload = source === 'file' && picked ? { field: 'file', file: picked } : undefined;

      if (isNew) await apiMultipart('POST', '/documents', fields, upload);
      else await apiMultipart('PATCH', `/documents/${doc.id}`, fields, upload);
      onSaved(isNew ? 'Documento añadido' : 'Documento actualizado');
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.formContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <FormHeader
        eyebrow="DOCUMENTO"
        title={
          doc ? (onlyRename ? 'Renombrar documento' : 'Modificar documento') : 'Nuevo documento'
        }
        onClose={onClose}
        disabled={saving}
      />

      <FieldLabel>Nombre</FieldLabel>
      <FieldInput
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder="Contrato de alquiler"
        accessibilityLabel="Nombre del documento"
      />

      {onlyRename ? (
        <Text style={styles.small}>
          Solo quien lo subió o el admin de la casa puede cambiar el archivo o borrarlo.
        </Text>
      ) : (
        <>
          <FieldLabel>Tipo</FieldLabel>
          <ChipGroup>
            <ChoiceChip
              label="Archivo"
              icon="paperclip"
              selected={source === 'file'}
              onPress={() => {
                setSource('file');
                setError('');
              }}
            />
            <ChoiceChip
              label="Enlace de Google"
              icon="google-drive"
              selected={source === 'link'}
              onPress={() => {
                setSource('link');
                setError('');
              }}
            />
          </ChipGroup>

          {source === 'file' ? (
            <View style={styles.block}>
              <Pressable
                onPress={() => void pick()}
                style={({ pressed }) => [styles.pickButton, pressed && styles.pressed]}
                accessibilityRole="button">
                <MaterialCommunityIcons name="paperclip" size={20} color={C.accent} />
                <Text style={styles.pickText} numberOfLines={1}>
                  {picked
                    ? picked.name
                    : doc?.kind === 'file'
                      ? 'Cambiar archivo (opcional)'
                      : 'Elegir PDF, JPG, PNG o WebP'}
                </Text>
              </Pressable>
              <Text style={styles.small}>Máximo 10 MB.</Text>
            </View>
          ) : (
            <View style={styles.block}>
              <FieldLabel>Enlace</FieldLabel>
              <FieldInput
                value={link}
                onChangeText={setLink}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://docs.google.com/…"
                accessibilityLabel="Enlace de Google"
              />
              <Text style={styles.small}>
                Comparte el documento en Google con tus compañeros (acceso a «cualquiera con el
                enlace» o a sus cuentas), si no, no podrán abrirlo.
              </Text>
            </View>
          )}
        </>
      )}

      <FormError>{error}</FormError>
      <PrimaryButton
        label={doc ? 'Guardar cambios' : 'Guardar documento'}
        onPress={() => void save()}
        loading={saving}
      />
    </ScrollView>
  );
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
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
    lineHeight: 18,
    color: C.secondary,
  },
  addButton: { padding: 1 },
  list: { gap: 12 },
  skeletonCard: { borderColor: 'transparent' },
  skeletonIcon: { width: 42, height: 42, borderRadius: 14 },
  skeletonText: { flex: 1, gap: 8 },
  skeletonTitle: { width: '62%', height: 13 },
  skeletonTitleShort: { width: '44%' },
  skeletonMeta: { width: '78%', height: 10 },
  retry: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  error: { fontFamily: FONT, fontSize: 14, color: C.error, textAlign: 'center' },
  retryLink: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: C.accent,
    textDecorationLine: 'underline',
  },
  retryLinkHover: { opacity: 0.8 },
  empty: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.border,
  },
  emptyTitle: { fontFamily: FONT, fontSize: 20, fontWeight: '500', color: C.text },
  emptyText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 19,
    color: C.secondary,
    textAlign: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.surface,
    borderColor: C.border,
    borderWidth: 1,
    borderRadius: 22,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
  },
  cardMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: Theme.surfaceBehind,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  cardMeta: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  moreButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButtonHover: { backgroundColor: C.segment },
  menuSheet: { paddingHorizontal: 22, paddingBottom: 24 },
  menuActions: { gap: 8 },
  formSheet: { maxHeight: '92%' },
  formContent: { gap: 16, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28 },
  block: { gap: 8 },
  pickButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderColor: C.accent,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: C.surface,
  },
  pickText: { flex: 1, fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.accent },
  small: { fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.secondary },
  pressed: { opacity: 0.78 },
});
