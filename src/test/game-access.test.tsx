/**
 * Spiele-Schutz: alle vier Spielrouten hängen unter der Layout-Route /spiel, deren beforeLoad den Anmeldestatus beim
 * Server abfragt. Nicht angemeldet → Weiterleitung zu /start (mit Grund und Rücksprungziel); angemeldet → Spiel lädt.
 */
import { QueryClient } from "@tanstack/react-query";
import { createRouter, isRedirect } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthStatus } from "@/lib/auth/types";

const status = vi.hoisted(() => ({ current: null as AuthStatus | null }));
vi.mock("@/lib/auth/auth-fns", () => ({ getAuthStatus: vi.fn(async () => status.current) }));

import { requireGameSession } from "@/lib/auth/game-guard";
import { Route as ErgebnisLayout } from "@/routes/ergebnis";
import { Route as SpielLayout } from "@/routes/spiel";
import { routeTree } from "@/routeTree.gen";

const GAMES = ["tauchgang", "farbenlager", "geschenkturm", "bescherung"] as const;
const signedOut = (reason: AuthStatus["reason"]): AuthStatus => ({
  configured: reason !== "not_configured",
  loggedIn: false,
  firstName: null,
  bypass: false,
  reason,
  accountTag: null,
  profile: null,
});
const signedIn: AuthStatus = {
  configured: true,
  loggedIn: true,
  firstName: "Anna",
  bypass: false,
  reason: null,
  accountTag: "tagAnna0123456789abcd",
  profile: { name: "Anna", newsletter: false },
};
type BeforeLoad = (o: { location: { pathname: string } }) => Promise<unknown>;

async function redirectOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (isRedirect(e)) return e.options.href;
    throw e;
  }
  return null;
}

beforeEach(() => {
  status.current = null;
});

describe("Spiele-Schutz", () => {
  it("alle vier Spielrouten liegen unter der geschützten Layout-Route /spiel", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const g of GAMES) {
      const ids = router.matchRoutes(`/spiel/${g}`).map((m) => m.routeId);
      expect(ids).toEqual(["__root__", "/spiel", `/spiel/${g}`]);
    }
  });

  it.each(GAMES)("nicht angemeldet: /spiel/%s → /start mit Grund und Rücksprungziel", async (g) => {
    status.current = signedOut("required");
    expect(await redirectOf(requireGameSession(`/spiel/${g}`))).toBe(
      `/start?auth=required&returnTo=%2Fspiel%2F${g}`,
    );
  });

  it("abgelaufen oder nicht eingerichtet → entsprechender Grund", async () => {
    status.current = signedOut("expired");
    expect(await redirectOf(requireGameSession("/spiel/bescherung"))).toBe(
      "/start?auth=expired&returnTo=%2Fspiel%2Fbescherung",
    );
    status.current = signedOut("not_configured");
    expect(await redirectOf(requireGameSession("/spiel/tauchgang"))).toBe(
      "/start?auth=not_configured&returnTo=%2Fspiel%2Ftauchgang",
    );
  });

  it.each(GAMES)("angemeldet: /spiel/%s lädt und erhält den Kontokennwert", async (g) => {
    status.current = signedIn;
    expect(await redirectOf(requireGameSession(`/spiel/${g}`))).toBeNull();
    expect(await requireGameSession(`/spiel/${g}`)).toEqual({ accountTag: signedIn.accountTag });
  });

  it("«/spiel» allein → Startseite", async () => {
    status.current = signedIn;
    expect(await redirectOf(requireGameSession("/spiel"))).toBe("/start");
  });

  it("die Layout-Route verwendet genau diese Prüfung", async () => {
    status.current = signedOut("required");
    const beforeLoad = SpielLayout.options.beforeLoad as unknown as BeforeLoad;
    expect(await redirectOf(beforeLoad({ location: { pathname: "/spiel/geschenkturm" } }))).toBe(
      "/start?auth=required&returnTo=%2Fspiel%2Fgeschenkturm",
    );
  });
});

describe("Ergebnisseiten-Schutz (zeigen lokale Punktzahlen und Gutscheine)", () => {
  it("alle vier Ergebnisseiten liegen unter der geschützten Layout-Route /ergebnis", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const g of GAMES) {
      const ids = router.matchRoutes(`/ergebnis/${g}`).map((m) => m.routeId);
      expect(ids).toEqual(["__root__", "/ergebnis", "/ergebnis/$spiel"]);
    }
  });

  it.each(GAMES)("nicht angemeldet: /ergebnis/%s → /start mit Rücksprungziel", async (g) => {
    status.current = signedOut("required");
    const beforeLoad = ErgebnisLayout.options.beforeLoad as unknown as BeforeLoad;
    expect(await redirectOf(beforeLoad({ location: { pathname: `/ergebnis/${g}` } }))).toBe(
      `/start?auth=required&returnTo=%2Fergebnis%2F${g}`,
    );
  });

  it("angemeldet: Ergebnisseite lädt; «/ergebnis» allein → Startseite", async () => {
    status.current = signedIn;
    const beforeLoad = ErgebnisLayout.options.beforeLoad as unknown as BeforeLoad;
    expect(await beforeLoad({ location: { pathname: "/ergebnis/farbenlager" } })).toEqual({
      accountTag: signedIn.accountTag,
    });
    expect(await redirectOf(beforeLoad({ location: { pathname: "/ergebnis" } }))).toBe("/start");
  });
});
