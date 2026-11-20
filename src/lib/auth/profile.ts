/**
 * Spielerprofil (Spielername, Newsletter-Wunsch) – gemeinsame Regeln für Browser und Server.
 *
 * Das Profil gehört dem Shopify-Kundenkonto: Es liegt im Kunden-Metafeld `custom.switcher_advent_profile` (Typ json) und wird
 * nur auf dem Server über die Customer Account API gelesen und geschrieben (src/lib/auth/profile.server.ts). Der Browser
 * bekommt es mit dem Anmeldestatus (ohne Kunden-ID) und speichert es nicht selbst – so ist ein wiederkehrender Kunde
 * nach Abmelden/Anmelden und auf jedem Gerät wiedererkannt, und die lokale Kontotrennung (local-cache.ts) bleibt streng.
 */

/**
 * Metafeld-Definition, wie sie im Shopify-Admin angelegt ist (Einstellungen → Benutzerdefinierte Daten → Kunden):
 * Namespace `custom`, Schlüssel `switcher_advent_profile`, Typ JSON, Customer-Account-API-Zugriff «Lesen und schreiben».
 * Muss exakt übereinstimmen – sonst liefert Shopify kein Profil bzw. verweigert das Schreiben.
 */
export const PROFILE_NAMESPACE = "custom";
export const PROFILE_KEY = "switcher_advent_profile";
/** Version der Teilnahmebedingungen, die mit dem Profil bestätigt wird (wird im Metafeld mitgespeichert). */
export const TERMS_VERSION = "2026-advent-1";
export const NAME_MIN = 2;
export const NAME_MAX = 20;

/** Was Seiten vom Profil sehen. */
export interface PlayerProfile {
  name: string;
  newsletter: boolean;
}

/**
 * Bereinigt einen Spielernamen: Unicode-NFC, Leerraum zusammengefasst und getrimmt; 2–20 Zeichen; keine Steuer- oder
 * Formatzeichen (z. B. unsichtbare Zeichen oder Schreibrichtungs-Umschalter). Ungültig → null.
 */
export function normalizePlayerName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 200) return null;
  const name = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (/[\p{C}]/u.test(name)) return null;
  const length = Array.from(name).length;
  return length >= NAME_MIN && length <= NAME_MAX ? name : null;
}

export const isPlayerProfile = (p: unknown): p is PlayerProfile =>
  typeof p === "object" &&
  p !== null &&
  typeof (p as PlayerProfile).newsletter === "boolean" &&
  normalizePlayerName((p as PlayerProfile).name) === (p as PlayerProfile).name;

/**
 * Antwortcodes von POST /auth/profile (nur Codes, nie Details):
 *   invalid – Eingaben ungültig · session – nicht (mehr) angemeldet · onboarding_expired – Speicherfenster abgelaufen,
 *   erneut anmelden · denied – Shopify verweigert den Zugriff · unavailable – Shopify nicht erreichbar ·
 *   failed – Speichern fehlgeschlagen · forbidden – fremde Seite · not_configured – Anmeldung nicht eingerichtet
 */
export type ProfileSaveError =
  | "invalid"
  | "session"
  | "onboarding_expired"
  | "denied"
  | "unavailable"
  | "failed"
  | "forbidden"
  | "not_configured";

export type ProfileSaveResult =
  { ok: true; profile: PlayerProfile } | { ok: false; error: ProfileSaveError };
