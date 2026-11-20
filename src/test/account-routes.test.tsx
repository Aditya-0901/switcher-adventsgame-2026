/**
 * Kontotrennung in den echten Routen: /spiel- und /ergebnis-Layout (vor der Kind-Route) und die Startseite.
 * Die Layout- und Startseiten-Optionen (beforeLoad, loader, component) stammen unverändert aus src/routes/*; nur der
 * Wurzel-Rahmen ist ein schlanker Testrahmen (jsdom lädt die Stylesheets der echten Wurzelroute nie). Statt der
 * eingefrorenen Spiel-/Ergebnisseite rendert eine Messseite, die beim Rendern und im Effekt liest – wie die echten
 * Seiten (storage.ts wird dort frühestens in Effekten bzw. bei Spielende gelesen).
 *
 * Spielerprofil: kommt im echten Modus aus dem Anmeldestatus (Shopify-Metafeld, vom Server); das Willkommensformular
 * speichert über POST /auth/profile (hier: fetch nachgebaut). Lokal wird das Profil im echten Modus nicht gespeichert.
 */
import { QueryClient } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerProfile } from "@/lib/auth/profile";
import type { AuthStatus } from "@/lib/auth/types";

const status = vi.hoisted(() => ({ current: null as AuthStatus | null }));
vi.mock("@/lib/auth/auth-fns", () => ({ getAuthStatus: vi.fn(async () => status.current) }));
// ganze Seitenwechsel (jsdom kann nicht navigieren): nur aufzeichnen
vi.mock("@/lib/browser-nav", () => ({ loadPage: vi.fn(), replacePage: vi.fn() }));

import { OWNER_KEY, ensureLocalOwner } from "@/lib/account/local-cache";
import {
  getBests,
  getMutePreference,
  getPlayer,
  getVouchers,
  recordScore,
  setMutePreference,
  setPlayer,
} from "@/game/storage";
import { loadPage, replacePage } from "@/lib/browser-nav";
import "@/routeTree.gen"; // setzt die echten Routen-IDs (/spiel, /ergebnis, /start)
import { Route as ErgebnisRoute } from "@/routes/ergebnis";
import { Route as SpielRoute } from "@/routes/spiel";
import { Route as StartRoute } from "@/routes/start";

const A = "tagA_customer_000000001";
const B = "tagB_customer_000000002";
const signedIn = (
  accountTag: string | null,
  firstName: string | null = null,
  profile: PlayerProfile | null = null,
): AuthStatus => ({
  configured: true,
  loggedIn: true,
  firstName,
  bypass: false,
  reason: null,
  accountTag,
  profile,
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
const ANNA: PlayerProfile = { name: "Anna", newsletter: false };

/** Antwort von POST /auth/profile nachbauen; zeichnet die Anfragen auf. */
function mockSave(reply: { status: number; body: unknown } | "network") {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (reply === "network") throw new TypeError("Netzwerkfehler");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "Content-Type": "application/json" },
    });
  });
}
const saved = (profile: PlayerProfile) => ({ status: 200, body: { ok: true, profile } });

/** Gerät, auf dem Kundin A gespielt hat (Daten gehören A). */
function deviceUsedByA() {
  ensureLocalOwner(A);
  setPlayer({ name: "Anna", newsletter: false });
  recordScore("tauchgang", 300);
  setMutePreference(true);
}

type Seen = { phase: "render" | "effect"; player: string | null; bests: object; vouchers: number };
let seen: Seen[] = [];
function Probe() {
  const read = (phase: Seen["phase"]): Seen => ({
    phase,
    player: getPlayer()?.name ?? null,
    bests: getBests(),
    vouchers: getVouchers().length,
  });
  seen.push(read("render"));
  useEffect(() => {
    seen.push(read("effect"));
  }, []);
  return <p data-testid="probe">Messseite</p>;
}

type AnyOptions = Parameters<typeof createRoute>[0];
function mountLayout(layout: typeof SpielRoute | typeof ErgebnisRoute, base: string) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const L = createRoute({
    getParentRoute: () => root,
    path: base,
    beforeLoad: layout.options.beforeLoad,
    loader: layout.options.loader,
    component: layout.options.component,
  } as unknown as AnyOptions);
  const child = createRoute({
    getParentRoute: () => L,
    path: "tauchgang",
    component: Probe,
  } as unknown as AnyOptions);
  const start = createRoute({
    getParentRoute: () => root,
    path: "start",
    component: () => <p data-testid="start">Startseite</p>,
  } as unknown as AnyOptions);
  const router = createRouter({
    routeTree: root.addChildren([L.addChildren([child]), start]),
    history: createMemoryHistory({ initialEntries: [`/${base}/tauchgang`] }),
    context: { queryClient: new QueryClient() },
  });
  render(<RouterProvider router={router} />);
  return router;
}

