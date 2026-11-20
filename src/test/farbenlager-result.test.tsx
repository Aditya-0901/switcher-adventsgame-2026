/**
 * Farbenlager – Ergebnis (FarbenlagerResult): Lager-Darstellung, gleiche Gutschein-Regeln (550/900/1500/2600, WAL2-x),
 * kein Rang, Bestleistung, nächste Stufe, Wal-Feier, Aktionen, reduzierte Bewegung.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loader } = vi.hoisted(() => ({ loader: { slug: "farbenlager" } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: Record<string, unknown>) => ({
    options: opts,
    useLoaderData: () => loader,
  }),
  notFound: () => new Error("not found"),
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/game/sound", async (orig) => {
  const real = await orig<typeof import("@/game/sound")>();
  return { ...real, sfx: () => {}, unlockAudio: () => {} };
});

import { SHOP_URL } from "@/game/games";
import { getVouchers, recordScore } from "@/game/storage";
import { Route as Ergebnis } from "@/routes/ergebnis.$spiel";

const Result = (Ergebnis as unknown as { options: { component: ComponentType } }).options.component;
const tiersWith = (c: HTMLElement, attr: string) =>
  [...c.querySelectorAll<HTMLElement>(`[data-voucher-track] .vt-node[${attr}]`)].map(
    (n) => n.dataset["tier"],
  );
const reduceMotion = (on: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: on && q.includes("reduce"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));

beforeEach(() => {
  localStorage.clear();
  loader.slug = "farbenlager";
  reduceMotion(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("Farbenlager-Ergebnis: Punkte, Bestleistung, Gutscheine", () => {
  it("erste Runde 1100: Stufen 5/10, nächste 20 % (+400), neue Bestleistung, Wal feiert, kein Rang", () => {
    recordScore("farbenlager", 1100);
    const { container } = render(<Result />);
    expect(container.querySelector(".fr .fr-hero")).not.toBeNull();
    expect(screen.getByLabelText("1100 Punkte")).toBeTruthy();
    expect(tiersWith(container, "data-reached")).toEqual(["5", "10"]);
    expect(tiersWith(container, "data-secured")).toEqual([]);
    expect(tiersWith(container, "data-next")).toEqual(["20"]);
    expect(container.querySelector(".vt-need")?.textContent).toBe("+400");
    expect(screen.getByText("Noch 400 Punkte bis 20 %.")).toBeTruthy();
    expect(screen.getByText("Nächste Stufe: 20 % ab 1500 Punkten")).toBeTruthy();
    expect(screen.getByText("10 % gesichert ✓")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).not.toBeNull();
    expect(container.querySelector(".fr-mascot.is-party")).not.toBeNull();
    expect(container.querySelector(".fr-confetti")).not.toBeNull();
    expect(container.textContent).not.toMatch(/Gesamtrang|Rang #/);
    // Die frühere gemeinsame Ergebnis-Darstellung (dunkler Kopf mit Rang) ist für Farbenlager ersetzt.
    expect(container.querySelector("[data-result-hero].bg-sw-deep")).toBeNull();
  });

  it("wiederkehrend (Bestleistung 1700, jetzt 700): diese Runde vs. Bestleistung, nächste neue Stufe 30 %", () => {
    recordScore("farbenlager", 1700);
    recordScore("farbenlager", 700);
    const { container } = render(<Result />);
    expect(tiersWith(container, "data-reached")).toEqual(["5"]);
    expect(tiersWith(container, "data-secured")).toEqual(["10", "20"]);
    expect(tiersWith(container, "data-next")).toEqual(["30"]);
    expect(screen.getByText("Noch 1900 Punkte bis 30 %.")).toBeTruthy();
    expect(screen.getByText("Noch 1000 Punkte bis zu deiner Bestleistung.")).toBeTruthy();
    expect(screen.getByText("Mit Bestleistung gesichert")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).toBeNull();
    expect(container.querySelector(".vt-best")).not.toBeNull();
    expect(screen.getByText("5 % gesichert ✓")).toBeTruthy();
  });

  it("2750: alle Stufen, Hauptgewinn; 0 Punkte: kein Gutschein und kein Feiern", () => {
    recordScore("farbenlager", 2750);
    const a = render(<Result />);
    expect(tiersWith(a.container, "data-reached")).toEqual(["5", "10", "20", "30"]);
    expect(screen.getByText("Hauptgewinn! Du hast alle Stufen geknackt.")).toBeTruthy();
    a.unmount();
    localStorage.clear();
    recordScore("farbenlager", 0);
    const b = render(<Result />);
    expect(screen.getByText("Noch kein Gutschein")).toBeTruthy();
    expect(screen.getByText("Noch 550 Punkte bis 5 %.")).toBeTruthy();
    expect(b.container.querySelector(".tr-redeem")).toBeNull();
    expect(b.container.querySelector(".fr-mascot.is-party, .fr-confetti")).toBeNull();
  });

  it("knapp darunter (1470): «So knapp!»-Hinweis wie bisher", () => {
    recordScore("farbenlager", 1470);
    render(<Result />);
    expect(screen.getByText("So knapp! Nur 30 Punkte bis 20 %.")).toBeTruthy();
  });

  it("Demo ohne gespielte Runde: Hinweis, keine Feier, nichts gespeichert", () => {
    const { container } = render(<Result />);
    expect(screen.getByText("Demo-Werte – noch keine Runde gespielt.")).toBeTruthy();
    expect(container.querySelector("[data-best-badge], .fr-confetti")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Gutschein einlösen/ }));
    expect(screen.getByText("WAL2-10")).toBeTruthy();
    expect(getVouchers()).toEqual([]);
  });
});

describe("Farbenlager-Ergebnis: Einlösen, Aktionen, Shop, Bewegung", () => {
  it("Einlösen zeigt WAL2-20 und bleibt nach dem Neuladen sichtbar", () => {
    recordScore("farbenlager", 1600);
    const first = render(<Result />);
    fireEvent.click(screen.getByRole("button", { name: "20 %-Gutschein einlösen" }));
    expect(screen.getByText("WAL2-20")).toBeTruthy();
    expect(getVouchers().find((v) => v.slug === "farbenlager" && v.pct === 20)?.revealed).toBe(
      true,
    );
    first.unmount();
    render(<Result />);
    expect(screen.getByText("WAL2-20")).toBeTruthy();
  });

  it("Nochmals spielen zuerst (Hauptaktion), dann Startseite; Shop mit den drei Original-Produkten", () => {
    recordScore("farbenlager", 1100);
    const { container } = render(<Result />);
    const replay = screen.getByRole("link", { name: /Nochmals spielen/ });
    const home = screen.getByRole("link", { name: /Zur Startseite/ });
    expect(replay.getAttribute("href")).toBe("/spiel/farbenlager");
    expect(replay.className).toContain("tr-btn-primary");
    expect(home.getAttribute("href")).toBe("/start");
    expect(replay.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const shop = container.querySelector<HTMLAnchorElement>(".tr-shop-card")!;
    expect(shop.getAttribute("href")).toBe(SHOP_URL);
    expect(shop.getAttribute("target")).toBe("_blank");
    const srcs = [...shop.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(srcs).toEqual([
      expect.stringContaining("produkt_manchester_gris_chine"),
      expect.stringContaining("produkt_oxford_lavender"),
      expect.stringContaining("produkt_new_montreal_petrol"),
    ]);
  });

  it("reduzierte Bewegung: Punktzahl sofort; Tauchgang behält seine eigene Darstellung", () => {
    reduceMotion(true);
    recordScore("farbenlager", 1100);
    const { container, unmount } = render(<Result />);
    act(() => {});
    expect(container.querySelector(".fr-score")?.textContent).toBe("1100");
    unmount();
    loader.slug = "tauchgang";
    const t = render(<Result />);
    expect(t.container.querySelector(".fr, .fr-hero")).toBeNull();
    expect(t.container.querySelector(".result-ocean")).not.toBeNull();
  });
});
