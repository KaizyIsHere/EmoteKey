import type { KeiRenderer } from './keiRenderer';
import type { DaFeiYuLayout } from './dafeiyuRenderer';
import { ThuRenderer, P, at, nx, ny, oval, spin, type Ctx, type Mood } from './thuRenderer';

/**
 * Thu kieu long lanh (Kaizy): mat to co khoi sang, vien mau, bong mem. Ve hoan toan bang ma.
 * Mau tinh: scripts/ve_mau_thu3.py.
 */
type Stop = [number, string];

function lin(ctx: Ctx, y0: number, y1: number, stops: Stop[]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** Vet mau mem hinh bau duc; `rgb` dang "r, g, b". */
function soft(ctx: Ctx, x: number, y: number, a: number, b: number, rgb: string, alpha: number, core = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(a, b);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  if (core) g.addColorStop(core, `rgba(${rgb}, ${alpha * 0.62})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** Mang co khoi: nen, chi tiet cat theo mang, roi vien. */
function block(ctx: Ctx, path: Path2D, fill: string | CanvasGradient, line: string, inner?: () => void, w = 4.5): void {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (inner) {
    ctx.save();
    ctx.clip(path);
    inner();
    ctx.restore();
  }
  ctx.strokeStyle = line;
  ctx.lineWidth = w;
  ctx.stroke(path);
}

interface ShinyEyes {
  x: number;
  y: number;
  gap: number;
  rx: number;
  ry: number;
  dark: string;
  mid: string;
  light: string;
}

interface ShinyMouth {
  line: string;
  inside: string;
  tongue: string;
  /** Ve rang, goc toa do la giua mep tren cua mieng */
  teeth: (ctx: Ctx, half: number, open: number) => void;
}

abstract class LongLanhRenderer extends ThuRenderer {
  protected abstract readonly line: string;
  protected abstract readonly furTop: string;
  protected abstract readonly furLow: string;

  protected override drawLimb(ctx: Ctx, sx: number, sy: number, px: number, py: number, squash: number, scale: number, _side: number): void {
    const w = this.limb.width * 0.98 * scale;
    const up = py < sy;
    const ang = Math.atan2(py - sy, px - sx);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const fill = lin(ctx, Math.min(sy, py) - w / 2, Math.max(sy, py) + w / 2, [[0, this.furTop], [1, this.furLow]]);
    for (const [grow, color] of [[8.5, this.line], [0, fill]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w + grow;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(px, py, (w * 0.55) * (1 + squash * 0.16) + grow / 2, (w * 0.52) * (1 - squash * 0.14) + grow / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.translate(px, py);
    ctx.rotate(up ? ang + Math.PI * 1.5 : 0);
    ctx.strokeStyle = this.line;
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    for (const t of [-1, 0, 1]) {
      ctx.moveTo(t * w * 0.22, w * 0.34);
      ctx.lineTo(t * w * 0.22, w * 0.16);
    }
    ctx.stroke();
    ctx.restore();
  }

  protected blush(ctx: Ctx, x: number, y: number, gap: number, rgb: string): void {
    const s = 1 + this.blushLevel * 0.25;
    for (const d of [-1, 1]) soft(ctx, x + d * gap, y, 21 * s, 14 * s, rgb, 0.85, 0.55);
  }

  protected shinyEyes(ctx: Ctx, e: ShinyEyes, mood: Mood, blink: boolean): void {
    const now = performance.now();
    const gx = this.eyeGazeX * 1.1;
    const gy = this.eyeGazeY * 0.9;
    ctx.lineCap = 'round';
    for (const d of [-1, 1]) {
      ctx.save();
      // Ve theo mat phai, mat trai lat guong (rieng dom sang giu nguyen huong)
      ctx.translate(e.x + d * e.gap + gx, e.y + gy);
      ctx.strokeStyle = e.dark;
      ctx.fillStyle = e.dark;
      const { rx, ry } = e;
      ctx.beginPath();
      if (mood === 'laugh') {
        ctx.lineWidth = 6;
        ctx.moveTo(d * 13, -12);
        ctx.lineTo(-d * 11, 0);
        ctx.lineTo(d * 13, 12);
        ctx.stroke();
      } else if (mood === 'pet') {
        ctx.lineWidth = 6;
        ctx.moveTo(-17, 6);
        ctx.quadraticCurveTo(0, -17, 17, 6);
        ctx.moveTo(d * 17, 6);
        ctx.lineTo(d * 23, 2);
        ctx.stroke();
      } else if (mood === 'shy' || (blink && mood !== 'scared' && mood !== 'angry')) {
        ctx.lineWidth = 6;
        ctx.moveTo(-17, 1);
        ctx.quadraticCurveTo(0, 15, 17, 1);
        ctx.stroke();
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(d * 15, 4);
        ctx.lineTo(d * 23, 8);
        ctx.moveTo(d * 9, 8);
        ctx.lineTo(d * 14, 15);
        ctx.stroke();
      } else if (mood === 'scared') {
        const j = Math.sin(now * 0.09 + d) * 1.3;
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 4.5;
        ctx.ellipse(0, 0, rx, ry * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        oval(ctx, j, 1, 8, 9, e.mid);
        oval(ctx, j, 1, 4.6, 5.2, e.dark);
        oval(ctx, j - 2.6, -2.4, 2.4, 2.4, '#ffffff');
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(d * 17, -ry - 6);
        ctx.quadraticCurveTo(0, -ry - 13, -d * 11, -ry - 16);
        ctx.stroke();
      } else {
        const angry = mood === 'angry';
        const s = mood === 'joy' || mood === 'type' ? 1 + this.hit * 0.08 : 1;
        ctx.scale(s, s);
        ctx.save();
        if (angry) {
          ctx.moveTo(d * (rx + 8), -ry * 0.78);
          ctx.lineTo(-d * (rx + 4), -ry * 0.1);
          ctx.lineTo(-d * (rx + 4), ry + 6);
          ctx.lineTo(d * (rx + 8), ry + 6);
          ctx.closePath();
          ctx.clip();
        }
        oval(ctx, 0, 0, rx, ry, e.dark);
        ctx.fillStyle = lin(ctx, -ry * 0.72, ry * 0.96, [[0, e.dark], [0.42, e.mid], [1, e.light]]);
        ctx.beginPath();
        ctx.ellipse(0, ry * 0.12, rx * 0.86, ry * 0.84, 0, 0, Math.PI * 2);
        ctx.fill();
        oval(ctx, gx * 0.5, ry * 0.05 + gy * 0.4, rx * 0.44, ry * 0.46, e.dark);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.moveTo(-rx * 0.62, ry * 0.42);
        ctx.quadraticCurveTo(0, ry * 1.12, rx * 0.62, ry * 0.42);
        ctx.quadraticCurveTo(0, ry * 0.8, -rx * 0.62, ry * 0.42);
        ctx.fill();
        const tw = 1 + Math.sin(now * 0.004) * 0.05 + (mood === 'joy' ? 0.14 : 0);
        oval(ctx, -rx * 0.3, -ry * 0.4, rx * 0.38 * tw, ry * 0.32 * tw, '#ffffff', -0.26);
        oval(ctx, rx * 0.42, ry * 0.3, rx * 0.17 * tw, ry * 0.15 * tw, '#ffffff');
        oval(ctx, rx * 0.36, -ry * 0.5, rx * 0.1, ry * 0.09, '#ffffff');
        ctx.restore();
        ctx.beginPath();
        if (angry) {
          ctx.lineWidth = 6.5;
          ctx.moveTo(d * (rx + 2), -ry * 0.78);
          ctx.lineTo(-d * rx * 0.9, -ry * 0.14);
        } else {
          ctx.lineWidth = 4.2;
          ctx.moveTo(-d * rx * 0.74, -ry * 0.72);
          ctx.quadraticCurveTo(d * rx * 0.1, -ry * 1.36, d * rx * 0.96, -ry * 0.42);
          ctx.lineTo(d * rx * 1.3, -ry * 0.56);
          ctx.moveTo(d * rx * 0.86, -ry * 0.62);
          ctx.lineTo(d * rx * 1.14, -ry * 0.86);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  protected shinyMouth(ctx: Ctx, x: number, y: number, mood: Mood, m: ShinyMouth): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.25, 1.25);
    ctx.strokeStyle = m.line;
    ctx.fillStyle = m.inside;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    if (mood === 'scared') {
      const w = 11 + this.voice * 4;
      const t = 11 + this.voice * 9;
      ctx.moveTo(-w, 5);
      ctx.bezierCurveTo(-w * 0.7, -3, -w * 0.3, 4, 0, 1);
      ctx.bezierCurveTo(w * 0.3, -3, w * 0.7, 4, w, 2);
      ctx.bezierCurveTo(w + 2, t * 1.35, -w - 2, t * 1.35, -w, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (mood === 'angry') {
      const v = this.voice > 0.06 ? this.voice : 0;
      ctx.moveTo(-13, 9);
      ctx.quadraticCurveTo(0, -4, 13, 9);
      if (v) {
        ctx.bezierCurveTo(15, 12 + v * 14, -15, 12 + v * 14, -13, 9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    // Luc nghi van he mieng cuoi nhu mau
    const o = this.mouthOpen(mood);
    const open = mood === 'shy' ? 0 : Math.max(o.open, mood === 'calm' ? 8 : 9);
    const half = Math.max(7, o.half * 0.82);
    if (open > 1) {
      const p = new Path2D();
      // Mep tren trung khit net moi chu "w" ve o duoi
      const c = half * 0.95;
      p.moveTo(-c, 3.5);
      p.quadraticCurveTo(-c * 0.54, 3.5, 0, 0);
      p.quadraticCurveTo(c * 0.54, 3.5, c, 3.5);
      p.bezierCurveTo(c, 5 + open * 1.5, -c, 5 + open * 1.5, -c, 3.5);
      p.closePath();
      ctx.fill(p);
      ctx.save();
      ctx.clip(p);
      oval(ctx, 0, 3 + open * 1.12, half * 0.68, 2 + open * 0.34, m.tongue);
      m.teeth(ctx, half, open);
      ctx.restore();
      ctx.stroke(p);
    }
    const w = half * 1.85;
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w * 0.55, 7, 0, 0);
    ctx.quadraticCurveTo(w * 0.55, 7, w, 0);
    ctx.stroke();
    ctx.restore();
  }
}

// ==================== Tho tai cup doi dau tay ====================

const FUR = '#fffdfb';
let rabArt: Record<'body' | 'head' | 'tail' | 'ear' | 'earLine' | 'inner' | 'berry' | 'leaf' | 'nose', Path2D> | null = null;
const rabPaths = () => {
  if (rabArt) return rabArt;
  const ear = 'M164 57C126 32 76 48 52 102C34 144 30 190 46 211C62 228 86 214 91 186C95 156 100 128 114 104';
  rabArt = {
    body: P('M200 196C244 196 262 226 268 258C274 292 250 302 200 302S126 292 132 258C138 226 156 196 200 196Z'),
    head: P('M200 54C266 54 308 92 308 148C308 202 262 222 200 222S92 202 92 148C92 92 134 54 200 54Z'),
    tail: P('M262 262C262 240 284 230 298 238C314 230 332 242 328 258C340 270 332 290 316 290C304 302 282 300 276 290C262 288 256 274 262 262Z'),
    ear: P(`${ear}Q134 78 164 57Z`),
    earLine: P(`${ear}Q118 97 124 92`),
    inner: P('M106 76C82 84 62 114 53 148C46 176 46 194 55 201C67 205 77 190 80 168C84 138 92 116 107 95C114 85 115 74 106 76Z'),
    berry: P('M0 -14C18 -20 30 -8 24 8C20 20 8 26 0 28C-8 26 -20 20 -24 8C-30 -8 -18 -20 0 -14Z'),
    leaf: P('M0 -13C-8 -24 -20 -22 -24 -15C-16 -14 -14 -10 -12 -5C-7 -8 -4 -8 0 -3C4 -8 7 -8 12 -5C14 -10 16 -14 24 -15C20 -22 8 -24 0 -13Z'),
    nose: P('M191 174Q200 169 209 174Q207 183 200 185Q193 183 191 174Z'),
  };
  return rabArt;
};
const SEEDS: [number, number][] = [[-13, 5], [-3, -2], [8, 2], [16, -3], [-5, 13], [5, 15], [13, 10]];

export class RabbitRenderer extends LongLanhRenderer {
  protected readonly line = '#a9788f';
  protected readonly furTop = FUR;
  protected readonly furLow = '#f6dfe6';
  protected readonly limb = { color: '#fdf2f4', edge: '#a9788f', pawEdge: '#a9788f', width: 33 };
  protected readonly chinY = 216;
  protected readonly fistAt: { fear: [number, number]; rage: [number, number] } = { fear: [174, 236], rage: [98, 232] };
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: at(150, 236),
    shR: at(250, 236),
    eye: at(200, 148),
    crown: at(200, 30),
    head: at(200, 146),
    fishCrown: at(200, 66),
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: at(150, 152), coverR: at(250, 152), cheekL: nx(126), cheekR: nx(274), cheekY: ny(184), chin: at(228, 216),
  };
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[70, 142, 60, 172], [78, 196, 78, 226], [330, 142, 340, 172], [322, 196, 322, 226]],
    veins: [[262, 78, 20, 0.35, 0]],
  };

  /** Dau tay: nay theo phim, gian thi van xuong, het gian lai roi ve cho. */
  private berry = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, off: false };
  private berryKeyAt = -10000;
  /** Tai: lo xo rieng cho tre hon dau. */
  private ear = { lift: 0, v: 0 };
  private petted = false;

  public override update(dt: number, now: number, layout: DaFeiYuLayout): void {
    super.update(dt, now, layout);
    this.petted = layout.petEnergy > 0.25;
    const tapped = this.lastKeyAt !== this.berryKeyAt;
    this.berryKeyAt = this.lastKeyAt;
    const e = this.ear;
    if (tapped) e.v += 2.1;
    const want = this.fear * 0.8 + this.rage * 0.1 + (this.petted ? 0.16 : 0) + (this.moodTier === 2 ? 0.22 : 0);
    const h = Math.min(dt, 0.033);
    e.v += ((want - e.lift) * 190 - e.v * 13) * h;
    e.lift = Math.max(-0.14, Math.min(1.1, e.lift + e.v * h));

    const q = this.berry;
    if (this.rage > 0.5 && !q.off) Object.assign(q, { off: true, vx: 185, vy: -150 });
    if (q.off) {
      if (q.y < 380) {
        q.vy += 780 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.rot += 5.5 * dt;
      } else if (this.rage === 0) {
        Object.assign(q, { x: 0, y: -26, vx: 0, vy: 0, rot: 0, off: false });
      }
      return;
    }
    if (tapped && q.y > -3) q.vy = -85;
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
    const q = this.berry;
    return super.isAnimating() || q.off || q.y < 0 || q.vy < 0 || Math.abs(this.ear.v) > 0.02;
  }

  protected paintTorso(ctx: Ctx): void {
    const a = rabPaths();
    const wag = Math.sin(this.tail.wagPhaseX) * (0.06 + this.typingHeat * 0.12);
    spin(ctx, 262, 276, wag, () => {
      block(ctx, a.tail, lin(ctx, 234, 300, [[0, FUR], [1, this.furLow]]), this.line, () => soft(ctx, 298, 294, 44, 20, '217, 143, 174', 0.5, 0.6));
    });
    block(ctx, a.body, lin(ctx, 196, 302, [[0, FUR], [1, this.furLow]]), this.line, () => {
      oval(ctx, 200, 270, 40, 42, '#ffffff');
      soft(ctx, 200, 208, 74, 28, '199, 127, 159', 0.5, 0.6);
    });
  }

  private paintBerry(ctx: Ctx): void {
    if (this.strawHat) return;
    const a = rabPaths();
    const q = this.berry;
    const squish = q.off ? 0 : Math.max(0, this.hit - 0.75) * 0.3;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, 1 - (q.y - 170) / 70));
    ctx.translate(200 + q.x, 39 + q.y);
    ctx.rotate(-0.14 + q.rot + this.hairAng * 0.7);
    ctx.scale(1 + squish, 1 - squish);
    block(ctx, a.berry, lin(ctx, -16, 28, [[0, '#ff6b78'], [1, '#e0304f']]), '#a81f3c', () => soft(ctx, -11, -4, 9, 8, '255, 255, 255', 0.75), 4);
    for (const [x, y] of SEEDS) oval(ctx, x, y, 1.7, 2.5, '#ffe08a');
    block(ctx, a.leaf, '#7cc35a', '#4b8a38', undefined, 3.5);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.quadraticCurveTo(0, -20, 4, -23);
    ctx.stroke();
    ctx.restore();
  }

  protected paintHead(ctx: Ctx, mood: Mood, blink: boolean): void {
    const a = rabPaths();
    block(ctx, a.head, lin(ctx, 54, 222, [[0, FUR], [1, this.furLow]]), this.line, () => {
      soft(ctx, 200, 230, 120, 38, '229, 154, 184', 0.5, 0.6);
      soft(ctx, 200, 82, 70, 26, '255, 255, 255', 0.9);
    });
    for (const d of [-1, 1]) {
      ctx.save();
      if (d > 0) {
        ctx.translate(400, 0);
        ctx.scale(-1, 1);
      }
      spin(ctx, 138, 76, this.ear.lift - d * this.hairAng * 0.6, () => {
        ctx.fillStyle = lin(ctx, 44, 218, [[0, FUR], [0.3, '#fffbfa'], [1, '#f3d5df']]);
        ctx.fill(a.ear);
        ctx.fillStyle = lin(ctx, 76, 202, [[0, '#ffc4d4'], [1, '#f795b4']]);
        ctx.fill(a.inner);
        ctx.strokeStyle = 'rgba(255, 224, 233, 0.7)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(62, 178);
        ctx.bezierCurveTo(66, 148, 78, 118, 97, 92);
        ctx.stroke();
        ctx.strokeStyle = this.line;
        ctx.lineWidth = 4.5;
        ctx.stroke(a.earLine);
      });
      ctx.restore();
    }
    if (!this.berry.off) this.paintBerry(ctx);
    const lx = this.eyeGazeX * 1.3;
    const ly = this.eyeGazeY;
    this.blush(ctx, 200 + lx * 0.6, 184 + ly * 0.5, 74, '255, 111, 149');
    this.shinyEyes(ctx, { x: 200, y: 148, gap: 50, rx: 25, ry: 30, dark: '#4a1a36', mid: '#c2336f', light: '#ffb0c4' }, mood, blink);
    ctx.save();
    ctx.translate(lx, ly + Math.sin(performance.now() * 0.02) * this.hit * 1.2);
    block(ctx, a.nose, '#ef7d9c', '#a5506f', undefined, 2.6);
    this.shinyMouth(ctx, 200, 188.5, mood, {
      line: '#a5506f', inside: '#a8434f', tongue: '#ff9aa5',
      teeth: (c, _half, open) => {
        c.fillStyle = '#ffffff';
        c.fillRect(-3.8, 0, 7.6, 7 + open * 0.16);
      },
    });
    ctx.restore();
    if (this.berry.off) this.paintBerry(ctx);
  }
}
