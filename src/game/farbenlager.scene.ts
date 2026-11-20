/**
 * Farbenlager – Darstellung (nur Zeichnen): Winterlager mit Regalen, Lichterketten und Tannengirlanden, Förderband mit
 * Rollen und Lauflichtern, Sortierzone, Produkte mit vorberechneten Schatten, Kisten mit gut lesbaren Etiketten,
 * Warnlampen, Kistentausch, Sortier-/Fehler-/Durchlauf-Animationen, Partikel und die Lernpause der Falle.
 * Liest den Spielzustand nur. Statisches wird einmal pro Bühnengrösse vorgezeichnet; pro Frame nur drawImage und
 * wenige Pfade. Eigener Zufall (decoRandom), damit Deko den Spielablauf nie verschiebt.
 */
import {
  ASSETS,
  decoRandom,
  drawAsset,
  drawBands,
  farbenlagerBoxAsset,
  getImage,
  type Asset,
} from "./assets";
import { bandToScreen, type farbenlagerLayout } from "./viewport";
import { colorById, POSES, boxOpening, type Assign, type Pos } from "./farbenlager.config";
import { PW, ZONE_Y, type Item, type State } from "./farbenlager.core";
import { Particles, Shake, glowSprite, tinted } from "./tauchgang.fx";
import {
  BLEED,
  WAREHOUSE_ART,
  WarehouseDecor,
  artLoaded,
  bakeFar,
  bakeMid,
} from "./farbenlager.warehouse";

export type Layout = ReturnType<typeof farbenlagerLayout>;
export type Quality = 0 | 1 | 2;

type Canvas = HTMLCanvasElement;
const W = 390;
const TILE_X = 133;
const F = ASSETS.farbenlager;
const GOLD = "#ffd400";
const mkCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const mod = (v: number, m: number) => ((v % m) + m) % m;
const ease = (p: number) => 1 - (1 - p) ** 3;

/** Animation eines aufgelösten Teils (nur Darstellung). */
type Fly = {
  it: Item;
  kind: "sort" | "wrong" | "pass" | "missed";
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  pos: Pos | null;
};
type BoxFx = {
  bounce: number;
  shake: number;
  swap: number;
  swapFrom: { color: string; label: string } | null;
  reveal: number;
};

export type SceneFrame = {
  s: State;
  layout: Layout;
  anim: number;
  reduce: boolean;
  quality: Quality;
  started: boolean;
  /** Hervorgehobenes Teil (gegriffen oder per Taste gewählt) und Stärke 0…1. */
  highlight: { it: Item | null; k: number };
};

const shadowCache = new Map<string, Canvas>();
/** Weicher Produktschatten, einmal pro Bild und Grösse (statt shadowBlur pro Frame). */
function productShadow(a: Asset, w: number, h: number): Canvas | null {
  const key = `${a.src}|${Math.round(w)}|${Math.round(h)}`;
  const hit = shadowCache.get(key);
  if (hit) return hit;
  const img = getImage(a);
  if (!img || typeof document === "undefined") return null;
  const sil = tinted(img, a.src, Math.round(w), Math.round(h), "#1d2a24");
  if (!sil) return null;
  // Weichzeichnen ohne ctx.filter (fehlt in älteren Safari): klein zeichnen, dann geglättet vergrössern.
  const pad = 14,
    k = 0.16;
  const small = mkCanvas((w + pad * 2) * k, (h + pad * 2) * k);
  const sg = small.getContext("2d");
  const c = mkCanvas((w + pad * 2) * 2, (h + pad * 2) * 2);
  const g = c.getContext("2d");
  if (!sg || !g) return null;
  sg.globalAlpha = 0.5;
  sg.drawImage(sil, pad * k, pad * k, w * k, h * k);
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, c.width, c.height);
  shadowCache.set(key, c);
  return c;
}

