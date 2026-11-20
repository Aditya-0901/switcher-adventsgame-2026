/**
 * D1 (20.11.2026, echter Shopify-Test): Startseite mit Chrome-Seitenübersetzung. Chrome ersetzt jeden sichtbaren
 * Textknoten durch <font><font>Übersetzung</font></font>; React hält aber noch den ursprünglichen Knoten. Wechselte die
 * Startseite danach vom Willkommens-Zustand zum Bereich, entfernte React im selben <h1> die losen Textknoten
 * «Vier Advente,» / «vier Spiele.» → NotFoundError → Fehlerseite «This page didn't load». Behoben mit eigenen
 * Schlüsseln je Hero-Zustand (src/routes/start.tsx). Diese Tests ahmen die Übersetzung im DOM nach und prüfen die drei
 * Wege, die vorher abstürzten. (Ohne die Schlüssel schlagen sie fehl – geprüft beim Einbau.)
 * Echte Chrome-Übersetzung mit echtem Shopify: Handtest, siehe docs/shopify-auth.md §7 (D1).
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
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthStatus } from "@/lib/auth/types";

const status = vi.hoisted(() => ({ current: null as AuthStatus | null, delay: 0 }));
vi.mock("@/lib/auth/auth-fns", () => ({
  getAuthStatus: vi.fn(() => new Promise((r) => setTimeout(() => r(status.current), status.delay))),
}));
vi.mock("@/lib/browser-nav", () => ({ loadPage: vi.fn(), replacePage: vi.fn() }));
vi.mock("@/lib/auth/profile-client", () => ({
  saveProfile: vi.fn(async () => ({ ok: true, profile: { name: "Whaler", newsletter: false } })),
}));

import "@/routeTree.gen";
import { saveProfile } from "@/lib/auth/profile-client";
import { replacePage } from "@/lib/browser-nav";
import { Route as StartRoute } from "@/routes/start";

const base = {
  configured: true,
  loggedIn: true,
  firstName: null,
  bypass: false,
  reason: null,
} as const;
const NEW_CUSTOMER: AuthStatus = { ...base, accountTag: "tagTr_customer_000002", profile: null };
const RETURNING: AuthStatus = {
  ...base,
  accountTag: "tagTr_customer_000001",
  profile: { name: "SnowStar", newsletter: false },
};

let crashes: string[] = [];
type AnyOptions = Parameters<typeof createRoute>[0];
function mountStart() {
  window.history.replaceState(null, "", "/start");
  const root = createRootRoute({
    component: () => <Outlet />,
    errorComponent: ({ error }) => {
      crashes.push(`${(error as Error)?.name}: ${(error as Error)?.message}`);
      return <h1>This page didn't load</h1>;
    },
  });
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

/** Wie Chromes Seitenübersetzung: jeder sichtbare Textknoten wird durch <font><font>…</font></font> ersetzt. */
function translatePage() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let replaced = 0;
  for (const t of nodes) {
    if (!t.nodeValue?.trim() || t.parentElement?.closest("script,style,font")) continue;
    const outer = document.createElement("font");
    const inner = document.createElement("font");
    inner.textContent = `[EN] ${t.nodeValue}`;
    outer.appendChild(inner);
    t.parentNode!.replaceChild(outer, t);
    replaced++;
  }
  return replaced;
}

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
async function submitWelcome(name: string) {
  const input = document.querySelector<HTMLInputElement>("#player-name")!;
  fireEvent.change(input, { target: { value: name } });
  const form = input.closest("form")!;
  const terms = form.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  if (!terms.checked) fireEvent.click(terms);
  await act(async () => {
    fireEvent.click(form.querySelector<HTMLButtonElement>('button:not([type="button"])')!);
  });
}
/** Bereich sichtbar: Name als Überschrift, Abmelden in der Kopfzeile, Spielkarten */
async function expectHub(name: string) {
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name })).toBeInTheDocument());
  expect(screen.getByText("Abmelden")).toBeInTheDocument();
  expect(document.querySelectorAll("[data-game]")).toHaveLength(4);
  expect(crashes).toEqual([]);
}

beforeEach(() => {
  localStorage.clear();
  crashes = [];
  status.delay = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(replacePage).mockClear();
});

describe("Startseite mit Browser-Übersetzung: kein Absturz beim Wechsel zum Bereich (D1)", () => {
  it("Kontrolle ohne Übersetzung: Formular gespeichert → Bereich", async () => {
    status.current = NEW_CUSTOMER;
    mountStart();
    await screen.findByText("Willkommen!");
    await submitWelcome("Whaler");
    await expectHub("Whaler");
  });

  it("neuer Kunde, Seite übersetzt, Formular auf /start gespeichert → Bereich statt Fehlerseite", async () => {
    status.current = NEW_CUSTOMER;
    mountStart();
    await screen.findByText("Willkommen!");
    expect(translatePage()).toBeGreaterThan(5);
    await submitWelcome("Whaler");
    await expectHub("Whaler");
    expect(replacePage).not.toHaveBeenCalled(); // kein Spiel angefragt: bleibt auf /start
  });

  it("wiederkehrender Kunde, Seite übersetzt, bevor der Anmeldestatus da ist → Bereich", async () => {
    status.current = RETURNING;
    status.delay = 120;
    mountStart();
    await wait(30); // noch ohne Antwort: Willkommens-Hero sichtbar
    expect(translatePage()).toBeGreaterThan(5);
    await wait(250);
    await expectHub("SnowStar");
  });

  it("Seite übersetzt, erstes Speichern scheitert (Hinweis), zweiter Versuch klappt → Bereich", async () => {
    status.current = NEW_CUSTOMER;
    vi.mocked(saveProfile).mockResolvedValueOnce({ ok: false, error: "unavailable" });
    mountStart();
    await screen.findByText("Willkommen!");
    translatePage();
    await submitWelcome("Whaler");
    expect(
      await screen.findByText(
        "Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
      ),
    ).toBeInTheDocument();
    translatePage(); // auch der Hinweis wird übersetzt
    await submitWelcome("Whaler");
    await expectHub("Whaler");
  });
});
