/**
 * Geschenkturm – Ergebnis (nur Darstellung, «Hafen-Geschenkwerkstatt»). Punkte, Bestleistung, Gutscheine (Option C:
 * 440 / 750 / 1900 / 2550), Einlösen und Navigation kommen unverändert aus der Route (games.ts / storage.ts);
 * hier wird nichts berechnet oder gespeichert. Aufbau wie das freigegebene Farbenlager-Ergebnis. Kein Rang.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, type CSSProperties } from "react";
import { Check, Copy, ExternalLink, Gift, Home, RotateCcw, Target, Trophy } from "lucide-react";
import { Sprite, WhaleFallback } from "@/components/game/Sprite";
import { ASSETS } from "@/game/assets";
import type { GameMeta } from "@/game/games";
import {
  COUNT_DELAY,
  COUNT_MS,
  easeOutCubic,
  prefersReducedMotion,
  tierTime,
} from "@/game/tauchgang.fx";
import { drawGift, giftDesign } from "@/game/geschenkturm.gifts";
import "@/styles/geschenkturm.css";

type Tier = { pct: number; at: number };

const goalText = (next: Tier | undefined, missing: number) =>
  !next
    ? "Hauptgewinn! Du hast alle Stufen geknackt."
    : missing <= 40
      ? `So knapp! Nur ${missing} Punkte bis ${next.pct} %.`
      : `Noch ${missing} Punkte bis ${next.pct} %.`;

/** Konfetti in den Geschenkpapier-Farben und Gold. */
const CONFETTI = ["#f2c14e", "#a8323e", "#1f6a73", "#f4e21f", "#ffffff", "#2c5b8f"];

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || value <= 0) {
      el.textContent = String(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + COUNT_DELAY;
    const frame = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / COUNT_MS));
      el.textContent = String(Math.round(value * easeOutCubic(p)));
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    el.textContent = "0";
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span ref={ref}>0</span>;
}

/** Geschenkturm auf dem Rücken des Wals (gleiche Geschenk-Designs wie im Spiel, inkl. Original-Paket). */
function GiftTower({ count }: { count: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || typeof CanvasRenderingContext2D === "undefined") return; // ohne Canvas-Unterstützung (z. B. Testumgebung)
    const g = c.getContext("2d");
    if (!c || !g || typeof g.setTransform !== "function") return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = 120 * dpr;
    c.height = 250 * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, 120, 250);
    for (let i = 0; i < count; i++) {
      // Rahmen 90 × 77: Unterkante des sichtbaren Körpers bei 84 %, Stufenhöhe 43.2 px
      drawGift(
        g,
        giftDesign(i, 1),
        15 + ((i % 2) * 2 - 1) * 1.5,
        250 - 0.84 * 77.14 - i * 43.2,
        90,
        i === count - 1,
      );
    }
  }, [count]);
  return <canvas ref={ref} className="gr-tower" aria-hidden="true" width={120} height={250} />;
}

export type GeschenkturmResultProps = {
  game: GameMeta;
  tiers: Tier[];
  ready: boolean;
  score: number;
  best: number;
  demo: boolean;
  secured: number[];
  topPct: number | undefined;
  code: string;
  revealed: boolean;
  copied: boolean;
  onRedeem: () => void;
  onCopy: () => void;
  shopUrl: string;
  labelX: number[];
};

