import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const K = "switcher-advent:";

/** Frische Modulinstanz je Test, damit Speicher-Fallback und Versionsprüfung zurückgesetzt sind. */
async function load() {
  vi.resetModules();
  return import("@/game/storage");
}

const putRaw = (key: string, value: string) => localStorage.setItem(K + key, value);
const getRawJson = (key: string) => JSON.parse(localStorage.getItem(K + key) ?? "null");

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("storage: Grundverhalten", () => {
  it("Spieler speichern, lesen und abmelden", async () => {
    const s = await load();
    expect(s.getPlayer()).toBeNull();
    s.setPlayer({ name: "Mia", newsletter: true });
    expect(s.getPlayer()).toEqual({ name: "Mia", newsletter: true });
    expect(getRawJson("player")).toEqual({ name: "Mia", newsletter: true });
    s.logout();
    expect(s.getPlayer()).toBeNull();
    expect(localStorage.getItem(K + "player")).toBeNull();
  });

  it("recordScore: Bestwert, letzter Wert und Gutscheine ohne Duplikate", async () => {
    const s = await load();
    expect(s.recordScore("tauchgang", 200)).toEqual({ prevBest: 0 });
    expect(s.recordScore("tauchgang", 150)).toEqual({ prevBest: 200 });
    expect(s.getBests()).toEqual({ tauchgang: 200 });
    expect(s.getLast("tauchgang")).toBe(150);
    expect(s.getLast("bescherung")).toBeNull();
    expect(s.getVouchers()).toEqual([
      { slug: "tauchgang", pct: 5, code: "WAL1-5", revealed: false },
      { slug: "tauchgang", pct: 10, code: "WAL1-10", revealed: false },
    ]);

    s.recordScore("bescherung", 320);
    expect(s.getBests()).toEqual({ tauchgang: 200, bescherung: 320 });
    expect(s.getVouchers()).toHaveLength(3);
  });

  it("revealVoucher deckt nur den passenden Gutschein auf", async () => {
    const s = await load();
    s.recordScore("tauchgang", 200);
    s.revealVoucher("tauchgang", 10);
    expect(s.getVouchers().map((v) => [v.pct, v.revealed])).toEqual([
      [5, false],
      [10, true],
    ]);
  });

  it("fakeRank bleibt unverändert", async () => {
    const s = await load();
    expect(s.fakeRank(0)).toBe(2480);
    expect(s.fakeRank(4000)).toBe(1);
    expect(s.fakeRank(10000)).toBe(1);
  });
});

describe("storage: Schema-Version", () => {
  it("unversionierte Altdaten bleiben lesbar und erhalten die Version 1", async () => {
    putRaw("player", JSON.stringify({ name: "Alt", newsletter: false }));
    putRaw("best", JSON.stringify({ farbenlager: 900 }));
    putRaw("vouchers", JSON.stringify([{ slug: "farbenlager", pct: 5, code: "WAL2-5", revealed: true }]));
    const s = await load();
    expect(s.getPlayer()).toEqual({ name: "Alt", newsletter: false });
    expect(s.getBests()).toEqual({ farbenlager: 900 });
    expect(s.getVouchers()).toEqual([{ slug: "farbenlager", pct: 5, code: "WAL2-5", revealed: true }]);
    expect(localStorage.getItem(K + "version")).toBe("1");
  });

  it("ungültige Versionsangabe wird wie Altdaten behandelt", async () => {
    putRaw("version", "kaputt");
    const s = await load();
    s.getBests();
    expect(localStorage.getItem(K + "version")).toBe("1");
  });

  it("neuere Version wird nicht zurückgestuft", async () => {
    putRaw("version", "7");
    const s = await load();
    s.recordScore("tauchgang", 10);
    expect(localStorage.getItem(K + "version")).toBe("7");
  });
});

describe("storage: Validierung", () => {
  it("kaputtes JSON liefert den Standardwert", async () => {
    putRaw("player", "{nicht json");
    putRaw("best", "[[[");
    putRaw("vouchers", "}");
    const s = await load();
    expect(s.getPlayer()).toBeNull();
    expect(s.getBests()).toEqual({});
    expect(s.getVouchers()).toEqual([]);
  });

  it("falsche Formen liefern den Standardwert", async () => {
    putRaw("player", JSON.stringify({ name: 42 }));
    putRaw("best", JSON.stringify([1, 2, 3]));
    putRaw("last", JSON.stringify("hallo"));
    putRaw("vouchers", JSON.stringify({ slug: "tauchgang" }));
    const s = await load();
    expect(s.getPlayer()).toBeNull();
    expect(s.getBests()).toEqual({});
    expect(s.getLast("tauchgang")).toBeNull();
    expect(s.getVouchers()).toEqual([]);
  });

  it("einzelne ungültige Einträge werden verworfen, gültige bleiben", async () => {
    putRaw(
      "best",
      JSON.stringify({ tauchgang: 300, farbenlager: "viel", unbekannt: 5, toString: 1 }),
    );
    putRaw(
      "vouchers",
      JSON.stringify([
        { slug: "tauchgang", pct: 5, code: "WAL1-5", revealed: false },
        { slug: "gibtsnicht", pct: 5, code: "X", revealed: false },
        { slug: "tauchgang", pct: 10 },
        null,
      ]),
    );
    const s = await load();
    expect(s.getBests()).toEqual({ tauchgang: 300 });
    expect(s.getVouchers()).toEqual([{ slug: "tauchgang", pct: 5, code: "WAL1-5", revealed: false }]);
    // Nach dem nächsten Ergebnis ist der gespeicherte Stand wieder sauber.
    s.recordScore("tauchgang", 100);
    expect(getRawJson("best")).toEqual({ tauchgang: 300 });
  });
});

