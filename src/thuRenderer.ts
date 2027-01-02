import { KeiRenderer, drawHeart } from './keiRenderer';
import type { DaFeiYuFishingMetrics, DaFeiYuFishingPose, DaFeiYuLayout } from './dafeiyuRenderer';

/**
 * Cac con vat ve hoan toan bang ma (Kaizy): Capybara doi quyt, Cao, Canh cut.
 * Nhip go, lo xo, anh mat, cam xuc theo giong ke thua Kei. Toa do "art": tam ngang 200, day than 300.
 * Mau tinh: scripts/ve_mau_thu2.py.
 */
const K = 0.98;
export const nx = (ax: number) => 0.5 + ((ax - 200) * K) / 262;
export const ny = (ay: number) => ((ay - 300) * K + 277) / 325;
export const at = (ax: number, ay: number): [number, number] => [nx(ax), ny(ay)];
const INK = '#2b2b2b';
const BLUSH = '#f7a58c';
export type Ctx = CanvasRenderingContext2D;
export type Mood = 'calm' | 'type' | 'joy' | 'laugh' | 'pet' | 'shy' | 'scared' | 'angry';

export const P = (d: string) => new Path2D(d);
/** Khoi tron vuong: k cang lon cang vuong; kb cho nua duoi. */
const sq = (cx: number, cy: number, w: number, h: number, k: number, kb = k) =>
  P(
    `M${cx - w} ${cy}C${cx - w} ${cy - h * k} ${cx - w * k} ${cy - h} ${cx} ${cy - h}S${cx + w} ${cy - h * k} ${cx + w} ${cy}` +
      `S${cx + w * kb} ${cy + h} ${cx} ${cy + h}S${cx - w} ${cy + h * kb} ${cx - w} ${cy}Z`,
  );

export function oval(ctx: Ctx, x: number, y: number, a: number, b: number, color: string, rot = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, a, b, rot, 0, Math.PI * 2);
  ctx.fill();
}

function shape(ctx: Ctx, path: Path2D, color: string): void {
  ctx.fillStyle = color;
  ctx.fill(path);
}

/** Xoay phan ve trong `draw` quanh (x, y). */
export function spin(ctx: Ctx, x: number, y: number, ang: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.translate(-x, -y);
  draw();
  ctx.restore();
}

interface EyeSpec {
  x: number;
  y: number;
  gap: number;
  rx: number;
  ry: number;
  /** 0 = mo to, 0.35 = mi sup buon ngu */
  lid?: number;
}

export abstract class ThuRenderer extends KeiRenderer {
  protected abstract readonly limb: { color: string; edge: string; paw?: string; pawEdge: string; width: number };
  /** Cam (toa do art): tay cao hon muc nay thi ve de len mat. */
  protected abstract readonly chinY: number;
  /** Dau ve lai tren goc tay (canh cut khong can: canh moc ngoai than). */
  protected readonly headOverArms: boolean = true;
  /** Chong cam luc nghi: khuyu tay (so voi diem cam, toa do hinh art) va do gap 0..1. */
  protected readonly elbowOff: readonly [number, number] = [22, 66];
  private fold = 0;
  /** Bap tay tu vai toi khuyu khi chong cam, ve duoi dau. Thu long tron mau nen khong can. */
  protected drawUpperArm(_ctx: Ctx, _sx: number, _sy: number, _ex: number, _ey: number): void {}
  /** Cho dat tay luc nghi, tinh tu vai (duong = vao trong). */
  protected readonly restIn: number = -6;
  protected readonly reach: number = 150;

  protected override readonly veinInks: KeiRenderer['veinInks'] = [[0.66, '#ffffff'], [0.46, '#c81e23'], [0.28, '#ff636c']];

  protected abstract paintTorso(ctx: Ctx): void;
  protected abstract paintHead(ctx: Ctx, mood: Mood, blink: boolean): void;
  protected abstract readonly fistAt: { fear: [number, number]; rage: [number, number] };

  // Khong co anh nao de nap
  protected override ensureSprites(): never {
    throw new Error('ThuRenderer khong dung anh');
  }

  protected override fists(): { l: [number, number]; r: [number, number] } | null {
    const f = this.fear > 0.5 ? this.fistAt.fear : this.rage > 0.5 ? this.fistAt.rage : null;
    return f && { l: at(f[0], f[1]), r: at(400 - f[0], f[1]) };
  }

