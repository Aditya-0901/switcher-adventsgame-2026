/**
 * Spielerprofil im Shopify-Kunden-Metafeld `custom.switcher_advent_profile` (Customer Account API, nur Server).
 *
 * Lesen: bei jeder Anmeldung im Rückruf, mit dem frisch getauschten Access-Token (zusammen mit dem Vornamen).
 * Schreiben: einmalig nach dem Willkommensformular (POST /auth/profile), mit dem Access-Token aus dem kurzlebigen,
 * verschlüsselten Onboarding-Cookie. Die Kunden-ID (ownerId) wird dafür direkt vor dem Schreiben bei Shopify abgefragt
 * und nirgends gespeichert.
 *
 * Fail closed: Jeder Fehler (HTTP-Fehler, GraphQL-«errors» – auch neben Teildaten –, fehlende Felder, userErrors) wirft
 * ProfileError. Insbesondere gilt ein verweigerter Lesezugriff nie als «kein Profil» (sonst sähe ein wiederkehrender
 * Kunde das Willkommensformular und überschriebe sein Profil). Nur ein ausdrücklich leeres Metafeld (metafield: null
 * ohne Fehler) bedeutet «neuer Spieler».
 *
 * Voraussetzung in Shopify (docs/shopify-auth.md §6): Metafeld-Definition für Kunden mit Customer-Account-API-Zugriff
 * «Lesen und schreiben» sowie Kunden-Lese-/Schreibrechte des Headless-Clients.
 */
import {
  PROFILE_KEY,
  PROFILE_NAMESPACE,
  TERMS_VERSION,
  isPlayerProfile,
  type PlayerProfile,
} from "./profile";
import { USER_AGENT, REQUEST_TIMEOUT_MS, type FetchLike } from "./oidc.server";

export class ProfileError extends Error {
  constructor(public code: "denied" | "unavailable" | "failed") {
    super(code);
  }
}

/** Inhalt des Metafelds (JSON). */
export interface StoredProfile {
  v: 1;
  name: string;
  newsletter: boolean;
  termsVersion: string;
  /** ISO-Zeitpunkt der Bestätigung (Serverzeit) */
  termsAcceptedAt: string;
}

export interface CustomerProfileRead {
  firstName: string | null;
  /** gültiges Profil oder null (kein bzw. unbrauchbarer Eintrag) */
  profile: PlayerProfile | null;
  /** compareDigest eines vorhandenen Eintrags (auch eines unbrauchbaren), sonst null → nur Neuanlage erlaubt */
  digest: string | null;
  /** Shopify-Kunden-ID (GID) – nur für ownerId beim Schreiben; verlässt den Server nie */
  customerId: string;
}

export function parseStoredProfile(value: unknown): PlayerProfile | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const s = raw as Partial<StoredProfile>;
  if (s.v !== 1 || typeof s.termsVersion !== "string" || typeof s.termsAcceptedAt !== "string")
    return null;
  const profile = { name: s.name, newsletter: s.newsletter };
  return isPlayerProfile(profile) ? { name: profile.name, newsletter: profile.newsletter } : null;
}

export function buildStoredProfile(p: PlayerProfile, now: number): StoredProfile {
  return {
    v: 1,
    name: p.name,
    newsletter: p.newsletter,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date(now).toISOString(),
  };
}

/** GraphQL-Fehler (code in extensions) oder userError (code direkt). */
type GqlError = { message?: unknown; code?: unknown; extensions?: { code?: unknown } };

function classify(errors: GqlError[]): ProfileError {
  const code = (e: GqlError) => e?.extensions?.code ?? e?.code;
  const denied = errors.some(
    (e) =>
      code(e) === "ACCESS_DENIED" ||
      (typeof e?.message === "string" && /access denied/i.test(e.message)),
  );
  if (denied) return new ProfileError("denied");
  if (errors.some((e) => code(e) === "THROTTLED")) return new ProfileError("unavailable");
  return new ProfileError("failed");
}

