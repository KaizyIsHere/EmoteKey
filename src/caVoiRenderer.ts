import mo from './assets/ca-voi/ca_voi_mo.webp';
import nham from './assets/ca-voi/ca_voi_nham.webp';
import cuoi from './assets/ca-voi/ca_voi_cuoi.webp';
import truoc from './assets/ca-voi/ca_voi_truoc.webp';
import dongtu from './assets/ca-voi/ca_voi_dongtu.webp';
import hocmat from './assets/ca-voi/ca_voi_hocmat.webp';
import tocL from './assets/ca-voi/ca_voi_tocL.webp';
import tocR from './assets/ca-voi/ca_voi_tocR.webp';
import chom from './assets/ca-voi/ca_voi_chom.webp';
import duoi from './assets/ca-voi/ca_voi_duoi.webp';
import may from './assets/ca-voi/ca_voi_may.webp';
import { KeiRenderer, drawEyeSpiral } from './keiRenderer';
import type { DaFeiYuLayout } from './dafeiyuRenderer';

const TAIL_DX = 9;
const TAIL_DY = -27;
export const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/**
 * Co ca voi (Bigfish), hinh cat boi scripts/tach_ca_voi.py. Ghi cong va giay phep: xem NOTICE.txt.
 * Ke thua nhip go / lo xo / anh mat cua Kei; rieng toc dai, duoi ca, dong tu va tay ao la cua nhan vat nay.
 */