  protected override computeHandTargets(...args: Parameters<KeiRenderer['computeHandTargets']>) {
    const [now, layout, , shL, shR, isHappy, mouseMode] = args;
    const out = super.computeHandTargets(...args);
    if (isHappy && !layout.privacyMode) {
      // Duoc vuot: hai tay gio len vay
      const [ax, ay] = this.fistAt.rage;
      const wave = Math.sin(now * 0.016) * 6;
      const l = args[2].spritePointToWorld(...at(ax, ay - 6));
      const r = args[2].spritePointToWorld(...at(400 - ax, ay - 6));
      return { lTargetX: l.x, lTargetY: l.y + wave, rTargetX: r.x, rTargetY: r.y - wave };
    }
    if (layout.privacyMode || layout.gamepadActive) return out;
    // Nghi: hai ban tay dat tren mep ban phim
    const restY = layout.kbCenterY - layout.kbHeight * 0.24;
    const busy = (h: { lastAt: number; heldVks: Set<number> }) => now - h.lastAt < 380 || h.heldVks.size > 0;
    if (!mouseMode && !busy(this.leftHand)) {
      out.lTargetX = shL.x + this.restIn;
      out.lTargetY = restY;
    }
    if (!busy(this.rightHand)) {
      const think = Math.max(0, Math.min(1, layout.thinkingAmt ?? 0));
      if (mouseMode || think <= 0.05) {
        out.rTargetX = shR.x - this.restIn;
        out.rTargetY = restY;
      }
    }
    return out;
  }

  private moodNow(now: number, layout: DaFeiYuLayout): Mood {
    if (layout.privacyMode) return 'shy';
    if (this.fear > 0.5) return 'scared';
    if (this.rage > 0.5) return 'angry';
    if (layout.petEnergy > 0.25) return 'pet';
    if (this.moodTier === 2) return 'laugh';
    if (this.moodTier === 1) return 'joy';
    return now - this.lastKeyAt < 1100 ? 'type' : 'calm';
  }

  private toArt(ctx: Ctx, g: ReturnType<KeiRenderer['computeGeom']>): void {
    const k = (g.drawW / 262) * K;
    const now = performance.now();
    ctx.translate(g.charCenterX + this.fear * 1.5 * Math.sin(now * 0.11) + this.rage * 0.7 * Math.sin(now * 0.08), g.pivotY);
    ctx.rotate(this.bodyTilt);
    ctx.scale(k * (1 + this.bodyBob * 0.03), k * (1 - this.bodyBob * 0.03));
    ctx.translate(-200, -300);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  /** Dau quay nhe theo huong nhin va nhip go. */
  private headGroup(ctx: Ctx, mood: Mood, blink: boolean): void {
    ctx.save();
    ctx.translate(200, this.chinY);
    ctx.rotate(-this.hairAng * 0.22 + this.eyeGazeX * 0.004);
    ctx.translate(-200, -this.chinY + this.hit * 3 + this.fear * 4 + (mood === 'shy' ? 3 : 0));
    this.paintHead(ctx, mood, blink);
    ctx.restore();
  }

  public override renderBody(ctx: Ctx, now: number, layout: DaFeiYuLayout, _peekAmount = 0): void {
    const g = this.computeGeom(now, layout);
    this.strawHat = false;
    ctx.save();
    this.toArt(ctx, g);
    this.paintTorso(ctx);
    this.headGroup(ctx, this.moodNow(now, layout), now < this.blinkUntil);
    ctx.restore();
  }

  /** Tay tron co mong; canh cut ghi de bang canh thuon. */
  protected drawLimb(ctx: Ctx, sx: number, sy: number, px: number, py: number, squash: number, scale: number, _side: number): void {
    const L = this.limb;
    const w = L.width * K * scale;
    const up = py < sy;
    const ang = Math.atan2(py - sy, px - sx);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = L.color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(px, py);
    ctx.stroke();
    if (L.paw) {
      // Gang tay sam: nua duoi canh tay
      ctx.strokeStyle = L.paw;
      ctx.lineWidth = w * 0.98;
      const from = 0.46;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(sx + (px - sx) * from, sy + (py - sy) * from);
      ctx.lineTo(px, py);
      ctx.stroke();
      oval(ctx, sx + (px - sx) * from, sy + (py - sy) * from, w * 0.5, w * 0.5, L.color);
    }
    ctx.translate(px, py);
    ctx.scale(1 + squash * 0.16, 1 - squash * 0.14);
    oval(ctx, 0, 0, w * 0.53, w * 0.5, L.paw ?? L.color);
    ctx.rotate(up ? ang + Math.PI / 2 + Math.PI : 0);
    ctx.strokeStyle = L.pawEdge;
    ctx.lineWidth = 3.2 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const t of [-1, 0, 1]) {
      ctx.moveTo(t * w * 0.24, w * 0.37);
      ctx.lineTo(t * w * 0.24, w * 0.19);
    }
    ctx.stroke();
    ctx.restore();
  }