async function gql(
  api: string | undefined,
  accessToken: string,
  query: string,
  variables: Record<string, unknown> | undefined,
  fetchFn: FetchLike,
): Promise<Record<string, unknown>> {
  if (!api) throw new ProfileError("unavailable");
  let res: Response;
  try {
    res = await fetchFn(api, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        // Shopify erwartet das Token roh (ohne «Bearer»)
        Authorization: accessToken,
      },
      body: JSON.stringify(variables ? { query, variables } : { query }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ProfileError("unavailable");
  }
  if (res.status === 401 || res.status === 403) throw new ProfileError("denied");
  if (!res.ok) throw new ProfileError("unavailable");
  let json: { data?: unknown; errors?: unknown };
  try {
    json = (await res.json()) as typeof json;
  } catch {
    throw new ProfileError("failed");
  }
  if (Array.isArray(json.errors) && json.errors.length > 0)
    throw classify(json.errors as GqlError[]);
  if (typeof json.data !== "object" || json.data === null) throw new ProfileError("failed");
  return json.data as Record<string, unknown>;
}

const READ_QUERY = `query SwitcherProfile {
  customer {
    id
    firstName
    metafield(namespace: "${PROFILE_NAMESPACE}", key: "${PROFILE_KEY}") { value compareDigest }
  }
}`;

const WRITE_MUTATION = `mutation SwitcherProfileSet($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) {
    metafields { namespace key value }
    userErrors { field message code }
  }
}`;

/** Liest Vorname und Profil des angemeldeten Kunden. Wirft ProfileError bei jedem Fehler (fail closed). */
export async function readCustomerProfile(
  api: string | undefined,
  accessToken: string,
  fetchFn: FetchLike,
): Promise<CustomerProfileRead> {
  const data = await gql(api, accessToken, READ_QUERY, undefined, fetchFn);
  const customer = data["customer"] as
    { id?: unknown; firstName?: unknown; metafield?: unknown } | null | undefined;
  if (!customer || typeof customer.id !== "string" || !customer.id)
    throw new ProfileError("failed");
  if (!("metafield" in customer)) throw new ProfileError("failed");
  const fn = customer.firstName;
  const firstName = typeof fn === "string" && fn.trim() ? fn.trim().slice(0, 40) : null;
  const mf = customer.metafield as { value?: unknown; compareDigest?: unknown } | null;
  if (mf === null) return { firstName, profile: null, digest: null, customerId: customer.id };
  if (typeof mf !== "object" || typeof mf.compareDigest !== "string")
    throw new ProfileError("failed");
  const profile = parseStoredProfile(mf.value);
  if (!profile) console.warn("[auth] profile: stored_value_invalid");
  return { firstName, profile, digest: mf.compareDigest, customerId: customer.id };
}

/**
 * Schreibt das Profil (metafieldsSet). compareDigest: null = nur anlegen, wenn noch keins existiert; sonst der Digest
 * des gelesenen Eintrags (Shopify lehnt ab, wenn er sich inzwischen geändert hat). Erfolg nur, wenn Shopify genau
 * diesen Eintrag ohne userErrors zurückgibt.
 */
export async function writeCustomerProfile(
  api: string | undefined,
  accessToken: string,
  customerId: string,
  stored: StoredProfile,
  digest: string | null,
  fetchFn: FetchLike,
): Promise<PlayerProfile> {
  const value = JSON.stringify(stored);
  const data = await gql(
    api,
    accessToken,
    WRITE_MUTATION,
    {
      metafields: [
        {
          ownerId: customerId,
          namespace: PROFILE_NAMESPACE,
          key: PROFILE_KEY,
          type: "json",
          value,
          compareDigest: digest,
        },
      ],
    },
    fetchFn,
  );
  const result = data["metafieldsSet"] as
    { metafields?: unknown; userErrors?: unknown } | null | undefined;
  if (!result) throw new ProfileError("failed");
  const userErrors = Array.isArray(result.userErrors) ? (result.userErrors as GqlError[]) : null;
  if (!userErrors) throw new ProfileError("failed");
  if (userErrors.length > 0) {
    console.warn("[auth] profile: user_errors");
    throw classify(userErrors);
  }
  const written = Array.isArray(result.metafields) ? (result.metafields as unknown[]) : [];
  const saved = written.find(
    (m) =>
      typeof m === "object" &&
      m !== null &&
      (m as { namespace?: unknown }).namespace === PROFILE_NAMESPACE &&
      (m as { key?: unknown }).key === PROFILE_KEY,
  ) as { value?: unknown } | undefined;
  const profile = saved ? parseStoredProfile(saved.value) : null;
  if (!profile || profile.name !== stored.name || profile.newsletter !== stored.newsletter)
    throw new ProfileError("failed");
  return profile;
}
