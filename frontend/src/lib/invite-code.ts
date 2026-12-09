// El código de invitación de lo que pegue el usuario: el código tal cual o el enlace de invitación
// (…/household?mode=join&inviteCode=…). Lo usan el registro (auth.tsx) y unirse (household.tsx)
export function extractInviteCode(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    return url.searchParams.get('inviteCode') ?? url.searchParams.get('invite_code') ?? '';
  } catch {
    return trimmed;
  }
}
