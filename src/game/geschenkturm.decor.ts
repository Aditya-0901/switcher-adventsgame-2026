/**
 * Geschenkturm – Kulisse «Hafen-Geschenkwerkstatt» (freigegeben 16.11.2026): Himmel, Nordlicht, Berge, Werkstatt am Steg,
 * Meer mit Spiegelungen, Kran mit Lichterkette, Schnee, Vögel und gelegentlich springende Fische.
 * Reine Deko: eigener Zufall (decoRandom), liest keinen Spielstand ausser Zeit/Kamera. Statische Teile werden einmal je
 * Bildgrösse vorgezeichnet. Bei reduzierter Bewegung stehen Schnee, Nordlicht und Lichter still; Vögel/Fische entfallen.
 */
import { decoRandom } from "@/game/assets";
import { W, WATER_Y } from "@/game/geschenkturm.core";
import { star } from "@/game/geschenkturm.gifts";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const BULB = ["#ff5a5a", "#ffd34d", "#5ad1ff", "#7dff8a"];

function offscreen(w: number, h: number, dpr: number) {
  // ohne 2D-Canvas (z. B. Testumgebung) wird direkt gezeichnet statt vorgezeichnet
  if (typeof document === "undefined" || typeof CanvasRenderingContext2D === "undefined")
    return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const g = c.getContext("2d");
  if (!g || typeof g.setTransform !== "function") return null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { c, g };
}