export function GeschenkturmResult(p: GeschenkturmResultProps) {
  const { tiers, score, best, demo, ready } = p;
  const max = tiers[tiers.length - 1]!.at;
  const run = new Set(tiers.filter((t) => score >= t.at).map((t) => t.pct));
  const secured = new Set([...p.secured, ...run]);
  const next = tiers.find((t) => !secured.has(t.pct) && score < t.at);
  const missing = next ? next.at - score : 0;
  const toNext = next ? Math.min(1, Math.max(0, score / next.at)) : 1;
  const earlier = tiers.filter((t) => secured.has(t.pct) && !run.has(t.pct));
  const newBest = ready && !demo && score > 0 && score >= best;
  const celebrate = ready && !demo && (newBest || run.size > 0);
  const after = { animationDelay: `${COUNT_DELAY + COUNT_MS}ms` };
  const product = ASSETS.products[p.game.productIndex]!;
  // Turmhöhe zeigt grob die Leistung: 2 Geschenke ohne Gutschein, je erreichter Stufe eines mehr (höchstens 5).
  const gifts = Math.min(5, 2 + run.size);

  return (
    <div className="tr gr min-h-full pb-10">
      <header data-result-hero className="gr-hero relative isolate overflow-hidden px-6 pb-20 pt-8">
        <span aria-hidden="true" className="gr-garland">
          {Array.from({ length: 11 }, (_, k) => (
            <i key={k} style={{ "--k": k } as CSSProperties} />
          ))}
        </span>
        <span aria-hidden="true" className="gr-snow" />
        <span className="tr-eyebrow gr-eyebrow">
          {p.game.advent}. Advent · {p.game.name}
        </span>
        <div className={`gr-mascot ${celebrate ? "is-party" : ""}`} aria-hidden="true">
          <GiftTower count={gifts} />
          <div className="gr-whale">
            <Sprite
              asset={ASSETS.common.wal}
              width={150}
              fallback={<WhaleFallback width={150} />}
            />
          </div>
          {celebrate && <span className="gr-fountain" style={after} />}
        </div>
        {celebrate && (
          <span aria-hidden="true" className="gr-confetti">
            {Array.from({ length: 18 }, (_, k) => (
              <i
                key={k}
                style={
                  { "--k": k, "--c": CONFETTI[k % CONFETTI.length], ...after } as CSSProperties
                }
              />
            ))}
          </span>
        )}
        <p className="tr-score-label gr-score-label">Deine Punkte</p>
        <p className="gr-score tabular-nums" aria-label={`${score} Punkte`}>
          {ready ? <CountUp value={score} /> : 0}
        </p>
        <div className="tr-best gr-best" data-best={best}>
          {newBest ? (
            <span data-best-badge className="best-badge tr-best-badge" style={after}>
              ★ Neue Bestleistung
            </span>
          ) : (
            <span className="gr-best-chip">
              Bestleistung <strong className="tabular-nums">{best}</strong>
            </span>
          )}
          {ready && !demo && score < best && (
            <span data-best-gap className="gr-best-gap">
              Noch {best - score} Punkte bis zu deiner Bestleistung.
            </span>
          )}
        </div>
        {demo && <p className="gr-demo">Demo-Werte – noch keine Runde gespielt.</p>}
      </header>

      <section className="tr-card gr-card" aria-labelledby="gr-vouchers">
        <div className="flex items-center justify-between gap-3">
          <h2 id="gr-vouchers" className="text-lg font-black">
            Deine Gutscheine
          </h2>
          {p.topPct ? (
            <span
              className="best-badge tr-secured"
              style={{
                animationDelay: `${tierTime(tiers.find((t) => t.pct === p.topPct)!.at, score, max)}ms`,
              }}
            >
              {p.topPct} % gesichert ✓
            </span>
          ) : (
            <span className="tr-secured is-none">Noch kein Gutschein</span>
          )}
        </div>

        <div
          data-voucher-track
          className="vt tr-track"
          style={{ "--vt-dur": `${COUNT_MS}ms`, "--vt-delay": `${COUNT_DELAY}ms` } as CSSProperties}
        >
          <div className="vt-track">
            <div
              className="vt-fill"
              style={{ transform: `scaleX(${ready ? Math.min(1, score / max) : 0})` }}
            />
          </div>
          {ready && best > score && (
            <div
              className="vt-best"
              style={{ left: `${Math.min(100, (best / max) * 100)}%` }}
              title="Bestleistung"
            >
              <span className="vt-best-label">Best</span>
            </div>
          )}
          {tiers.map((t, i) => {
            const ok = ready && run.has(t.pct);
            const before = ready && !ok && secured.has(t.pct);
            const isNext = ready && t === next;
            const main = t.pct === 30;
            const d = { "--d": `${tierTime(t.at, score, max)}ms` } as CSSProperties;
            return (
              <div key={t.pct}>
                <div
                  data-tier={t.pct}
                  data-reached={ok ? "" : undefined}
                  data-secured={before ? "" : undefined}
                  data-next={isNext ? "" : undefined}
                  className={`vt-node ${main ? "is-main" : ""} ${ok ? "is-reached" : ""} ${before ? "is-secured" : ""} ${isNext ? "is-next" : ""}`}
                  style={{ left: `${(t.at / max) * 100}%`, ...d }}
                >
                  {(ok || before) && (
                    <Check className="vt-check h-3.5 w-3.5" strokeWidth={3.5} aria-hidden="true" />
                  )}
                  {isNext && (
                    <span className="vt-need" style={after}>
                      +{missing}
                    </span>
                  )}
                </div>
                <div className="vt-label" style={{ left: p.labelX[i] }}>
                  <span
                    className={`vt-pct ${main ? "is-main" : ""} ${ok ? "is-reached" : before ? "is-secured" : ""}`}
                    style={d}
                  >
                    {t.pct} %
                  </span>
                  <span className="vt-at">{t.at}</span>
                </div>
              </div>
            );
          })}
        </div>

        <ul className="tr-legend" aria-label="Legende">
          <li>
            <i className="is-run" /> Diese Runde
          </li>
          {earlier.length > 0 && (
            <li>
              <i className="is-secured" /> Mit Bestleistung gesichert
            </li>
          )}
          <li>
            <i className="is-open" /> Offen
          </li>
        </ul>

        <div
          data-goal
          className={`vt-goal tr-goal ${next ? "" : "is-done"}`}
          style={{ animationDelay: `${Math.round(COUNT_DELAY + COUNT_MS * 0.6)}ms` }}
        >
          <span className="tr-goal-icon" aria-hidden="true">
            {next ? <Target className="h-5 w-5" /> : <Trophy className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="tr-goal-title">{goalText(next, missing)}</p>
            {next && (
              <>
                <p className="tr-goal-sub">
                  Nächste Stufe: {next.pct} % ab {next.at} Punkten
                  {earlier.length > 0 &&
                    ` · ${earlier.map((t) => t.pct).join(" / ")} % hast du schon`}
                </p>
                <div className="tr-goal-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${ready ? toNext.toFixed(3) : 0})` }} />
                </div>
              </>
            )}
          </div>
        </div>

        {p.topPct && !p.revealed && (
          <button type="button" className="tr-redeem gr-redeem" onClick={p.onRedeem}>
            <Gift className="h-5 w-5" aria-hidden="true" /> {p.topPct} %-Gutschein einlösen
          </button>
        )}
        {p.topPct && p.revealed && (
          <div className="tr-code">
            <p className="text-xs font-bold uppercase tracking-widest text-sw-gray">
              Dein Code · {p.topPct} %
            </p>
            <p className="mt-1 font-mono text-2xl font-black">{p.code}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="tr-btn-ghost flex-1" onClick={p.onCopy}>
                {p.copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{p.copied ? "Kopiert" : "Kopieren"}</span>
              </button>
              <a href={p.shopUrl} target="_blank" rel="noreferrer" className="tr-btn-dark flex-1">
                Zum Shop <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>
        )}
      </section>

      <nav className="tr-actions" aria-label="Weiter">
        <Link to={p.game.path} className="tr-btn-primary gr-btn-primary">
          <RotateCcw className="h-5 w-5" aria-hidden="true" /> Nochmals spielen
        </Link>
        <Link to="/start" className="tr-btn-secondary">
          <Home className="h-5 w-5" aria-hidden="true" /> Zur Startseite
        </Link>
      </nav>

      <section className="tr-shop" aria-label="Switcher Shop">
        <p className="tr-shop-eyebrow">Switcher Shop</p>
        <a href={p.shopUrl} target="_blank" rel="noreferrer" className="tr-shop-card gr-shop-card">
          <Sprite asset={product} width={72} />
          <span className="min-w-0 flex-1">
            <span className="tr-shop-title">{p.game.cta}</span>
            <span className="tr-shop-cta">
              Jetzt entdecken <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </span>
          </span>
        </a>
        {p.game.extraLink && (
          <a
            href={p.game.extraLink.url}
            target="_blank"
            rel="noreferrer"
            className="gr-guide"
            data-guide
          >
            <span>
              <b>Geschenkideen gesucht?</b>
              <small>Ideen aus dem Switcher Geschenkeguide</small>
            </span>
            <span className="gr-guide-cta">{p.game.extraLink.label}</span>
          </a>
        )}
      </section>
    </div>
  );
}
