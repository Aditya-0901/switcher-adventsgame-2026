/**
 * Seitenhintergrund der Startseite: ruhiger Verlauf in Switcher-Grün (Salbei, Waldgrün, ein Hauch Smaragd, warmes
 * Licht von oben) mit wenigen, langsamen Weihnachtsdetails – Schnee in drei Tiefen, einzelne leuchtende Teilchen,
 * funkelnde Sterne und sehr seltene Glitzer. Rein dekorativ (aria-hidden), hinter allen Inhalten, fest im Viewport
 * (kein Einfluss aufs Layout, kein Springen beim Scrollen).
 *
 * Leistung: ~20 Elemente, nur transform/opacity werden animiert (Grafikkarte). Der Schnee ist pro Tiefe EIN Element
 * mit gekacheltem Punktmuster, das nahtlos um eine Kachelhöhe nach unten wandert – statt vieler einzelner Flocken.
 * Positionen sind feste Werte (Server- und Browser-HTML identisch). memo: die Startseite rendert bei jeder
 * Statusänderung neu, dieser Teil nie. Bei offenem Spiel-Dialog pausiert alles (home.css), bei prefers-reduced-motion
 * steht alles still bzw. ist ausgeblendet.
 */
import { memo, type CSSProperties } from "react";

/** [x %, y %, Dauer s, Verzögerung s] – Sterne nur im oberen Bereich */
const STARS: [number, number, number, number][] = [
  [4, 7, 4.2, 0],
  [13, 18, 5.6, 1.3],
  [22, 5, 3.8, 2.4],
  [35, 12, 6.1, 0.7],
  [61, 6, 4.9, 3.1],
  [72, 15, 5.3, 1.8],
  [83, 8, 4.4, 0.4],
  [94, 19, 6.4, 2.7],
  [48, 22, 5.8, 4.2],
  [8, 30, 6.8, 3.6],
];

/** [x %, y %, Grösse px, Dauer s, Verzögerung s] – leuchtende Teilchen steigen langsam auf */
const GLOWS: [number, number, number, number, number][] = [
  [9, 72, 4, 19, -3],
  [27, 88, 3, 23, -11],
  [46, 64, 5, 26, -7],
  [68, 82, 3, 21, -15],
  [84, 58, 4, 24, -2],
  [93, 90, 3, 28, -19],
];

/** [x %, y %, Verzögerung s] – Glitzer erscheinen nur kurz, im langen Abstand */
const SPARKLES: [number, number, number][] = [
  [16, 26, 3],
  [79, 34, 11],
  [57, 70, 19],
];

export const PageBackdrop = memo(function PageBackdrop() {
  return (
    <div className="home-sky" aria-hidden="true" data-testid="page-backdrop">
      <div className="home-sky-glow" />
      <div className="home-sky-snow home-sky-snow-far" />
      <div className="home-sky-snow home-sky-snow-mid" />
      <div className="home-sky-snow home-sky-snow-near" />
      {STARS.map(([x, y, d, delay]) => (
        <span
          key={`s${x}-${y}`}
          className="home-sky-star"
          style={
            { left: `${x}%`, top: `${y}%`, "--d": `${d}s`, "--delay": `${delay}s` } as CSSProperties
          }
        />
      ))}
      {GLOWS.map(([x, y, s, d, delay]) => (
        <span
          key={`g${x}-${y}`}
          className="home-sky-glint"
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              "--s": `${s}px`,
              "--d": `${d}s`,
              "--delay": `${delay}s`,
            } as CSSProperties
          }
        />
      ))}
      {SPARKLES.map(([x, y, delay]) => (
        <span
          key={`p${x}-${y}`}
          className="home-sky-sparkle"
          style={{ left: `${x}%`, top: `${y}%`, "--delay": `${delay}s` } as CSSProperties}
        />
      ))}
    </div>
  );
});
