/**
 * Neue Startseite (echte Komponente aus src/routes/start.tsx): vier Spielkarten, Detail-Dialog für jedes Spiel mit
 * richtigen Inhalten und Aktionen, Schliessen per Knopf/Escape mit Fokus-Rückgabe, JETZT SPIELEN und DEINE PUNKTE
 * ANSEHEN je nach Anmeldezustand – ohne erfundene Punkte oder Ranglisten.
 * (Echtes Browser-Verhalten – Unschärfe, Animation, Scroll-Sperre, Layout-Verschiebung, Mobil – prüft
 * _verification/home-redesign-2026-11-20/tools/home-check.mjs im echten Chrome.)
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
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerProfile } from "@/lib/auth/profile";
import type { AuthStatus } from "@/lib/auth/types";

const status = vi.hoisted(() => ({ current: null as AuthStatus | null }));
vi.mock("@/lib/auth/auth-fns", () => ({ getAuthStatus: vi.fn(async () => status.current) }));
vi.mock("@/lib/browser-nav", () => ({ loadPage: vi.fn(), replacePage: vi.fn() }));

import { ensureLocalOwner } from "@/lib/account/local-cache";
import { recordScore } from "@/game/storage";
import { GAMES } from "@/game/games";
import { loadPage } from "@/lib/browser-nav";
import "@/routeTree.gen";
import { Route as StartRoute } from "@/routes/start";

const TAG = "tagHome_customer_000001";
const WHALER: PlayerProfile = { name: "Whaler2026", newsletter: false };
const base = { firstName: null, bypass: false, reason: null } as const;
const signedIn = (profile: PlayerProfile | null = WHALER): AuthStatus => ({
  ...base,
  configured: true,
  loggedIn: true,
  accountTag: TAG,
  profile,
});
const signedOut: AuthStatus = {
  ...base,
  configured: true,
  loggedIn: false,
  accountTag: null,
  profile: null,
};
const notConfigured: AuthStatus = { ...signedOut, configured: false, reason: "not_configured" };

type AnyOptions = Parameters<typeof createRoute>[0];
function mountStart() {
  window.history.replaceState(null, "", "/start");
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
const card = (slug: string) => document.querySelector<HTMLButtonElement>(`[data-game="${slug}"]`)!;
async function openDialog(slug: string) {
  await waitFor(() => expect(card(slug)).not.toBeNull());
  card(slug).focus();
  fireEvent.click(card(slug));
  return screen.findByRole("dialog");
}
const action = (d: HTMLElement, a: "play" | "score") =>
  d.querySelector<HTMLElement>(`[data-action="${a}"]`)!;

beforeEach(() => {
  localStorage.clear();
  status.current = null;
});
afterEach(() => {
  cleanup();
  vi.mocked(loadPage).mockClear();
  window.history.replaceState(null, "", "/");
});

describe("Startseite: Karten und Dialog für alle vier Spiele", () => {
  it("vier Karten mit Advent, Datum, Name, Beschreibung und Hinweis zum Öffnen", async () => {
    status.current = signedOut;
    mountStart();
    await screen.findByText("Mit Switcher-Konto anmelden");
    for (const g of GAMES) {
      const c = card(g.slug);
      expect(c).toHaveAttribute("aria-haspopup", "dialog");
      expect(within(c).getByText(`${g.advent}. Advent`)).toBeInTheDocument();
      expect(within(c).getByText(g.name)).toBeInTheDocument();
      expect(within(c).getByText(g.short)).toBeInTheDocument();
      expect(within(c).getByText("Details ansehen")).toBeInTheDocument();
      expect(c.querySelector("img")!.getAttribute("src")).toBe(
        `/assets/07_Startseite/screen_${g.slug}.webp`,
      );
    }
  });

  it.each(GAMES.map((g) => [g.slug, g] as const))(
    "%s: Dialog mit eigenem Bild, Name, Datum, Beschreibung, Anleitung, Aktionen und Schliessen",
    async (slug, g) => {
      status.current = signedIn();
      mountStart();
      const d = await openDialog(slug);
      expect(d).toHaveAttribute("data-game", slug);
      expect(within(d).getByRole("heading", { level: 2 })).toHaveTextContent(g.name);
      expect(d).toHaveAccessibleName(g.name);
      expect(d).toHaveAccessibleDescription(g.short);
      expect(within(d).getByText(new RegExp(`^${g.advent}\\. Advent · `))).toBeInTheDocument();
      expect(within(d).getByText("So geht's")).toBeInTheDocument();
      expect(within(d).getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
      expect(within(d).getByRole("img", { name: `Szene aus dem Spiel ${g.name}` })).toHaveAttribute(
        "src",
        `/assets/07_Startseite/screen_${slug}.webp`,
      );
      expect(within(d).getByRole("button", { name: "Schliessen" })).toBeInTheDocument();
      // angemeldet: JETZT SPIELEN öffnet das echte Spiel; Fokus liegt auf dieser Hauptaktion
      expect(action(d, "play")).toHaveAttribute("href", g.path);
      expect(action(d, "play")).toHaveTextContent("Jetzt spielen");
      await waitFor(() => expect(document.activeElement).toBe(action(d, "play")));
    },
  );

  it("Escape schliesst, Fokus kehrt zur Karte zurück; Schliessen-Knopf ebenso", async () => {
    status.current = signedIn();
    mountStart();
    await openDialog("geschenkturm");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(card("geschenkturm"));

    const d = await openDialog("bescherung");
    fireEvent.click(within(d).getByRole("button", { name: "Schliessen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(card("bescherung"));
  });
});

describe("DEINE PUNKTE ANSEHEN: nur echte Punkte", () => {
  it("noch keine Runde gespielt → deaktiviert mit Hinweis (keine Demo-Werte)", async () => {
    status.current = signedIn();
    mountStart();
    const d = await openDialog("tauchgang");
    expect(action(d, "score")).toBeDisabled();
    expect(action(d, "score")).toHaveAccessibleDescription(
      "Noch keine Runde gespielt – deine Punkte erscheinen nach dem ersten Spiel.",
    );
    expect(within(d).queryByText(/Deine Bestleistung/)).toBeNull();
  });

  it.each(GAMES.map((g) => [g.slug] as const))(
    "%s: gespielt → Link zur echten Ergebnisseite, eigene Bestleistung sichtbar",
    async (slug) => {
      ensureLocalOwner(TAG);
      recordScore(slug, 321);
      status.current = signedIn();
      mountStart();
      const d = await openDialog(slug);
      expect(action(d, "score")).toHaveAttribute("href", `/ergebnis/${slug}`);
      expect(within(d).getByText("Deine Bestleistung: 321 Punkte")).toBeInTheDocument();
    },
  );
});

describe("nicht angemeldet: Aktionen führen über die Shopify-Anmeldung zum gewählten Ziel", () => {
  it.each(GAMES.map((g) => [g.slug, g] as const))("%s", async (slug, g) => {
    status.current = signedOut;
    mountStart();
    const d = await openDialog(slug);
    expect(action(d, "play")).toHaveTextContent("Anmelden und spielen");
    fireEvent.click(action(d, "play"));
    expect(loadPage).toHaveBeenLastCalledWith(`/auth/login?returnTo=${encodeURIComponent(g.path)}`);
    const d2 = await openDialog(slug);
    fireEvent.click(action(d2, "score"));
    expect(loadPage).toHaveBeenLastCalledWith(
      `/auth/login?returnTo=${encodeURIComponent(`/ergebnis/${slug}`)}`,
    );
    expect(screen.queryByText("Abmelden")).toBeNull();
  });

  it("Anmeldung nicht eingerichtet → beide Aktionen deaktiviert mit Hinweis", async () => {
    status.current = notConfigured;
    mountStart();
    const d = await openDialog("farbenlager");
    expect(action(d, "play")).toBeDisabled();
    expect(action(d, "score")).toBeDisabled();
    expect(within(d).getByText("Die Anmeldung ist noch nicht eingerichtet.")).toBeInTheDocument();
  });
});

describe("Bereich und Rangliste", () => {
  it("angemeldet: Name im Hero, Abmelden, eigene Ranglistenpunkte, keine erfundenen Spieler", async () => {
    ensureLocalOwner(TAG);
    recordScore("tauchgang", 420); // 30-%-Schwelle = 1000 Ranglistenpunkte
    status.current = signedIn();
    mountStart();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Whaler2026" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Abmelden")).toBeInTheDocument();
    expect(screen.getByText("Deine Ranglistenpunkte")).toBeInTheDocument();
    expect(screen.getByText((1000).toLocaleString("de-CH"))).toBeInTheDocument();
    expect(screen.getByText("Die Rangliste ist bald verfügbar")).toBeInTheDocument();
    for (const fake of ["Nina M.", "Reto K.", "Marco P."])
      expect(screen.queryByText(fake, { exact: false })).toBeNull();
    expect(screen.getByText("Meine Gutscheine")).toBeInTheDocument();
  });

  it("«Aktuelles Spiel öffnen» öffnet den Dialog des aktuellen Spiels", async () => {
    status.current = signedIn();
    mountStart();
    fireEvent.click(await screen.findByText("Aktuelles Spiel öffnen"));
    const d = await screen.findByRole("dialog");
    expect(GAMES.map((g) => g.slug)).toContain(d.getAttribute("data-game"));
  });

  it("Willkommensformular: keine Spielkarten, keine Rangliste (erst das Profil)", async () => {
    status.current = signedIn(null);
    mountStart();
    await screen.findByText("Willkommen!");
    expect(document.querySelector("[data-game]")).toBeNull();
    expect(screen.queryByText("Gesamtrangliste")).toBeNull();
  });
});
