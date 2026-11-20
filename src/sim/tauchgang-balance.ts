/**
 * Tauchgang – Balancing: derselbe Bot spielt die bisherigen Kurven (LEGACY_RULES) und die neuen (RULES).
 * Ausführen: bun src/sim/tauchgang-balance.ts [Spiele pro Stufe, Standard 200]   (nicht Teil der App)
 * Gemeldet: Anteil der Spieler (Mix 50 % / 35 % / 15 %) je Gutschein-Schwelle, Median-Punkte und -Dauer, Todesursachen.
 */
import { TIERS } from "@/game/games";
import { RULES } from "@/game/tauchgang.config";
import { LEGACY_RULES, playBot, type BotResult, type Skill } from "./tauchgang-bot";

const MIX: Record<Skill, number> = { avg: 0.5, good: 0.35, pro: 0.15 };
const SKILLS: Skill[] = ["avg", "good", "pro"];
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;

export function balance(n: number, rules = RULES) {
  const runs = Object.fromEntries(
    SKILLS.map((k) => [
      k,
      Array.from({ length: n }, (_, i) => playBot(k, 20261115 + i * 7919, { rules })),
    ]),
  ) as Record<Skill, BotResult[]>;
  const reach = TIERS.tauchgang.map((t) => ({
    pct: t.pct,
    at: t.at,
    reach: +(
      100 *
      SKILLS.reduce((a, k) => a + (MIX[k] * runs[k].filter((r) => r.score >= t.at).length) / n, 0)
    ).toFixed(1),
  }));
  const levels = Object.fromEntries(
    SKILLS.map((k) => {
      const d = { "Hai!": 0, "Felsen!": 0, "Autsch, Eis!": 0, "Keine Luft!": 0 };
      for (const r of runs[k])
        for (const [w, c] of Object.entries(r.deaths)) d[w as keyof typeof d] += c;
      return [
        k,
        {
          medianScore: med(runs[k].map((r) => r.score)),
          medianSeconds: +med(runs[k].map((r) => r.seconds)).toFixed(1),
          heartsLostBy: d,
        },
      ];
    }),
  );
  return { reach, levels };
}

if (import.meta.main) {
  const n = Number(process.argv[2] ?? 200);
  const t0 = performance.now();
  const legacy = balance(n, LEGACY_RULES);
  const now = balance(n, RULES);
  console.log(
    JSON.stringify(
      { gamesPerLevel: n, legacy, now, ms: Math.round(performance.now() - t0) },
      null,
      2,
    ),
  );
}
