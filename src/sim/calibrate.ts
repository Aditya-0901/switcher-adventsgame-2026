/**
 * Grobe Bot-Simulation zur Kalibrierung der Gutschein-Schwellen.
 * Ausführen: bun src/sim/calibrate.ts  (nicht Teil der App)
 * Bots sind vereinfachte Modelle; Regeln/Tempo kommen aus den Spiel-Konfigurationen.
 */
import { HEART_TARGETS, nextDeliveryStreak, seriesReward } from "@/game/heart-series";
import { playBot } from "@/sim/geschenkturm-bot";
import * as FL from "@/game/farbenlager.config";
import * as BS from "@/game/bescherung.config";
import { TIERS, type GameSlug } from "@/game/games";
import * as TGC from "@/game/tauchgang.config";

let seed = 20261110;
const R = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
/** Gleiche Bots für Variantenvergleiche. */
export const reseed = (s = 20261110) => { seed = s; };
const gauss = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(2 * Math.PI * R());
const MAX_T = 900;

export type Level = "avg" | "good" | "pro";
export const LEVELS: Level[] = ["avg", "good", "pro"];
export const MIX: Record<Level, number> = { avg: 0.5, good: 0.35, pro: 0.15 };

// ---------- Tauchgang ----------
const TG = {
  avg: { collect: 0.55, hazard: 0.16, breath: 0.07 },
  good: { collect: 0.72, hazard: 0.09, breath: 0.035 },
  pro: { collect: 0.88, hazard: 0.045, breath: 0.015 },
};
/**
 * Tempo, Luft, Abstände und Lückenbreite aus tauchgang.config.ts (RULES). Das Risiko, beim Auftauchen zu scheitern,
 * wächst, wenn das Zeitfenster unter einer Lücke kurz ist (Bezug: ≈ 0.75 s der früheren Startlücken = Faktor 1).
 */
export const BREATH_REF_WINDOW = 0.75;
export function simTauchgang(lv: Level, rules: TGC.Rules = TGC.RULES) {
  const b = TG[lv];
  let t = 0, lives = 3, score = 0, dist = 0, nextP = 120, nextR = 300, nextS = 9, nextH = 20, air = 1;
  const dt = 0.1;
  while (lives > 0 && t < MAX_T) {
    t += dt;
    const v = rules.scrollSpeed(t);
    // Gefahr steigt mit dem Tempo wie früher mit der Stufe (früher 1 + 0.15 × Stufe, Stufe ≈ (Tempo − 120) / 15.6).
    const harder = 1 + 0.15 * Math.max(0, (v - 120) / 15.6);
    dist += v * dt;
    nextP -= v * dt;
    if (nextP <= 0) {
      nextP = rules.productGap(R());
      if (R() < b.collect) score += 10;
    }
    if (t > rules.rockFreeSeconds) nextR -= v * dt;
    if (nextR <= 0) {
      nextR = rules.rockGap(t, R());
      if (R() < b.hazard * harder) lives--;
    }
    nextS -= dt;
    if (nextS <= 0) {
      const early = TGC.isEarly(t);
      nextS = rules.sharkInterval(t, R());
      if (R() < b.hazard * harder * (early ? 0.5 : 1)) lives--;
    }
    air -= dt / rules.airSeconds(t);
    if (air < 0.35) {
      air = 1;
      const window = Math.max(0.05, (rules.gapWidth(t, R()) - TGC.WW) / v);
      const risk = Math.min(3, Math.max(0.3, BREATH_REF_WINDOW / window));
      if (R() < b.breath * risk) lives--;
    }
    nextH -= dt;
    if (nextH <= 0) {
      nextH = rules.heartInterval(R());
      if (lives < 3 && R() < b.collect * 0.8) lives++;
    }
  }
  return score;
}

