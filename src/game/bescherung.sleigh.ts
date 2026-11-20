/**
 * Bescherung «Schlittenfahrt» – Schlitten, Weihnachtsmann und Rentiere (im Code gezeichnet).
 * Ursprung jeweils in Welt-px wie im genehmigten Konzept; die Szene legt Schlitten und Weihnachtsmann einmal als Bitmap
 * ab, die Rentiere in vier Galopp-Bildern.
 */
type Ctx = CanvasRenderingContext2D;

/** Schlittenkörper mit Kufen und Geschenksack (Welt-Koordinaten). */
export function paintSleigh(ctx: Ctx) {
  ctx.strokeStyle = "#e0b043";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(98, 704);
  ctx.lineTo(240, 704);
  ctx.bezierCurveTo(262, 704, 268, 690, 256, 682);
  ctx.bezierCurveTo(248, 677, 242, 686, 250, 690);
  ctx.stroke();
  ctx.lineWidth = 3;
  for (const x of [124, 170, 214]) {
    ctx.beginPath();
    ctx.moveTo(x, 690);
    ctx.lineTo(x, 704);
    ctx.stroke();
  }
  const g = ctx.createLinearGradient(0, 630, 0, 694);
  g.addColorStop(0, "#d23b3b");
  g.addColorStop(1, "#8e1f26");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(92, 690);
  ctx.bezierCurveTo(84, 660, 88, 626, 108, 620);
  ctx.bezierCurveTo(122, 616, 126, 634, 116, 640);
  ctx.lineTo(118, 664);
  ctx.lineTo(232, 664);
  ctx.bezierCurveTo(244, 660, 248, 646, 260, 648);
  ctx.bezierCurveTo(272, 652, 266, 668, 254, 672);
  ctx.bezierCurveTo(250, 684, 242, 692, 228, 692);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#f2c14e";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(110, 678);
  ctx.bezierCurveTo(150, 670, 200, 686, 236, 676);
  ctx.stroke();
  ctx.fillStyle = "#2f6b3a";
  for (const [x, a] of [
    [160, -0.5],
    [170, 0.5],
  ] as const) {
    ctx.save();
    ctx.translate(x, 676);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#c8323e";
  ctx.beginPath();
  ctx.arc(165, 678, 2.6, 0, Math.PI * 2);
  ctx.arc(169, 680, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Geschenksack zwischen Wal und Weihnachtsmann
  ctx.fillStyle = "#8a5a32";
  ctx.beginPath();
  ctx.ellipse(196, 650, 20, 18, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6b4426";
  ctx.fillRect(190, 630, 10, 5);
}

/** Weihnachtsmann vorne im Schlitten, Blick nach vorn (rechts); Ursprung = Körpermitte. */
export function paintSanta(ctx: Ctx) {
  ctx.fillStyle = "#c8323e";
  ctx.beginPath();
  ctx.ellipse(0, 6, 17, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1d1d1b";
  ctx.fillRect(-17, 8, 34, 5);
  ctx.fillStyle = "#f2c14e";
  ctx.fillRect(-4, 7, 8, 7);
  ctx.fillStyle = "#c8323e";
  ctx.beginPath();
  ctx.ellipse(16, 2, 14, 6, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1d1d1b";
  ctx.beginPath();
  ctx.arc(29, -2, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f3c9a8";
  ctx.beginPath();
  ctx.arc(4, -20, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-2, -11, 8, 0, Math.PI * 2);
  ctx.arc(7, -9, 9, 0, Math.PI * 2);
  ctx.arc(14, -13, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e88";
  ctx.beginPath();
  ctx.arc(13, -20, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1d1d1b";
  ctx.beginPath();
  ctx.arc(9, -23, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c8323e";
  ctx.beginPath();
  ctx.moveTo(-9, -26);
  ctx.quadraticCurveTo(2, -46, -18, -42);
  ctx.lineTo(14, -27);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.ellipse(3, -27, 13, 4, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-19, -41, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-17, 22, 34, 4);
}

/** Rentier im Flug-Galopp (Phase run −1…1); lead = Leittier mit leuchtend roter Nase. Ursprung = Körpermitte. */
export function paintReindeer(ctx: Ctx, run: number, lead: boolean) {
  ctx.strokeStyle = "#5a3820";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const [lx, a] of [
    [-14, 0.6],
    [-8, 0.3],
    [12, -0.6],
    [18, -0.3],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(lx, 8);
    ctx.lineTo(lx + Math.sin(a + run * 0.5) * 12, 22);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a5a36";
  ctx.beginPath();
  ctx.ellipse(0, 2, 24, 11, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f1e3cc";
  ctx.beginPath();
  ctx.ellipse(-2, 7, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a5a36";
  ctx.beginPath();
  ctx.moveTo(16, -2);
  ctx.lineTo(26, -18);
  ctx.lineTo(32, -14);
  ctx.lineTo(22, 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(32, -20, 9, 6, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#d9b98a";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(29, -25);
  ctx.lineTo(24, -38);
  ctx.moveTo(26, -32);
  ctx.lineTo(19, -35);
  ctx.moveTo(25, -36);
  ctx.lineTo(28, -42);
  ctx.moveTo(32, -26);
  ctx.lineTo(34, -39);
  ctx.moveTo(33, -33);
  ctx.lineTo(40, -36);
  ctx.stroke();
  ctx.fillStyle = "#1d1d1b";
  ctx.beginPath();
  ctx.arc(33, -22, 1.3, 0, Math.PI * 2);
  ctx.fill();
  if (lead) {
    const g = ctx.createRadialGradient(40, -18, 1, 40, -18, 12);
    g.addColorStop(0, "rgba(255,60,60,0.9)");
    g.addColorStop(1, "rgba(255,60,60,0)");
    ctx.fillStyle = g;
    ctx.fillRect(28, -30, 24, 24);
  }
  ctx.fillStyle = lead ? "#ff3b3b" : "#3a2414";
  ctx.beginPath();
  ctx.arc(40, -18, lead ? 3.4 : 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c8323e";
  ctx.fillRect(-4, -6, 6, 16);
  ctx.fillStyle = "#f2c14e";
  for (const by of [-2, 4]) {
    ctx.beginPath();
    ctx.arc(-1, by, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#6b4a32";
  ctx.beginPath();
  ctx.moveTo(-23, 0);
  ctx.lineTo(-31, -6);
  ctx.lineTo(-25, 4);
  ctx.fill();
}

/** Zügel vom Weihnachtsmann zu den Rentieren (Welt-Koordinaten). */
export function paintReins(ctx: Ctx) {
  ctx.strokeStyle = "#7a2a1a";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(255, 640);
  ctx.quadraticCurveTo(290, 650, 330, 634);
  ctx.moveTo(255, 640);
  ctx.quadraticCurveTo(262, 655, 266, 646);
  ctx.stroke();
}