export class CaVoiRenderer extends KeiRenderer {
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: [0.402, 0.662],
    shR: [0.606, 0.662],
    eye: [0.505, 0.507],
    crown: [0.505, 0.115],
    head: [0.505, 0.4],
    fishCrown: [0.505, 0.17],
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: [0.396, 0.515],
    coverR: [0.614, 0.515],
    cheekL: 0.365,
    cheekR: 0.645,
    cheekY: 0.565,
    chin: [0.56, 0.61],
  };
  protected override readonly armExtra: number = 22;
  protected override readonly swirlEyes: boolean = true;
  protected override get nosePoint(): [number, number] {
    return [this.mouth.x / 224, (this.mouth.y - 5) / 278];
  }
  /** Toc dai xoa hai ben ban phim nen khong cat ngang o mep tren. */
  protected override readonly clipLine: number = 0.3;
  protected readonly sources: Record<'mo' | 'nham' | 'cuoi' | 'truoc' | 'hocmat', string> & { layers: Record<string, string> } = {
    mo, nham, cuoi, truoc, hocmat, layers: { tocL, tocR, chom, duoi, dongtu, may },
  };
  protected readonly ink: string = '#17182f';
  protected readonly mouth = { x: 112.6, y: 158, tilt: 0, scale: 1 };
  /** true: mieng hong mem nhu Kei thay cho mieng net vien. */
  protected readonly softMouth: boolean = false;
  /** Tam hai dong tu va vach chia trai/phai (toa do sprite 224x278). */
  protected readonly eyes: { readonly L: readonly [number, number]; readonly R: readonly [number, number]; readonly split: number } = {
    L: [88.8, 141], R: [137.6, 141], split: 114,
  };
  private layers: Record<string, HTMLImageElement> | null = null;
  private loaded = false;
  private irisBox: { dx: number; dy: number; r: number } | null = null;
  private blank: HTMLImageElement | null = null;

  protected override metrics(layout: DaFeiYuLayout) {
    const m = super.metrics(layout);
    // Vai cao hon Kei: ngoi thap xuong sau ban phim de tay voi toi phim.
    // Cam chuot: nghieng it hon Kei, neu khong vay loi ra ngoai mep trai ban phim.
    return { ...m, baseCharY: m.baseCharY + 14, typingShiftAmp: m.typingShiftAmp + 5, mouseShiftTyping: m.mouseShiftTyping + 26, mouseShiftIdle: m.mouseShiftIdle + 26 };
  }

  protected override ensureSprites() {
    if (!this.sprites) {
      const mk = (src: string) => Object.assign(new Image(), { decoding: 'async', src });
      const idle = mk(this.sources.mo);
      this.sprites = { idle, blink: mk(this.sources.nham), shy: idle, happy: mk(this.sources.cuoi) };
      this.frontImg = mk(this.sources.truoc);
      this.eyeMaskImg = mk(this.sources.hocmat);
      this.layers = Object.fromEntries(Object.entries(this.sources.layers).map(([k, src]) => [k, mk(src)]));
      // Lop `so`: ca khuon mat khi so, thay cho cach co nho con nguoi
      this.scaredImg = this.layers.so ?? null;
    }
    // Chua du lop thi chua ve gi, tranh luc mo app thieu dong tu hoac thieu toc.
    if (!this.ready()) {
      const b = (this.blank ??= new Image());
      return { idle: b, blink: b, shy: b, happy: b };
    }
    return this.sprites;
  }

  protected override ready(): boolean {
    if (this.loaded) return true;
    if (!this.sprites || !this.layers || !this.frontImg || !this.eyeMaskImg) return false;
    const all = [...Object.values(this.sprites), ...Object.values(this.layers), this.frontImg, this.eyeMaskImg];
    this.loaded = all.every((img) => img.complete && img.naturalWidth > 0);
    return this.loaded;
  }

  public override releaseSprites(): void {
    super.releaseSprites();
    this.layers = null;
    this.loaded = false;
    this.irisBox = null;
  }

  protected override drawBackHair(ctx: CanvasRenderingContext2D): void {
    const wag = Math.sin(this.tail.wagPhaseX);
    const sway = Math.sin(this.tail.wagPhaseY * 0.5) * 0.008;
    const bits = [
      ['tocL', 52, 150, clamp(this.hairAng * 0.42 + this.hit * 0.03 + sway, 0.1)],
      ['tocR', 174, 150, clamp(this.hairAng * 0.42 - this.hit * 0.03 + sway, 0.1)],
      ['chom', 112.6, 34, clamp(this.hairAng * 1.3 + sway * 2, 0.24)],
      ['duoi', 126, 254, clamp(wag * (0.05 + this.typingHeat * 0.05) + this.tail.phase * 0.1 - this.hairAng * 0.3, 0.15)],
    ] as const;
    for (const [name, px, py, ang] of bits) {
      // Nang duoi len khoi ban phim
      this.drawLayer(ctx, name, px, py, ang, name === 'duoi' ? TAIL_DX : 0, name === 'duoi' ? TAIL_DY : 0);
    }
  }

  protected layerImage(name: string): HTMLImageElement | null {
    const img = this.layers?.[name];
    return img?.complete && img.naturalWidth > 0 ? img : null;
  }

  /** Ve mot lop roi, xoay quanh (px, py). */
  protected drawLayer(ctx: CanvasRenderingContext2D, name: string, px: number, py: number, ang: number, dx = 0, dy = 0): void {
    const img = this.layers?.[name];
    if (!img?.complete || img.naturalWidth <= 0) return;
    ctx.save();
    ctx.translate(px + dx, py + dy);
    ctx.rotate(ang);
    ctx.drawImage(img, -px, -py, 224, 278);
    ctx.restore();
  }

  /** Mau da quanh mat va long may, dung khi cau may / nhuong may. */
  protected readonly skin: string = '#fbe2d6';
  protected readonly browInk: string = '#1d1c3a';
  // Gan do nam tren toc, chua mat va long may
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[40, 72, 25, 102], [20, 150, 25, 184], [186, 74, 200, 104], [204, 150, 194, 184]],
    veins: [[158, 70, 19, 0.35, 0], [38, 150, 12, -0.1, 1.6]],
  };
  protected override readonly veinInks: KeiRenderer['veinInks'] = [[0.66, '#ffffff'], [0.46, '#c81e23'], [0.28, '#ff636c']];

  /** Tam hai long may (trung cho long may ve san tren hinh). */
  protected readonly brows: { readonly L: readonly [number, number]; readonly R: readonly [number, number] } = { L: [85, 112], R: [133.5, 111] };

  /** Xoa long may cu roi ve lai theo cam xuc. */
  protected drawFeelingBrows(ctx: CanvasRenderingContext2D, erase = true): void {
    const angry = this.rage > 0.5;
    if (erase) this.drawLayer(ctx, 'may', 0, 0, 0);
    ctx.fillStyle = this.browInk;
    for (const [side, [x, y]] of [[-1, this.brows.L], [1, this.brows.R]] as const) {
      ctx.save();
      ctx.translate(x, y + (angry ? 4 : 0.5));
      ctx.scale(side, 1);
      ctx.rotate(angry ? -0.4 : 0.34);
      const arch = angry ? 1 : 3;
      ctx.beginPath();
      ctx.moveTo(-8.6, 0.9);
      ctx.quadraticCurveTo(-1, -arch - 1.4, 9, 0.9);
      ctx.quadraticCurveTo(-1, 2 - arch, -8.6, 0.9);
      ctx.fill();
      ctx.restore();
    }
  }

  /** Mieng khi so (meu, mep duoi run) / tuc (ha to, lo rang; nin thi meu). */
  private drawFeelingMouth(ctx: CanvasRenderingContext2D, x: number, y: number): boolean {
    const angry = this.rage > 0.5;
    if (!angry && this.fear <= 0.5) return false;
    const v = this.voice;
    if (angry && v <= 0.06) {
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(x - 4.6, y + 1.4);
      ctx.quadraticCurveTo(x, y - 3.6, x + 4.6, y + 1.4);
      ctx.stroke();
      return true;
    }
    const top = y - 4.6;
    const w = angry ? 5.4 + v * 2 : 4.4 + v * 1.2;
    const h = angry ? 5 + v * 4.6 : 4.2 + v * 3.6;
    const m = new Path2D();
    m.moveTo(x - w * 0.6, top + 0.6);
    m.quadraticCurveTo(x, top - 1.6, x + w * 0.6, top + 0.6);
    m.bezierCurveTo(x + w, top + h * 0.35, x + w * 1.2, top + h, x + w * 0.75, top + h);
    if (angry) m.quadraticCurveTo(x, top + h * 0.88, x - w * 0.75, top + h);
    else {
      const wob = 1.5 * Math.sin(performance.now() * 0.05);
      m.quadraticCurveTo(x + w * 0.36, top + h - 1 + wob, x, top + h - 0.4);
      m.quadraticCurveTo(x - w * 0.36, top + h - 1 - wob, x - w * 0.75, top + h);
    }
    m.bezierCurveTo(x - w * 1.2, top + h, x - w, top + h * 0.35, x - w * 0.6, top + 0.6);
    m.closePath();
    ctx.fillStyle = '#8f3049';
    ctx.fill(m);
    ctx.save();
    ctx.clip(m);
    ctx.fillStyle = '#f59aa5';
    ctx.beginPath();
    ctx.ellipse(x, top + h * 1.02, w * 0.62, h * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    if (angry) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - w, top - 2, w * 2, 4);
    }
    ctx.restore();
    ctx.stroke(m);
    return true;
  }

  protected override drawExpression(
    ctx: CanvasRenderingContext2D,
    mood: 'calm' | 'type' | 'joy' | 'laugh' | 'pet' | 'shy' | 'think',
  ): void {
    const { x, y, tilt, scale } = this.mouth;
    const h = this.hit;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    if (this.softMouth) {
      this.drawSoftMouth(ctx, mood, x, y);
      ctx.restore();
      if (this.rage > 0.5 || (this.fear > 0.5 && !this.scaredImg)) this.drawFeelingBrows(ctx);
      return;
    }
    ctx.strokeStyle = '#5a2f42';
    ctx.lineWidth = 1.35;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (this.drawFeelingMouth(ctx, x, y)) {
      ctx.restore();
      if (this.rage > 0.5 || !this.scaredImg) this.drawFeelingBrows(ctx);
      return;
    }
    let open = 0;
    let half = 4.5;
    if (mood === 'laugh') {
      open = 8.5 + h * 3;
      half = 7;
    } else if (mood === 'joy') {
      open = 5 + h * 4;
      half = 5.6;
    } else if (mood === 'pet') {
      open = 4.2;
      half = 5;
    } else if (mood === 'type' && h > 0.25) {
      open = 1.2 + h * 5;
      half = 3.4;
    }
    const say = this.voiceMouth(9.5, 3.4, 6.2);
    if (say) ({ open, half } = say);
    ctx.beginPath();
    if (open > 0) {
      const top = y - 3.4;
      ctx.moveTo(x - half, top);
      ctx.quadraticCurveTo(x, top + 1.2, x + half, top);
      ctx.bezierCurveTo(x + half, top + open * 1.25, x - half, top + open * 1.25, x - half, top);
      ctx.closePath();
      ctx.fillStyle = '#a8465e';
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#f59aa5';
      ctx.beginPath();
      ctx.ellipse(x, top + open, half * 0.7, open * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(x - half, top);
      ctx.quadraticCurveTo(x, top + 1.2, x + half, top);
      ctx.bezierCurveTo(x + half, top + open * 1.25, x - half, top + open * 1.25, x - half, top);
    } else if (mood === 'shy' || mood === 'think') {
      ctx.moveTo(x - 4, y);
      ctx.quadraticCurveTo(x - 2, y - 2.4, x, y - 0.6);
      ctx.quadraticCurveTo(x + 2, y + 1.2, x + 4, y - 0.8);
    } else {
      ctx.moveTo(x - 3.6, y - 1.6);
      ctx.quadraticCurveTo(x, y + 1.6, x + 3.6, y - 1.6);
    }
    ctx.stroke();
    ctx.restore();
  }

  protected override get emoteDizzy(): boolean {
    return this.softMouth && this.swirling;
  }

  protected override get swirling(): boolean {
    return this.acting('dizzy');
  }

  /** Do con mat trai trong lop dongtu, de dat xoan oc dung tam va dung co. Lech tinh theo diem `eyeL`. */
  private measureIris(iris: HTMLImageElement): { dx: number; dy: number; r: number } {
    const [ex, ey] = this.eyes.L;
    const c = Object.assign(document.createElement('canvas'), { width: 224, height: 278 });
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return { dx: 0, dy: 0, r: 12 };
    g.drawImage(iris, 0, 0, 224, 278);
    const px = g.getImageData(0, 0, 224, 278).data;
    let [x0, x1, y0, y1] = [224, 0, 278, 0];
    for (let y = 0; y < 278; y++) {
      for (let x = 0; x < this.eyes.split; x++) {
        if (px[(y * 224 + x) * 4 + 3] < 128) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
    }
    if (x1 <= x0) return { dx: 0, dy: 0, r: 12 };
    return { dx: (x0 + x1) / 2 - ex, dy: (y0 + y1) / 2 + (y1 - y0) * 0.04 - ey, r: (x1 - x0) * 0.425 };
  }

  protected override renderLiveEyes(ctx: CanvasRenderingContext2D, gazeX: number, gazeY: number, sparkle = false): void {
    const mask = this.eyeMaskImg;
    // Lop saomat: dong tu khong co dom sang, de ngoi sao khong chong len dom cu
    const starry = sparkle && this.fear <= 0.5 && this.rage <= 0.5 ? this.layerImage('saomat') : null;
    const iris = starry ?? this.layers?.dongtu;
    if (!mask?.complete || mask.naturalWidth <= 0 || !iris?.complete || iris.naturalWidth <= 0) return;
    const c = (this.eyeCanvas ??= Object.assign(document.createElement('canvas'), { width: 672, height: 834 }));
    const e = c.getContext('2d');
    if (!e) return;
    const gx = clamp(gazeX * 0.62, 2.8);
    const gy = clamp(gazeY * 0.5, 1.8) - this.hit * 0.8;
    const scared = this.fear > 0.5;
    const angry = !scared && this.rage > 0.5;
    // So: dong tu co lai va run
    const s = (1 + this.hit * 0.07) * (scared ? 0.56 : angry ? 0.86 : 1);
    const jit = scared ? Math.sin(performance.now() * 0.09) * 0.7 : 0;
    e.setTransform(1, 0, 0, 1, 0, 0);
    e.globalCompositeOperation = 'source-over';
    e.clearRect(0, 0, 672, 834);
    const { split } = this.eyes;
    if (this.swirling && !this.emoteDizzy) {
      // Choang: thay dong tu bang hai vong xoay tron oc
      e.setTransform(3, 0, 0, 3, 0, 0);
      e.lineCap = 'round';
      e.strokeStyle = this.ink;
      e.lineWidth = 2.1;
      for (const [side, [ex, ey]] of [[1, this.eyes.L], [-1, this.eyes.R]] as const) {
        const spin = performance.now() * 0.009;
        e.beginPath();
        for (let k = 0; k <= 60; k++) {
          const a = (k / 60) * Math.PI * 5;
          const r = 0.6 + (k / 60) * 10;
          e.lineTo(ex + Math.cos(side * (a + spin)) * r, ey + Math.sin(side * (a + spin)) * r);
        }
        e.stroke();
      }
      e.globalCompositeOperation = 'destination-in';
      e.drawImage(mask, 0, 0, 224, 278);
      ctx.drawImage(c, 0, 0, 224, 278);
      return;
    }
    for (const [i, [ex, ey]] of [this.eyes.L, this.eyes.R].entries()) {
      e.setTransform(3, 0, 0, 3, 0, 0);
      e.save();
      e.translate(ex + gx * (scared ? 0.5 : 1) + jit, ey + gy);
      e.scale(s, s);
      const x0 = i ? split : 0;
      const w = i ? 224 - split : split;
      e.drawImage(iris, x0 * 4, 0, w * 4, 1112, x0 - ex, -ey, w, 278);
      if (this.emoteDizzy) {
        const b = (this.irisBox ??= this.measureIris(iris));
        drawEyeSpiral(e, b.dx * (i ? -1 : 1), b.dy, b.r);
      } else if (sparkle && !scared && !angry) {
        e.fillStyle = '#ffffff';
        for (const [px, py, r] of [[0.5, -2.5, 5.6], [4.6, 4.6, 2.6]] as const) {
          e.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            const q = (k % 2 ? 0.32 : 1) * r * (1 + this.hit * 0.25);
            e.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q);
          }
          e.fill();
        }
      }
      e.restore();
    }
    e.setTransform(3, 0, 0, 3, 0, 0);
    if (angry && !this.layers?.tuc) {
      // Mi mat xech xuong phia song mui
      e.lineCap = 'round';
      for (const [side, [ex, ey]] of [[-1, this.eyes.L], [1, this.eyes.R]] as const) {
        const outY = ey - 10;
        const inY = ey - 1.5;
        e.beginPath();
        e.moveTo(ex + side * 18, outY);
        e.lineTo(ex - side * 18, inY);
        e.lineTo(ex - side * 18, ey - 30);
        e.lineTo(ex + side * 18, ey - 30);
        e.closePath();
        e.fillStyle = this.skin;
        e.fill();
        e.beginPath();
        e.moveTo(ex + side * 18, outY);
        e.lineTo(ex - side * 18, inY);
        e.strokeStyle = this.ink;
        e.lineWidth = 3;
        e.stroke();
      }
    }
    e.globalCompositeOperation = 'destination-in';
    e.drawImage(mask, 0, 0, 224, 278);
    ctx.drawImage(c, 0, 0, 224, 278);
  }

  protected readonly longCloth = { sleeve: '#383763', trim: '#e8d3b0' };

  /** Tay ao lien tu vai, vien mau va dien ren trang o co tay. */
  protected override drawSleeve(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    side: 'left' | 'right',
    maxLen: number,
  ): void {
    if (!this.ready()) return;
    const { ux, uy, len } = this.handPoint(sx, sy, tx, ty, maxLen);
    const nx = -uy;
    const ny = ux;
    const wrist = Math.max(8, len - 11);
    const wx = sx + ux * wrist;
    const wy = sy + uy * wrist;
    const r0 = 8;
    const r1 = 11;
    const bow = (side === 'left' ? 1 : -1) * Math.min(7, len * 0.09);
    const mx = (sx + wx) * 0.5 + nx * bow;
    const my = (sy + wy) * 0.5 + ny * bow;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.6;
    ctx.fillStyle = '#f7f3f7';
    for (const k of [-1, 1, 0]) {
      ctx.beginPath();
      ctx.arc(wx + ux * 2 + nx * k * 7.6, wy + uy * 2 + ny * k * 7.6, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(sx + nx * r0, sy + ny * r0);
    ctx.quadraticCurveTo(mx + nx * 10, my + ny * 10, wx + nx * r1, wy + ny * r1);
    ctx.lineTo(wx - nx * r1, wy - ny * r1);
    ctx.quadraticCurveTo(mx - nx * 10, my - ny * 10, sx - nx * r0, sy - ny * r0);
    ctx.arc(sx, sy, r0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
    ctx.closePath();
    ctx.fillStyle = this.longCloth.sleeve;
    ctx.fill();
    ctx.stroke();
    if (wrist > 26) {
      const bx = wx - ux * 9;
      const by = wy - uy * 9;
      ctx.strokeStyle = this.longCloth.trim;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(bx + nx * 9.2, by + ny * 9.2);
      ctx.lineTo(bx - nx * 9.2, by - ny * 9.2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      for (const k of [-4.4, 4.4]) {
        ctx.beginPath();
        ctx.arc(wx - ux * 4.4 + nx * k, wy - uy * 4.4 + ny * k, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  protected override drawHand(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    side: 'left' | 'right',
    squash: number,
    maxLen: number,
    scale = 1,
  ): void {
    if (!this.ready()) return;
    const { px, py, uy } = this.handPoint(sx, sy, tx, ty, maxLen);
    const inward = side === 'left' ? -1 : 1;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(uy < 0 ? Math.PI + inward * 0.2 : inward * 0.25);
    ctx.scale(scale * (1 + squash * 0.14), scale * (1 - squash * 0.12));
    ctx.fillStyle = '#fde9e0';
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(243, 170, 160, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 5.4, 7, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (const x of [-3.3, 3.3]) {
      ctx.moveTo(x, 5);
      ctx.lineTo(x, 9.8);
    }
    ctx.stroke();
    ctx.restore();
  }
}