describe("storage: Fallback ohne nutzbares localStorage", () => {
  it("volles localStorage: neue Werte bleiben im Speicher und überdecken alte", async () => {
    putRaw("best", JSON.stringify({ tauchgang: 50 }));
    const s = await load();
    s.getBests(); // Versionsprüfung vor dem Sperren abschliessen
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("voll", "QuotaExceededError");
    });
    expect(() => s.recordScore("tauchgang", 280)).not.toThrow();
    expect(s.getBests()).toEqual({ tauchgang: 280 });
    expect(s.getVouchers().map((v) => v.pct)).toEqual([5, 10, 20]);
    expect(getRawJson("best")).toEqual({ tauchgang: 50 }); // localStorage unverändert

    vi.restoreAllMocks();
    s.recordScore("tauchgang", 300);
    expect(getRawJson("best")).toEqual({ tauchgang: 300 }); // wieder persistiert
  });

  it("jeder Zugriff wirft: Spielablauf funktioniert im Speicher", async () => {
    const boom = () => {
      throw new DOMException("gesperrt", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(boom);
    const s = await load();
    expect(s.getPlayer()).toBeNull();
    s.setPlayer({ name: "Ohne", newsletter: false });
    expect(s.getPlayer()).toEqual({ name: "Ohne", newsletter: false });
    expect(s.recordScore("geschenkturm", 450)).toEqual({ prevBest: 0 });
    expect(s.recordScore("geschenkturm", 800)).toEqual({ prevBest: 450 });
    s.revealVoucher("geschenkturm", 10);
    expect(s.getVouchers().find((v) => v.pct === 10)?.revealed).toBe(true);
    expect(() => s.logout()).not.toThrow();
    expect(s.getPlayer()).toBeNull();
  });

  it("window.localStorage selbst wirft beim Zugriff", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("gesperrt", "SecurityError");
    });
    const s = await load();
    s.recordScore("farbenlager", 600);
    expect(s.getBests()).toEqual({ farbenlager: 600 });
    expect(s.getLast("farbenlager")).toBe(600);
  });
});

describe("storage: Ton-Einstellung", () => {
  it("speichert wie bisher unter switcher-advent:muted mit 1/0", async () => {
    putRaw("muted", "1");
    const s = await load();
    expect(s.getMutePreference()).toBe(true);
    s.setMutePreference(false);
    expect(localStorage.getItem(K + "muted")).toBe("0");
    expect(s.getMutePreference()).toBe(false);
  });

  it("sound.ts: gesperrtes localStorage wirft nicht, Einstellung bleibt in der Sitzung", async () => {
    const boom = () => {
      throw new DOMException("gesperrt", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
    vi.resetModules();
    const sound = await import("@/game/sound");
    expect(() => sound.isMuted()).not.toThrow();
    expect(sound.isMuted()).toBe(false);
    expect(() => sound.setMuted(true)).not.toThrow();
    expect(sound.isMuted()).toBe(true);
    expect(() => sound.unlockAudio()).not.toThrow();
  });
});

describe("storage: ohne Browser (SSR)", () => {
  it("liest Standardwerte und schreibt nichts", async () => {
    const s = await load();
    vi.stubGlobal("window", undefined);
    expect(s.getPlayer()).toBeNull();
    expect(s.getBests()).toEqual({});
    expect(s.getLast("tauchgang")).toBeNull();
    expect(s.getVouchers()).toEqual([]);
    expect(() => s.setPlayer({ name: "Server", newsletter: false })).not.toThrow();
    expect(s.recordScore("tauchgang", 500)).toEqual({ prevBest: 0 });
    expect(s.recordScore("tauchgang", 600)).toEqual({ prevBest: 0 }); // nichts gespeichert
    expect(() => s.logout()).not.toThrow();
    vi.unstubAllGlobals();
    expect(localStorage.length).toBe(0);
    expect(s.getPlayer()).toBeNull();
  });
});
