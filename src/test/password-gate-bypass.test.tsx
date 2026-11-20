/**
 * Vorübergehender Schalter TEMP_DEPLOY_DISABLE_PASSWORD_GATE: blendet nur den Switcher-Passwortbildschirm aus.
 * Geprüft: Schalter nur auf dem Server und nur mit genau "true"; Fehler → Bildschirm bleibt; Bildschirm in beiden Modi;
 * Shopify-Anmeldung, Sitzung und Spiele-Schutz verhalten sich mit und ohne Schalter identisch.
 */
import { isRedirect } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthStatus } from "@/lib/auth/types";

const status = vi.hoisted(() => ({ current: null as AuthStatus | null }));
vi.mock("@/lib/auth/auth-fns", () => ({ getAuthStatus: vi.fn(async () => status.current) }));
vi.mock("@/lib/password-gate-config", () => ({
  loadPasswordGateConfig: vi.fn(async () => ({ disabled: true })),
}));

import { PasswordGate } from "@/components/PasswordGate";
import { loadAuthConfig } from "@/lib/auth/config.server";
import { requireGameSession } from "@/lib/auth/game-guard";
import { getAuthState, handleCallback, type AuthDeps } from "@/lib/auth/handlers.server";
import { PASSWORD_GATE_ENV, passwordGateDisabled } from "@/lib/password-gate-config.server";
import { Route as RootRoute } from "@/routes/__root";
import { VALID_ENV } from "./auth-fixtures";

const GATE_KEY = "sw-gate-until";
const NGROK = "https://requisite-stiffly-luridness.ngrok-free.dev";

const renderGate = (disabled?: boolean) =>
  render(
    <PasswordGate disabled={disabled}>
      <p>Spielinhalt</p>
    </PasswordGate>,
  );
const gateShown = () => screen.queryByLabelText("Passwort") !== null;

beforeEach(() => {
  localStorage.clear();
  // wie im Produktions-Build und auf dem Tunnel: der lokale Testmodus ist aus
  vi.stubEnv("DEV", false);
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_LOCAL_GAME_BYPASS", undefined);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("Schalter auf dem Server", () => {
  it("nur genau «true» schaltet den Passwortbildschirm aus", () => {
    expect(passwordGateDisabled({ [PASSWORD_GATE_ENV]: "true" })).toBe(true);
    expect(passwordGateDisabled({ [PASSWORD_GATE_ENV]: " true " })).toBe(true);
    for (const v of [undefined, "", "false", "0", "1", "yes", "TRUE", "True", "on"])
      expect(passwordGateDisabled({ [PASSWORD_GATE_ENV]: v }), JSON.stringify(v)).toBe(false);
    expect(passwordGateDisabled({})).toBe(false);
  });

  it("ist keine VITE_-Variable (Vite gibt nur VITE_* an den Browser weiter)", () => {
    expect(PASSWORD_GATE_ENV).toBe("TEMP_DEPLOY_DISABLE_PASSWORD_GATE");
    expect(PASSWORD_GATE_ENV.startsWith("VITE_")).toBe(false);
  });

  it("liest process.env auf dem Server", () => {
    vi.stubEnv(PASSWORD_GATE_ENV, "true");
    expect(passwordGateDisabled()).toBe(true);
    vi.stubEnv(PASSWORD_GATE_ENV, "false");
    expect(passwordGateDisabled()).toBe(false);
  });
});

describe("Wurzelroute", () => {
  it("der loader liefert die Einstellung an den Passwortbildschirm", async () => {
    const loader = RootRoute.options.loader as unknown as () => Promise<{ disabled: boolean }>;
    expect(await loader()).toEqual({ disabled: true });
    expect(RootRoute.options.staleTime).toBe(Infinity);
  });

  it("Fehler oder unklare Antwort → Passwortbildschirm bleibt (fail closed)", async () => {
    const { loadPasswordGateConfig } = await vi.importActual<
      typeof import("@/lib/password-gate-config")
    >("@/lib/password-gate-config");
    expect(await loadPasswordGateConfig(async () => ({ disabled: true }))).toEqual({
      disabled: true,
    });
    expect(await loadPasswordGateConfig(async () => ({ disabled: false }))).toEqual({
      disabled: false,
    });
    expect(
      await loadPasswordGateConfig(async () => {
        throw new Error("offline");
      }),
    ).toEqual({ disabled: false });
    expect(
      await loadPasswordGateConfig(
        async () => ({ disabled: "true" }) as unknown as { disabled: boolean },
      ),
    ).toEqual({ disabled: false });
  });
});