  public override renderForeground(ctx: Ctx, dt: number, now: number, layout: DaFeiYuLayout): void {
    const g = this.computeGeom(now, layout);
    for (const rp of this.ripples) {
      ctx.save();
      ctx.globalAlpha = rp.life * 0.8;
      ctx.strokeStyle = '#ffca3a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const chin = g.spritePointToWorld(...at(200, this.chinY)).y;
    const paw = layout.privacyMode ? 1.22 : 1;
    this.fold += ((this.lastThinkAmt > 0.05 ? 1 : 0) - this.fold) * (1 - Math.exp(-14 * Math.min(0.05, Math.max(0, dt))));
    const arms = ([
      [this.anchors.shL, this.leftHand, -1],
      [this.anchors.shR, this.rightHand, 1],
    ] as const).map(([anchor, hand, side]) => {
      const s = g.spritePointToWorld(...anchor);
      let w = 0;
      if (side > 0 && this.fold > 0.01) {
        // Vai nam sat cam: cang tay tu khuyu di len, neu khong ban tay bi dau che mat
        const [cx, cy] = this.face.chin;
        const c = g.spritePointToWorld(cx, cy);
        const e = g.spritePointToWorld(cx + nx(this.elbowOff[0]) - nx(0), cy + ny(this.elbowOff[1]) - ny(0));
        w = this.fold * Math.max(0, Math.min(1, (e.y + 20 - hand.y) / (e.y + 20 - c.y)));
        const [vx, vy] = [s.x, s.y];
        s.x += (e.x - s.x) * w;
        s.y += (e.y - s.y) * w;
        if (w > 0.15) this.drawUpperArm(ctx, vx, vy, s.x, s.y);
      }
      const { px, py } = this.handPoint(s.x, s.y, hand.x, hand.y, this.reach);
      return { over: py < chin - 6 || w > 0.4, draw: () => this.drawLimb(ctx, s.x, s.y, px, py, hand.squash, paw, side) };
    });
    for (const a of arms) if (!a.over) a.draw();
    ctx.save();
    this.toArt(ctx, g);
    if (this.headOverArms) this.headGroup(ctx, this.moodNow(now, layout), now < this.blinkUntil);
    if (!layout.privacyMode && (this.fear > 0 || this.rage > 0)) this.drawFeelingMarks(ctx, now);
    ctx.restore();
    for (const a of arms) if (a.over) a.draw();
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      if (p.kind === 'heart') {
        ctx.translate(p.x + 7, p.y - 5);
        drawHeart(ctx, 9);
      } else {
        ctx.font = '14px sans-serif';
        ctx.fillText('⭐', p.x, p.y);
      }
      ctx.restore();
    }
  }

  // ---- Mat, mieng dung chung ----

