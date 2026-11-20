/**
 * Geschenkturm – Zeichnen (Canvas) und Vermessen der Walkontur. Trifft keine Spielentscheidungen:
 * liest nur `State`/`World` aus geschenkturm.core.ts und zeichnet Wal und Turm mit genau `towerFrame`,
 * damit Bild und Kollision/Wertung nie auseinanderlaufen.
 *
 * Erscheinungsbild «Hafen-Geschenkwerkstatt» (freigegeben 16.11.2026): Kulisse in geschenkturm.decor.ts, Geschenke in
 * geschenkturm.gifts.ts. Effekte (Landepuff, Perfekt-Stern, Spritzkronen, Wal-Reaktion, Feier) werden nur aus
 * Zustandsänderungen abgeleitet – sie verändern das Spiel nie. Reduzierte Bewegung: keine Feuerwerke/Konfetti,
 * kürzere und ruhigere Effekte.
 */
import { ASSETS, decoRandom, drawAsset } from "@/game/assets";
import { tailSupport } from "@/game/stacking";
import {
  PIVOT,
  START_W,
  VB,
  VC,
  W,
  WATER_Y,
  WHALE,
  bodyCentre,
  hOf,
  hanging,
  hangingRot,
  slotH,
  targetWorldX,
  towerFrame,
  towerToWorld,
  towerTop,
  type Frame,
  type State,
  type World,
} from "@/game/geschenkturm.core";
import { Decor } from "@/game/geschenkturm.decor";
import { drawGift, giftDesign, star } from "@/game/geschenkturm.gifts";

export { drawPaket } from "@/game/geschenkturm.gifts";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

type FinSupport = NonNullable<ReturnType<typeof measureFin>>;
/** Vermessene Walkontur je Bildquelle: abgeleitet aus einem festen Bild, kein Rundenzustand – spart das erneute Vermessen. */
const finCache = new Map<string, FinSupport>();
/** Walkontur liefern: sofort aus dem Speicher, sonst nach dem Laden des Bildes (einmal je Quelle). */
export function withFinSupport(src: string, ready: (support: FinSupport) => void) {
  const cached = finCache.get(src);
  if (cached) {
    ready(cached);
    return () => {};
  }
  let alive = true;
  const img = new Image();
  img.onload = () => {
    const support = measureFin(img);
    if (!support) return;
    finCache.set(src, support);
    if (alive) ready(support);
  };
  img.src = src;
  return () => {
    alive = false;
  };
}

/** Schwanzflosse alphagenau vermessen (logische 300×183-Koordinaten); null, wenn das Bild nicht lesbar ist. */
export function measureFin(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d");
  if (!g) return null;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height).data;
  return tailSupport(
    Array.from({ length: c.width * c.height }, (_, i) => data[i * 4 + 3] ?? 0),
    c.width,
    c.height,
  );
}

/** Wal-Rahmen (Schaukeln, Wellen, Reaktion) anwenden – exakt `towerFrame` aus dem Spielkern. */
function applyWhale(ctx: Ctx, f: Frame) {
  ctx.translate(f.ox, f.oy);
  ctx.rotate(f.a);
  ctx.translate(-PIVOT.x, -PIVOT.y);
}

type Fx =
  | { kind: "puff"; x: number; y: number; t: number }
  | { kind: "burst"; x: number; y: number; t: number }
  | { kind: "alarm"; t: number }
  | { kind: "party"; t: number };
const FX_LIFE = { puff: 0.5, burst: 0.8, alarm: 1.3, party: 2.6 } as const;

/** Szene einer Runde: Deko-Animation und abgeleitete Effekte. */
export class GeschenkturmScene {
  readonly decor: Decor;
  fx: Fx[] = [];
  private prev = { n: 0, sparkles: 0, mode: "swing" as State["mode"] };

  constructor(reduce = false) {
    this.decor = new Decor(reduce);
  }
  get reduce() {
    return this.decor.reduce;
  }
  set reduce(v: boolean) {
    this.decor.reduce = v;
  }