// ---------- Farbenlager ----------
const FLB = {
  avg: { rt: 0.6, err: 0.05, change: 0.3, trap: 0.55 },
  good: { rt: 0.48, err: 0.028, change: 0.16, trap: 0.3 },
  pro: { rt: 0.38, err: 0.012, change: 0.07, trap: 0.12 },
};
/** maxSpeed: Bandobergrenze (Standard aus der Konfiguration; Infinity = früheres unbegrenztes Band). */
export function sampleFarbenlager(lv: Level, maxSpeed: number = FL.BELT.maxSpeed) {
  const b = FLB[lv];
  let t = 0, elapsed = 0, lives = 3, score = 0, streak = 0, untilChange = FL.nextChangeIn(0, 0, R), changes = 0, afterChange = 0;
  let assign: FL.Assign = { left: "lavender", right: "petrol", down: "gris_chine" };
  let labels = { ...assign }, trapSeen = false;
  let lateProducts = 0, trapActions = 0, passed = 0;
  while (lives > 0 && t < MAX_T) {
    const pool = FL.productPool(assign, t, R() < FL.passShare(t));
    const product = pool[Math.floor(R() * pool.length)];
    if (!product) break;
    const height = 72 * product.asset.h / product.asset.w;
    const v = FL.bandSpeed(t, maxSpeed);
    const interval = (height + FL.spawnGap(t, R)) / v;
    t += interval; elapsed += interval;
    const pass = !FL.hasBox(assign, product.color);
    if (product.color === "blanc" || product.color === "marine") lateProducts++;
    const pressure = Math.max(0, (b.rt - interval) / b.rt) * 0.8;
    // Similar shades become harder only when all five colours have unlocked.
    let pErr = b.err + pressure + (t >= FL.LATE_COLOR_T ? b.err * 0.35 : 0);
    if (afterChange > 0) { pErr += b.change * (FL.warnDuration(t) > 0 ? 0.5 : 1); afterChange--; }
    const misleading = FL.POSES.some((pos) => FL.isLabelTrapMistake(assign, labels, pos, product.color));
    if (misleading) { pErr += b.trap; trapActions++; }
    if (R() < Math.min(0.95, pErr)) { lives--; streak = 0; }
    else {
      streak++;
      if (pass) passed++;
      score += (pass ? FL.POINTS_PASS : FL.POINTS_CORRECT) * FL.multiplier(streak);
      const heart = seriesReward(streak, HEART_TARGETS.farbenlager, lives);
      lives = heart.lives; score += heart.bonus;
    }
    if (--untilChange <= 0) {
      assign = FL.shuffleAssign(assign, R, t);
      labels = FL.makeLabels(assign, score, R, t);
      if (!trapSeen && FL.falseLabelPositions(assign, labels).length) {
        elapsed += FL.TRAP_HINT_SECONDS; trapSeen = true;
      }
      changes++; untilChange = FL.nextChangeIn(changes, t, R); afterChange = 2;
    }
  }
  // First item travels from spawn to the sorting zone before the steady stream starts.
  return { score, duration: elapsed + 400 / FL.bandSpeed(0), capped: t >= MAX_T, lateProducts, trapActions, passed };
}
export const simFarbenlager = (lv: Level) => sampleFarbenlager(lv).score;

// ---------- Bescherung ----------
// Realistischeres Modell: grössere Zielfehler, langsamere Reaktion (Kundentest: Ø-Spieler deutlich schwächer).
const BSB = { avg: { sigma: 25, rt: 1.6 }, good: { sigma: 16, rt: 1.2 }, pro: { sigma: 9, rt: 0.9 } };
/** seriesTarget = 0: ohne Herzserie (Vergleich). Herzen gibt es nur über die Serie. */
export function simBescherung(lv: Level, seriesTarget: number = HEART_TARGETS.bescherung) {
  const b = BSB[lv];
  let t = 0, lives = 3, score = 0, streak = 0;
  while (lives > 0 && t < MAX_T) {
    const v = BS.houseSpeed(t);
    const [g0, g1] = BS.houseGap(t);
    t += (124 + g0 + R() * (g1 - g0)) / v;
    const window = 240 / v;
    const tries = Math.max(1, Math.min(3, Math.floor(window / b.rt)));
    // Magnet und direkte Toleranz erweitern denselben Kamin, nicht additiv.
    const half = 13 + Math.max(BS.chimneyTolerance(t), BS.magnetRadius(t));
    const windK = BS.windAllowed(t) ? 0.3 + Math.min(0.7, (t - 60) / 120) : 0;
    const sigma = b.sigma * (1 + windK) * (1 + Math.max(0, v - 52) / 100);
    const gold = BS.goldAllowed(t) && R() < 1 / 6;
    let hit = false;
    for (let i = 0; i < tries && !hit; i++) {
      if (BS.gullsAllowed(t) && R() < 0.12) continue;
      const e = Math.abs(gauss() * sigma);
      if (e <= half) {
        hit = true; streak = nextDeliveryStreak(streak, "delivered");
        let pts = BS.isBullseye(0.5 + e / 26, e > 7.8 && BS.magnetRadius(t) > 0) ? 20 : 10;
        if (streak >= 3) pts *= 2;
        if (gold) pts *= 3;
        score += pts;
        if (seriesTarget > 0) {
          const s = seriesReward(streak, seriesTarget, lives);
          lives = s.lives; score += s.bonus;
        }
      }
    }
    if (!hit) { streak = nextDeliveryStreak(streak, "houseMissed"); if (BS.missCostsHeart(t)) lives--; }
  }
  return score;
}