  protected cheeks(ctx: Ctx, x: number, y: number, gap: number, w: number): void {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, 0.72 + this.blushLevel * 0.3);
    const s = 1 + this.blushLevel * 0.25;
    for (const d of [-1, 1]) oval(ctx, x + d * gap, y, w * s, w * 0.58 * s, BLUSH);
    ctx.restore();
  }

  protected eyes(ctx: Ctx, e: EyeSpec, mood: Mood, blink: boolean): void {
    const x = e.x + this.eyeGazeX * 1.1;
    const y = e.y + this.eyeGazeY * 0.9;
    const now = performance.now();
    ctx.strokeStyle = INK;
    for (const d of [-1, 1]) {
      const ex = x + d * e.gap;
      ctx.beginPath();
      if (mood === 'laugh') {
        ctx.lineWidth = 6;
        ctx.moveTo(ex + d * 9, y - 10);
        ctx.lineTo(ex - d * 8, y);
        ctx.lineTo(ex + d * 9, y + 10);
        ctx.stroke();
      } else if (mood === 'pet') {
        ctx.lineWidth = 6;
        ctx.moveTo(ex - 11, y + 4);
        ctx.quadraticCurveTo(ex, y - 11, ex + 11, y + 4);
        ctx.stroke();
      } else if (mood === 'scared') {
        const j = Math.sin(now * 0.09 + d) * 1.1;
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.ellipse(ex, y, e.rx + 3, e.ry + 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        oval(ctx, ex + j, y + 1, 4.2, 4.2, INK);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ex + d * 12, y - e.ry - 7);
        ctx.quadraticCurveTo(ex, y - e.ry - 14, ex - d * 9, y - e.ry - 16);
        ctx.stroke();
      } else if (mood === 'angry') {
        ctx.save();
        ctx.moveTo(ex + d * 22, y - 13);
        ctx.lineTo(ex - d * 18, y - 1);
        ctx.lineTo(ex - d * 18, y + 26);
        ctx.lineTo(ex + d * 22, y + 26);
        ctx.closePath();
        ctx.clip();
        oval(ctx, ex, y + 1, e.rx, e.ry, INK);
        ctx.restore();
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(ex + d * 15, y - 16);
        ctx.lineTo(ex - d * 12, y - 6);
        ctx.stroke();
      } else if (blink || mood === 'shy') {
        ctx.lineWidth = 6;
        ctx.moveTo(ex - 11, y);
        ctx.quadraticCurveTo(ex, y + 9, ex + 11, y);
        ctx.stroke();
      } else {
        const lid = e.lid ? e.lid * (mood === 'joy' ? 0 : 1 - this.hit * 0.9) : 0;
        const s = mood === 'joy' || mood === 'type' ? 1 + this.hit * 0.13 : 1;
        if (lid <= 0.06) {
          oval(ctx, ex, y, e.rx * s, e.ry * s, INK);
          continue;
        }
        // Mi sup: cat phan tren con mat theo duong mi
        const ly = y - e.ry + lid * 2 * e.ry;
        ctx.save();
        ctx.moveTo(ex - d * 18, ly - 2);
        ctx.quadraticCurveTo(ex, ly - 5, ex + d * 18, ly + 4);
        ctx.lineTo(ex + d * 18, y + 30);
        ctx.lineTo(ex - d * 18, y + 30);
        ctx.closePath();
        ctx.clip();
        oval(ctx, ex, y, e.rx, e.ry, INK);
        ctx.restore();
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ex - d * 12, ly - 2);
        ctx.quadraticCurveTo(ex + d * 2, ly - 4.5, ex + d * 13, ly + 3);
        ctx.stroke();
      }
    }
  }

  /** Do mo mieng theo cam xuc, nhip go va giong noi. */
  protected mouthOpen(mood: Mood): { open: number; half: number } {
    const say = mood === 'scared' || mood === 'angry' ? null : this.voiceMouth(20, 10, 15);
    if (say) return say;
    if (mood === 'laugh') return { open: 17 + this.hit * 5, half: 15 };
    if (mood === 'joy') return { open: 9 + this.hit * 7, half: 12.5 };
    if (mood === 'pet') return { open: 9, half: 12 };
    if (mood === 'type' && this.hit > 0.3) return { open: 2 + this.hit * 8, half: 10 };
    return { open: 0, half: 0 };
  }

  /** Mieng thu: hinh "w" khi ngam, ha ra khi go / noi. */
  protected muzzle(ctx: Ctx, x: number, y: number, mood: Mood): void {
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (mood === 'scared') {
      const w = 13 + this.voice * 3;
      const t = 10 + this.voice * 8;
      ctx.moveTo(x - w, y + 4);
      ctx.quadraticCurveTo(x - w * 0.6, y - 3, x - w * 0.2, y + 2);
      ctx.quadraticCurveTo(x + w * 0.2, y + 6, x + w * 0.55, y);
      ctx.quadraticCurveTo(x + w * 0.85, y - 1, x + w, y + 4);
      ctx.bezierCurveTo(x + w, y + t * 1.4, x - w, y + t * 1.4, x - w, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }
    if (mood === 'angry') {
      const v = this.voice > 0.06 ? this.voice : 0;
      ctx.lineWidth = v ? 5 : 6;
      ctx.moveTo(x - 15, y + 9);
      ctx.quadraticCurveTo(x, y - 6, x + 15, y + 9);
      if (v) {
        ctx.bezierCurveTo(x + 17, y + 12 + v * 15, x - 17, y + 12 + v * 15, x - 15, y + 9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();
      return;
    }
    const { open, half } = this.mouthOpen(mood);
    if (open > 1) {
      ctx.save();
      ctx.moveTo(x - half, y);
      ctx.quadraticCurveTo(x - half * 0.45, y + 5, x, y - 1);
      ctx.quadraticCurveTo(x + half * 0.45, y + 5, x + half, y);
      ctx.bezierCurveTo(x + half, y + open * 1.35, x - half, y + open * 1.35, x - half, y);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.stroke();
      if (open > 8) {
        ctx.clip();
        oval(ctx, x, y + open * 1.05, half * 0.6, open * 0.36, BLUSH);
      }
      ctx.restore();
      return;
    }
    const w = mood === 'shy' ? 11 : 17;
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 0.5, y + 7.5, x, y - 1);
    ctx.quadraticCurveTo(x + w * 0.5, y + 7.5, x + w, y);
    ctx.stroke();
  }

  // ---- Nep canh man hinh, cau ca ----

  public override renderEdgePeekHands(ctx: Ctx, edgeX: number, midY: number, isLeft: boolean, peekP: number, now: number): void {
    const alpha = Math.max(0, Math.min(1, (peekP - 0.22) / 0.38));
    if (alpha <= 0.001) return;
    const dir = isLeft ? 1 : -1;
    const L = this.limb;
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(edgeX - dir * (1 - Math.min(1, peekP)) * 24, midY + side * 72 + Math.sin(now * 0.0032 + side) * 1.4);
      ctx.scale(dir, 1);
      ctx.fillStyle = L.paw ?? L.color;
      ctx.strokeStyle = L.pawEdge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-20, -12, 42, 24, 11);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (const t of [-6, 0, 6]) {
        ctx.moveTo(12, t);
        ctx.lineTo(18, t);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Ha thap de day than ngoi sat mat cau. */
  public override computeFishingMetrics(
    ...args: Parameters<KeiRenderer['computeFishingMetrics']>
  ): ReturnType<KeiRenderer['computeFishingMetrics']> {
    const [now, layout, pose, centerX, pierFootY] = args;
    return super.computeFishingMetrics(now, layout, pose, centerX, pierFootY + 38);
  }

  public override renderFishingBody(
    ctx: Ctx,
    now: number,
    layout: DaFeiYuLayout,
    pose: DaFeiYuFishingPose | null,
    centerX: number,
    pierFootY: number,
  ): DaFeiYuFishingMetrics {
    const g = this.computeFishingMetrics(now, layout, pose, centerX, pierFootY);
    const k = (g.drawW / 262) * K;
    ctx.save();
    oval(ctx, g.charCenterX, pierFootY + 2, 70, 9, 'rgba(20, 12, 6, 0.28)');
    ctx.translate(g.charCenterX, g.pivotY);
    ctx.rotate(g.headTilt);
    ctx.scale(k, k);
    ctx.translate(-200, -300);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.paintTorso(ctx);
    this.headGroup(ctx, layout.privacyMode ? 'shy' : pose?.happy ? 'joy' : 'calm', now < this.blinkUntil);
    ctx.restore();
    if (layout.privacyMode) {
      const l = g.spritePointToWorld(...this.face.coverL);
      const r = g.spritePointToWorld(...this.face.coverR);
      this.drawFishingArm(ctx, 'left', g.leftShoulder.x, g.leftShoulder.y, l.x, l.y);
      this.drawFishingArm(ctx, 'right', g.rightShoulder.x, g.rightShoulder.y, r.x, r.y);
    }
    return g;
  }

  protected override drawChubbyArm(
    ctx: Ctx,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    side: 'left' | 'right',
    squash: number,
    maxLen: number,
  ): void {
    const { px, py } = this.handPoint(sx, sy, tx, ty, maxLen);
    this.drawLimb(ctx, sx, sy, px, py, squash, 0.78, side === 'left' ? -1 : 1);
  }

  public override drawFishingArm(
    ctx: Ctx,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash = 0,
  ): void {
    this.drawChubbyArm(ctx, sx, sy, px, py, side, squash, 104);
  }
}

// ==================== Capybara ====================

const CP = { fur: '#b88a5d', dark: '#94693f', light: '#cda177', ear: '#7d573a', arm: '#ad7f53' };
let capyArt: Record<'body' | 'belly' | 'head' | 'snout' | 'leaf', Path2D> | null = null;
const capyPaths = () =>
  (capyArt ??= {
    body: P('M200 156C254 156 270 200 284 236C298 280 262 300 200 300S102 280 116 236C130 200 146 156 200 156Z'),
    belly: sq(200, 256, 54, 46, 0.66),
    head: sq(200, 154, 92, 81, 0.74, 0.86),
    snout: sq(200, 185, 58, 45, 0.72, 0.8),
    leaf: P('M0 -18Q8 -38 27 -31Q20 -15 0 -18Z'),
  });

export class CapyRenderer extends ThuRenderer {
  protected readonly limb = { color: CP.arm, edge: CP.dark, pawEdge: '#7f5834', width: 34 };
  protected readonly chinY = 234;
  protected override readonly elbowOff: readonly [number, number] = [26, 44];
  protected readonly fistAt: { fear: [number, number]; rage: [number, number] } = { fear: [172, 240], rage: [104, 218] };
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: at(148, 244),
    shR: at(252, 244),
    eye: at(200, 138),
    crown: at(200, 40),
    head: at(200, 154),
    fishCrown: at(200, 78),
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: at(139, 146), coverR: at(261, 146), cheekL: nx(125), cheekR: nx(275), cheekY: ny(168), chin: at(232, 226),
  };
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[92, 98, 80, 132], [90, 176, 92, 208], [308, 98, 320, 132], [310, 176, 308, 208]],
    veins: [[286, 88, 23, 0.35, 0]],
  };

  /** Qua quyt tren dau: nay theo phim, gian thi van xuong, het gian lai roi ve cho. */
  private quyt = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, off: false };
  private quytKeyAt = -10000;

  public override update(dt: number, now: number, layout: DaFeiYuLayout): void {
    super.update(dt, now, layout);
    const q = this.quyt;
    if (this.rage > 0.5 && !q.off) {
      q.off = true;
      q.vx = 185;
      q.vy = -170;
    }
    if (q.off) {
      if (q.y < 360) {
        q.vy += 780 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.rot += 5.5 * dt;
      } else if (this.rage === 0) {
        Object.assign(q, { x: 0, y: -42, vx: 0, vy: 0, rot: 0, off: false });
      }
      return;
    }
    if (this.lastKeyAt !== this.quytKeyAt) {
      this.quytKeyAt = this.lastKeyAt;
      if (q.y > -3) q.vy = -95;
    }
    if (q.y < 0 || q.vy < 0) {
      q.vy += 700 * dt;
      q.y += q.vy * dt;
      if (q.y >= 0) {
        q.y = 0;
        q.vy = q.vy > 70 ? -q.vy * 0.32 : 0;
      }
    }
  }

  public override isAnimating(): boolean {
    const q = this.quyt;
    return super.isAnimating() || q.off || q.y < 0 || q.vy < 0;
  }

  protected paintTorso(ctx: Ctx): void {
    const a = capyPaths();
    for (const d of [-1, 1]) oval(ctx, 200 + d * 66, 282, 32, 20, CP.dark);
    shape(ctx, a.body, CP.fur);
    shape(ctx, a.belly, CP.light);
  }

  private paintQuyt(ctx: Ctx): void {
    const q = this.quyt;
    if (this.strawHat) return;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, 1 - (q.y - 150) / 70));
    ctx.translate(200 + q.x, 60 + q.y);
    ctx.rotate(q.rot + this.hairAng * 0.7);
    const squish = q.off ? 0 : Math.max(0, this.hit - 0.75) * 0.3;
    ctx.scale(1 + squish, 1 - squish);
    oval(ctx, 0, 0, 27, 23, '#f59a2c');
    oval(ctx, -9, -8, 7.5, 5, '#ffc16b', -0.44);
    ctx.fillStyle = '#5f9e43';
    ctx.fill(capyPaths().leaf);
    ctx.strokeStyle = '#4d7a33';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -27);
    ctx.stroke();
    ctx.restore();
  }

  protected paintHead(ctx: Ctx, mood: Mood, blink: boolean): void {
    const a = capyPaths();
    const flick = this.hairAng * 0.5;
    for (const d of [-1, 1]) {
      spin(ctx, 200 + d * 58, 100, flick + d * this.fear * 0.35, () => {
        oval(ctx, 200 + d * 65, 85, 19, 17, CP.dark, d * 0.35);
        oval(ctx, 200 + d * 64, 88, 10, 9, CP.ear, d * 0.35);
      });
    }
    shape(ctx, a.head, CP.fur);
    if (!this.quyt.off) this.paintQuyt(ctx);
    const lx = this.eyeGazeX * 1.4;
    const ly = this.eyeGazeY * 1.1;
    this.cheeks(ctx, 200 + lx * 0.6, 168 + ly * 0.5, 75, 10);
    ctx.save();
    ctx.translate(lx, ly);
    shape(ctx, a.snout, CP.dark);
    const sniff = this.hit * 0.14;
    for (const d of [-1, 1]) oval(ctx, 200 + d * 19, 165, 7.2 * (1 + sniff), 9.4, INK, d * 0.31);
    if (mood !== 'scared' && mood !== 'angry') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(200, 184);
      ctx.lineTo(200, 200);
      ctx.stroke();
    }
    this.muzzle(ctx, 200, mood === 'scared' || mood === 'angry' ? 193 : 203, mood);
    ctx.restore();
    this.eyes(ctx, { x: 200, y: 138, gap: 62, rx: 11.5, ry: 13, lid: 0.36 }, mood, blink);
    if (this.quyt.off) this.paintQuyt(ctx);
  }
}

