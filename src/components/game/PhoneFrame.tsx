import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export const VIEW_W = 390;
export const VIEW_H = 844;
/** Nur für Extremfälle (sehr niedriges Fenster): darunter wird nicht weiter gestaucht. */
export const MIN_VIEW_H = 480;
export const MAX_VIEW_H = 1400;

/** Sichtbare Bühne in logischen px (Breite immer 390). */
export type StageInfo = { framed: boolean; viewH: number; safeTop: number; safeBottom: number };
type Layout = StageInfo & { scale: number; box: { left: number; top: number; width: number; height: number } };

const StageContext = createContext<StageInfo>({ framed: true, viewH: VIEW_H, safeTop: 0, safeBottom: 0 });
/** Aktuelle Bühne: Höhe und Safe Areas (Desktop: 844, ohne Safe Areas). */
export const useStage = () => useContext(StageContext);

const FRAMED: Layout = { framed: true, viewH: VIEW_H, safeTop: 0, safeBottom: 0, scale: 1, box: { left: 0, top: 0, width: VIEW_W, height: VIEW_H } };

/**
 * Logisches Spielfeld 390 breit. Desktop: Handy-Rahmen 390 × 844. Mobile (≤ 500 px oder Touch im Hochformat):
 * randlos, exakt der sichtbare Viewport (visualViewport, nicht 100vh); logische Höhe = Viewport-Höhe / Skalierung.
 * Safe Areas werden nicht abgezogen, sondern als Abstände an HUD und Spiele weitergegeben.
 */
export function PhoneFrame({ children, scroll = false, bg }: { children: ReactNode; scroll?: boolean; bg?: string | undefined }) {
  const [l, setL] = useState<Layout>(FRAMED);
  // Langes Antippen: kein Kontext-/Kopiermenü (ausser in Eingabefeldern)
  useEffect(() => {
    const block = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
    };
    document.addEventListener("contextmenu", block);
    return () => document.removeEventListener("contextmenu", block);
  }, []);
  const probe = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fit = () => {
      const vv = window.visualViewport;
      const w = vv?.width ?? window.innerWidth;
      const h = vv?.height ?? window.innerHeight;
      const touchPortrait = window.matchMedia("(pointer: coarse) and (orientation: portrait)").matches;
      const framed = window.innerWidth > 500 && !touchPortrait;
      if (framed) {
        const scale = Math.min((window.innerWidth - 60) / VIEW_W, (window.innerHeight - 60) / VIEW_H, 1);
        setL({ ...FRAMED, scale });
        return;
      }
      const cs = probe.current ? getComputedStyle(probe.current) : null;
      const st = cs ? parseFloat(cs.paddingTop) || 0 : 0;
      const sb = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
      let scale = w / VIEW_W;
      let viewH = h / scale;
      if (viewH < MIN_VIEW_H) { viewH = MIN_VIEW_H; scale = h / MIN_VIEW_H; }
      viewH = Math.min(MAX_VIEW_H, viewH);
      const next: Layout = {
        framed, scale, viewH,
        safeTop: Math.round((st / scale) * 10) / 10,
        safeBottom: Math.round((sb / scale) * 10) / 10,
        box: { left: (vv?.offsetLeft ?? 0) + (w - VIEW_W * scale) / 2, top: vv?.offsetTop ?? 0, width: VIEW_W * scale, height: viewH * scale },
      };
      setL((p) => (JSON.stringify(p) === JSON.stringify(next) ? p : next));
    };
    fit();
    const t = window.setTimeout(fit, 300);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    window.visualViewport?.addEventListener("scroll", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("orientationchange", fit);
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("scroll", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, []);

  useEffect(() => {
    if (l.framed || !bg) return;
    const html = document.documentElement, body = document.body;
    const prev: [string, string] = [html.style.background, body.style.background];
    const solid = bg.match(/#[0-9a-fA-F]{3,8}/g);
    html.style.background = solid?.[solid.length - 1] ?? bg;
    body.style.background = bg;
    return () => { html.style.background = prev[0]; body.style.background = prev[1]; };
  }, [l.framed, bg]);

  // Spiele: Seite darf nicht scrollen/federn (sonst rutscht das HUD unter die Browserleiste).
  useEffect(() => {
    if (l.framed || scroll) return;
    const stop = (e: TouchEvent) => { if (e.touches.length <= 1) e.preventDefault(); };
    document.addEventListener("touchmove", stop, { passive: false });
    window.scrollTo(0, 0);
    return () => document.removeEventListener("touchmove", stop);
  }, [l.framed, scroll]);

  const info: StageInfo = { framed: l.framed, viewH: l.viewH, safeTop: l.safeTop, safeBottom: l.safeBottom };
  const stage = (
    <div
      data-stage
      className={`relative bg-background ${scroll ? "overflow-y-auto" : "overflow-hidden"}`}
      style={{ width: VIEW_W, height: l.viewH, transform: `scale(${l.scale})`, transformOrigin: "top left", background: bg }}
    >
      {children}
    </div>
  );

  const probeEl = (
    <div
      ref={probe}
      data-safe-probe
      aria-hidden
      className="pointer-events-none fixed invisible"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    />
  );

  if (!l.framed) {
    return (
      <StageContext.Provider value={info}>
        <div className={`mobile-stage fixed inset-0 overflow-hidden ${scroll ? "" : "mobile-game"}`} style={{ background: bg ?? "var(--background)" }}>
          {probeEl}
          <div className="absolute overflow-hidden" style={l.box}>
            {stage}
          </div>
        </div>
      </StageContext.Provider>
    );
  }

  return (
    <StageContext.Provider value={info}>
      <div className="flex min-h-screen items-center justify-center bg-stage">
        {probeEl}
        <div className="phone-frame" style={{ width: VIEW_W * l.scale, height: VIEW_H * l.scale }}>
          {stage}
        </div>
      </div>
    </StageContext.Provider>
  );
}