/** Startseite mit Suchteil, z. B. "?returnTo=%2Fspiel%2Ftauchgang" (die Seite liest window.location.search). */
function mountStart(search = "") {
  window.history.replaceState(null, "", `/start${search}`);
  const root = createRootRoute({ component: () => <Outlet /> });
  const start = createRoute({
    getParentRoute: () => root,
    path: "start",
    component: StartRoute.options.component,
  } as unknown as AnyOptions);
  const router = createRouter({
    routeTree: root.addChildren([start]),
    history: createMemoryHistory({ initialEntries: ["/start"] }),
    context: { queryClient: new QueryClient() },
  });
  render(<RouterProvider router={router} />);
}

beforeEach(() => {
  localStorage.clear();
  seen = [];
  status.current = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(loadPage).mockClear();
  vi.mocked(replacePage).mockClear();
  window.history.replaceState(null, "", "/");
});

describe.each([
  ["spiel", SpielRoute],
  ["ergebnis", ErgebnisRoute],
] as const)("Layout /%s: Kontotrennung vor der Kind-Route", (base, layout) => {
  it("Kunde B: die Seite darunter liest schon beim ersten Rendern nichts von A", async () => {
    deviceUsedByA();
    status.current = signedIn(B);
    mountLayout(layout, base);
    await screen.findByTestId("probe");
    await waitFor(() => expect(seen.some((s) => s.phase === "effect")).toBe(true));
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) expect(s).toMatchObject({ player: null, bests: {}, vouchers: 0 });
    expect(localStorage.getItem(OWNER_KEY)).toBe(B);
    expect(getMutePreference()).toBe(true);
  });

  it("Kundin A kommt zurück: sieht ihre eigenen Daten", async () => {
    deviceUsedByA();
    status.current = signedIn(A);
    mountLayout(layout, base);
    await screen.findByTestId("probe");
    await waitFor(() => expect(seen.some((s) => s.phase === "effect")).toBe(true));
    for (const s of seen) expect(s.player).toBe("Anna");
    expect(seen[0]!.bests).toEqual({ tauchgang: 300 });
  });

  it("angemeldet, aber ohne gültigen Kennwert: nichts sichtbar, nichts zugeordnet", async () => {
    deviceUsedByA();
    status.current = signedIn(null);
    mountLayout(layout, base);
    await screen.findByTestId("probe");
    for (const s of seen) expect(s).toMatchObject({ player: null, bests: {}, vouchers: 0 });
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
    expect(getMutePreference()).toBe(true);
  });

  it("nicht angemeldet: Seite wird gar nicht gerendert (Weiterleitung zur Startseite)", async () => {
    deviceUsedByA();
    status.current = signedOut;
    mountLayout(layout, base);
    await screen.findByTestId("start");
    expect(screen.queryByTestId("probe")).toBeNull();
    expect(seen).toEqual([]);
  });
});