// ==================== Cao ====================

const CF = { fur: '#ef8a3c', white: '#fff6ea', sock: '#5b3a2e', sockEdge: '#3f271f' };
let foxArt: Record<'tail' | 'tip' | 'body' | 'bib' | 'ear' | 'inner' | 'head' | 'mask', Path2D> | null = null;
const foxPaths = () =>
  (foxArt ??= {
    tail: P('M248 282Q366 292 376 200Q380 142 344 112Q344 154 312 172Q262 200 248 282Z'),
    tip: P('M386 190Q392 128 344 104Q345 142 322 164Q346 190 386 190Z'),
    body: sq(200, 234, 68, 70, 0.66, 0.85),
    bib: P('M164 188Q200 214 236 188Q238 250 200 274Q162 250 164 188Z'),
    ear: P('M85 128Q99 62 81 32Q73 27 64 36L12 84L30 140Z'),
    inner: P('M75 100Q83 66 76 50L44 82Z'),
    head: P('M200 66C262 66 292 108 294 144Q276 200 200 210Q124 200 106 144C108 108 138 66 200 66Z'),
    mask: P('M296 142L298 218H102L104 142Q124 156 152 152Q186 142 200 170Q214 142 248 152Q276 156 296 142Z'),
  });

export class FoxRenderer extends ThuRenderer {
  protected readonly limb = { color: CF.fur, edge: '#cf6a22', paw: CF.sock, pawEdge: CF.sockEdge, width: 33 };
  protected readonly chinY = 212;
  protected readonly fistAt: { fear: [number, number]; rage: [number, number] } = { fear: [176, 220], rage: [104, 202] };
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: at(150, 222),
    shR: at(250, 222),
    eye: at(200, 132),
    crown: at(200, 70),
    head: at(200, 138),
    fishCrown: at(200, 74),
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: at(154, 136), coverR: at(246, 136), cheekL: nx(132), cheekR: nx(268), cheekY: ny(162), chin: at(226, 206),
  };
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[90, 92, 76, 124], [92, 176, 98, 206], [310, 92, 324, 124], [308, 176, 302, 206]],
    veins: [[203, 90, 20, 0.35, 0]],
  };

  protected paintTorso(ctx: Ctx): void {
    const a = foxPaths();
    const wag = Math.sin(this.tail.wagPhaseX) * (0.07 + this.typingHeat * 0.1) - this.hairAng * 0.5 + this.fear * 0.14;
    spin(ctx, 252, 276, wag, () => {
      // Gian / so: duoi xu to hon
      const puff = 1 + Math.max(this.fear, this.rage) * 0.12;
      ctx.translate(252, 276);
      ctx.scale(puff, puff);
      ctx.translate(-252, -276);
      shape(ctx, a.tail, CF.fur);
      ctx.clip(a.tail);
      shape(ctx, a.tip, CF.white);
    });
    shape(ctx, a.body, CF.fur);
    shape(ctx, a.bib, CF.white);
  }

  protected paintHead(ctx: Ctx, mood: Mood, blink: boolean): void {
    const a = foxPaths();
    // Tai: go phim thi venh, so / xoa dau thi cup ra hai ben
    const fold = Math.max(this.fear, mood === 'pet' ? 0.55 : 0, mood === 'shy' ? 0.5 : 0) * 0.5 + this.rage * 0.22 - this.hit * 0.07;
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.translate(200, 0);
      ctx.scale(d, 1);
      spin(ctx, 52, 104, fold + d * this.hairAng * 0.45, () => {
        shape(ctx, a.ear, CF.fur);
        shape(ctx, a.inner, CF.sock);
      });
      ctx.restore();
    }
    ctx.save();
    shape(ctx, a.head, CF.fur);
    ctx.clip(a.head);
    const lx = this.eyeGazeX * 1.3;
    const ly = this.eyeGazeY * 1.1;
    ctx.translate(lx * 0.5, ly * 0.5);
    shape(ctx, a.mask, CF.white);
    ctx.restore();
    this.cheeks(ctx, 200 + lx * 0.6, 162 + ly * 0.5, 68, 11.5);
    oval(ctx, 200 + lx, 164 + ly, 10.5, 8, INK);
    this.muzzle(ctx, 200 + lx, 177 + ly, mood);
    this.eyes(ctx, { x: 200, y: 132, gap: 46, rx: 11.5, ry: 14.5 }, mood, blink);
  }
}

