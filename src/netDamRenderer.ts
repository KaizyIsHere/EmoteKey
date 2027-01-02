import type { KeiRenderer } from './keiRenderer';
import type { DrawStep, PackDraw } from './character';
import { ThuRenderer, P, at, nx, ny, oval, spin, type Ctx, type Mood } from './thuRenderer';

/**
 * Nhan vat chibi net dam ve bang so lieu: net, mau va vi tri nam trong `nhan-vat.json` cua goi (`draw`), app chi giu cach ve.
 * packs.rs da kiem tra so lieu. Toa do `frame`, `eyes`, `mouthY`, `paths` theo ban ve cua goi; con lai theo khung ngang 400, day than 300.
 */
const INK = '#212121';
const LINE = 9.5;

abstract class NetDamRenderer extends ThuRenderer {
  /** Khung anh mau: truc doc giua, day than, ti le ra toa do art. */
  protected abstract readonly frame: { readonly cx: number; readonly by: number; readonly s: number };
  protected abstract readonly eyeAt: { readonly y: number; readonly gap: number };
  protected abstract readonly mouthY: number;
  protected abstract readonly sleeve: { readonly color: string; readonly cuff?: string };
  protected abstract readonly limb: { color: string; edge: string; pawEdge: string; width: number };
  protected override readonly reach: number = 166;
  protected override readonly elbowOff: readonly [number, number] = [36, 62];

  protected abstract torso(ctx: Ctx): void;
  protected abstract head(ctx: Ctx, mood: Mood): void;

  private inFrame(ctx: Ctx, draw: () => void): void {
    const f = this.frame;
    ctx.save();
    ctx.translate(200, 300);
    ctx.scale(f.s, f.s);
    ctx.translate(-f.cx, -f.by);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    draw();
    ctx.restore();
  }

  /** Mang mau + vien dam. */
  protected part(ctx: Ctx, path: Path2D, fill: string | null, w = LINE, line = INK): void {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (w) {
      ctx.strokeStyle = line;
      ctx.lineWidth = w;
      ctx.stroke(path);
    }
  }

  /** Ve ben trai roi lat guong sang phai. */
  protected both(ctx: Ctx, draw: (d: number) => void): void {
    for (const d of [-1, 1]) {
      ctx.save();
      if (d > 0) {
        ctx.translate(this.frame.cx * 2, 0);
        ctx.scale(-1, 1);
      }
      draw(d);
      ctx.restore();
    }
  }

  protected paintTorso(ctx: Ctx): void {
    this.inFrame(ctx, () => this.torso(ctx));
  }

  protected paintHead(ctx: Ctx, mood: Mood, blink: boolean): void {
    this.inFrame(ctx, () => {
      this.head(ctx, mood);
      const x = this.frame.cx + this.eyeGazeX * 2;
      const y = this.eyeGazeY * 1.5;
      if (this.blushLevel > 0.05 || mood === 'pet' || mood === 'laugh' || mood === 'angry') {
        ctx.save();
        ctx.globalAlpha *= Math.min(0.75, 0.35 + this.blushLevel * 0.5);
        for (const d of [-1, 1]) oval(ctx, x + d * (this.eyeAt.gap + 12), this.eyeAt.y + y + 29, 13, 7.5, '#ff9d9d');
        ctx.restore();
      }
      this.pillEyes(ctx, x, this.eyeAt.y + y, mood, blink);
      this.lineMouth(ctx, x, this.mouthY + y, mood);
    });
  }