// ---------- statische Ebenen ----------
function drawSky(g: Ctx, H: number) {
  const sky = g.createLinearGradient(0, 0, 0, H * 0.75);
  sky.addColorStop(0, "#1b2450");
  sky.addColorStop(0.45, "#3b3f7a");
  sky.addColorStop(0.75, "#a46a93");
  sky.addColorStop(1, "#f4b98a");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const r = decoRandom(7);
  g.fillStyle = "#fff";
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = r(0.3, 0.9);
    g.beginPath();
    g.arc(r(0, W), r(0, H * 0.42), r(0.3, 1.6), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  const mg = g.createRadialGradient(326, 250, 4, 326, 250, 60);
  mg.addColorStop(0, "rgba(255,248,220,0.55)");
  mg.addColorStop(1, "rgba(255,248,220,0)");
  g.fillStyle = mg;
  g.fillRect(260, 186, 130, 130);
  g.fillStyle = "#fff6dc";
  g.beginPath();
  g.arc(326, 250, 16, 0, TAU);
  g.fill();
  g.fillStyle = "rgba(200,190,170,0.35)";
  g.beginPath();
  g.arc(331, 246, 4, 0, TAU);
  g.arc(321, 256, 3, 0, TAU);
  g.fill();
}

/** Welt-y-Bereich der vorgezeichneten Landschaft (Berge, Werkstatt, Steg). */
const LAND_TOP = 480,
  LAND_H = 300;
function drawLand(g: Ctx) {
  g.translate(0, -LAND_TOP);
  const layer = (pts: [number, number][], fill: string, snow: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, 760);
    for (const [x, y] of pts) g.lineTo(x, y);
    g.lineTo(W, 760);
    g.closePath();
    g.fill();
    g.fillStyle = snow;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i]!,
        [px, py] = pts[i - 1]!,
        [nx, ny] = pts[i + 1]!;
      if (y > py || y > ny) continue;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (px - x) * 0.28, y + (py - y) * 0.28);
      g.lineTo(x - 4, y + 18);
      g.lineTo(x + 6, y + 12);
      g.lineTo(x + (nx - x) * 0.28, y + (ny - y) * 0.28);
      g.closePath();
      g.fill();
    }
  };
  layer(
    [
      [0, 640],
      [60, 585],
      [120, 620],
      [190, 560],
      [260, 610],
      [330, 575],
      [390, 615],
    ],
    "#6b6fa3",
    "rgba(240,244,255,0.9)",
  );
  layer(
    [
      [0, 690],
      [70, 650],
      [140, 680],
      [230, 640],
      [300, 676],
      [390, 650],
    ],
    "#4c5a8c",
    "rgba(230,238,255,0.85)",
  );
  // Steg
  g.fillStyle = "#5a3b25";
  g.fillRect(-10, 700, 165, 14);
  g.fillStyle = "#3f2818";
  for (let x = 0; x < 155; x += 26) g.fillRect(x, 714, 9, 60);
  g.fillStyle = "#7a5233";
  g.fillRect(-10, 698, 165, 4);
  // Werkstatt (Holz, verschneites Dach)
  const hx = 24,
    hy = 560,
    hw = 112,
    hh = 140;
  g.fillStyle = "#8b4a2b";
  g.fillRect(hx, hy, hw, hh);
  g.strokeStyle = "rgba(60,25,10,0.35)";
  g.lineWidth = 1;
  for (let y = hy + 10; y < hy + hh; y += 10) {
    g.beginPath();
    g.moveTo(hx, y);
    g.lineTo(hx + hw, y);
    g.stroke();
  }
  g.fillStyle = "#3d2a2a";
  g.beginPath();
  g.moveTo(hx - 12, hy + 4);
  g.lineTo(hx + hw / 2, hy - 64);
  g.lineTo(hx + hw + 12, hy + 4);
  g.closePath();
  g.fill();
  g.fillStyle = "#f4f7ff";
  g.beginPath();
  g.moveTo(hx - 14, hy + 2);
  g.lineTo(hx + hw / 2, hy - 68);
  g.lineTo(hx + hw + 14, hy + 2);
  for (let x = hx + hw + 14, i = 0; x > hx - 14; x -= 12, i++)
    g.quadraticCurveTo(x - 6, hy + 10 + (i % 2) * 4, x - 12, hy + 2);
  g.closePath();
  g.fill();
  const win = (x: number, y: number, w: number, h: number) => {
    const glow = g.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w * 1.4);
    glow.addColorStop(0, "rgba(255,200,110,0.55)");
    glow.addColorStop(1, "rgba(255,200,110,0)");
    g.fillStyle = glow;
    g.fillRect(x - w, y - h, w * 3, h * 3);
    g.fillStyle = "#ffd27a";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#ffb347";
    g.fillRect(x, y + h * 0.55, w, h * 0.45);
    g.strokeStyle = "#4a2614";
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.beginPath();
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w / 2, y + h);
    g.moveTo(x, y + h / 2);
    g.lineTo(x + w, y + h / 2);
    g.stroke();
    g.fillStyle = "#f4f7ff";
    g.fillRect(x - 3, y - 4, w + 6, 4);
  };
  win(36, 600, 26, 28);
  win(98, 600, 26, 28);
  g.fillStyle = "#ffd27a";
  g.beginPath();
  g.arc(hx + hw / 2, hy - 20, 11, 0, TAU);
  g.fill();
  g.strokeStyle = "#4a2614";
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = "#5b2b1a";
  g.fillRect(66, 640, 28, 60);
  g.strokeStyle = "#2f6b3a";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(80, 656, 8, 0, TAU);
  g.stroke();
  g.fillStyle = "#c8233a";
  g.beginPath();
  g.arc(80, 664, 3, 0, TAU);
  g.fill();
  g.fillStyle = "#e9c48a";
  g.fillRect(44, 568, 72, 20);
  g.strokeStyle = "#5a3b25";
  g.lineWidth = 2;
  g.strokeRect(44, 568, 72, 20);
  g.fillStyle = "#5a2d14";
  g.font = "900 11px 'Nunito Sans', sans-serif";
  g.textAlign = "center";
  g.fillText("WERKSTATT", 80, 582);
  // Tännchen links auf dem Steg
  const tx = 12,
    ty = 700;
  g.fillStyle = "#4a2c16";
  g.fillRect(tx - 3, ty - 10, 6, 10);
  for (const [w, h, yy] of [
    [34, 24, 10],
    [28, 22, 26],
    [20, 20, 40],
  ] as const) {
    g.fillStyle = "#24603a";
    g.beginPath();
    g.moveTo(tx - w / 2, ty - yy);
    g.lineTo(tx, ty - yy - h);
    g.lineTo(tx + w / 2, ty - yy);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillRect(tx - w / 2 + 2, ty - yy - 2, w - 4, 2);
  }
  for (const [dx, dy, c] of [
    [-8, -18, "#c8233a"],
    [7, -30, "#f2c14e"],
    [-4, -44, "#5ad1ff"],
  ] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(tx + dx, ty + dy, 2.2, 0, TAU);
    g.fill();
  }
}

