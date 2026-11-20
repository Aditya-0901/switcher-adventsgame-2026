/**
 * Server-Funktion für den Anmeldestatus. Läuft immer auf dem Server (beim ersten Seitenaufruf direkt, bei späterer
 * Navigation per RPC) und liefert dem Browser nur { configured, loggedIn, firstName, bypass, reason } – nie Tokens.
 * Wird von der Startseite und vom Spiele-Schutz (src/routes/spiel.tsx) verwendet.
 */
import { createServerFn } from "@tanstack/react-start";
import type { AuthStatus } from "./types";

export type { AuthStatus };

export const getAuthStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthStatus> => {
    const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
    const { defaultDeps, getAuthState } = await import("./handlers.server");
    const { clearSessionCookie } = await import("./session.server");
    const { status, clearCookie } = await getAuthState(getRequest(), defaultDeps());
    setResponseHeader("Cache-Control", "no-store");
    if (clearCookie) setResponseHeader("Set-Cookie", clearSessionCookie());
    return status;
  },
);
