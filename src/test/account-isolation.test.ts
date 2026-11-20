/**
 * Kontotrennung der lokalen Spieldaten (src/lib/account/local-cache.ts) – mit den echten, unveränderten Funktionen
 * aus src/game/storage.ts. Damit prüft der Test auch das Zusammenspiel mit dessen Schlüsselformat.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DATA_PREFIX,
  OWNER_KEY,
  clearAccountData,
  ensureLocalOwner,
  isValidAccountTag,
  watchAccount,
} from "@/lib/account/local-cache";
import {
  getBests,
  getLast,
  getMutePreference,
  getPlayer,
  getVouchers,
  logout,
  recordScore,
  revealVoucher,
  setMutePreference,
  setPlayer,
} from "@/game/storage";

const A = "tagA_customer_000000001"; // Kennwerte wie vom Server: 22 Zeichen base64url
const B = "tagB_customer_000000002";

function keys() {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i)!);
  return out.sort();
}
const dataKeys = () => keys().filter((k) => k.startsWith(DATA_PREFIX));

/** Ein Spieler legt sein Profil an und spielt (schreibt über storage.ts, wie Startseite und Spiele). */
function play(name: string, slug: "tauchgang" | "farbenlager", score: number) {
  setPlayer({ name, newsletter: false });
  recordScore(slug, score);
}
function expectEmptyProfile() {
  expect(getPlayer()).toBeNull();
  expect(getBests()).toEqual({});
  expect(getVouchers()).toEqual([]);
  expect(getLast("tauchgang")).toBeNull();
  expect(getLast("farbenlager")).toBeNull();
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Kontowechsel auf demselben Gerät", () => {
  it("Kunde A meldet sich an: Daten werden ihm zugeordnet und bleiben bei jedem Aufruf", () => {
    expect(ensureLocalOwner(A)).toBe("claimed");
    play("Anna", "tauchgang", 300);
    expect(ensureLocalOwner(A)).toBe("unchanged");
    expect(localStorage.getItem(OWNER_KEY)).toBe(A);
    expect(getPlayer()).toEqual({ name: "Anna", newsletter: false });
    expect(getBests()).toEqual({ tauchgang: 300 });
    expect(getVouchers().length).toBeGreaterThan(0);
  });

  it("Kunde A meldet sich ab: Profil, Bestleistungen, letzte Punktzahlen und Gutscheine sind weg", () => {
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    revealVoucher("tauchgang", getVouchers()[0]!.pct);
    setMutePreference(true);
    // genau die Schritte der Startseite beim Abmelden
    logout();
    clearAccountData();
    expectEmptyProfile();
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
    expect(dataKeys()).toEqual([`${DATA_PREFIX}muted`]);
    expect(getMutePreference()).toBe(true);
  });

  it("Kunde B meldet sich nach A an (A ohne Abmeldung, z. B. Anmeldung abgelaufen): A's Daten werden gelöscht", () => {
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    expect(ensureLocalOwner(B)).toBe("switched");
    expectEmptyProfile();
    expect(localStorage.getItem(OWNER_KEY)).toBe(B);
  });

  it("Kunde B sieht A's Daten auch nach eigenem Spiel nicht", () => {
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    ensureLocalOwner(B);
    play("Ben", "farbenlager", 600);
    expect(getPlayer()?.name).toBe("Ben");
    expect(getBests()).toEqual({ farbenlager: 600 });
    expect(getLast("tauchgang")).toBeNull();
    expect(getVouchers().every((v) => v.slug === "farbenlager")).toBe(true);
  });

  it("Rückkehr: gleiches Konto behält seine Daten; nach fremder Nutzung bekommt A nichts von B", () => {
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    const pct = getVouchers()[0]!.pct;
    revealVoucher("tauchgang", pct);
    // A kommt zurück (Anmeldung abgelaufen, erneut angemeldet) → eigener Stand ist vollständig da
    expect(ensureLocalOwner(A)).toBe("unchanged");
    expect(getPlayer()?.name).toBe("Anna");
    expect(getBests()).toEqual({ tauchgang: 300 });
    expect(getVouchers().find((v) => v.pct === pct)?.revealed).toBe(true);

    // B nutzt das Gerät, danach wieder A → A sieht nichts von B
    ensureLocalOwner(B);
    play("Ben", "farbenlager", 600);
    expect(ensureLocalOwner(A)).toBe("switched");
    expectEmptyProfile();
  });

  it("Ton-Einstellung übersteht Anmeldung, Kontowechsel, Abmeldung und ungültige Kennwerte", () => {
    setMutePreference(true);
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    ensureLocalOwner(B);
    expect(getMutePreference()).toBe(true);
    clearAccountData();
    expect(getMutePreference()).toBe(true);
    ensureLocalOwner(undefined);
    expect(getMutePreference()).toBe(true);
    setMutePreference(false);
    ensureLocalOwner(A);
    expect(localStorage.getItem(`${DATA_PREFIX}muted`)).toBe("0");
  });
});