// ---------- bewegte Deko ----------
type Bird = { x: number; y: number; v: number; ph: number; s: number };
type Fish = { x: number; t: number; dir: number; h: number };
type Flake = { x: number; y: number; r: number; v: number; ph: number };

export class Decor {
  /** Animationszeit (steht bei reduzierter Bewegung still). */
  t = 0;
  reduce: boolean;
  birds: Bird[] = [];
  fish: Fish[] = [];
  flakes: Flake[];
  private rnd = decoRandom(0x6e7);
  private nextBird = 2;
  private nextFish = 5;
  private sky: { c: HTMLCanvasElement; key: string } | null = null;
  private land: { c: HTMLCanvasElement; key: string } | null = null;

  constructor(reduce = false) {
    this.reduce = reduce;
    const r = decoRandom(0x5a0);
    this.flakes = Array.from({ length: 64 }, () => ({
      x: r(0, W),
      y: r(0, 932),
      r: r(0.6, 2.2),
      v: r(16, 40),
      ph: r(0, 6),
    }));
  }

  update(dt: number) {
    if (this.reduce) {
      this.birds = [];
      this.fish = [];
      return;
    }
    this.t += dt;
    const r = this.rnd;
    this.nextBird -= dt;
    if (this.nextBird <= 0 && this.birds.length < 3) {
      const n = r(0, 1) < 0.5 ? 1 : 2;
      for (let i = 0; i < n; i++)
        this.birds.push({
          x: -20 - i * 26,
          y: r(250, 420) + i * 10,
          v: r(26, 40),
          ph: r(0, 6),
          s: r(0.8, 1.15),
        });
      this.nextBird = r(7, 14);
    }
    for (const b of this.birds) {
      b.x += b.v * dt;
      b.y += Math.sin(this.t * 0.8 + b.ph) * 4 * dt;
    }
    this.birds = this.birds.filter((b) => b.x < W + 30);
    this.nextFish -= dt;
    if (this.nextFish <= 0) {
      this.fish.push({ x: r(18, 110), t: 0, dir: r(0, 1) < 0.5 ? -1 : 1, h: r(46, 70) });
      this.nextFish = r(8, 15);
    }
    for (const f of this.fish) f.t += dt;
    this.fish = this.fish.filter((f) => f.t < 1.4);
    for (const f of this.flakes) {
      f.y += f.v * dt;
      if (f.y > 940) f.y -= 960;
    }
  }