  /** Deko fortschreiben und Effekte aus Zustandsänderungen ableiten (nach dem Spielschritt aufrufen). */
  update(dt: number, s: State, w: World) {
    this.decor.update(dt);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < FX_LIFE[f.kind] * (this.reduce ? 0.6 : 1));
    const n = s.tower.length;
    if (n > this.prev.n && s.mode !== "topple") {
      const fr = towerFrame(s, w);
      const b = s.tower[n - 1]!;
      const p = towerToWorld(fr, b.cx, s.baseY - (n - 1) * slotH(START_W));
      this.fx.push({ kind: "puff", x: p.x, y: p.y, t: 0 });
      if (s.sparkles.length > this.prev.sparkles) {
        const top = towerToWorld(fr, b.cx, towerTop(s, w) - 18);
        this.fx.push({ kind: "burst", x: top.x, y: top.y, t: 0 });
      }
    }
    if (s.mode !== this.prev.mode) {
      if (s.mode === "topple") this.fx.push({ kind: "alarm", t: 0 });
      if (s.mode === "leave") this.fx.push({ kind: "party", t: 0 });
    }
    this.prev = { n, sparkles: s.sparkles.length, mode: s.mode };
  }

  render(ctx: Ctx, s: State, w: World, H: number, dpr = 1) {
    const d = this.decor;
    const f = towerFrame(s, w);
    const shiftY = s.cam + w.shift;
    const worldBottom = H - shiftY + 10;
    d.drawSky(ctx, H, dpr);
    d.drawBirds(ctx);

    ctx.save();
    ctx.translate(0, shiftY);
    d.drawLand(ctx, dpr);
    d.drawSeaBack(ctx, worldBottom, s.t);
    d.drawFish(ctx);

    ctx.save();
    applyWhale(ctx, f);
    drawAsset(ctx, ASSETS.common.wal, WHALE.x, WHALE.y, WHALE.w, WHALE.h, "whale");
    ctx.restore();
    if (s.mode === "leave" && !this.reduce) this.fountain(ctx, f, s.anim);

    // Trümmer vor dem Wal, aber hinter dem Turm: Bögen über den Schwanz laufen hinter dem Turm durch, nie durch den Wal.
    for (const p of s.pieces) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      drawGift(ctx, giftDesign(p.n, s.delivery), -p.w / 2, -VC * hOf(p.w), p.w, false);
      ctx.restore();
    }
    this.drawTower(ctx, s, f);
    if (s.mode === "drop") {
      // Fallend: Drehung um die Körpermitte (beim Loslassen exakt die Lage am Seil).
      ctx.save();
      ctx.translate(s.drop.x, s.drop.y);
      ctx.rotate(s.drop.rot);
      drawGift(
        ctx,
        giftDesign(s.tower.length, s.delivery),
        -s.cur.w / 2,
        -VC * hOf(s.cur.w),
        s.cur.w,
      );
      ctx.restore();
    }
    for (const sp of s.sparkles) {
      ctx.globalAlpha = Math.min(1, sp.t * 2);
      star(ctx, sp.x, sp.y, 4.5, sp.t > 0.8 ? "#ffffff" : "#f2c14e");
      ctx.globalAlpha = 1;
    }
    for (const fx of this.fx) this.drawFx(ctx, fx);

    d.drawSeaFront(ctx, worldBottom, s.t);
    for (const sp of s.splashes) this.crown(ctx, sp.x, 1 - sp.t / 0.6);
    ctx.restore();

    if (s.mode === "leave" && !this.reduce) this.party(ctx, s.anim);

    // Kran, Seil, hängendes Geschenk und Landehilfe (Bühnen-Koordinaten)
    d.drawCrane(ctx, w.anchor.x, w.anchor.y);
    if (s.mode === "swing" && !s.over) {
      const h = hanging(s, w);
      const rot = hangingRot(h.a);
      if (s.started) this.guide(ctx, s, w, h, rot, shiftY);
      d.drawRope(ctx, w.anchor.x, w.anchor.y - 4, h.x, h.y);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(rot);
      ctx.strokeStyle = "#8d8d8d";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 3, 4, -Math.PI / 2, Math.PI * 0.9);
      ctx.stroke();
      drawGift(ctx, giftDesign(s.tower.length, s.delivery), -s.cur.w / 2, 0, s.cur.w);
      ctx.restore();
    }
    d.drawSnow(ctx, H);
  }

  private drawTower(ctx: Ctx, s: State, f: Frame) {
    if (!s.tower.length) return;
    ctx.save();
    applyWhale(ctx, f);
    ctx.translate(f.lx, f.ly);
    ctx.rotate(f.lean);
    ctx.translate(-f.lx, -f.ly);
    let y = s.baseY;
    s.tower.forEach((b, i) => {
      if (i === 0) {
        ctx.fillStyle = "rgba(0,0,0,0.16)";
        ctx.beginPath();
        ctx.ellipse(b.cx + 4, y + 1, 40, 4, 0, 0, TAU);
        ctx.fill();
      }
      drawGift(
        ctx,
        giftDesign(i, s.delivery),
        b.cx - START_W / 2,
        y - VB * hOf(START_W),
        START_W,
        i === s.tower.length - 1,
      );
      y -= slotH(START_W);
    });
    ctx.restore();
  }

  /** Landehilfe: dezenter goldener Schein auf der Auflage unter der Mitte des hängenden Geschenks (wo es gerade hinzeigt). */
  private guide(
    ctx: Ctx,
    s: State,
    w: World,
    h: { x: number; y: number },
    rot: number,
    shiftY: number,
  ) {
    const c = bodyCentre(h.x, h.y, rot, s.cur.w);
    const fr = towerFrame(s, w);
    const support = s.tower.at(-1)?.cx ?? (w.back.l + w.back.r) / 2;
    const top = towerToWorld(fr, support, towerTop(s, w, support));
    const dx = c.x - targetWorldX(s, w);
    if (Math.abs(dx) > 70) return;
    const x = top.x + dx,
      y = top.y + shiftY - 10;
    const a =
      (this.reduce ? 0.24 : 0.22 + 0.06 * Math.sin(this.decor.t * 2.2)) * (1 - Math.abs(dx) / 90);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.24);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    g.addColorStop(0, `rgba(255,236,170,${a})`);
    g.addColorStop(1, "rgba(255,236,170,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = `rgba(255,226,140,${a + 0.12})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 3.2, 0, 0, TAU);
    ctx.stroke();
  }

  private drawFx(ctx: Ctx, fx: Fx) {
    const life = FX_LIFE[fx.kind] * (this.reduce ? 0.6 : 1);
    const k = Math.min(1, fx.t / life);
    if (fx.kind === "puff") {
      ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - k)})`;
      for (const sgn of [-1, 1])
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(
            fx.x + sgn * (34 + k * 22 + i * 6),
            fx.y - 2 - i * 3 - k * 6,
            4 + i * 1.5,
            0,
            TAU,
          );
          ctx.fill();
        }
    } else if (fx.kind === "burst") {
      const r = 16 + k * (this.reduce ? 24 : 52);
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = "#f2c14e";
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.strokeStyle = i % 2 ? "#fff3c4" : "#f2c14e";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
        ctx.lineTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05);
        ctx.stroke();
      }
      ctx.restore();
    } else if (fx.kind === "alarm") {
      // Wal-Reaktion: «!» über dem Kopf
      const x = PIVOT.x + 64,
        y = WHALE.y - 40 - Math.sin(Math.min(1, k * 4) * Math.PI) * 6;
      ctx.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1;
      ctx.fillStyle = "#fff6e3";
      ctx.strokeStyle = "#f2c14e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 13, y - 13, 26, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#a8323e";
      ctx.font = "900 20px 'Nunito Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", x, y + 1);
      ctx.globalAlpha = 1;
    }
  }

  /** Spritzkrone mit Tropfen und Wellenringen (Welt-Koordinaten), k = 0…1 Alter. */
  private crown(ctx: Ctx, x: number, k: number) {
    ctx.save();
    ctx.translate(x, WATER_Y);
    ctx.strokeStyle = `rgba(230,245,255,${0.9 - k * 0.8})`;
    ctx.lineWidth = 2;
    for (const r of [14, 26]) {
      ctx.beginPath();
      ctx.ellipse(0, 4, r + k * 30, (r + k * 30) * 0.22, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(235,248,255,${0.95 - k * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    for (let i = 0; i <= 8; i++)
      ctx.lineTo(-26 + i * 6.5, -(i % 2 ? 14 : 36) * (1 - k * 0.7) * (1 - Math.abs(i - 4) / 6));
    ctx.lineTo(26, 0);
    ctx.closePath();
    ctx.fill();
    if (!this.reduce)
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI * (0.15 + 0.7 * (i / 8)),
          dd = 20 + k * 40;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dd, Math.sin(a) * dd * 1.3 + k * 30, 2.6, 0, TAU);
        ctx.fill();
      }
    ctx.restore();
  }

  /** Blasloch-Fontäne beim Abfahren (Welt-Koordinaten). */
  private fountain(ctx: Ctx, f: Frame, anim: number) {
    const k = Math.min(1, anim / 1.2);
    if (k >= 1) return;
    const x = f.ox + 64,
      y = WHALE.y + 4 + (f.oy - PIVOT.y);
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI / 2 + (i - 13) * 0.05,
        v = 140 + (i % 5) * 18,
        tt = k * 0.9;
      ctx.fillStyle = `rgba(200,235,255,${0.9 - k * 0.5})`;
      ctx.beginPath();
      ctx.arc(
        x + Math.cos(a) * v * tt,
        y + Math.sin(a) * v * tt + 260 * tt * tt,
        3.2 - (i % 3) * 0.6,
        0,
        TAU,
      );
      ctx.fill();
    }
  }

  /** Feier bei «Lieferung komplett»: Feuerwerk und Konfetti (Bühnen-Koordinaten). */
  private party(ctx: Ctx, anim: number) {
    const k = Math.min(1, anim / 2.2);
    if (k >= 1) return;
    for (const [x, y, d, col] of [
      [90, 260, 0, "#f2c14e"],
      [290, 220, 0.25, "#ff7ab8"],
      [200, 300, 0.45, "#7fe3ff"],
    ] as const) {
      const kk = (k - d) / 0.55;
      if (kk <= 0 || kk >= 1) continue;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU,
          dd = 10 + kk * 46;
        ctx.globalAlpha = 1 - kk * 0.8;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd + kk * kk * 12, 2.2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    const r = decoRandom(0x7c0); // gleiche Konfetti-Bahnen je Feier, unabhängig vom Spielzufall
    const cols = ["#f2c14e", "#a8323e", "#1f6a73", "#f4e21f", "#ffffff", "#5ad1ff"];
    for (let i = 0; i < 70; i++) {
      const x0 = r(0, W),
        y0 = r(-120, 160),
        sp = r(220, 420);
      ctx.save();
      ctx.translate(x0 + Math.sin(k * 4 + i) * 14, y0 + sp * k * 2);
      ctx.rotate(k * 8 + i);
      ctx.fillStyle = cols[i % cols.length]!;
      ctx.fillRect(-3, -1.5, 6, 3);
      ctx.restore();
    }
  }
}
