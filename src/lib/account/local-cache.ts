/**
 * Trennung der lokal gespeicherten Spieldaten nach Shopify-Kundenkonto (Phase 0, ohne Datenbank).
 *
 * src/game/storage.ts (eingefroren) legt Spielername, Bestleistungen, letzte Punktzahlen und Gutscheine unter dem
 * Präfix `switcher-advent:` ab – ohne Bezug zu einem Konto. Dieses Modul merkt sich unter einem eigenen Schlüssel,
 * welchem Konto diese Daten gehören (Kennwert `accountTag` vom Server), und löscht sie, sobald ein anderes oder kein
 * prüfbares Konto angemeldet ist. Die Ton-Einstellung (`switcher-advent:muted`) ist eine Geräte-Einstellung und bleibt.
 *
 * Reihenfolge: ensureLocalOwner() muss laufen, bevor etwas die Spieldaten liest. Das geschieht
 *  - in den Layout-Routen /spiel und /ergebnis (useAccountIsolation, während des ersten Renderns – React rendert die
 *    Layout-Route vor der Spiel- bzw. Ergebnisseite, die erst in Effekten/Ereignissen lesen),
 *  - auf der Startseite, bevor sie Profil, Bestleistungen und Gutscheine liest.
 * Anmelden, Abmelden und Kontowechsel laufen immer über ganze Seitenaufrufe (Shopify-Weiterleitung, Formular-POST);
 * der Arbeitsspeicher von storage.ts beginnt dabei jedes Mal leer.
 *
 * Wichtig: Das Schlüsselformat stammt aus storage.ts. Weil storage.ts eingefroren ist, bleibt es stabil;
 * src/test/account-isolation.test.ts prüft das Zusammenspiel mit den echten Funktionen aus storage.ts.
 */
import { useEffect } from "react";

/** Präfix der Spieldaten in storage.ts. */
export const DATA_PREFIX = "switcher-advent:";
/** Geräte-Einstellungen unter dem Präfix, die beim Kontowechsel bleiben. */
export const DEVICE_KEYS: ReadonlySet<string> = new Set([`${DATA_PREFIX}muted`]);
/** Eigener Schlüssel (bewusst ausserhalb des Präfixes): Kennwert des Kontos, dem die Daten gehören. */
export const OWNER_KEY = "switcher-advent-account";

const TAG_FORMAT = /^[A-Za-z0-9_-]{16,64}$/;
export const isValidAccountTag = (tag: unknown): tag is string =>
  typeof tag === "string" && TAG_FORMAT.test(tag);

/**
 * unchanged  – Daten gehören bereits diesem Konto (z. B. Rückkehr nach abgelaufener Anmeldung)
 * claimed    – noch kein Besitzer eingetragen: vorhandene (nicht zuordenbare) Daten gelöscht, Konto eingetragen
 * switched   – Daten gehörten einem anderen Konto: gelöscht, neues Konto eingetragen
 * unverified – Kennwert fehlt oder ist ungültig: alles gelöscht, kein Besitzer eingetragen (fail closed)
 * unavailable – kein localStorage (dann hält storage.ts Werte nur im Speicher dieses Seitenaufrufs)
 */
export type OwnerCheck = "unchanged" | "claimed" | "switched" | "unverified" | "unavailable";

function local(): Storage | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

function readOwner(s: Storage): string | null {
  try {
    return s.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

/**
 * Löscht alle kontobezogenen Spieldaten (alles unter `switcher-advent:` ausser den Geräte-Einstellungen) und den
 * Besitzer-Eintrag. Andere Schlüssel der Seite (z. B. der Prototyp-Passwortschutz) bleiben unberührt.
 */
export function clearAccountData(): void {
  const s = local();
  if (!s) return;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k !== null && k.startsWith(DATA_PREFIX) && !DEVICE_KEYS.has(k)) doomed.push(k);
    }
    for (const k of doomed) s.removeItem(k);
    s.removeItem(OWNER_KEY);
  } catch {
    // Speicher gesperrt: es gibt nichts Lesbares zu löschen
  }
}

/** Stellt sicher, dass die lokalen Spieldaten dem angemeldeten Konto gehören; sonst werden sie gelöscht. */
export function ensureLocalOwner(tag: unknown): OwnerCheck {
  const s = local();
  if (!s) return "unavailable";
  if (!isValidAccountTag(tag)) {
    clearAccountData();
    return "unverified";
  }
  const owner = readOwner(s);
  if (owner === tag) return "unchanged";
  clearAccountData();
  try {
    s.setItem(OWNER_KEY, tag);
  } catch {
    // nicht speicherbar: beim nächsten Aufruf wird erneut gelöscht (fail closed)
  }
  return owner === null ? "claimed" : "switched";
}

/**
 * Wechselt in einem anderen Tab das Konto (oder meldet sich dort jemand ab), lädt dieser Tab neu – die Seite läuft
 * dann wieder durch den Anmelde-Schutz und zeigt keine Daten des vorherigen Kontos. Gibt die Abmelde-Funktion zurück.
 */
export function watchAccount(tag: string | null, onChange: () => void = () => location.reload()) {
  if (typeof window === "undefined") return () => {};
  const listener = (e: StorageEvent) => {
    if (e.storageArea && e.storageArea !== local()) return; // sessionStorage-Ereignisse ignorieren
    if (e.key === null || (e.key === OWNER_KEY && e.newValue !== tag)) onChange();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

/**
 * Für Layout-Routen: prüft den Besitzer synchron bei jedem Rendern (vor den Kind-Routen; idempotent, ein Lesezugriff)
 * und beobachtet andere Tabs. Auf dem Server ohne Wirkung.
 */
export function useAccountIsolation(tag: string | null): void {
  if (typeof window !== "undefined") ensureLocalOwner(tag);
  useEffect(() => watchAccount(tag), [tag]);
}
