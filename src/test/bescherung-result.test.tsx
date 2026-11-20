/**
 * Bescherung – Ergebnis (BescherungResult): «Schlittenfahrt», Gutscheine 300 / 500 / 650 / 850 (WAL4-x, Kundenentscheid),
 * kein Rang, Bestleistung, nächste Stufe, Feier, Aktionen, Shop + Geschenkeguide, reduzierte Bewegung.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loader } = vi.hoisted(() => ({ loader: { slug: "bescherung" } }));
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

import { ASSETS } from "@/game/assets";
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
  loader.slug = "bescherung";
  reduceMotion(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("Bescherung-Ergebnis: Punkte, Bestleistung, Gutscheine (300 / 500 / 650 / 850)", () => {
  it("Schwellen aus games.ts auf der Strecke (unverändert, Kundenentscheid)", () => {
    expect(TIERS.bescherung.map((t) => t.at)).toEqual([300, 500, 650, 850]);
    recordScore("bescherung", 400);
    const { container } = render(<Result />);
    expect([...container.querySelectorAll(".vt-at")].map((e) => e.textContent)).toEqual([
      "300",
      "500",
      "650",
      "850",
    ]);
  });

  it("erste Runde 560: Stufen 5/10, nächste 20 % (+90), neue Bestleistung, Feier, kein Rang", () => {
    recordScore("bescherung", 560);
    const { container } = render(<Result />);
    expect(container.querySelector(".br .br-hero")).not.toBeNull();
    expect(screen.getByLabelText("560 Punkte")).toBeTruthy();
    expect(tiersWith(container, "data-reached")).toEqual(["5", "10"]);
    expect(tiersWith(container, "data-secured")).toEqual([]);
    expect(tiersWith(container, "data-next")).toEqual(["20"]);
    expect(container.querySelector(".vt-need")?.textContent).toBe("+90");
    expect(screen.getByText("Noch 90 Punkte bis 20 %.")).toBeTruthy();
    expect(screen.getByText("Nächste Stufe: 20 % ab 650 Punkten")).toBeTruthy();
    expect(screen.getByText("10 % gesichert ✓")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).not.toBeNull();
    expect(container.querySelector(".br-mascot.is-party")).not.toBeNull();
    expect(container.querySelector(".br-sparks, .br-gifts")).not.toBeNull();
    // je erreichter Stufe ein erleuchtetes Haus mehr
    expect(container.querySelectorAll(".br-house.is-lit")).toHaveLength(3);
    expect(container.textContent).not.toMatch(/Gesamtrang|Rang #/);
    // weder die frühere gemeinsame Darstellung noch die Darstellungen der anderen Spiele
    expect(
      container.querySelector(
        "[data-result-hero].bg-sw-deep, .result-ocean, .fr, .fr-hero, .gr, .gr-hero",
      ),
    ).toBeNull();
  });

  it("wiederkehrend (Bestleistung 700, jetzt 320): diese Runde vs. Bestleistung, nächste neue Stufe 30 %", () => {
    recordScore("bescherung", 700);
    recordScore("bescherung", 320);
    const { container } = render(<Result />);
    expect(tiersWith(container, "data-reached")).toEqual(["5"]);
    expect(tiersWith(container, "data-secured")).toEqual(["10", "20"]);
    expect(tiersWith(container, "data-next")).toEqual(["30"]);
    expect(screen.getByText("Noch 530 Punkte bis 30 %.")).toBeTruthy();
    expect(screen.getByText("Noch 380 Punkte bis zu deiner Bestleistung.")).toBeTruthy();
    expect(screen.getByText("Mit Bestleistung gesichert")).toBeTruthy();
    expect(container.querySelector("[data-best-badge]")).toBeNull();
    expect(container.querySelector(".vt-best")).not.toBeNull();
  });

  it("900: alle Stufen, Hauptgewinn, alle vier Häuser hell; 0 Punkte: kein Gutschein und kein Feiern", () => {
    recordScore("bescherung", 900);
    const a = render(<Result />);
    expect(tiersWith(a.container, "data-reached")).toEqual(["5", "10", "20", "30"]);
    expect(screen.getByText("Hauptgewinn! Du hast alle Stufen geknackt.")).toBeTruthy();
    expect(a.container.querySelectorAll(".br-house.is-lit")).toHaveLength(4);
    a.unmount();
    localStorage.clear();
    recordScore("bescherung", 0);
    const b = render(<Result />);
    expect(screen.getByText("Noch kein Gutschein")).toBeTruthy();
    expect(screen.getByText("Noch 300 Punkte bis 5 %.")).toBeTruthy();
    expect(b.container.querySelector(".tr-redeem")).toBeNull();
    expect(b.container.querySelector(".br-mascot.is-party, .br-sparks, .br-gifts")).toBeNull();
  });

  it("knapp darunter (630): «So knapp!»-Hinweis", () => {
    recordScore("bescherung", 630);
    render(<Result />);
    expect(screen.getByText("So knapp! Nur 20 Punkte bis 20 %.")).toBeTruthy();
  });

  it("Demo ohne gespielte Runde: Hinweis, keine Feier, nichts gespeichert", () => {
    const { container } = render(<Result />);
    expect(screen.getByText("Demo-Werte – noch keine Runde gespielt.")).toBeTruthy();
    expect(container.querySelector("[data-best-badge], .br-sparks")).toBeNull();
    const redeem = screen.queryByRole("button", { name: /Gutschein einlösen/ });
    if (redeem) {
      fireEvent.click(redeem);
      expect(screen.getByText(/^WAL4-\d+$/)).toBeTruthy();
    }
    expect(getVouchers()).toEqual([]);
  });
});

describe("Bescherung-Ergebnis: Einlösen, Aktionen, Shop, Bewegung", () => {
  it("Einlösen zeigt WAL4-20 und bleibt nach dem Neuladen sichtbar", () => {
    recordScore("bescherung", 700);
    const first = render(<Result />);
    fireEvent.click(screen.getByRole("button", { name: "20 %-Gutschein einlösen" }));
    expect(screen.getByText("WAL4-20")).toBeTruthy();
    expect(getVouchers().find((v) => v.slug === "bescherung" && v.pct === 20)?.revealed).toBe(true);
    first.unmount();
    render(<Result />);
    expect(screen.getByText("WAL4-20")).toBeTruthy();
  });

  it("Nochmals spielen zuerst (Hauptaktion), dann Startseite; Shop-Produkt und Geschenkeguide", () => {
    recordScore("bescherung", 560);
    const { container } = render(<Result />);
    const replay = screen.getByRole("link", { name: /Nochmals spielen/ });
    const home = screen.getByRole("link", { name: /Zur Startseite/ });
    expect(replay.getAttribute("href")).toBe("/spiel/bescherung");
    expect(replay.className).toContain("tr-btn-primary");
    expect(home.getAttribute("href")).toBe("/start");
    expect(replay.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const shop = container.querySelector<HTMLAnchorElement>(".tr-shop-card")!;
    expect(shop.getAttribute("href")).toBe(SHOP_URL);
    const product = ASSETS.products[getGame("bescherung")!.productIndex]!;
    expect(shop.querySelector("img")?.getAttribute("src")).toBe(product.src);
    const guide = container.querySelector<HTMLAnchorElement>("[data-guide]")!;
    const link = getGame("bescherung")!.extraLink!;
    expect(guide.getAttribute("href")).toBe(link.url);
    expect(guide.getAttribute("target")).toBe("_blank");
    expect(guide.textContent).toContain(link.label);
  });

  it("reduzierte Bewegung: Punktzahl sofort, alle verdienten Häuser hell; andere Spiele behalten ihre Darstellung", () => {
    reduceMotion(true);
    recordScore("bescherung", 560);
    const { container, unmount } = render(<Result />);
    act(() => {});
    expect(container.querySelector(".br-score")?.textContent).toBe("560");
    unmount();
    for (const [slug, own] of [
      ["tauchgang", ".result-ocean"],
      ["farbenlager", ".fr-hero"],
      ["geschenkturm", ".gr-hero"],
    ] as const) {
      loader.slug = slug;
      const r = render(<Result />);
      expect(r.container.querySelector(".br, .br-hero")).toBeNull();
      expect(r.container.querySelector(own)).not.toBeNull();
      r.unmount();
    }
  });
});
