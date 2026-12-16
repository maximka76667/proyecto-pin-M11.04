import { MaterialCommunityIcons } from '@expo/vector-icons';
import { formatDayShortMonthYear, getAppLanguage, type AppLanguage } from '@/lib/i18n';

export type DocumentKind = 'file' | 'link';

export type ApartmentDocument = {
  id: string;
  apartment_id: string;
  name: string;
  kind: DocumentKind;
  mime_type: string | null;
  size_bytes: number | null;
  original_filename: string | null;
  url: string | null;
  created_at: string;
  updated_at: string;
  creator: { id: string; full_name: string } | null;
  editor: { id: string; full_name: string } | null;
  // H39: si quien mira puede borrarlo o cambiarle el archivo (quien lo subió o el admin).
  // Renombrar puede cualquiera de la casa
  can_manage?: boolean;
};

export type DocumentAccess = {
  kind: DocumentKind;
  url: string;
  name: string;
  mime_type?: string | null;
};

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // igual que el servidor
export const ACCEPTED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const FILE_TOO_BIG = 'El archivo no puede superar los 10 MB';
export const FILE_NOT_ACCEPTED = 'Solo se admiten PDF, JPG, PNG o WebP';
export const LINK_NOT_ACCEPTED =
  'El enlace debe ser de Google Docs, Sheets, Slides o Drive (https://docs.google.com/…)';

export function formatSize(bytes: number | null) {
  if (bytes === null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

// Mismo criterio que el servidor (que es quien decide de verdad): solo para avisar antes
export function isGoogleLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    if (url.hostname === 'docs.google.com') {
      return /^\/(document|spreadsheets|presentation)\//.test(url.pathname);
    }
    if (url.hostname === 'drive.google.com') return /^\/(file|drive|open)(\/|$)/.test(url.pathname);
    return false;
  } catch {
    return false;
  }
}

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function documentIcon(doc: ApartmentDocument): IconName {
  if (doc.kind === 'link') {
    const url = doc.url ?? '';
    if (url.includes('/spreadsheets/')) return 'google-spreadsheet';
    if (url.includes('/presentation/')) return 'file-presentation-box';
    if (url.includes('/document/')) return 'file-document-outline';
    return 'google-drive';
  }
  if (doc.mime_type === 'application/pdf') return 'file-pdf-box';
  return 'file-image-outline';
}

export function formatDate(iso: string, language: AppLanguage = getAppLanguage()) {
  return formatDayShortMonthYear(new Date(iso), language);
}

const MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Caracteres de control, de ancho cero y de dirección (bidi), como en el backend
// (single-line-text.validator.ts): con ellos un nombre se puede leer al revés («fdp.exe»)
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

// Nombre de archivo limpio al descargar un documento guardado en Storage. El nombre original lo
// eligió quien lo subió, y los guardados antes de que el backend lo limpiase pueden llevar otra
// extensión («factura.pdf» que se baja como «x.html»): la extensión es siempre la del tipo real
export function documentDownloadName(doc: ApartmentDocument): string {
  const ext = doc.mime_type ? (MIME_EXTENSIONS[doc.mime_type] ?? '') : '';
  const limpio = (texto: string) =>
    texto.replace(INVISIBLES, ' ').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const original = limpio(doc.original_filename ?? '')
    .replace(/\.[^.\s]{1,10}$/, '')
    .replace(/^[.\s]+/, '');
  const base = original || limpio(doc.name).replace(/^[.\s]+/, '') || 'documento';
  return ext && !base.toLowerCase().endsWith(ext) ? `${base}${ext}` : base;
}

// El enlace de un documento solo se abre si es https: lo da el backend (Storage firmado o Google),
// pero si alguna vez llegase otro esquema (javascript:, data:, un esquema de otra app) se cortaría
// aquí en vez de abrirse en una pestaña con la sesión de JOMIS al lado
export function safeDocumentUrl(url: string): string {
  try {
    if (new URL(url).protocol === 'https:') return url;
  } catch {
    // Lo mismo que un esquema no permitido
  }
  throw new Error('No se ha podido abrir el archivo');
}

// Añade ?download=<nombre> al enlace firmado de Supabase Storage para forzar Content-Disposition: attachment
export function withDownloadParam(signedUrl: string, filename: string): string {
  try {
    const parsed = new URL(signedUrl);
    parsed.searchParams.set('download', filename);
    return parsed.toString();
  } catch {
    return signedUrl;
  }
}
