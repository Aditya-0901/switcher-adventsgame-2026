import { z } from "zod";
import { reachedTiers, TIERS, voucherCode, type GameSlug } from "./games";

const K = "switcher-advent:";

// --- Geschützter Zugriff ----------------------------------------------------
// localStorage kann fehlen, gesperrt sein (SecurityError) oder voll sein
// (QuotaExceededError). Dann bleiben Werte für die laufende Sitzung im Speicher,
// damit Spielstand und Gutscheine trotzdem funktionieren.

/** Werte, die nicht in localStorage geschrieben werden konnten; haben Vorrang beim Lesen. */
const memory = new Map<string, string>();

const isBrowser = () => typeof window !== "undefined";

function storage(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function getRaw(key: string): string | null {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    return storage()?.getItem(K + key) ?? null;
  } catch {
    return null;
  }
}

function setRaw(key: string, value: string) {
  try {
    const s = storage();
    if (s) {
      s.setItem(K + key, value);
      memory.delete(key);
      return;
    }
  } catch {
    // fällt auf den Speicher zurück
  }
  memory.set(key, value);
}

function removeRaw(key: string) {
  memory.delete(key);
  try {
    storage()?.removeItem(K + key);
  } catch {
    // nichts mehr zu entfernen
  }
}

// --- Schema-Version ---------------------------------------------------------
// Die Version steht separat unter `switcher-advent:version`; die Datenschlüssel
// behalten ihr bisheriges Format, damit ältere Stände lesbar bleiben.

const SCHEMA_VERSION = 1;
const VERSION_KEY = "version";

/** MIGRATIONS[n] hebt gespeicherte Daten von Version n auf n + 1. */
const MIGRATIONS: Record<number, () => void> = {
  // 0 = unversionierte Altdaten: gleiche Form wie v1, ungültige Einträge filtert read().
  0: () => {},
};

let schemaChecked = false;
function ensureSchema() {
  if (schemaChecked) return;
  schemaChecked = true;
  const stored = Number(getRaw(VERSION_KEY) ?? 0);
  let v = Number.isInteger(stored) && stored >= 0 ? stored : 0;
  // Aktuell, oder von neuerer App-Version geschrieben: nichts ändern, nicht zurückstufen.
  if (v >= SCHEMA_VERSION) return;
  while (v < SCHEMA_VERSION) MIGRATIONS[v++]?.();
  setRaw(VERSION_KEY, String(SCHEMA_VERSION));
}

// --- Validierung ------------------------------------------------------------

const slugSchema = z
  .string()
  .refine((s): s is GameSlug => Object.prototype.hasOwnProperty.call(TIERS, s));
const scoreSchema = z.number().finite();

const playerSchema = z.object({ name: z.string(), newsletter: z.boolean() }).nullable();

/** Punkte je Spiel; einzelne ungültige Einträge werden verworfen, der Rest bleibt. */
const scoresSchema = z.record(z.unknown()).transform((rec) => {
  const out: Partial<Record<GameSlug, number>> = {};
  for (const [k, v] of Object.entries(rec)) {
    const slug = slugSchema.safeParse(k);
    const score = scoreSchema.safeParse(v);
    if (slug.success && score.success) out[slug.data] = score.data;
  }
  return out;
});

const voucherSchema = z.object({
  slug: slugSchema,
  pct: z.number().finite(),
  code: z.string(),
  revealed: z.boolean(),
});
/** Gutscheine; einzelne ungültige Einträge werden verworfen, der Rest bleibt. */
const vouchersSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const v = voucherSchema.safeParse(item);
    return v.success ? [v.data] : [];
  }),
);

function read<T>(key: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, fallback: T): T {
  if (!isBrowser()) return fallback;
  ensureSchema();
  const raw = getRaw(key);
  if (!raw) return fallback;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  if (!isBrowser()) return;
  ensureSchema();
  setRaw(key, JSON.stringify(v));
}

type Scores = Partial<Record<GameSlug, number>>;
const readScores = (key: "best" | "last") => read<Scores>(key, scoresSchema, {});

// --- Öffentliche API --------------------------------------------------------

export type Player = { name: string; newsletter: boolean };
export type Voucher = { slug: GameSlug; pct: number; code: string; revealed: boolean };

export const getPlayer = () => read<Player | null>("player", playerSchema, null);
export const setPlayer = (p: Player) => write("player", p);
export const logout = () => {
  if (isBrowser()) removeRaw("player");
};

export const getBests = () => readScores("best");
export const getLast = (slug: GameSlug) => readScores("last")[slug] ?? null;
export const getVouchers = () => read<Voucher[]>("vouchers", vouchersSchema, []);

export function recordScore(slug: GameSlug, score: number) {
  const best = getBests();
  const prevBest = best[slug] ?? 0;
  best[slug] = Math.max(prevBest, score);
  write("best", best);
  write("last", { ...readScores("last"), [slug]: score });
  const vouchers = getVouchers();
  for (const pct of reachedTiers(slug, score)) {
    if (!vouchers.some((v) => v.slug === slug && v.pct === pct)) {
      vouchers.push({ slug, pct, code: voucherCode(slug, pct), revealed: false });
    }
  }
  write("vouchers", vouchers);
  return { prevBest };
}

export function revealVoucher(slug: GameSlug, pct: number) {
  const vouchers = getVouchers().map((v) =>
    v.slug === slug && v.pct === pct ? { ...v, revealed: true } : v,
  );
  write("vouchers", vouchers);
}

/** Ton-Einstellung (`switcher-advent:muted`, Werte "1"/"0" wie bisher), geschützt wie alle Zugriffe. */
export const getMutePreference = () => isBrowser() && getRaw("muted") === "1";
export const setMutePreference = (muted: boolean) => {
  if (isBrowser()) setRaw("muted", muted ? "1" : "0");
};

/** Fake-Gesamtrang aus der Summe der Bestleistungen. */
export function fakeRank(total: number) {
  const players = 2480;
  return Math.max(1, Math.round(players * Math.pow(Math.max(0, 1 - total / 4000), 2.2)));
}