describe("Startseite", () => {
  it("Kunde B auf A's Gerät: Willkommensformular statt A's Profil, A's Daten gelöscht", async () => {
    deviceUsedByA();
    status.current = signedIn(B, "Ben");
    mountStart();
    await screen.findByText("Willkommen!");
    expect(screen.queryByText("Anna")).toBeNull();
    expect(screen.getByDisplayValue("Ben")).toBeInTheDocument(); // Vorname von Shopify vorausgefüllt
    expect(getBests()).toEqual({});
    expect(getVouchers()).toEqual([]);
    expect(localStorage.getItem(OWNER_KEY)).toBe(B);
    expect(getMutePreference()).toBe(true);
  });

  it("Kundin A kommt zurück: ihr eigener Bereich mit ihrem Namen", async () => {
    deviceUsedByA();
    status.current = signedIn(A, "Anna", ANNA);
    mountStart();
    expect((await screen.findAllByText("Anna")).length).toBeGreaterThan(0);
    expect(screen.getByText("Abmelden")).toBeInTheDocument();
  });

  it("nicht angemeldet: keine Spieldaten angezeigt und nichts gelöscht", async () => {
    deviceUsedByA();
    status.current = signedOut;
    mountStart();
    await screen.findByText("Mit Switcher-Konto anmelden");
    expect(screen.queryByText("Anna")).toBeNull();
    expect(localStorage.getItem(OWNER_KEY)).toBe(A); // gehört weiter A, wird erst beim Kontowechsel geprüft
  });

  it("Abmelden löscht Profil, Bestleistungen und Gutscheine – nur die Ton-Einstellung bleibt", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    deviceUsedByA();
    status.current = signedIn(A, "Anna", ANNA);
    mountStart();
    fireEvent.click(await screen.findByText("Abmelden"));
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.contexts[0] as HTMLFormElement).getAttribute("action")).toBe(
      "/auth/logout",
    );
    expect(getPlayer()).toBeNull();
    expect(getBests()).toEqual({});
    expect(getVouchers()).toEqual([]);
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
    const left: string[] = [];
    for (let i = 0; i < localStorage.length; i++) left.push(localStorage.key(i)!);
    expect(left).toEqual(["switcher-advent:muted"]);
    expect(getMutePreference()).toBe(true);
  });

  it("angemeldet ohne gültigen Kennwert: A's Profil wird nicht gezeigt", async () => {
    deviceUsedByA();
    status.current = signedIn("ungültig", "Ben");
    mountStart();
    await screen.findByText("Willkommen!");
    expect(screen.queryByText("Anna")).toBeNull();
    expect(getBests()).toEqual({});
    expect(getMutePreference()).toBe(true);
  });
});

describe("Startseite nach der Anmeldung: Willkommensformular und Rücksprung zum Spiel", () => {
  const FROM_GAME = "?returnTo=%2Fspiel%2Ftauchgang"; // so leitet der Server nach der Anmeldung weiter
  const acceptTerms = () =>
    fireEvent.click(screen.getByLabelText("Ich akzeptiere die Teilnahmebedingungen."));
  const submit = () => fireEvent.click(screen.getByText("Los geht's"));

  it("Erstkunde nach der Anmeldung: Formular mit Vorname; ohne Teilnahmebedingungen geht es nicht weiter", async () => {
    status.current = signedIn(A, "Anna");
    mountStart(FROM_GAME);
    await screen.findByText("Willkommen!");
    expect(screen.getByDisplayValue("Anna")).toBeInTheDocument();
    expect(screen.getByText("Los geht's")).toBeDisabled();
    submit();
    expect(getPlayer()).toBeNull();
    expect(replacePage).not.toHaveBeenCalled();
  });

  it("Erstkunde füllt das Formular aus → Profil in Shopify gespeichert, weiter zum angefragten Spiel", async () => {
    const save = mockSave(saved(ANNA));
    status.current = signedIn(A, "Anna");
    mountStart(FROM_GAME);
    await screen.findByText("Willkommen!");
    acceptTerms();
    expect(screen.getByText("Los geht's")).toBeEnabled();
    submit();
    await waitFor(() => expect(replacePage).toHaveBeenCalledTimes(1));
    expect(replacePage).toHaveBeenCalledWith("/spiel/tauchgang");
    const [url, init] = save.mock.calls[0]!;
    expect(url).toBe("/auth/profile");
    expect(init).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.parse(String(init!.body))).toEqual({
      name: "Anna",
      newsletter: false,
      terms: true,
    });
    expect(getPlayer()).toBeNull(); // nicht lokal gespeichert – das Profil gehört dem Shopify-Konto
    expect(screen.queryByText("Abmelden")).toBeNull(); // kein Aufblitzen des Bereichs vor dem Wechsel
  });

  it("ohne Vornamen von Shopify: leeres Namensfeld, Name ist Pflicht", async () => {
    mockSave(saved({ name: "Ole", newsletter: false }));
    status.current = signedIn(A, null);
    mountStart(FROM_GAME);
    await screen.findByText("Willkommen!");
    acceptTerms();
    expect(screen.getByText("Los geht's")).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("z. B. Walfänger"), { target: { value: "Ole" } });
    submit();
    await waitFor(() => expect(replacePage).toHaveBeenCalledWith("/spiel/tauchgang"));
  });

  it.each(["/spiel/farbenlager", "/ergebnis/bescherung"])(
    "wiederkehrender Kunde mit Profil → direkt zu %s, kein Formular",
    async (target) => {
      deviceUsedByA();
      status.current = signedIn(A, "Anna", ANNA);
      mountStart(`?returnTo=${encodeURIComponent(target)}`);
      await waitFor(() => expect(replacePage).toHaveBeenCalledWith(target));
      expect(replacePage).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Willkommen!")).toBeNull();
      expect(screen.queryByText("Abmelden")).toBeNull();
    },
  );

  const BAD = [
    "",
    "?returnTo=https%3A%2F%2Fevil.example%2Fspiel%2Ftauchgang",
    "?returnTo=%2F%2Fevil.example",
    "?returnTo=javascript%3Aalert(1)",
    "?returnTo=%2Fspiel%2Funbekannt",
    "?returnTo=%2Fspiel%2Ftauchgang%3Fx%3D1",
  ];

  it.each(BAD)(
    "Ziel fehlt oder ungültig (%o), Profil vorhanden → Bereich auf /start, keine Weiterleitung",
    async (search) => {
      deviceUsedByA();
      status.current = signedIn(A, "Anna", ANNA);
      mountStart(search);
      await screen.findByText("Abmelden");
      expect(replacePage).not.toHaveBeenCalled();
      expect(loadPage).not.toHaveBeenCalled();
    },
  );

  it.each(BAD)(
    "Ziel fehlt oder ungültig (%o), Erstkunde → Formular, danach bleibt er auf /start",
    async (search) => {
      mockSave(saved(ANNA));
      status.current = signedIn(A, "Anna");
      mountStart(search);
      await screen.findByText("Willkommen!");
      acceptTerms();
      submit();
      expect(await screen.findByText("Abmelden")).toBeInTheDocument();
      expect(replacePage).not.toHaveBeenCalled();
      expect(getPlayer()).toBeNull();
    },
  );

  it("nicht angemeldet: kein Formular, keine Weiterleitung – Anmeldung behält das Spiel als Ziel", async () => {
    deviceUsedByA(); // auch mit Profil auf dem Gerät
    status.current = signedOut;
    mountStart(`?auth=required&returnTo=%2Fspiel%2Ftauchgang`);
    await screen.findByText("Bitte melde dich mit deinem Switcher-Konto an, um zu spielen.");
    expect(screen.queryByText("Willkommen!")).toBeNull();
    expect(replacePage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Mit Switcher-Konto anmelden"));
    expect(loadPage).toHaveBeenCalledWith("/auth/login?returnTo=%2Fspiel%2Ftauchgang");
  });
});

