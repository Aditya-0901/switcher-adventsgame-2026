import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PhoneFrame } from "@/components/game/PhoneFrame";
import { BescherungResult } from "@/components/game/BescherungResult";
import { FarbenlagerResult } from "@/components/game/FarbenlagerResult";
import { GeschenkturmResult } from "@/components/game/GeschenkturmResult";
import { TauchgangResult } from "@/components/game/TauchgangResult";
import { getGame, reachedTiers, SHOP_URL, TIERS, voucherCode, type GameSlug } from "@/game/games";
import { sfx, unlockAudio } from "@/game/sound";
import { getBests, getLast, getVouchers, revealVoucher } from "@/game/storage";
import { prefersReducedMotion, tierTime } from "@/game/tauchgang.fx";

export const Route = createFileRoute("/ergebnis/$spiel")({
  loader: ({ params }) => {
    const g = getGame(params.spiel);
    if (!g) throw notFound();
    return { slug: g.slug };
  },
  head: () => ({
    meta: [
      { title: "Dein Ergebnis – Switcher Adventsgame" },
      {
        name: "description",
        content: "Deine Punkte, Bestleistung und gesicherten Switcher-Gutscheine.",
      },
      { property: "og:title", content: "Dein Ergebnis – Switcher Adventsgame" },
      {
        property: "og:description",
        content: "Deine Punkte, Bestleistung und gesicherten Switcher-Gutscheine.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Result,
});

// Logical bar width: 390 canvas − 2×16 card margin − 2×20 card padding.
const BAR_W = 318;
const LABEL_W = 48;
const LABEL_GAP = 52;

/** Label centres in px: exact where possible, pushed apart to avoid overlap; last tier flush right. */
function layoutLabels(pos: number[]): number[] {
  const half = LABEL_W / 2;
  const c = pos.map((p) => Math.min(BAR_W - half, Math.max(half, p * BAR_W)));
  c[c.length - 1] = BAR_W - half;
  for (let i = c.length - 2; i >= 0; i--) c[i] = Math.min(c[i]!, c[i + 1]! - LABEL_GAP);
  c[0] = Math.max(half, c[0]!);
  for (let i = 1; i < c.length; i++) c[i] = Math.max(c[i]!, c[i - 1]! + LABEL_GAP);
  return c;
}

/** Jedes Spiel hat seine eigene Ergebnis-Darstellung (ohne Rang); die frühere gemeinsame Darstellung entfällt. */
const RESULT_VIEW = {
  tauchgang: TauchgangResult,
  farbenlager: FarbenlagerResult,
  geschenkturm: GeschenkturmResult,
  bescherung: BescherungResult,
} as const;

function Result() {
  const { slug } = Route.useLoaderData() as { slug: GameSlug };
  const game = getGame(slug)!;
  const tiers = TIERS[slug];
  const MAX = tiers[tiers.length - 1]!.at;
  const labelX = layoutLabels(tiers.map((t) => t.at / MAX));
  const [data, setData] = useState<{
    score: number;
    best: number;
    demo: boolean;
  } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secured, setSecured] = useState<number[]>([]);

  useEffect(() => {
    const last = getLast(slug);
    const bests = getBests();
    if (last === null) {
      // Demo: Punktzahl zwischen 10-%- und 20-%-Stufe dieses Spiels
      const demo = Math.round((tiers[1]!.at + (tiers[2]!.at - tiers[1]!.at) * 0.5) / 10) * 10;
      const demoBest = Math.round((demo * 1.1) / 10) * 10;
      setData({ score: demo, best: demoBest, demo: true });
    } else {
      setData({ score: last, best: bests[slug] ?? last, demo: false });
      setSecured(
        getVouchers()
          .filter((v) => v.slug === slug)
          .map((v) => v.pct),
      );
    }
  }, [slug, tiers]);

  const score = data?.score ?? 0;
  const best = data?.best ?? 0;
  const reached = reachedTiers(slug, score);
  const topPct = reached.at(-1);
  const code = topPct ? voucherCode(slug, topPct) : "";

  const topAt = tiers.find((t) => t.pct === topPct)?.at ?? 0;
  useEffect(() => {
    if (!topPct) return;
    // Klang genau dann, wenn der höchste erreichte Meilenstein aufleuchtet.
    const at = !prefersReducedMotion() ? tierTime(topAt, score, MAX) + 120 : 500;
    const t = setTimeout(() => sfx("tierReached"), at);
    return () => clearTimeout(t);
  }, [topPct, topAt, score, MAX]);

  useEffect(() => {
    if (topPct)
      setRevealed(getVouchers().some((v) => v.slug === slug && v.pct === topPct && v.revealed));
  }, [slug, topPct]);

  const redeem = () => {
    if (!topPct) return;
    unlockAudio();
    sfx("redeem");
    if (!data?.demo) revealVoucher(slug, topPct);
    setRevealed(true);
  };
  const copy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
  };

  const View = RESULT_VIEW[slug];
  return (
    <PhoneFrame scroll>
      <View
        game={game}
        tiers={tiers}
        ready={!!data}
        score={score}
        best={best}
        demo={!!data?.demo}
        secured={secured}
        topPct={topPct}
        code={code}
        revealed={revealed}
        copied={copied}
        onRedeem={redeem}
        onCopy={copy}
        shopUrl={SHOP_URL}
        labelX={labelX}
      />
    </PhoneFrame>
  );
}