describe("Switcher-Passwortbildschirm", () => {
  it("Schalter an: Bildschirm übersprungen (unabhängig vom Host), keine Freischaltung gespeichert", async () => {
    renderGate(true);
    expect(await screen.findByText("Spielinhalt")).toBeTruthy();
    expect(gateShown()).toBe(false);
    expect(localStorage.getItem(GATE_KEY)).toBeNull();
  });

  it.each([[false], [undefined]])("Schalter %o: Passwort erforderlich", async (disabled) => {
    renderGate(disabled);
    expect(await screen.findByLabelText("Passwort")).toBeTruthy();
    expect(screen.queryByText("Spielinhalt")).toBeNull();
  });

  it("Schalter wieder aus → Bildschirm ist sofort wieder da", async () => {
    const { rerender } = renderGate(true);
    await screen.findByText("Spielinhalt");
    rerender(
      <PasswordGate disabled={false}>
        <p>Spielinhalt</p>
      </PasswordGate>,
    );
    expect(await screen.findByLabelText("Passwort")).toBeTruthy();
    expect(screen.queryByText("Spielinhalt")).toBeNull();
  });
});

describe.each([
  ["an", "true"],
  ["aus", undefined],
])("Schutz bleibt unverändert – Schalter %s", (_label, flag) => {
  beforeEach(() => {
    vi.stubEnv(PASSWORD_GATE_ENV, flag);
  });
  const deps = (env: Record<string, string> = VALID_ENV): AuthDeps => ({
    config: loadAuthConfig(env, false),
    fetch: async () => {
      throw new Error("kein Netz im Test");
    },
    now: () => Date.now(),
  });
  const signedOut: AuthStatus = {
    configured: true,
    loggedIn: false,
    firstName: null,
    bypass: false,
    reason: "required",
    accountTag: null,
    profile: null,
  };

  it.each(["tauchgang", "farbenlager", "geschenkturm", "bescherung"])(
    "nicht angemeldet: /spiel/%s → Weiterleitung zur Startseite",
    async (g) => {
      status.current = signedOut;
      const href = await requireGameSession(`/spiel/${g}`).then(
        () => null,
        (e: unknown) => (isRedirect(e) ? e.options.href : "kein Redirect"),
      );
      expect(href).toBe(`/start?auth=required&returnTo=%2Fspiel%2F${g}`);
    },
  );

  it("Sitzung über die ngrok-Adresse: ohne Cookie nicht angemeldet, kein lokaler Testmodus", async () => {
    const st = await getAuthState(new Request(`${NGROK}/spiel/tauchgang`), deps());
    expect(st.status).toMatchObject({ loggedIn: false, bypass: false, accountTag: null });
  });

  it("gefälschtes Sitzungs-Cookie bleibt ungültig", async () => {
    const forged = new Request(`${NGROK}/start`, {
      headers: { cookie: "__Host-sw_session=v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB" },
    });
    expect((await getAuthState(forged, deps())).status.loggedIn).toBe(false);
  });

  it("Rückruf ohne gültigen Anmeldevorgang → ungültig", async () => {
    const res = await handleCallback(new Request(`${NGROK}/auth/callback?code=x&state=y`), deps());
    expect(res.headers.get("location")).toBe("/start?auth_error=invalid");
  });

  it("Anmeldung nicht eingerichtet → Spiele bleiben gesperrt", async () => {
    const st = await getAuthState(new Request(`${NGROK}/start`), deps({}));
    expect(st.status).toMatchObject({ loggedIn: false, reason: "not_configured" });
  });
});
