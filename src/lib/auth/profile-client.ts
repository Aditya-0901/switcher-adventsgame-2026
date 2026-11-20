/**
 * Browser-Seite des Willkommensformulars: schickt Name, Teilnahmebedingungen und Newsletter-Wunsch an POST
 * /auth/profile. Das Profil gilt erst als gespeichert, wenn der Server (nach Shopify) ok meldet – ein Fehler wird nie
 * durch lokales Speichern ersetzt. Jede unerwartete Antwort zählt als «failed».
 */
import { isPlayerProfile, type ProfileSaveError, type ProfileSaveResult } from "./profile";

const CODES: ReadonlySet<ProfileSaveError> = new Set<ProfileSaveError>([
  "invalid",
  "session",
  "onboarding_expired",
  "denied",
  "unavailable",
  "failed",
  "forbidden",
  "not_configured",
]);

export async function saveProfile(input: {
  name: string;
  newsletter: boolean;
  terms: boolean;
}): Promise<ProfileSaveResult> {
  let res: Response;
  try {
    res = await fetch("/auth/profile", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { ok: false, error: "unavailable" };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: "failed" };
  }
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (res.ok && b["ok"] === true && isPlayerProfile(b["profile"]))
    return { ok: true, profile: { name: b["profile"].name, newsletter: b["profile"].newsletter } };
  const error = b["error"];
  return {
    ok: false,
    error:
      typeof error === "string" && CODES.has(error as ProfileSaveError)
        ? (error as ProfileSaveError)
        : "failed",
  };
}
