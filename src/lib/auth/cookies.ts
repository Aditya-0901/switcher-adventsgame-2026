/**
 * Cookies der Shopify-Anmeldung. Alle sind HttpOnly (für Browser-JavaScript unsichtbar), Secure und tragen das Präfix
 * __Host- (nur über HTTPS, nur Pfad /, keine Domain – keine Subdomain kann sie setzen oder überschreiben).
 * Sitzung und Anmeldevorgang: SameSite=Lax – Shopify leitet nach der Anmeldung per normaler Seitennavigation (GET)
 * zurück; dabei muss das Cookie gesendet werden.
 * Onboarding: SameSite=Strict – es wird nur von der eigenen Seite per POST /auth/profile gebraucht (nie bei einer
 * Navigation von einer fremden Seite); Setzen im Rückruf ist davon nicht betroffen.
 */
export const SESSION_COOKIE = "__Host-sw_session";
export const OAUTH_COOKIE = "__Host-sw_oauth";
export const ONBOARDING_COOKIE = "__Host-sw_onboard";

export type SameSite = "Lax" | "Strict";

export function parseCookies(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!(name in out)) out[name] = value;
  }
  return out;
}

/** Setzt ein Anmelde-Cookie; maxAge in Sekunden (0 = sofort löschen). */
export function serializeCookie(
  name: string,
  value: string,
  maxAge: number,
  sameSite: SameSite = "Lax",
): string {
  return `${name}=${value}; Max-Age=${Math.max(0, Math.floor(maxAge))}; Path=/; HttpOnly; Secure; SameSite=${sameSite}`;
}

export const clearCookie = (name: string, sameSite: SameSite = "Lax") =>
  serializeCookie(name, "", 0, sameSite);
