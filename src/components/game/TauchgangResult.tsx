/**
 * Tauchgang – Ergebnis (nur Darstellung). Punkte, Bestleistung, Gutscheine, Einlösen und Navigation kommen
 * unverändert aus der Route (games.ts / storage.ts); hier wird nur angezeigt, nichts berechnet oder gespeichert.
 * Gutschein-Strecke: «in dieser Runde erreicht», «schon mit deiner Bestleistung gesichert» und «nächste neue Stufe».
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, type CSSProperties } from "react";
import { Check, Copy, ExternalLink, Gift, Home, RotateCcw, Target, Trophy } from "lucide-react";
import { Sprite, WhaleFallback } from "@/components/game/Sprite";
import type { Asset } from "@/game/assets";
import { ASSETS } from "@/game/assets";
import type { GameMeta } from "@/game/games";
import {
  COUNT_DELAY,
  COUNT_MS,
  easeOutCubic,
  prefersReducedMotion,
  tierTime,
} from "@/game/tauchgang.fx";

type Tier = { pct: number; at: number };

/** Hinweis zur nächsten Stufe (gleiche Formulierung wie bisher). */
const goalText = (next: Tier | undefined, missing: number) =>
  !next
    ? "Hauptgewinn! Du hast alle Stufen geknackt."
    : missing <= 40
      ? `So knapp! Nur ${missing} Punkte bis ${next.pct} %.`
      : `Noch ${missing} Punkte bis ${next.pct} %.`;

const BUBBLES = [
  { x: 8, s: 10, d: 7, delay: 0 },
  { x: 22, s: 6, d: 5.5, delay: 1.8 },
  { x: 41, s: 8, d: 6.5, delay: 3.2 },
  { x: 58, s: 5, d: 5, delay: 0.9 },
  { x: 74, s: 12, d: 8, delay: 2.4 },
  { x: 90, s: 7, d: 6, delay: 4.1 },
];

/** Punktzahl zählt hoch (direkt am DOM, kein React-Render pro Frame); bei reduzierter Bewegung sofort der Endwert. */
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

/** Lesbarer Produktname aus der Original-Datei, z. B. «produkt_lincon_lavender» → «Lincon Lavender». */
const productName = (a: Asset) =>
  a.label
    .replace(/^produkt_/, "")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

export type TauchgangResultProps = {
  game: GameMeta;
  tiers: Tier[];
  ready: boolean;
  score: number;
  best: number;
  demo: boolean;
  /** Stufen mit gespeichertem Gutschein (auch aus früheren Runden). */
  secured: number[];
  topPct: number | undefined;
  code: string;
  revealed: boolean;
  copied: boolean;
  onRedeem: () => void;
  onCopy: () => void;
  shopUrl: string;
  /** Label-Mitten der Stufen (px auf der 318 px breiten Strecke), wie bisher überlappungsfrei verteilt. */
  labelX: number[];
};

export function TauchgangResult(p: TauchgangResultProps) {
  const { tiers, score, best, demo, ready } = p;
  const max = tiers[tiers.length - 1]!.at;
  const run = new Set(tiers.filter((t) => score >= t.at).map((t) => t.pct));
  const secured = new Set([...p.secured, ...run]);
  // Nächste NEUE Stufe: noch nicht gesichert. Ohne frühere Runden ist das die nächste Stufe über der Punktzahl.
  const next = tiers.find((t) => !secured.has(t.pct) && score < t.at);
  const missing = next ? next.at - score : 0;
  // Anteil des Wegs zur nächsten neuen Stufe (z. B. 150 von 420 Punkten).
  const toNext = next ? Math.min(1, Math.max(0, score / next.at)) : 1;
  const earlier = tiers.filter((t) => secured.has(t.pct) && !run.has(t.pct));
  const newBest = ready && !demo && score > 0 && score >= best;
  const product = ASSETS.products[p.game.productIndex]!;
  const after = { animationDelay: `${COUNT_DELAY + COUNT_MS}ms` };

  return (
    <div className="tr min-h-full pb-10">
      {/* ---------- Kopf: Ozean, Wal, Punktzahl ---------- */}
      <header
        data-result-hero
        className="tr-hero result-ocean relative isolate overflow-hidden px-6 pb-20 pt-8 text-sw-white"
      >
        {BUBBLES.map((b) => (
          <span
            key={b.x}
            aria-hidden="true"
            className="result-bubble -z-10"
            style={{
              left: `${b.x}%`,
              width: b.s,
              height: b.s,
              animationDuration: `${b.d}s`,
              animationDelay: `${b.delay}s`,
            }}
          />
        ))}
        <span className="tr-eyebrow">
          {p.game.advent}. Advent · {p.game.name}
        </span>
        <div className="tr-whale result-whale" aria-hidden="true">
          <Sprite asset={ASSETS.common.wal} width={156} fallback={<WhaleFallback width={156} />} />
        </div>
        <span aria-hidden="true" className="result-splash">
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <span key={k} style={{ "--k": k } as CSSProperties} />
          ))}
        </span>
        <p className="tr-score-label">Deine Punkte</p>
        <p className="result-score tr-score tabular-nums" aria-label={`${score} Punkte`}>
          {ready ? <CountUp value={score} /> : 0}
        </p>
        <div className="tr-best" data-best={best}>
          {newBest ? (
            <span data-best-badge className="best-badge tr-best-badge" style={after}>
              ★ Neue Bestleistung
            </span>
          ) : (
            <span className="tr-best-chip">
              Bestleistung <strong className="tabular-nums">{best}</strong>
            </span>
          )}
          {ready && !demo && score < best && (
            <span data-best-gap className="tr-best-gap">
              Noch {best - score} Punkte bis zu deiner Bestleistung.
            </span>
          )}
        </div>
        {newBest && (
          <span aria-hidden="true" className="best-burst">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
              <span key={k} style={{ "--k": k, ...after } as CSSProperties} />
            ))}
          </span>
        )}
        {demo && <p className="mt-3 text-xs opacity-75">Demo-Werte – noch keine Runde gespielt.</p>}
        <svg className="tr-wave" viewBox="0 0 390 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 22 C 60 6 120 6 195 20 S 330 36 390 16 L390 40 L0 40 Z" />
        </svg>
      </header>

      {/* ---------- Gutscheine ---------- */}
      <section className="tr-card" aria-labelledby="tr-vouchers">
        <div className="flex items-center justify-between gap-3">
          <h2 id="tr-vouchers" className="text-lg font-black">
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
          <button type="button" className="tr-redeem" onClick={p.onRedeem}>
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

      {/* ---------- Aktionen ---------- */}
      <nav className="tr-actions" aria-label="Weiter">
        <Link to={p.game.path} className="tr-btn-primary">
          <RotateCcw className="h-5 w-5" aria-hidden="true" /> Nochmals spielen
        </Link>
        <Link to="/start" className="tr-btn-secondary">
          <Home className="h-5 w-5" aria-hidden="true" /> Zur Startseite
        </Link>
      </nav>

      {/* ---------- Shop (getrennt vom Spielergebnis) ---------- */}
      <section className="tr-shop" aria-label="Switcher Shop">
        <p className="tr-shop-eyebrow">Switcher Shop</p>
        <a href={p.shopUrl} target="_blank" rel="noreferrer" className="tr-shop-card">
          <span className="tr-shop-img">
            <Sprite asset={product} width={96} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="tr-shop-name">{productName(product)}</span>
            <span className="tr-shop-title">{p.game.cta}</span>
            <span className="tr-shop-cta">
              Jetzt entdecken <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </span>
          </span>
        </a>
      </section>
    </div>
  );
}