  /** Da mat; so thi tran tai xanh. */
  protected skin(ctx: Ctx, path: Path2D, top: number): void {
    this.part(ctx, path, this.limb.color, 0);
    if (this.fear <= 0) return;
    ctx.save();
    ctx.clip(path);
    ctx.globalAlpha *= this.fear;
    const g = ctx.createLinearGradient(0, top, 0, top + 92);
    g.addColorStop(0, 'rgba(92, 128, 190, 0.75)');
    g.addColorStop(1, 'rgba(92, 128, 190, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top - 10, 420, 110);
    ctx.restore();
  }

  private pillEyes(ctx: Ctx, x: number, y: number, mood: Mood, blink: boolean): void {
    const now = performance.now();
    ctx.strokeStyle = INK;
    for (const d of [-1, 1]) {
      const ex = x + d * this.eyeAt.gap;
      ctx.lineWidth = 9;
      ctx.beginPath();
      if (mood === 'laugh') {
        // "> <" gon, canh hoi cong cho mem
        ctx.lineWidth = 8.5;
        ctx.moveTo(ex + d * 11, y - 11);
        ctx.quadraticCurveTo(ex + d * 2, y - 6, ex - d * 10, y);
        ctx.quadraticCurveTo(ex + d * 2, y + 6, ex + d * 11, y + 11);
      } else if (mood === 'pet') {
        ctx.moveTo(ex - 14, y + 6);
        ctx.quadraticCurveTo(ex, y - 16, ex + 14, y + 6);
      } else if (mood === 'scared') {
        // So: mat co lai thanh cham run run, may nhuong len
        oval(ctx, ex + Math.sin(now * 0.09 + d) * 1.5, y + 3, 7, 8.5, INK);
        ctx.lineWidth = 7.5;
        ctx.moveTo(ex + d * 15, y - 15);
        ctx.quadraticCurveTo(ex + d * 3, y - 19, ex - d * 8, y - 27);
      } else if (mood === 'shy' || (blink && mood !== 'angry')) {
        ctx.moveTo(ex - 13, y + 3);
        ctx.quadraticCurveTo(ex, y + 13, ex + 13, y + 3);
      } else if (mood === 'angry') {
        // Tuc: may day chup xuong, mat bi che nua tren
        ctx.lineWidth = 12;
        ctx.moveTo(ex, y + 1);
        ctx.lineTo(ex, y + 12);
        ctx.stroke();
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(ex + d * 17, y - 19);
        ctx.lineTo(ex - d * 17, y - 5);
      } else {
        const tall = 12 + (mood === 'joy' ? 2 : 0) + this.hit * 2.5;
        ctx.lineWidth = 12;
        ctx.moveTo(ex, y - tall);
        ctx.lineTo(ex, y + tall);
      }
      ctx.stroke();
    }
  }

  private lineMouth(ctx: Ctx, x: number, y: number, mood: Mood): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#9c2f3c';
    ctx.lineWidth = 7;
    const v = this.voice > 0.06 ? this.voice : 0;
    const o = this.mouthOpen(mood);
    let m: Path2D | null = null;
    let low = 0;
    if (mood === 'scared') {
      // Mieng mep song, ha ra theo giong
      const t = 12 + this.voice * 14;
      const j = Math.sin(performance.now() * 0.05) * 1.2;
      low = t;
      m = P(
        `M-19 ${4 + j}Q-13 ${-5 - j} -6.5 0T6.5 0T19 ${4 - j}` +
          `Q20 ${t + 3} 12 ${t + 2}Q6 ${t - 3 + j} 0 ${t + 2}T-12 ${t + 2}Q-20 ${t + 3} -19 ${4 + j}Z`,
      );
    } else if (mood === 'angry' && v) {
      // Quat: mieng hinh thang, duoi rong hon tren
      const h = 14 + v * 15;
      low = h;
      m = P(`M-10 -3Q0 -7 10 -3L19 ${h - 3}Q20 ${h + 3} 13 ${h + 2}Q0 ${h - 2} -13 ${h + 2}Q-20 ${h + 3} -19 ${h - 3}Z`);
    } else if (mood !== 'angry' && mood !== 'shy' && o.open > 1) {
      const h = Math.max(11, o.half * 1.25);
      low = 2 + o.open * 1.5;
      m = P(`M${-h} -2Q0 3 ${h} -2C${h} ${o.open * 2} ${-h} ${o.open * 2} ${-h} -2Z`);
    }
    if (m) {
      ctx.fill(m);
      ctx.save();
      ctx.clip(m);
      if (low > 11 && mood !== 'scared') oval(ctx, 0, low + 2, 11, low * 0.34, '#ff9a9a');
      ctx.restore();
      ctx.stroke(m);
    } else {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      if (mood === 'angry') {
        ctx.moveTo(-13, 5);
        ctx.quadraticCurveTo(0, -8, 13, 5);
      } else {
        ctx.moveTo(-12, -1);
        ctx.quadraticCurveTo(0, 9, 12, -1);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  protected override drawUpperArm(ctx: Ctx, sx: number, sy: number, ex: number, ey: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    for (const [lw, color] of [[28, INK], [28 - 12.4, this.sleeve.color]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Ong tay loe, ban tay tron nho tho ra. */
  protected override drawLimb(ctx: Ctx, sx: number, sy: number, px: number, py: number, squash: number, scale: number, _side: number): void {
    const len = Math.max(8, Math.hypot(px - sx, py - sy));
    const cuff = Math.max(len * 0.5, len - 21 * scale);
    const w = scale * (1 + squash * 0.12);
    const ink = 6.2 * scale;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.atan2(py - sy, px - sx));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [lw, color] of [[27 * w, INK], [27 * w - ink * 2, this.limb.color]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(cuff - 4, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
    }
    const r0 = 10 * scale;
    const r1 = 17 * w;
    const arm = new Path2D();
    arm.moveTo(-3, -r0);
    arm.lineTo(cuff, -r1);
    arm.quadraticCurveTo(cuff + 5 * scale, 0, cuff, r1);
    arm.lineTo(-3, r0);
    ctx.fillStyle = this.sleeve.color;
    ctx.fill(arm);
    if (this.sleeve.cuff) {
      ctx.save();
      ctx.clip(arm);
      ctx.strokeStyle = this.sleeve.cuff;
      ctx.lineWidth = 17 * scale;
      ctx.beginPath();
      ctx.moveTo(cuff, -r1 - 4);
      ctx.quadraticCurveTo(cuff + 5 * scale, 0, cuff, r1 + 4);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = ink;
    ctx.stroke(arm);
    ctx.restore();
  }
}

export function createDrawnRenderer(d: PackDraw): KeiRenderer {
  const paths = Object.fromEntries(Object.entries(d.paths).map(([name, path]) => [name, P(path)]));
  const p = d.points;

  class DrawnRenderer extends NetDamRenderer {
    protected readonly frame = d.frame;
    protected readonly eyeAt = d.eyes;
    protected readonly mouthY = d.mouthY;
    protected readonly limb = { color: d.skin, edge: INK, pawEdge: INK, width: 26 };
    protected readonly sleeve = { color: d.sleeve, cuff: d.cuff };
    protected readonly chinY = d.chinY;
    protected readonly fistAt = d.fists;
    protected override readonly anchors: KeiRenderer['anchors'] = {
      shL: at(...p.shoulderL), shR: at(...p.shoulderR), eye: at(...p.eye), crown: at(...p.crown), head: at(...p.head), fishCrown: at(...p.fishCrown),
    };
    protected override readonly face: KeiRenderer['face'] = {
      coverL: at(...p.coverL), coverR: at(...p.coverR), cheekL: nx(p.cheekL[0]), cheekR: nx(p.cheekR[0]), cheekY: ny(p.cheekL[1]), chin: at(...p.chin),
    };
    protected override readonly marks: KeiRenderer['marks'] = d.marks;

    protected torso(ctx: Ctx): void {
      this.run(ctx, d.torso, 'calm', 1);
    }

    protected head(ctx: Ctx, mood: Mood): void {
      this.run(ctx, d.head, mood, 1);
    }

    /** `side` la -1 / 1 khi dang ve trong `mirror`. */
    private run(ctx: Ctx, steps: readonly DrawStep[], mood: Mood, side: number): void {
      for (const s of steps) {
        if (s.do === 'part') this.part(ctx, paths[s.path], s.fill ?? null, s.w, s.line);
        else if (s.do === 'skin') this.skin(ctx, paths[s.path], s.top);
        else if (s.do === 'oval') oval(ctx, s.x, s.y, s.a, s.b, s.fill);
        else if (s.do === 'mirror') this.both(ctx, (k) => this.run(ctx, s.steps, mood, k));
        else if (s.do === 'clip') {
          ctx.save();
          ctx.clip(paths[s.path]);
          this.run(ctx, s.steps, mood, side);
          ctx.restore();
        } else if (s.do === 'spin') {
          const b = s.by;
          const ang =
            (b.hair ?? 0) * this.hairAng * side +
            (b.hit ?? 0) * this.hit +
            (b.fear ?? 0) * this.fear +
            (b.rage ?? 0) * this.rage +
            (b.wag ?? 0) * Math.sin(this.tail.wagPhaseX) * (0.5 + this.typingHeat) +
            (mood === 'pet' ? (b.pet ?? 0) : mood === 'laugh' ? (b.laugh ?? 0) : 0);
          spin(ctx, s.x, s.y, ang, () => this.run(ctx, s.steps, mood, side));
        }
      }
    }
  }
  return new DrawnRenderer();
}