export class FarbenlagerScene {
  private H = 844;
  private L!: Layout;
  /** Lagerhalle: hintere Ebene (weich), mittlere Ebene (Regale, Boden, Tannen), vorne der Bandrahmen. */
  private far: Canvas | null = null;
  private mid: Canvas | null = null;
  private front: Canvas | null = null;
  /** Ausschnitt der vorderen Ebene (nur der Bandrahmen, nicht der ganze Bildschirm). */
  private frontRect = { x: 0, y: 0, w: 0, h: 0 };
  /** Niedrigste Qualitätsstufe: hintere und mittlere Ebene als ein Bild (ein Blit statt zwei, Parallaxe steht). */
  private flat: Canvas | null = null;
  /** Etiketten der Kisten als fertige Bilder (Text wird nicht in jedem Frame neu gesetzt). */
  private tags = new Map<string, Canvas | null>();
  private readonly decor = new WarehouseDecor();
  /** Nachzeichnen, sobald Bilder fertig geladen sind (sonst stünden nur Platzhalter in den Ebenen). */
  private baked = { dpr: 1, art: -1, wait: 0 };
  private hood: Canvas | null = null;
  private edge: Canvas | null = null;
  private flies: Fly[] = [];
  private box: Record<Pos, BoxFx> = {
    left: { bounce: 0, shake: 0, swap: 0, swapFrom: null, reveal: 0 },
    right: { bounce: 0, shake: 0, swap: 0, swapFrom: null, reveal: 0 },
    down: { bounce: 0, shake: 0, swap: 0, swapFrom: null, reveal: 0 },
  };
  private motes: { x: number; y: number; z: number; ph: number }[];
  readonly parts = new Particles(160);
  readonly shake = new Shake();
  /** Rote Rand-Tönung bei einem Fehler (s). */
  flash = 0;
  /** Lernpause der Falle: lügende Kisten (für die Lupe). */
  trapPositions: Pos[] = [];
  /** Nach einem Fallen-Fehler: Erklärung am Etikett (wahre Farbe), s. */
  private trapExplain: { pos: Pos; t: number; color: string } | null = null;

  constructor(private ctx: CanvasRenderingContext2D) {
    const r = decoRandom(0xf1a6);
    this.motes = Array.from({ length: 24 }, () => ({
      x: r(0, W),
      y: r(40, 820),
      z: r(0.3, 1),
      ph: r(0, 6.28),
    }));
    for (const a of [
      ...WAREHOUSE_ART,
      F.bandRahmen,
      F.bandKachel,
      F.pfeilLinks,
      F.pfeilRechts,
      F.pfeilUnten,
      ...Object.values(ASSETS.produkteFarbenlager).flat(),
    ])
      getImage(a);
  }

  /** Bühne geändert: statische Ebenen neu zeichnen. */
  resize(H: number, L: Layout, dpr: number) {
    this.H = H;
    this.L = L;
    this.baked = { dpr, art: -1, wait: 0 };
    this.bake();
    this.edge = this.bakeEdge(H);
    this.decor.layout(H, L);
  }

  private bake() {
    const d = Math.min(this.baked.dpr, 1.5);
    this.baked.art = artLoaded();
    this.far = bakeFar(this.H, this.L, d);
    this.mid = bakeMid(this.H, this.L, d);
    this.front = this.bakeFront(this.H, this.L, d);
    this.flat = null;
    this.tags.clear();
    this.hood = this.bakeHood(this.L, d);
  }

  /** Vordere Ebene: Bandrahmen (Original-Grafik) mit Schatten und Seitenschienen; ohne Parallaxe. */
  private bakeFront(H: number, L: Layout, d: number): Canvas | null {
    if (typeof document === "undefined") return null;
    const B = L.band;
    // nur der Bereich um den Bandrahmen (inkl. Schatten) – spart pro Frame einen bildschirmgrossen Blit
    // Ausschnitt auf ganze Pixel der vorgezeichneten Ebene ausgerichtet: gleiches Raster wie eine bildschirmgrosse
    // Ebene, sonst werden die Kanten des Bandrahmens um einen halben Pixel verschoben neu abgetastet.
    const snapDown = (v: number) => Math.floor(v * d) / d;
    const snapUp = (v: number) => Math.ceil(v * d) / d;
    const x0 = snapDown(B.x - 30),
      y0 = snapDown(Math.max(0, B.y - 24));
    const fr = {
      x: x0,
      y: y0,
      w: snapUp(B.x + B.w + 30) - x0,
      h: snapUp(Math.min(H, B.y + B.h + 40)) - y0,
    };
    this.frontRect = fr;
    const c = mkCanvas(fr.w * d, fr.h * d);
    const g = c.getContext("2d");
    if (!g) return null;
    g.setTransform(d, 0, 0, d, -fr.x * d, -fr.y * d);
    // Bandrahmen: runde Enden unverzerrt, Mittelteil gestreckt (Original-Grafik)
    g.save();
    g.shadowColor = "rgba(30,24,16,0.35)";
    g.shadowBlur = 18;
    g.shadowOffsetY = 8;
    drawBands(g, F.bandRahmen, B.x, B.w, [
      [0, B.y],
      [24, B.y + 24],
      [476, B.y + B.h - 24],
      [500, B.y + B.h],
    ]);
    g.restore();
    // Seitenschienen mit dunklem Profil (die Lauflichter kommen pro Frame dazu)
    for (const x of [B.x + 4, B.x + B.w - 10]) {
      const rail = g.createLinearGradient(x, 0, x + 6, 0);
      rail.addColorStop(0, "#5c6a66");
      rail.addColorStop(0.5, "#9aa8a3");
      rail.addColorStop(1, "#4e5a57");
      g.fillStyle = rail;
      g.fillRect(x, B.y + 18, 6, B.h - 36);
    }
    return c;
  }