describe("Spielerprofil aus dem Shopify-Konto (Regression: Abmelden und erneut anmelden)", () => {
  const WHALER: PlayerProfile = { name: "Whaler2026", newsletter: false };
  const FROM_GAME = "?returnTo=%2Fspiel%2Ftauchgang";
  const acceptTerms = () =>
    fireEvent.click(screen.getByLabelText("Ich akzeptiere die Teilnahmebedingungen."));
  const typeName = (v: string) =>
    fireEvent.change(screen.getByPlaceholderText("z. B. Walfänger"), { target: { value: v } });
  const submit = () => fireEvent.click(screen.getByText("Los geht's"));

  /** Neuer Kunde A legt «Whaler2026» an, meldet sich ab – genau der Ablauf aus dem Test mit echtem Shopify. */
  async function registerThenLogout() {
    mockSave(saved(WHALER));
    status.current = signedIn(A, "Anna");
    mountStart();
    await screen.findByText("Willkommen!");
    typeName("Whaler2026");
    acceptTerms();
    submit();
    await screen.findByText("Whaler2026");
    const formSubmit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    fireEvent.click(screen.getByText("Abmelden"));
    expect(formSubmit).toHaveBeenCalledTimes(1);
    cleanup();
    vi.mocked(replacePage).mockClear();
    vi.mocked(loadPage).mockClear();
  }

  it("gleicher Kunde: Abmelden → Anmelden mit derselben E-Mail → kein Willkommensformular, Name bleibt", async () => {
    await registerThenLogout();
    // nach dem Abmelden ist das Gerät leer (Kontotrennung bleibt streng)
    expect(getPlayer()).toBeNull();
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
    // erneute Anmeldung: der Server liefert das in Shopify gespeicherte Profil
    status.current = signedIn(A, "Anna", WHALER);
    mountStart();
    expect(await screen.findByText("Whaler2026")).toBeInTheDocument();
    expect(screen.queryByText("Willkommen!")).toBeNull();
    expect(screen.getByText("Abmelden")).toBeInTheDocument();
  });

  it("gleicher Kunde mit Spiel als Ziel: nach dem Anmelden direkt ins Spiel, kein Formular", async () => {
    await registerThenLogout();
    status.current = signedIn(A, "Anna", WHALER);
    mountStart(FROM_GAME);
    await waitFor(() => expect(replacePage).toHaveBeenCalledWith("/spiel/tauchgang"));
    expect(replacePage).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Willkommen!")).toBeNull();
  });

  it("anderer Kunde auf demselben Gerät: Willkommensformular, nichts von A sichtbar", async () => {
    await registerThenLogout();
    status.current = signedIn(B, "Ben", null);
    mountStart();
    await screen.findByText("Willkommen!");
    expect(screen.queryByText("Whaler2026")).toBeNull();
    expect(screen.queryByDisplayValue("Whaler2026")).toBeNull();
    expect(screen.getByDisplayValue("Ben")).toBeInTheDocument();
    expect(localStorage.getItem(OWNER_KEY)).toBe(B);
  });

  it("anderer Kunde mit eigenem Profil: sieht nur seinen eigenen Namen", async () => {
    await registerThenLogout();
    status.current = signedIn(B, "Ben", { name: "Benno", newsletter: true });
    mountStart();
    expect(await screen.findByText("Benno")).toBeInTheDocument();
    expect(screen.queryByText("Whaler2026")).toBeNull();
  });

  it("Server sagt «kein Profil»: ein lokal liegengebliebenes Profil desselben Kontos zählt nicht", async () => {
    ensureLocalOwner(A);
    setPlayer({ name: "Altname", newsletter: false });
    status.current = signedIn(A, "Anna", null);
    mountStart();
    await screen.findByText("Willkommen!");
    expect(screen.queryByText("Altname")).toBeNull();
  });

  it.each([
    [
      "denied",
      { status: 502, body: { ok: false, error: "denied" } },
      "Dein Profil konnte nicht gespeichert werden. Bitte versuche es noch einmal.",
    ],
    [
      "failed",
      { status: 502, body: { ok: false, error: "failed" } },
      "Dein Profil konnte nicht gespeichert werden. Bitte versuche es noch einmal.",
    ],
    [
      "unbekannte Antwort",
      { status: 500, body: { what: "?" } },
      "Dein Profil konnte nicht gespeichert werden. Bitte versuche es noch einmal.",
    ],
    [
      "unavailable",
      { status: 503, body: { ok: false, error: "unavailable" } },
      "Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
    ],
    [
      "Netzwerkfehler",
      "network" as const,
      "Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
    ],
    [
      "invalid",
      { status: 400, body: { ok: false, error: "invalid" } },
      "Bitte prüfe deinen Spielernamen (2–20 Zeichen) und die Teilnahmebedingungen.",
    ],
  ])(
    "Speichern scheitert (%s) → Hinweis, Formular bleibt, nichts lokal gespeichert, keine Weiterleitung",
    async (_name, reply, message) => {
      mockSave(reply);
      status.current = signedIn(A, "Anna");
      mountStart(FROM_GAME);
      await screen.findByText("Willkommen!");
      acceptTerms();
      submit();
      expect((await screen.findByRole("alert")).textContent).toBe(message);
      expect(screen.getByText("Willkommen!")).toBeInTheDocument();
      expect(screen.queryByText("Abmelden")).toBeNull();
      expect(getPlayer()).toBeNull();
      expect(replacePage).not.toHaveBeenCalled();
      expect(screen.getByText("Los geht's")).toBeEnabled(); // erneuter Versuch möglich
    },
  );

  it.each(["onboarding_expired", "session"])(
    "Speicherfenster bzw. Anmeldung abgelaufen (%s) → neu anmelden, Ziel bleibt",
    async (error) => {
      mockSave({ status: 401, body: { ok: false, error } });
      status.current = signedIn(A, "Anna");
      mountStart(FROM_GAME);
      await screen.findByText("Willkommen!");
      acceptTerms();
      submit();
      await waitFor(() =>
        expect(loadPage).toHaveBeenCalledWith("/auth/login?returnTo=%2Fspiel%2Ftauchgang"),
      );
      expect(getPlayer()).toBeNull();
      expect(replacePage).not.toHaveBeenCalled();
    },
  );

  it("Profil konnte bei der Anmeldung nicht gelesen werden → Hinweis auf der Startseite", async () => {
    status.current = signedOut;
    mountStart("?auth_error=profile");
    expect(
      await screen.findByText(
        "Dein Spielerprofil konnte gerade nicht geladen werden. Bitte versuche es später noch einmal.",
      ),
    ).toBeInTheDocument();
  });
});
