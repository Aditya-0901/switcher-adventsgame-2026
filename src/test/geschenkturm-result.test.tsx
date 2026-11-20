/**
 * Geschenkturm – Ergebnis (GeschenkturmResult): Werkstatt-Darstellung, Gutschein-Regeln Option C (440/750/1900/2550, WAL3-x),
 * kein Rang, Bestleistung, nächste Stufe, Wal-Feier, Aktionen, Shop + Geschenkeguide, reduzierte Bewegung.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loader } = vi.hoisted(() => ({ loader: { slug: "geschenkturm" } }));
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

import { SHOP_URL, TIERS, getGame } from "@/game/games";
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
  loader.slug = "geschenkturm";
  reduceMotion(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("Geschenkturm-Ergebnis: Punkte, Bestleistung, Gutscheine (Option C)", () => {
  it("Schwellen aus games.ts: 440 / 750 / 1900 / 2550 auf der Strecke", () => {
    expect(TIERS.geschenkturm.map((t) => t.at)).toEqual([440, 750, 1900, 2550]);
    recordScore("geschenkturm", 500);
    const { container } = render(<Result />);
    expect([...container.querySelectorAll(".vt-at")].map((e) => e.textContent)).toEqual([
      "440",
      "750",
      "1900",
      "2550",
    ]);
  });

  it("erste Runde 1100: Stufen 5/10, nächste 20 % (+800), neue Bestleistung, Wal feiert, kein Rang", () => {
    recordScore("geschenkturm", 1100);
    const { container } = render(<Result />);
    expect(container.querySelector(".gr .gr-hero")).not.toBeNull();
    expect(container.querySelector(".gr-tower")).not.toBeNull();
    expect(screen.getByLabelText("1100 Punkte")).toBeTruthy();
    expect(tiersWith(container, "data-reached")).toEqual(["5", "10"]);
    expect(tiersWith(container, "data-secured")).toEqual([]);
    expect(tiersWith(container, "data-next")).toEqual(["20"]);
    expect(container.querySelector(".vt-need")?.textContent).toBe("+800");
    expect(screen.getByText("Noch 800 Punkte bis 20 %.")).toBeTruthy();
    expect(screen.getByText("Nächste Stufe: 20 % ab 1900 Punkten")).toBeTruthy();
    expect(screen.getByText("10 % gesichert ✓")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).not.toBeNull();
    expect(container.querySelector(".gr-mascot.is-party")).not.toBeNull();
    expect(container.querySelector(".gr-confetti")).not.toBeNull();
    expect(container.textContent).not.toMatch(/Gesamtrang|Rang #/);
    // Die frühere gemeinsame Darstellung (dunkler Kopf mit Rang) und die Ozean-/Lager-Darstellungen sind nicht dabei.
    expect(
      container.querySelector("[data-result-hero].bg-sw-deep, .result-ocean, .fr, .fr-hero"),
    ).toBeNull();
  });

  it("wiederkehrend (Bestleistung 2000, jetzt 600): diese Runde vs. Bestleistung, nächste neue Stufe 30 %", () => {
    recordScore("geschenkturm", 2000);
    recordScore("geschenkturm", 600);
    const { container } = render(<Result />);
    expect(tiersWith(container, "data-reached")).toEqual(["5"]);
    expect(tiersWith(container, "data-secured")).toEqual(["10", "20"]);
    expect(tiersWith(container, "data-next")).toEqual(["30"]);
    expect(screen.getByText("Noch 1950 Punkte bis 30 %.")).toBeTruthy();
    expect(screen.getByText("Noch 1400 Punkte bis zu deiner Bestleistung.")).toBeTruthy();
    expect(screen.getByText("Mit Bestleistung gesichert")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).toBeNull();
    expect(container.querySelector(".vt-best")).not.toBeNull();
  });

  it("2600: alle Stufen, Hauptgewinn; 0 Punkte: kein Gutschein und kein Feiern", () => {
    recordScore("geschenkturm", 2600);
    const a = render(<Result />);
    expect(tiersWith(a.container, "data-reached")).toEqual(["5", "10", "20", "30"]);
    expect(screen.getByText("Hauptgewinn! Du hast alle Stufen geknackt.")).toBeTruthy();
    a.unmount();
    localStorage.clear();
    recordScore("geschenkturm", 0);
    const b = render(<Result />);
    expect(screen.getByText("Noch kein Gutschein")).toBeTruthy();
    expect(screen.getByText("Noch 440 Punkte bis 5 %.")).toBeTruthy();
    expect(b.container.querySelector(".tr-redeem")).toBeNull();
    expect(b.container.querySelector(".gr-mascot.is-party, .gr-confetti, .gr-fountain")).toBeNull();
  });

  it("knapp darunter (1870): «So knapp!»-Hinweis", () => {
    recordScore("geschenkturm", 1870);
    render(<Result />);
    expect(screen.getByText("So knapp! Nur 30 Punkte bis 20 %.")).toBeTruthy();
  });

  it("Demo ohne gespielte Runde: Hinweis, keine Feier, nichts gespeichert", () => {
    const { container } = render(<Result />);
    expect(screen.getByText("Demo-Werte – noch keine Runde gespielt.")).toBeTruthy();
    expect(container.querySelector("[data-best-badge], .gr-confetti")).toBeNull();
    const redeem = screen.queryByRole("button", { name: /Gutschein einlösen/ });
    if (redeem) {
      fireEvent.click(redeem);
      expect(screen.getByText(/^WAL3-\d+$/)).toBeTruthy();
    }
    expect(getVouchers()).toEqual([]);
  });
});

describe("Geschenkturm-Ergebnis: Einlösen, Aktionen, Shop, Bewegung", () => {
  it("Einlösen zeigt WAL3-20 und bleibt nach dem Neuladen sichtbar", () => {
    recordScore("geschenkturm", 1950);
    const first = render(<Result />);
    fireEvent.click(screen.getByRole("button", { name: "20 %-Gutschein einlösen" }));
    expect(screen.getByText("WAL3-20")).toBeTruthy();
    expect(getVouchers().find((v) => v.slug === "geschenkturm" && v.pct === 20)?.revealed).toBe(
      true,
    );
    first.unmount();
    render(<Result />);
    expect(screen.getByText("WAL3-20")).toBeTruthy();
  });

  it("Nochmals spielen zuerst (Hauptaktion), dann Startseite; Shop-Produkt und Geschenkeguide", () => {
    recordScore("geschenkturm", 1100);
    const { container } = render(<Result />);
    const replay = screen.getByRole("link", { name: /Nochmals spielen/ });
    const home = screen.getByRole("link", { name: /Zur Startseite/ });
    expect(replay.getAttribute("href")).toBe("/spiel/geschenkturm");
    expect(replay.className).toContain("tr-btn-primary");
    expect(home.getAttribute("href")).toBe("/start");
    expect(replay.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const shop = container.querySelector<HTMLAnchorElement>(".tr-shop-card")!;
    expect(shop.getAttribute("href")).toBe(SHOP_URL);
    expect(shop.querySelector("img")?.getAttribute("src")).toContain("produkt_bob_petrol");
    const guide = container.querySelector<HTMLAnchorElement>("[data-guide]")!;
    const link = getGame("geschenkturm")!.extraLink!;
    expect(guide.getAttribute("href")).toBe(link.url);
    expect(guide.getAttribute("target")).toBe("_blank");
    expect(guide.textContent).toContain(link.label);
  });

  it("reduzierte Bewegung: Punktzahl sofort; andere Spiele behalten ihre eigene Darstellung", () => {
    reduceMotion(true);
    recordScore("geschenkturm", 1100);
    const { container, unmount } = render(<Result />);
    act(() => {});
    expect(container.querySelector(".gr-score")?.textContent).toBe("1100");
    unmount();
    loader.slug = "tauchgang";
    const t = render(<Result />);
    expect(t.container.querySelector(".gr, .gr-hero")).toBeNull();
    expect(t.container.querySelector(".result-ocean")).not.toBeNull();
    t.unmount();
    loader.slug = "farbenlager";
    const f = render(<Result />);
    expect(f.container.querySelector(".gr, .gr-hero")).toBeNull();
    expect(f.container.querySelector(".fr-hero")).not.toBeNull();
  });
});
