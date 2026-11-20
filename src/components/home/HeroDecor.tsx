/**
 * Weihnachtliche Dekoration im Hero der Startseite (rein dekorativ, aria-hidden): Mond, Sterne, sanfter Schneefall
 * und ein kleiner Schlitten, der selten über den Himmel zieht. Positionen sind fest berechnet (keine Zufallszahlen
 * beim Rendern) – Server- und Browser-Ausgabe sind identisch. Bei prefers-reduced-motion blendet home.css Schnee und
 * Schlitten aus.
 */
import type { CSSProperties } from "react";

/** kleiner deterministischer Zufallsgenerator nur für die Deko-Positionen */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rnd = lcg(20261129);
const FLAKES = Array.from({ length: 22 }, () => {
  const d = 9 + rnd() * 9;
  return {
    "--x": `${(rnd() * 100).toFixed(1)}%`,
    "--s": `${(2 + rnd() * 4).toFixed(1)}px`,
    "--o": (0.35 + rnd() * 0.5).toFixed(2),
    "--d": `${d.toFixed(1)}s`,
    "--delay": `${(-rnd() * d).toFixed(1)}s`,
    "--drift": `${Math.round(-30 + rnd() * 60)}px`,
  } as CSSProperties;
});
const STARS: [number, number][] = [
  [8, 12],
  [17, 30],
  [26, 9],
  [38, 22],
  [47, 6],
  [58, 17],
  [66, 34],
  [74, 8],
  [86, 26],
  [93, 14],
  [31, 40],
  [52, 44],
];

export function HeroDecor() {
  return (
    <div aria-hidden="true">
      {STARS.map(([x, y]) => (
        <span key={`${x}-${y}`} className="home-star" style={{ left: `${x}%`, top: `${y}%` }} />
      ))}
      <span className="home-moon" />
      <div className="home-snow">
        {FLAKES.map((style, i) => (
          <i key={i} style={style} />
        ))}
      </div>
      <Sleigh />
      <span className="home-hero-ground" />
    </div>
  );
}

/** Schlitten mit zwei Rentieren als schlichte Silhouette (zieht nach rechts). */
function Sleigh() {
  return (
    <svg className="home-sleigh" viewBox="0 0 150 46" fill="none">
      <g fill="var(--sw-white)">
        {/* Kufe und Streben */}
        <path
          d="M6 37 H44 C50 37 53 34 53 30"
          fill="none"
          stroke="var(--sw-white)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M15 31 V37 M38 31 V37"
          fill="none"
          stroke="var(--sw-white)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Schlittenkörper mit geschwungener Lehne */}
        <path d="M5 16 C5 10 11 9 13 13 L16 23 H42 C46 23 48 20 49 17 H53 C53 26 47 32 40 32 H15 C9 32 5 26 5 16 Z" />
        {/* Geschenksack und Fahrer mit Mütze */}
        <circle cx="19" cy="17" r="6" />
        <path d="M27 23 C27 15 30 12 33 12 C36 12 38 15 38 23 Z" />
        <circle cx="33" cy="9" r="3.4" />
        <path d="M30 7 C31 2 35 1 38 4 L35 7 Z" />
        <circle cx="38.6" cy="4.2" r="1.3" />
      </g>
      {/* Zügel */}
      <path d="M38 16 C60 18 78 20 96 21" stroke="var(--sw-white)" strokeWidth="1" opacity="0.8" />
      <Reindeer x={78} />
      <Reindeer x={112} />
    </svg>
  );
}

function Reindeer({ x }: { x: number }) {
  return (
    <g
      transform={`translate(${x} 14)`}
      fill="var(--sw-white)"
      stroke="var(--sw-white)"
      strokeLinecap="round"
    >
      <ellipse cx="10" cy="10" rx="10" ry="4.6" stroke="none" />
      {/* Hals und Kopf */}
      <path d="M17 8 L22 1.5 L27 2.5 L24 5 L20 10 Z" stroke="none" />
      {/* Geweih */}
      <path
        d="M22 1.5 L20 -4 M21 -1.5 L17.5 -3 M23.5 1 L25.5 -4 M24.7 -1.5 L28 -3"
        strokeWidth="1.1"
        fill="none"
      />
      {/* Beine im Sprung */}
      <path
        d="M16 13 L22 18 M14 13 L19 19 M5 13 L-1 18 M3 12 L-3 16"
        strokeWidth="1.6"
        fill="none"
      />
      {/* Schwanz */}
      <path d="M0 8 L-3 6" strokeWidth="1.6" fill="none" />
    </g>
  );
}
