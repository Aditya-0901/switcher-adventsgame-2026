import type { PlayerProfile } from "./profile";

/** Anmeldestatus, wie ihn Seiten sehen (ohne Tokens oder Kunden-ID). */
export interface AuthStatus {
  configured: boolean;
  loggedIn: boolean;
  firstName: string | null;
  /** nur im lokalen Testmodus true */
  bypass: boolean;
  reason: "required" | "expired" | "not_configured" | null;
  /**
   * Nur wenn angemeldet: undurchsichtiger Kennwert des Kundenkontos (HMAC aus Shop und Kunden-ID, nicht umkehrbar).
   * Der Browser ordnet damit die lokal gespeicherten Spieldaten genau einem Konto zu (src/lib/account/local-cache.ts).
   */
  accountTag: string | null;
  /**
   * Nur wenn angemeldet: Spielerprofil aus dem Shopify-Kundenkonto (Metafeld custom.switcher_advent_profile).
   * null = neuer Spieler → Willkommensformular. Im lokalen Testmodus immer null (dort gilt das lokale Profil).
   */
  profile: PlayerProfile | null;
}
