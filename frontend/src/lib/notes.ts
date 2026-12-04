import { api } from '@/lib/api';

export type ApartmentNote = {
  id: string;
  apartment_id: string;
  created_by: string;
  content: string;
  color?: string | null;
  icon?: string | null;
  created_at: string;
  creator: { full_name: string };
};

export function fetchApartmentNotes(apartmentId: string) {
  return api('GET', `/notes?apartment_id=${encodeURIComponent(apartmentId)}`) as Promise<
    ApartmentNote[]
  >;
}

export function createApartmentNote(
  apartmentId: string,
  content: string,
  style?: { color?: string; icon?: string },
) {
  return api('POST', '/notes', {
    apartment_id: apartmentId,
    content,
    ...(style?.color ? { color: style.color } : {}),
    ...(style?.icon ? { icon: style.icon } : {}),
  }) as Promise<ApartmentNote>;
}

export function deleteApartmentNote(id: string) {
  return api('DELETE', `/notes/${encodeURIComponent(id)}`);
}
