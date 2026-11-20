/**
 * Tauchgang – Ergebnis (TauchgangResult): wichtige Zustände der neuen Darstellung.
 * Geschäftsregeln (Schwellen 130/200/280/420, Gutscheine aus recordScore, Codes WAL1-x) bleiben unverändert.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loader } = vi.hoisted(() => ({ loader: { slug: "tauchgang" } }));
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
  loader.slug = "tauchgang";
  reduceMotion(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("Tauchgang-Ergebnis: Punktzahl, Bestleistung, Gutscheine", () => {
  it("erste Runde 230: Stufen 5/10 in dieser Runde, nächste 20 % mit Abstand, neue Bestleistung, kein Rang", () => {
    recordScore("tauchgang", 230);
    const { container } = render(<Result />);
    expect(screen.getByLabelText("230 Punkte")).toBeTruthy();
    expect(tiersWith(container, "data-reached")).toEqual(["5", "10"]);
    expect(tiersWith(container, "data-secured")).toEqual([]);
    expect(tiersWith(container, "data-next")).toEqual(["20"]);
    expect(container.querySelector(".vt-need")?.textContent).toBe("+50");
    expect(screen.getByText("Noch 50 Punkte bis 20 %.")).toBeTruthy();
    expect(screen.getByText("Nächste Stufe: 20 % ab 280 Punkten")).toBeTruthy();
    expect(screen.getByText("10 % gesichert ✓")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).not.toBeNull();
    expect(container.querySelector("[data-best]")?.getAttribute("data-best")).toBe("230");
    expect(container.textContent).not.toMatch(/Gesamtrang|Rang #/);
  });

  it("Wiederkehrend (Bestleistung 300, jetzt 150): unterscheidet diese Runde und Bestleistung, nächste neue Stufe 30 %", () => {
    recordScore("tauchgang", 300);
    recordScore("tauchgang", 150);
    const { container } = render(<Result />);
    expect(screen.getByLabelText("150 Punkte")).toBeTruthy();
    expect(tiersWith(container, "data-reached")).toEqual(["5"]);
    expect(tiersWith(container, "data-secured")).toEqual(["10", "20"]);
    expect(tiersWith(container, "data-next")).toEqual(["30"]);
    expect(screen.getByText("Noch 270 Punkte bis 30 %.")).toBeTruthy();
    expect(screen.getByText("Noch 150 Punkte bis zu deiner Bestleistung.")).toBeTruthy();
    expect(screen.getByText("Mit Bestleistung gesichert")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).toBeNull();
    expect(container.querySelector("[data-best]")?.getAttribute("data-best")).toBe("300");
    expect(screen.getByText("5 % gesichert ✓")).toBeTruthy(); // Code dieser Runde (wie bisher)
  });

  it("430 Punkte: alle vier Stufen, Hauptgewinn, keine nächste Stufe", () => {
    recordScore("tauchgang", 430);
    const { container } = render(<Result />);
    expect(tiersWith(container, "data-reached")).toEqual(["5", "10", "20", "30"]);
    expect(tiersWith(container, "data-next")).toEqual([]);
    expect(screen.getByText("Hauptgewinn! Du hast alle Stufen geknackt.")).toBeTruthy();
    expect(container.querySelector(".tr-goal-bar")).toBeNull();
  });

  it("0 Punkte: noch kein Gutschein, nichts einzulösen, nächste Stufe 5 % ab 130", () => {
    recordScore("tauchgang", 0);
    const { container } = render(<Result />);
    expect(screen.getByText("Noch kein Gutschein")).toBeTruthy();
    expect(container.querySelector(".tr-redeem")).toBeNull();
    expect(screen.getByText("Noch 130 Punkte bis 5 %.")).toBeTruthy();
  });

  it("knapp darunter (250): «So knapp!»-Hinweis wie bisher", () => {
    recordScore("tauchgang", 250);
    render(<Result />);
    expect(screen.getByText("So knapp! Nur 30 Punkte bis 20 %.")).toBeTruthy();
  });

  it("Demo ohne gespielte Runde: Demo-Hinweis, keine Bestleistungs-Feier, nichts gespeichert", () => {
    const { container } = render(<Result />);
    expect(screen.getByText("Demo-Werte – noch keine Runde gespielt.")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Gutschein einlösen/ }));
    expect(screen.getByText("WAL1-10")).toBeTruthy();
    expect(getVouchers()).toEqual([]);
  });
});

describe("Tauchgang-Ergebnis: Einlösen, Aktionen, Shop, Bewegung", () => {
  it("Einlösen zeigt den Code der höchsten Stufe dieser Runde und bleibt nach dem Neuladen sichtbar", () => {
    recordScore("tauchgang", 290);
    const first = render(<Result />);
    fireEvent.click(screen.getByRole("button", { name: "20 %-Gutschein einlösen" }));
    expect(screen.getByText("WAL1-20")).toBeTruthy();
    expect(getVouchers().find((v) => v.pct === 20)?.revealed).toBe(true);
    first.unmount();
    render(<Result />);
    expect(screen.getByText("WAL1-20")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gutschein einlösen/ })).toBeNull();
  });

  it("Nochmals spielen ist die Hauptaktion, Startseite die zweite; Shop öffnet das Original-Ziel mit dem Spiel-Produkt", () => {
    recordScore("tauchgang", 230);
    const { container } = render(<Result />);
    const replay = screen.getByRole("link", { name: /Nochmals spielen/ });
    const home = screen.getByRole("link", { name: /Zur Startseite/ });
    expect(replay.getAttribute("href")).toBe("/spiel/tauchgang");
    expect(replay.className).toContain("tr-btn-primary");
    expect(home.getAttribute("href")).toBe("/start");
    expect(home.className).toContain("tr-btn-secondary");
    // Reihenfolge: Hauptaktion zuerst
    expect(replay.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const shop = container.querySelector<HTMLAnchorElement>(".tr-shop-card")!;
    expect(shop.getAttribute("href")).toBe(SHOP_URL);
    expect(shop.getAttribute("target")).toBe("_blank");
    expect(shop.querySelector("img")?.getAttribute("src")).toContain("produkt_lincon_lavender");
    expect(screen.getByText("Lincon Lavender")).toBeTruthy();
  });

  it("reduzierte Bewegung: die Punktzahl steht sofort da (keine Zählung)", () => {
    reduceMotion(true);
    recordScore("tauchgang", 230);
    const { container } = render(<Result />);
    act(() => {});
    expect(container.querySelector(".tr-score")?.textContent).toBe("230");
  });

  it("andere Spiele: eigene Ergebnisse ohne Rang und ohne Tauchgang-Kopf", () => {
    // Farbenlager (15.11.), Geschenkturm (16.11.) und Bescherung (16.11.) haben eigene Ergebnisse ohne Rang:
    // geprüft in farbenlager-, geschenkturm- bzw. bescherung-result.test.tsx. Die frühere gemeinsame Darstellung entfällt.
    for (const slug of ["bescherung"]) {
      loader.slug = slug;
      const { container, unmount } = render(<Result />);
      expect(container.querySelector(".tr-hero, .result-ocean")).toBeNull();
      expect(container.textContent).not.toMatch(/Gesamtrang|Rang #/);
      unmount();
    }
  });
});