// ---------- Geschenkturm ----------
// Spielt den echten Spielkern (src/game/geschenkturm.core.ts) mit dem Mensch-Modell aus src/sim/geschenkturm-bot.ts:
// sieht das hängende Paket und die sichtbare Turmspitze, Zeitfehler σ je Stufe. Regeln, Punkte und Herzen kommen
// damit aus genau einer Quelle (keine nachgebauten Regeln mehr). Seit 15.11.2026.
export const GT_SIGMA_MS: Record<Level, number> = { avg: 60, good: 40, pro: 25 };
/** Ganze Spiele im echten Kern sind teurer als die vereinfachten Modelle der anderen Spiele. */
export const GT_GAMES_PER_LEVEL = 300;
export function sampleGeschenkturm(lv: Level) {
  const r = playBot({ seed: Math.floor(R() * 2 ** 31), policy: "human", sigmaMs: GT_SIGMA_MS[lv], maxT: MAX_T });
  return { score: r.s.score, duration: r.seconds, capped: r.seconds >= MAX_T };
}
export const simGeschenkturm = (lv: Level) => sampleGeschenkturm(lv).score;

export const SIMS: Record<GameSlug, (lv: Level) => number> = {
  tauchgang: simTauchgang, farbenlager: simFarbenlager, bescherung: simBescherung, geschenkturm: simGeschenkturm,
};

// ---------- Auswertung ----------
const BOTS_PER_LEVEL = 2000;
const TARGET = [0.6, 0.35, 0.12, 0.03];
const roundNice = (x: number) => (x >= 500 ? Math.round(x / 50) * 50 : Math.round(x / 10) * 10);
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const samples = { farbenlager: sampleFarbenlager, geschenkturm: sampleGeschenkturm };

function run(slug: GameSlug) {
  const N = slug === "geschenkturm" ? GT_GAMES_PER_LEVEL : BOTS_PER_LEVEL;
  const detailed = slug === "farbenlager" || slug === "geschenkturm" ? samples[slug] : undefined;
  const collect = () => {
    seed = 20261110;
    return Object.fromEntries(LEVELS.map((lv) => [lv, Array.from({ length: N }, () => detailed ? detailed(lv) : { score: SIMS[slug](lv), duration: 0, capped: false })])) as Record<Level, {score: number; duration: number; capped: boolean; lateProducts?: number; trapActions?: number; passed?: number}[]>;
  };
  const propose = (byLv: ReturnType<typeof collect>) => {
    const mixed = LEVELS.flatMap(lv => byLv[lv].map(x => ({ score: x.score, weight: MIX[lv] / N }))).sort((a,b) => a.score-b.score);
    return TARGET.map(p => {
      let cumulative = 0;
      const point = mixed.find(x => { cumulative += x.weight; return cumulative >= 1-p; });
      const rounded = roundNice(point?.score ?? 0);
      const step = rounded >= 500 ? 50 : 10;
      return [rounded - step, rounded, rounded + step].filter(x=>x>0).sort((a,b) => {
        const share = (th: number) => LEVELS.reduce((sum,lv)=>sum+MIX[lv]*byLv[lv].filter(x=>x.score>=th).length/N,0);
        return Math.abs(share(a)-p)-Math.abs(share(b)-p);
      })[0] ?? rounded;
    });
  };
  let byLv = collect();
  // The label trap depends on the 20/30% thresholds: iterate with identical seeded bots.
  for (let iteration = 0; iteration < (slug === "farbenlager" ? 12 : 1); iteration++) {
    const suggested = propose(byLv);
    const prev = TIERS[slug].map(x => x.at);
    TIERS[slug].forEach((x,i) => { x.at = suggested[i] ?? x.at; });
    byLv = collect();
    if (suggested.every((x,i) => x === prev[i])) break;
  }
  const thresholds = TIERS[slug].map(x => x.at);
  const share = (th: number) => LEVELS.reduce((a, lv) => a + MIX[lv] * byLv[lv].filter(x => x.score >= th).length / N, 0);
  const result = {
    slug, seed: 20261110, botsPerLevel: N, mix: MIX, thresholds,
    reachPercent: thresholds.map(th => +(share(th)*100).toFixed(1)),
    levels: Object.fromEntries(LEVELS.map(lv => [lv, {
      medianScore: med(byLv[lv].map(x=>x.score)),
      medianSeconds: +med(byLv[lv].map(x=>x.duration)).toFixed(1),
      capped: byLv[lv].filter(x=>x.capped).length,
      lateProducts: byLv[lv].reduce((a,x)=>a+(x.lateProducts ?? 0),0),
      trapActions: byLv[lv].reduce((a,x)=>a+(x.trapActions ?? 0),0),
      passed: byLv[lv].reduce((a,x)=>a+(x.passed ?? 0),0),
    }]))
  };
  console.log(JSON.stringify(result, null, 2));
}

if (import.meta.main) for (const slug of Object.keys(SIMS) as GameSlug[]) {
  if (!process.argv[2] || process.argv[2] === slug) run(slug);
}
