/**
 * Geschenkturm – Hintergrund neben dem Spiel auf breiten Bildschirmen (Tablet/Desktop, Handy-Rahmen): Schneefall vor der
 * Dämmerung (Farbe/Schein in geschenkturm.css). Nur Deko, liegt hinter dem Rahmen und fängt keine Eingaben ab.
 * Kein eigener Animations-Takt: die Spielschleife ruft `draw` auf (eine Schleife je Spiel, Pause friert auch den Schnee ein).
 * Auf dem Handy (randlos) gibt es kein «daneben» – dann wird nichts gezeichnet.
 */
import { useEffect, useRef, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { decoRandom } from "@/game/assets";
import { useStage } from "@/components/game/PhoneFrame";

export type BackdropApi = { draw: (dt: number, reduce: boolean) => void };

export function GeschenkturmBackdrop({ api }: { api: MutableRefObject<BackdropApi | null> }) {
  const { framed } = useStage();
  const ref = useRef<HTMLCanvasElement>(null);
  // Seite als Geschenkturm markieren (Meldungs-/Hintergrund-Stil, auch randlos); beim Verlassen zurücksetzen.
  useEffect(() => {
    document.body.classList.add("gt-page");
    return () => document.body.classList.remove("gt-page");
  }, []);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g || typeof g.arc !== "function") {
      api.current = null;
      return;
    }
    const r = decoRandom(0xb5);
    const flakes = Array.from({ length: 150 }, () => ({
      x: r(),
      y: r(),
      s: r(0.6, 2.2),
      v: r(12, 34),
      ph: r(0, 6),
    }));
    let t = 0,
      drawn = false;
    api.current = {
      draw(dt, reduce) {
        if (reduce && drawn) return; // ruhender Schnee: einmal zeichnen
        if (!reduce) t += dt;
        const w = window.innerWidth,
          h = window.innerHeight;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        g.clearRect(0, 0, w, h);
        g.fillStyle = "rgba(255,255,255,0.75)";
        for (const f of flakes) {
          const x = (((f.x * w + Math.sin(t * 0.6 + f.ph) * 18) % w) + w) % w;
          const y = (f.y * h + t * f.v) % h;
          g.beginPath();
          g.arc(x, y, f.s, 0, Math.PI * 2);
          g.fill();
        }
        drawn = true;
      },
    };
    return () => {
      api.current = null;
    };
  }, [framed, api]);
  if (!framed || typeof document === "undefined") return null;
  return createPortal(
    <canvas ref={ref} aria-hidden="true" data-gt-backdrop className="gt-backdrop" />,
    document.body,
  );
}