  /** Haube am Bandanfang: Produkte kommen aus dem Lager heraus statt halb abgeschnitten zu erscheinen. */
  private bakeHood(L: Layout, d: number): Canvas | null {
    if (typeof document === "undefined") return null;
    const w = L.band.w + 16,
      h = 40;
    const c = mkCanvas(w * d, h * d);
    const g = c.getContext("2d");
    if (!g) return null;
    g.setTransform(d, 0, 0, d, 0, 0);
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, "#3f5d4f");
    body.addColorStop(1, "#2c4338");
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(0, 0, w, h - 8, [12, 12, 4, 4]);
    g.fill();
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(6, h - 10, w - 12, 6);
    // Streifenvorhang
    g.fillStyle = "rgba(220,235,228,0.35)";
    for (let x = 10; x < w - 10; x += 9) g.fillRect(x, h - 8, 6, 8);
    g.fillStyle = GOLD;
    g.font = "800 10px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText("SWITCHER LAGER", w / 2, 18);
    return c;
  }

  private bakeEdge(H: number): Canvas | null {
    if (typeof document === "undefined") return null;
    const c = mkCanvas(W, H);
    const g = c.getContext("2d");
    if (!g) return null;
    const r = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.62);
    r.addColorStop(0, "rgba(226,52,72,0)");
    r.addColorStop(1, "rgba(226,52,72,0.6)");
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
    return c;
  }

  // ---------- Ereignisse aus dem Spielablauf (Animationen anstossen) ----------
  private itemScreen(it: Item) {
    const L = this.L;
    const cy = bandToScreen(L, it.y + it.h / 2);
    return { x: W / 2, y: cy };
  }
  sorted(it: Item, pos: Pos, ok: boolean, reduce: boolean) {
    const from = this.itemScreen(it);
    const o = boxOpening(pos, this.L.box);
    this.flies.push({
      it,
      kind: ok ? "sort" : "wrong",
      x0: from.x,
      y0: from.y,
      x1: o.x,
      y1: o.y,
      t: 0,
      dur: ok ? 0.35 : 0.6,
      pos,
    });
    if (ok) this.box[pos].bounce = reduce ? 0 : 0.35;
    else {
      this.box[pos].shake = reduce ? 0 : 0.4;
      this.flash = 0.35;
      if (!reduce) this.shake.hit(5);
    }
  }
  passed(it: Item, ok: boolean, reduce: boolean) {
    const from = this.itemScreen(it);
    const L = this.L;
    this.flies.push({
      it,
      kind: ok ? "pass" : "missed",
      x0: from.x,
      y0: from.y,
      x1: W / 2,
      y1: L.band.y + L.band.h + 40,
      t: 0,
      dur: 0.45,
      pos: null,
    });
    if (!ok) {
      this.flash = 0.35;
      if (!reduce) this.shake.hit(4);
    }
  }
  /** Gewinn-Funken an einer Kiste (bzw. am Bandende). */
  burst(pos: Pos | null, big: boolean) {
    const L = this.L;
    const at = pos ? boxOpening(pos, L.box) : { x: W / 2, y: L.band.y + L.band.h - 20 };
    this.parts.emit("spark", at.x, at.y, {
      n: big ? 22 : 12,
      speed: [70, big ? 240 : 170],
      size: [2.5, 4.5],
      life: [0.35, 0.7],
      color: "#fff3a0",
      drag: 3,
      dir: -Math.PI / 2,
      spread: 1.4,
    });
    this.parts.emit("glint", at.x, at.y - 8, {
      n: big ? 5 : 3,
      speed: [20, 70],
      size: [2.5, 4],
      life: [0.4, 0.65],
      color: GOLD,
      jitter: 18,
    });
    if (big)
      this.parts.emit("ring", at.x, at.y, {
        n: 1,
        speed: [0, 0],
        size: [56, 56],
        life: [0.5, 0.5],
        color: GOLD,
      });
  }
  /** Kisten tauschen (Farbwechsel ausgeführt): alte Kiste sinkt weg, neue fällt hinein. */
  swapped(affected: Pos[], from: Assign, labels: Assign, reduce: boolean) {
    for (const p of affected) {
      this.box[p].swap = reduce ? 0 : 0.45;
      this.box[p].swapFrom = { color: from[p], label: labels[p] };
    }
    // Erklärung eines Fallenfehlers gehört zur alten Zuordnung: bei jedem Wechsel sofort weg (auch Schriften ändern sich).
    this.trapExplain = null;
  }
  /** Fallenfehler erklären: wahre Farbe der Kiste zum Zeitpunkt des Fehlers (nicht später neu gelesen). */
  trapMistake(pos: Pos, trueColor: string) {
    this.trapExplain = { pos, t: 1.6, color: trueColor };
  }

  tick(dt: number) {
    // Bilder kommen nach: höchstens alle 0.3 s prüfen (nur in den ersten Sekunden), dann einmal neu vorzeichnen.
    if (this.L && this.baked.wait < 10) {
      this.baked.wait += dt;
      if (
        Math.floor((this.baked.wait - dt) / 0.3) !== Math.floor(this.baked.wait / 0.3) &&
        artLoaded() > this.baked.art
      )
        this.bake();
    }
    this.flash = Math.max(0, this.flash - dt);
    this.shake.update(dt);
    this.parts.update(dt);
    for (const f of this.flies) f.t += dt / f.dur;
    this.flies = this.flies.filter((f) => f.t < 1);
    for (const p of POSES) {
      const b = this.box[p];
      b.bounce = Math.max(0, b.bounce - dt);
      b.shake = Math.max(0, b.shake - dt);
      b.swap = Math.max(0, b.swap - dt);
      if (b.swap === 0) b.swapFrom = null;
    }
    if (this.trapExplain) {
      this.trapExplain.t -= dt;
      if (this.trapExplain.t <= 0) this.trapExplain = null;
    }
  }

  // ---------- Zeichnen ----------
  render(F2: SceneFrame) {
    const { ctx, H } = this;
    const L = F2.layout;
    const { s, reduce } = F2;
    ctx.save();
    const sh = reduce ? { x: 0, y: 0 } : this.shake.offset();
    ctx.translate(sh.x, 0);
    // Halle: sehr langsame Parallaxe zwischen hinterer und mittlerer Ebene (steht bei reduzierter Bewegung)
    const sway = reduce ? 0 : Math.sin(F2.anim * 0.11);
    const oxFar = sway * 2.4,
      oxMid = sway * 1;
    if (F2.quality >= 2 && this.far && this.mid) {
      // schwaches Gerät: beide Ebenen einmal zusammengesetzt (Schnee ist auf dieser Stufe ohnehin aus)
      this.flat ??= this.flatten();
      if (this.flat) ctx.drawImage(this.flat, 0, 0, W, H);
      this.decor.drawMid(ctx, F2.anim, reduce, F2.quality, 0);
    } else {
      if (!this.far) {
        ctx.fillStyle = "#5a3a22";
        ctx.fillRect(0, 0, W, H);
      } else ctx.drawImage(this.far, -BLEED + oxFar, 0, W + BLEED * 2, H);
      if (F2.quality < 2) this.decor.drawFar(ctx, F2.anim, reduce, oxFar);
      if (this.mid) ctx.drawImage(this.mid, -BLEED + oxMid, 0, W + BLEED * 2, H);
      this.decor.drawMid(ctx, F2.anim, reduce, F2.quality, oxMid);
    }
    const fr = this.frontRect;
    if (this.front) ctx.drawImage(this.front, fr.x, fr.y, fr.w, fr.h);
    this.drawAmbient(F2);
    this.drawBelt(F2);
    for (const p of POSES) this.drawBox(p, F2);
    this.drawFlies(F2);
    this.parts.draw(ctx);
    if (s.trapPause > 0) this.drawTrapIntro(F2);
    if (F2.started && s.t < 5 && !s.over) this.drawArrows(F2);
    ctx.restore();
    if (this.flash > 0 && this.edge) {
      ctx.globalAlpha = reduce ? 0.6 : Math.min(1, this.flash / 0.35);
      ctx.drawImage(this.edge, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  /** Staubkörner im Licht (bei reduzierter Bewegung ruhig); Lichterketten zeichnet die Halle. */
  private drawAmbient(F2: SceneFrame) {
    const { ctx } = this;
    const { anim, reduce, quality: Q } = F2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (Q < 2) {
      ctx.fillStyle = "#fff6dc";
      const n = Q === 0 ? this.motes.length : 12;
      for (let i = 0; i < n; i++) {
        const m = this.motes[i]!;
        const y = reduce ? m.y : mod(m.y - anim * (6 + 8 * m.z), 820) + 30;
        const x = m.x + (reduce ? 0 : Math.sin(anim * 0.5 + m.ph) * 6);
        ctx.globalAlpha = 0.18 + 0.25 * m.z;
        ctx.fillRect(x, y, 1 + m.z, 1 + m.z);
      }
    }
    ctx.restore();
  }

  private drawBelt(F2: SceneFrame) {
    const { ctx } = this;
    const L = F2.layout;
    const { s, anim, reduce } = F2;
    const B = L.band;
    ctx.save();
    ctx.beginPath();
    ctx.rect(TILE_X, B.y, 124, B.h);
    ctx.clip();
    // Bandkacheln laufen im selben Takt wie die Teile
    const off = (s.scroll * L.k) % 100;
    for (let y = B.y - 100 + off; y < B.y + B.h; y += 100) {
      drawAsset(ctx, F.bandKachel, TILE_X, y, 124, 100);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(TILE_X, y, 124, 3);
    }
    // Sortierzone: warm beleuchtet, gestrichelte Oberkante
    const zy = bandToScreen(L, ZONE_Y);
    const zone = ctx.createLinearGradient(0, zy, 0, B.y + B.h);
    zone.addColorStop(0, "rgba(255,212,0,0.05)");
    zone.addColorStop(1, "rgba(255,212,0,0.2)");
    ctx.fillStyle = zone;
    ctx.fillRect(TILE_X, zy, 124, B.y + B.h - zy);
    ctx.strokeStyle = "rgba(204,150,0,0.55)";
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(TILE_X + 4, zy);
    ctx.lineTo(TILE_X + 120, zy);
    ctx.stroke();
    ctx.setLineDash([]);
    // Produkte auf dem Band
    for (const it of s.items)
      this.drawItem(
        it,
        W / 2,
        bandToScreen(L, it.y + it.h / 2),
        L.itemScale,
        it === F2.highlight.it ? F2.highlight.k : 0,
        anim,
        reduce,
      );
    ctx.restore();
    // Lauflichter auf den Schienen (laufen mit dem Band)
    const lit = reduce ? 0 : (s.scroll * L.k) % 28;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const x of [B.x + 7, B.x + B.w - 7]) {
      for (let y = B.y + 22 + lit; y < B.y + B.h - 22; y += 28) {
        const g = glowSprite("#ffc860");
        ctx.globalAlpha = 0.55;
        if (g) ctx.drawImage(g, x - 6, y - 6, 12, 12);
      }
    }
    ctx.restore();
    // Rollen am Bandende (drehen sich sichtbar)
    const ry = B.y + B.h - 10;
    ctx.save();
    ctx.fillStyle = "#56645f";
    ctx.beginPath();
    ctx.roundRect(TILE_X - 2, ry - 7, 128, 14, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1.5;
    const ro = reduce ? 0 : (s.scroll * L.k) % 12;
    for (let x = TILE_X + ro; x < TILE_X + 124; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, ry - 5);
      ctx.lineTo(x, ry + 5);
      ctx.stroke();
    }
    ctx.restore();
    if (this.hood) ctx.drawImage(this.hood, B.x - 8, B.y - 14, B.w + 16, 40);
  }

  private drawItem(
    it: Item,
    cx: number,
    cy: number,
    scale: number,
    hl: number,
    anim: number,
    reduce: boolean,
    alpha = 1,
    rot = 0,
  ) {
    const { ctx } = this;
    const w = PW * scale,
      h = it.h * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot + (reduce ? 0 : Math.sin(anim * 1.6 + it.id * 1.7) * 0.025));
    if (hl > 0) {
      ctx.save();
      ctx.globalAlpha = alpha * hl;
      const g = glowSprite(GOLD);
      if (g) ctx.drawImage(g, -w * 0.95, -h * 0.75, w * 1.9, h * 1.5);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.68, h * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const shadow = productShadow(it.asset, PW, it.h);
    if (shadow)
      ctx.drawImage(
        shadow,
        -w / 2 - 14 * scale + 3,
        -h / 2 - 14 * scale + 7,
        (PW + 28) * scale,
        (it.h + 28) * scale,
      );
    drawAsset(ctx, it.asset, -w / 2, -h / 2, w, h, "shirt");
    ctx.restore();
  }

  /** Kiste: Original-Grafik, grosses Etikett (gleiche Information wie das aufgedruckte), Warnlampe, Tausch, Wackeln. */
  private drawBox(pos: Pos, F2: SceneFrame) {
    const { ctx } = this;
    const L = F2.layout;
    const { s, anim, reduce } = F2;
    const b = L.box[pos];
    const fx = this.box[pos];
    ctx.save();
    const sx = fx.shake > 0 ? Math.sin(fx.shake * 60) * 4 * (fx.shake / 0.4) : 0;
    const bounce = fx.bounce > 0 ? Math.sin((fx.bounce / 0.35) * Math.PI) : 0;
    ctx.translate(b.x + b.w / 2 + sx, b.y + b.h);
    ctx.scale(1 + 0.04 * bounce, 1 - 0.06 * bounce);
    ctx.translate(-(b.x + b.w / 2), -(b.y + b.h));
    // Erste Falle: lügende Kiste blinkt wie bisher (nur in der Lernpause)
    if (s.trapPause > 0 && s.assign[pos] !== s.labels[pos] && Math.floor(anim * 8) % 2 === 1)
      ctx.globalAlpha = 0.45;
    if (fx.swap > 0 && fx.swapFrom) {
      // alte Kiste sinkt weg, neue fällt von oben hinein
      // Überlappend (alt 0–40 %, neu ab 25 %): die neue Kiste samt Etikett ist früh lesbar.
      const p = 1 - fx.swap / 0.45;
      const out = Math.min(1, p / 0.4),
        inn = Math.min(1, Math.max(0, (p - 0.25) / 0.75));
      ctx.save();
      ctx.globalAlpha *= 1 - out;
      drawAsset(
        ctx,
        farbenlagerBoxAsset(fx.swapFrom.color, fx.swapFrom.color, pos),
        b.x,
        b.y + out * 26,
        b.w,
        b.h,
      );
      ctx.restore();
      ctx.save();
      ctx.globalAlpha *= inn;
      drawAsset(
        ctx,
        farbenlagerBoxAsset(s.assign[pos], s.labels[pos], pos),
        b.x,
        b.y - (1 - ease(inn)) * 40,
        b.w,
        b.h,
      );
      ctx.restore();
    } else
      drawAsset(ctx, farbenlagerBoxAsset(s.assign[pos], s.labels[pos], pos), b.x, b.y, b.w, b.h);
    if (fx.swap > 0) {
      const inn = Math.min(1, Math.max(0, (1 - fx.swap / 0.45 - 0.25) / 0.75));
      ctx.save();
      ctx.globalAlpha *= inn;
      ctx.translate(0, -(1 - ease(inn)) * 40);
      this.drawTag(pos, b, s.assign[pos], s.labels[pos]);
      ctx.restore();
    } else this.drawTag(pos, b, s.assign[pos], s.labels[pos]);
    ctx.restore();
    // Warnlampe: angekündigter Farbwechsel für diese Kiste
    if (s.pending && s.affected.includes(pos)) {
      const pulse = reduce ? 1 : 0.55 + 0.45 * Math.sin(anim * 12);
      const lx = b.x + b.w / 2,
        ly = b.y - 12;
      const g = glowSprite("#ffb020");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.8 * pulse;
      if (g) ctx.drawImage(g, lx - 26, ly - 26, 52, 52);
      ctx.restore();
      ctx.fillStyle = "#3a3a36";
      ctx.fillRect(lx - 7, ly + 4, 14, 5);
      ctx.fillStyle = `rgba(255,176,32,${0.6 + 0.4 * pulse})`;
      ctx.beginPath();
      ctx.arc(lx, ly + 3, 6.5, Math.PI, 0);
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = "rgba(255,190,40,0.95)";
      ctx.setLineDash([9, 6]);
      ctx.lineWidth = 3;
      ctx.lineDashOffset = reduce ? 0 : -anim * 30;
      ctx.beginPath();
      ctx.roundRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 12);
      ctx.stroke();
      ctx.restore();
    }
    // Nach einem Fallen-Fehler: Etikett durchgestrichen, darunter die wahre Farbe (Erklärung, nicht vorab)
    if (this.trapExplain && this.trapExplain.pos === pos) {
      const tag = this.tagRect(pos, b);
      const a = Math.min(1, this.trapExplain.t / 0.3);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = "#e2344a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tag.x + 6, tag.y + tag.h / 2);
      ctx.lineTo(tag.x + tag.w - 6, tag.y + tag.h / 2);
      ctx.stroke();
      const c = colorById(this.trapExplain.color);
      const txt = `Farbe: ${c.name}`;
      ctx.font = "800 11px system-ui, sans-serif";
      const tw = ctx.measureText(txt).width + 16;
      const bx = tag.x + tag.w / 2 - tw / 2,
        by = tag.y + tag.h + 4;
      ctx.fillStyle = "#1b1b19";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, bx + tw / 2, by + 9.5);
      ctx.restore();
    }
  }

  private tagRect(pos: Pos, b: { x: number; y: number; w: number; h: number }) {
    const w = pos === "down" ? 104 : 92,
      h = 26;
    return {
      x: b.x + b.w / 2 - w / 2 + (pos === "left" ? 8 : pos === "right" ? -8 : 0),
      y: b.y + b.h * 0.6,
      w,
      h,
    };
  }

  /** Grosses Etikett: Grundfarbe = Farbe der Kiste, Schrift = aufgedruckter Name – genau wie das Original-Etikett. */
  private flatten(): Canvas | null {
    if (typeof document === "undefined" || !this.far || !this.mid) return null;
    const d = Math.min(this.baked.dpr, 1.5);
    const c = mkCanvas(W * d, this.H * d);
    const g = c.getContext("2d");
    if (!g) return null;
    g.scale(d, d);
    g.drawImage(this.far, -BLEED, 0, W + BLEED * 2, this.H);
    g.drawImage(this.mid, -BLEED, 0, W + BLEED * 2, this.H);
    return c;
  }

  /** Etikett: einmal pro Farbe/Schrift/Position als Bild gezeichnet, danach nur noch kopiert. */
  private drawTag(
    pos: Pos,
    b: { x: number; y: number; w: number; h: number },
    color: string,
    label: string,
  ) {
    const r = this.tagRect(pos, b);
    const pad = 8;
    // Bild genau auf das Pixelraster der Bühne legen (Etiketten können auf halben Pixeln liegen), sonst würde es
    // beim Kopieren neu abgetastet und leicht unscharf.
    const d = this.baked.dpr;
    const sx = Math.floor((r.x - pad) * d) / d,
      sy = Math.floor((r.y - pad) * d) / d;
    const sw = Math.ceil((r.x + r.w + pad) * d) / d - sx,
      sh = Math.ceil((r.y + r.h + pad) * d) / d - sy;
    const key = `${pos}|${color}|${label}`;
    let spr = this.tags.get(key);
    if (spr === undefined && typeof document !== "undefined") {
      spr = mkCanvas(sw * d, sh * d);
      const g = spr.getContext("2d");
      if (g) {
        g.setTransform(d, 0, 0, d, -sx * d, -sy * d);
        this.paintTag(g, r, color, label);
      } else spr = null;
      this.tags.set(key, spr);
    }
    if (spr) this.ctx.drawImage(spr, sx, sy, sw, sh);
    else this.paintTag(this.ctx, r, color, label);
  }

  private paintTag(
    ctx: CanvasRenderingContext2D,
    r: { x: number; y: number; w: number; h: number },
    color: string,
    label: string,
  ) {
    const c = colorById(color);
    const text = colorById(label).name.toUpperCase();
    ctx.save();
    ctx.shadowColor = "rgba(40,28,10,0.35)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = c.hex;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 7);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = "rgba(60,40,20,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 7);
    ctx.stroke();
    ctx.fillStyle = c.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${text.length > 9 ? 11.5 : 13}px system-ui, sans-serif`;
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 1);
    ctx.restore();
  }

  private drawFlies(F2: SceneFrame) {
    const { ctx } = this;
    const L = F2.layout;
    const { anim, reduce } = F2;
    for (const f of this.flies) {
      const p = Math.min(1, f.t);
      if (f.kind === "sort") {
        const k = ease(p);
        const x = f.x0 + (f.x1 - f.x0) * k;
        const y = f.y0 + (f.y1 - f.y0) * k - (reduce ? 0 : Math.sin(k * Math.PI) * 50);
        this.drawItem(
          f.it,
          x,
          y,
          L.itemScale * (1 - 0.45 * k),
          0,
          anim,
          true,
          1 - Math.max(0, (p - 0.85) / 0.15),
        );
      } else if (f.kind === "wrong") {
        // zur Kiste, am Rand abprallen, seitlich wegfallen
        const k = Math.min(1, p / 0.55);
        const bx = f.x0 + (f.x1 - f.x0) * ease(k),
          by = f.y0 + (f.y1 - f.y0) * ease(k) - (reduce ? 0 : Math.sin(k * Math.PI) * 40);
        const q = Math.max(0, (p - 0.55) / 0.45);
        const dir = f.x1 < W / 2 ? 1 : -1;
        const x = bx + dir * q * 40,
          y = by - (reduce ? 0 : Math.sin(q * Math.PI) * 26) + q * 20;
        this.drawItem(
          f.it,
          x,
          y,
          L.itemScale * (0.8 - 0.2 * q),
          0,
          anim,
          true,
          1 - q,
          reduce ? 0 : dir * q * 0.8,
        );
      } else {
        const x = f.x0,
          y = f.y0 + (f.y1 - f.y0) * p * p;
        this.drawItem(f.it, x, y, L.itemScale * (1 - 0.25 * p), 0, anim, true, 1 - p);
        if (f.kind === "pass" && p > 0.15) this.mark(x, f.y0 + 6, true, Math.min(1, (1 - p) * 2));
        if (f.kind === "missed" && p > 0.15)
          this.mark(x, f.y0 + 6, false, Math.min(1, (1 - p) * 2));
      }
    }
  }

  /** Grünes Häkchen (richtig durchgelassen) bzw. rotes Kreuz (verpasst). */
  private mark(x: number, y: number, ok: boolean, a: number) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = ok ? "#2e8b57" : "#e2344a";
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (ok) {
      ctx.moveTo(x - 6, y);
      ctx.lineTo(x - 1.5, y + 5);
      ctx.lineTo(x + 6.5, y - 5);
    } else {
      ctx.moveTo(x - 5, y - 5);
      ctx.lineTo(x + 5, y + 5);
      ctx.moveTo(x + 5, y - 5);
      ctx.lineTo(x - 5, y + 5);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Lernpause der ersten Falle: Szene leicht abgedunkelt, Lupe über dem lügenden Etikett. */
  private drawTrapIntro(F2: SceneFrame) {
    const { ctx, H } = this;
    const L = F2.layout;
    ctx.save();
    ctx.fillStyle = "rgba(20,28,24,0.35)";
    ctx.fillRect(0, 0, W, H);
    for (const pos of this.trapPositions) {
      const b = L.box[pos];
      const r = this.tagRect(pos, b);
      const cx = r.x + r.w / 2,
        cy = r.y + r.h / 2;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r.w * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx + r.w * 0.44, cy + r.w * 0.44);
      ctx.lineTo(cx + r.w * 0.66, cy + r.w * 0.66);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Erste Sekunden: Pfeile zu den Kisten (wie bisher), ruhig bei reduzierter Bewegung. */
  private drawArrows(F2: SceneFrame) {
    const { ctx } = this;
    const L = F2.layout;
    const { s, anim, reduce } = F2;
    ctx.save();
    ctx.globalAlpha = Math.min(1, 5 - s.t) * (reduce ? 0.85 : 0.6 + 0.4 * Math.sin(anim * 6));
    drawAsset(ctx, F.pfeilLinks, 64, L.box.left.y - 55, 48, 48, "ellipse");
    drawAsset(ctx, F.pfeilRechts, 278, L.box.right.y - 55, 48, 48, "ellipse");
    drawAsset(ctx, F.pfeilUnten, 171, L.box.down.y - 54, 48, 48, "ellipse");
    ctx.restore();
  }
}