  /** Himmel (Bühnen-Koordinaten): vorgezeichnet + Nordlicht. */
  drawSky(ctx: Ctx, H: number, dpr: number) {
    const key = `${H}|${dpr}`;
    if (!this.sky || this.sky.key !== key) {
      const o = offscreen(W, H, dpr);
      if (o) drawSky(o.g, H);
      this.sky = o ? { c: o.c, key } : null;
    }
    if (this.sky) ctx.drawImage(this.sky.c, 0, 0, W, H);
    else drawSky(ctx, H);
    for (const [y0, col, a] of [
      [150, "120,240,200", 0.22],
      [190, "140,200,255", 0.16],
    ] as const) {
      const ag = ctx.createLinearGradient(0, y0 - 60, 0, y0 + 50);
      ag.addColorStop(0, `rgba(${col},0)`);
      ag.addColorStop(0.5, `rgba(${col},${a})`);
      ag.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.moveTo(-20, y0);
      for (let x = -20; x <= W + 20; x += 20)
        ctx.lineTo(x, y0 + Math.sin(x * 0.018 + this.t * 0.4 + y0) * 26 - 40);
      for (let x = W + 20; x >= -20; x -= 20)
        ctx.lineTo(x, y0 + Math.sin(x * 0.02 + this.t * 0.4 + y0) * 18 + 40);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Vögel (Bühnen-Koordinaten). */
  drawBirds(ctx: Ctx) {
    ctx.strokeStyle = "rgba(30,30,50,0.75)";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    for (const b of this.birds) {
      const f = Math.sin(this.t * 7 + b.ph) * 4 * b.s,
        s = 7 * b.s;
      ctx.beginPath();
      ctx.moveTo(b.x - s, b.y - f);
      ctx.quadraticCurveTo(b.x - s / 2, b.y - 3 - f / 2, b.x, b.y);
      ctx.quadraticCurveTo(b.x + s / 2, b.y - 3 - f / 2, b.x + s, b.y - f);
      ctx.stroke();
    }
  }

  /** Landschaft, Lichter, hinteres Meer mit Spiegelungen (Welt-Koordinaten). */
  drawLand(ctx: Ctx, dpr: number) {
    const key = `${dpr}`;
    if (!this.land || this.land.key !== key) {
      const o = offscreen(W, LAND_H, dpr);
      if (o) drawLand(o.g);
      this.land = o ? { c: o.c, key } : null;
    }
    if (this.land) ctx.drawImage(this.land.c, 0, LAND_TOP, W, LAND_H);
    else {
      ctx.save();
      ctx.translate(0, LAND_TOP);
      drawLand(ctx);
      ctx.restore();
    }
    this.bulbs(ctx, 14, 564, 80, 494, 6, 0);
    this.bulbs(ctx, 80, 494, 146, 564, 6, 3);
    const tw = this.reduce ? 1 : 0.5 + 0.5 * Math.sin(this.t * 2);
    const sg = ctx.createRadialGradient(12, 636, 0, 12, 636, 22);
    sg.addColorStop(0, `rgba(255,220,120,${0.55 * tw})`);
    sg.addColorStop(1, "rgba(255,220,120,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(-10, 614, 44, 44);
    star(ctx, 12, 636, 6, "#f2c14e");
  }

  private bulbs(
    ctx: Ctx,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    n: number,
    phase: number,
  ) {
    ctx.strokeStyle = "rgba(20,20,20,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        y = y0 + ((y1 - y0) * i) / n + 3;
      const on = this.reduce ? 0.85 : 0.6 + 0.4 * Math.sin(this.t * 3 + i + phase);
      const col = BULB[(i + phase) % BULB.length]!;
      const gl = ctx.createRadialGradient(x, y, 0, x, y, 9);
      gl.addColorStop(0, col + "cc");
      gl.addColorStop(1, col + "00");
      ctx.globalAlpha = on;
      ctx.fillStyle = gl;
      ctx.fillRect(x - 9, y - 9, 18, 18);
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, 2.4, 3.4, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** Hinteres Meer mit Lichtspiegelungen (Welt-Koordinaten; time = Spielzeit für die Wellen). */
  drawSeaBack(ctx: Ctx, bottom: number, time: number) {
    const g = ctx.createLinearGradient(0, 752, 0, 860);
    g.addColorStop(0, "#2f5f8a");
    g.addColorStop(1, "#173a5c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 752, W, Math.max(120, bottom - 752));
    for (const [x, c] of [
      [49, "255,200,110"],
      [111, "255,200,110"],
      [12, "255,215,120"],
      [80, "255,120,120"],
    ] as const) {
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = `rgba(${c},${0.28 - k * 0.04})`;
        ctx.fillRect(x - 6 + Math.sin(time * 2 + k) * 3, 758 + k * 7, 12 - k, 3);
      }
    }
  }

  /** Springende Fische (Welt-Koordinaten, zwischen hinterem und vorderem Meer). */
  drawFish(ctx: Ctx) {
    for (const f of this.fish) {
      const u = f.t / 1.1;
      if (u <= 1) {
        const x = f.x + f.dir * u * 46,
          y = WATER_Y + 6 - Math.sin(Math.PI * u) * f.h;
        const ang = Math.atan2(-Math.cos(Math.PI * u) * f.h * Math.PI, f.dir * 46) * f.dir;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(f.dir, 1);
        ctx.rotate(ang);
        const body = ctx.createLinearGradient(0, -6, 0, 6);
        body.addColorStop(0, "#9fc4dc");
        body.addColorStop(1, "#e8f3fb");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(0, 0, 11, 5, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(-17, -5);
        ctx.lineTo(-17, 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#1d1d1b";
        ctx.beginPath();
        ctx.arc(6, -1.5, 1.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      for (const at of [0, 1.1]) {
        const k = (f.t - at) / 0.35;
        if (k < 0 || k > 1) continue;
        ctx.strokeStyle = `rgba(230,245,255,${0.8 * (1 - k)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(f.x + (at ? f.dir * 46 : 0), WATER_Y + 4, 6 + k * 14, 1.8 + k * 3, 0, 0, TAU);
        ctx.stroke();
      }
    }
  }

  /** Vorderes Meer mit Schaumkrone (Welt-Koordinaten). */
  drawSeaFront(ctx: Ctx, bottom: number, time: number) {
    const y = WATER_Y;
    const wave = (x: number) => y + Math.sin(x * 0.045 - time * 1.8) * 4;
    ctx.fillStyle = "#1f4f7a";
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= W; x += 10) ctx.lineTo(x, wave(x));
    ctx.lineTo(W, bottom);
    ctx.lineTo(0, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(220,240,255,0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 10) ctx.lineTo(x, wave(x));
    ctx.stroke();
    ctx.strokeStyle = "rgba(220,240,255,0.25)";
    ctx.lineWidth = 2;
    for (let k = 1; k < 4; k++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12)
        ctx.lineTo(x, y + 18 * k + Math.sin(x * 0.05 + time * 1.2 + k) * 3);
      ctx.stroke();
    }
    ctx.fillStyle = "#e8f4ff";
    ctx.beginPath();
    ctx.ellipse(40 + Math.sin(time * 0.5) * 4, y + 6, 22, 5, 0, 0, TAU);
    ctx.fill();
  }

  /** Kranbalken mit Girlande, Laterne, Laufkatze und Rolle (Bühnen-Koordinaten). */
  drawCrane(ctx: Ctx, anchorX: number, anchorY: number) {
    const y = anchorY - 26;
    ctx.fillStyle = "#6b4426";
    ctx.fillRect(-10, y, 360, 16);
    ctx.fillStyle = "#8a5a33";
    ctx.fillRect(-10, y, 360, 5);
    ctx.strokeStyle = "rgba(40,20,8,0.4)";
    ctx.lineWidth = 1;
    for (let x = 20; x < 350; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x + 8, y + 14);
      ctx.stroke();
    }
    ctx.fillStyle = "#4e2f19";
    ctx.fillRect(344, y - 6, 14, 28);
    const lg = ctx.createRadialGradient(351, y + 34, 2, 351, y + 34, 26);
    lg.addColorStop(0, "rgba(255,210,120,0.8)");
    lg.addColorStop(1, "rgba(255,210,120,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(325, y + 8, 52, 52);
    ctx.fillStyle = "#ffd27a";
    ctx.fillRect(346, y + 26, 10, 14);
    ctx.strokeStyle = "#3b2414";
    ctx.lineWidth = 2;
    ctx.strokeRect(346, y + 26, 10, 14);
    const sag = (x: number) => y + 18 + Math.abs(Math.sin((x / 345) * Math.PI * 4)) * 9;
    ctx.strokeStyle = "#2b6a3e";
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let x = -10; x <= 345; x += 5) ctx.lineTo(x, sag(x));
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const x = -4 + i * 22,
        yy = sag(x) + 2;
      const col = ["#ff5a5a", "#ffd34d", "#5ad1ff", "#ffffff"][i % 4]!;
      const on = this.reduce ? 0.85 : 0.55 + 0.45 * Math.sin(this.t * 2.4 + i * 1.7);
      ctx.globalAlpha = on;
      const gl = ctx.createRadialGradient(x, yy, 0, x, yy, 8);
      gl.addColorStop(0, col);
      gl.addColorStop(1, col + "00");
      ctx.fillStyle = gl;
      ctx.fillRect(x - 8, yy - 8, 16, 16);
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, yy, 2, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#b8862f";
    ctx.beginPath();
    ctx.roundRect(anchorX - 16, y - 8, 32, 14, 4);
    ctx.fill();
    ctx.fillStyle = "#3b2a1a";
    for (const dx of [-9, 9]) {
      ctx.beginPath();
      ctx.arc(anchorX + dx, y - 1, 4, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#d9a441";
    ctx.beginPath();
    ctx.arc(anchorX, anchorY - 4, 7, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#6e4a14";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  /** Gedrehtes Seil mit Haken (Bühnen-Koordinaten). */
  drawRope(ctx: Ctx, x0: number, y0: number, x1: number, y1: number) {
    ctx.lineCap = "round";
    ctx.strokeStyle = "#7a5a32";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = "#c9a46a";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Schneefall (Bühnen-Koordinaten). */
  drawSnow(ctx: Ctx, H: number) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    const n = this.reduce ? 24 : this.flakes.length;
    for (let i = 0; i < n; i++) {
      const f = this.flakes[i]!;
      if (f.y > H + 6) continue;
      const x = (((f.x + Math.sin(this.t * 0.7 + f.ph) * 12) % W) + W) % W;
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
  }
}