// ==================== Canh cut ====================

const CN = { coat: '#34506f', edge: '#263c55', white: '#fbfdff', beak: '#f7a53a', beakLine: '#c9761a', mouth: '#7a3a26' };
let penArt: Record<'body' | 'belly' | 'face', Path2D> | null = null;
const penPaths = () =>
  (penArt ??= {
    body: P('M200 66C268 66 302 108 306 172C312 248 284 298 200 298S88 248 94 172C98 108 132 66 200 66Z'),
    belly: P('M200 182C246 182 266 206 264 236C260 272 236 290 200 290S140 272 136 236C134 206 154 182 200 182Z'),
    face: P('M200 116C214 92 274 94 276 146C276 186 240 200 200 200S124 186 124 146C126 94 186 92 200 116Z'),
  });

export class PenguinRenderer extends ThuRenderer {
  protected readonly limb = { color: CN.coat, edge: CN.edge, pawEdge: CN.edge, width: 34 };
  protected readonly chinY = 200;
  protected override readonly restIn = 20;
  protected override readonly reach = 176;
  protected override readonly headOverArms = false;
  protected readonly fistAt: { fear: [number, number]; rage: [number, number] } = { fear: [158, 202], rage: [62, 214] };
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: at(117, 198),
    shR: at(283, 198),
    eye: at(200, 146),
    crown: at(200, 62),
    head: at(200, 146),
    fishCrown: at(200, 74),
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: at(164, 148), coverR: at(236, 148), cheekL: nx(144), cheekR: nx(256), cheekY: ny(170), chin: at(226, 190),
  };
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[90, 88, 74, 120], [306, 88, 322, 120], [74, 226, 72, 256], [326, 226, 328, 256]],
    veins: [[282, 96, 22, 0.35, 0]],
  };

  protected paintTorso(ctx: Ctx): void {
    const a = penPaths();
    const tap = Math.sin(this.tail.wagPhaseX) * 2;
    for (const d of [-1, 1]) oval(ctx, 200 + d * 42, 292 - Math.max(0, d * tap), 30, 12, CN.beak);
    ctx.strokeStyle = CN.coat;
    ctx.lineWidth = 8;
    spin(ctx, 199, 74, this.hairAng * 1.6, () => {
      ctx.stroke(P('M196 72Q190 50 176 50M202 70Q206 46 220 48'));
    });
    shape(ctx, a.body, CN.coat);
    shape(ctx, a.belly, CN.white);
  }

  protected paintHead(ctx: Ctx, mood: Mood, blink: boolean): void {
    const lx = this.eyeGazeX * 1.3;
    const ly = this.eyeGazeY;
    ctx.save();
    ctx.translate(lx * 0.7, ly * 0.6);
    shape(ctx, penPaths().face, CN.white);
    this.cheeks(ctx, 200, 170, 56, 12);
    this.beak(ctx, 200 + lx * 0.5, 162 + ly * 0.4, mood);
    ctx.restore();
    this.eyes(ctx, { x: 200, y: 146, gap: 38, rx: 12, ry: 15 }, mood, blink);
  }

  private beak(ctx: Ctx, x: number, y: number, mood: Mood): void {
    let { open } = this.mouthOpen(mood);
    if (mood === 'scared') open = 12 + this.voice * 6 + Math.sin(performance.now() * 0.06) * 1.2;
    else if (mood === 'angry') open = this.voice > 0.06 ? 8 + this.voice * 11 : 0;
    const r = 17;
    const lift = open * 0.22;
    const top = y - lift;
    const low = y + open * 0.8;
    if (open > 1) {
      ctx.fillStyle = CN.mouth;
      ctx.beginPath();
      ctx.moveTo(x - r + 3, top);
      ctx.lineTo(x + r - 3, top);
      ctx.quadraticCurveTo(x + r * 0.6, low + 8, x, low + 9);
      ctx.quadraticCurveTo(x - r * 0.6, low + 8, x - r + 3, top);
      ctx.fill();
      ctx.fillStyle = CN.beak;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.66, low + 1);
      ctx.quadraticCurveTo(x, low + 8, x + r * 0.66, low + 1);
      ctx.quadraticCurveTo(x + r * 0.45, low + 14, x, low + 14);
      ctx.quadraticCurveTo(x - r * 0.45, low + 14, x - r * 0.66, low + 1);
      ctx.fill();
      ctx.fillStyle = CN.beak;
      ctx.beginPath();
      ctx.moveTo(x - r, top);
      ctx.quadraticCurveTo(x, top - 12, x + r, top);
      ctx.quadraticCurveTo(x, top + 9, x - r, top);
      ctx.fill();
      return;
    }
    ctx.fillStyle = CN.beak;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y - 11, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.6, y + 15, x, y + 16);
    ctx.quadraticCurveTo(x - r * 0.6, y + 15, x - r, y);
    ctx.fill();
    ctx.strokeStyle = CN.beakLine;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    const dip = mood === 'angry' ? -3 : 7;
    ctx.moveTo(x - r + 4, y + (mood === 'angry' ? 5 : 1));
    ctx.quadraticCurveTo(x, y + dip, x + r - 4, y + (mood === 'angry' ? 5 : 1));
    ctx.stroke();
  }

  /** Canh thuon: goc rong lien vai, dau tron nho dan. */
  protected override drawLimb(ctx: Ctx, sx: number, sy: number, px: number, py: number, squash: number, scale: number, side: number): void {
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);
    const root = 20;
    const mid = 19 * scale * (1 + squash * 0.1);
    const tip = 11 * scale * (1 + squash * 0.2);
    // Canh cong ra phia ngoai
    const bow = side * Math.min(12, len * 0.12);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    const wing = new Path2D();
    wing.moveTo(0, -root);
    wing.bezierCurveTo(len * 0.35, -mid - bow - 3, len * 0.75, -tip - bow * 0.6 - 3, len, -tip);
    wing.arc(len, 0, tip, -Math.PI / 2, Math.PI / 2);
    wing.bezierCurveTo(len * 0.75, tip - bow * 0.6 + 3, len * 0.35, mid - bow + 3, 0, root);
    wing.arc(0, 0, root, Math.PI / 2, -Math.PI / 2);
    wing.closePath();
    ctx.fillStyle = CN.coat;
    ctx.fill(wing);
    ctx.strokeStyle = CN.edge;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    // Net canh phia trong, tach canh khoi than
    const s = side;
    ctx.beginPath();
    ctx.moveTo(len * 0.12, s * (root - 2) * 0.94);
    ctx.bezierCurveTo(len * 0.4, s * (mid + 1) - bow, len * 0.75, s * (tip + 2) - bow * 0.6, len * 0.97, s * (tip - 0.5));
    ctx.stroke();
    ctx.restore();
  }
}