describe("fehlender oder ungültiger Kennwert (fail closed)", () => {
  const bad: unknown[] = [
    undefined,
    null,
    "",
    "short",
    "mit Leerzeichen 0123456789",
    "ümlaut-ungültig-0123456789",
    "x".repeat(65),
    1234567890123456,
    { tag: A },
  ];

  it.each(bad.map((b) => [b]))(
    "%o → alle Spieldaten gelöscht, kein Besitzer eingetragen",
    (tag) => {
      ensureLocalOwner(A);
      play("Anna", "tauchgang", 300);
      expect(isValidAccountTag(tag)).toBe(false);
      expect(ensureLocalOwner(tag)).toBe("unverified");
      expectEmptyProfile();
      expect(localStorage.getItem(OWNER_KEY)).toBeNull();
      // ein gültiger Kennwert danach übernimmt ein leeres Gerät
      expect(ensureLocalOwner(B)).toBe("claimed");
    },
  );

  it("alte Daten ohne Besitzer (vor der Kontotrennung gespeichert) werden nicht übernommen", () => {
    play("Unbekannt", "tauchgang", 420);
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
    expect(ensureLocalOwner(A)).toBe("claimed");
    expectEmptyProfile();
  });
});

describe("Umfang und Robustheit", () => {
  it("alle Spieldaten aus storage.ts liegen unter dem Präfix; andere Schlüssel bleiben unberührt", () => {
    localStorage.setItem("sw-gate-until", "123");
    localStorage.setItem("fremde-app:wert", "x");
    ensureLocalOwner(A);
    play("Anna", "tauchgang", 300);
    revealVoucher("tauchgang", getVouchers()[0]!.pct);
    setMutePreference(true);
    const before = keys().filter(
      (k) => k !== OWNER_KEY && k !== "sw-gate-until" && k !== "fremde-app:wert",
    );
    expect(before.every((k) => k.startsWith(DATA_PREFIX))).toBe(true);
    clearAccountData();
    expect(keys()).toEqual(["fremde-app:wert", `${DATA_PREFIX}muted`, "sw-gate-until"].sort());
  });

  it("ohne localStorage (gesperrt): kein Fehler, Ergebnis «unavailable»", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    try {
      expect(ensureLocalOwner(A)).toBe("unavailable");
      expect(() => clearAccountData()).not.toThrow();
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
      else delete (window as { localStorage?: Storage }).localStorage;
    }
    expect(ensureLocalOwner(A)).toBe("claimed");
  });

  it("anderer Tab wechselt das Konto oder meldet ab → dieser Tab lädt neu; sonst nicht", () => {
    const onChange = vi.fn();
    const stop = watchAccount(A, onChange);
    const fire = (key: string | null, newValue: string | null) =>
      window.dispatchEvent(
        new StorageEvent("storage", { key, newValue, storageArea: localStorage }),
      );
    fire(OWNER_KEY, A);
    fire(`${DATA_PREFIX}best`, "{}");
    expect(onChange).not.toHaveBeenCalled();
    fire(OWNER_KEY, B);
    fire(OWNER_KEY, null);
    fire(null, null);
    expect(onChange).toHaveBeenCalledTimes(3);
    window.dispatchEvent(
      new StorageEvent("storage", { key: OWNER_KEY, newValue: B, storageArea: sessionStorage }),
    );
    expect(onChange).toHaveBeenCalledTimes(3);
    stop();
    fire(OWNER_KEY, B);
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
