import type { KeiRenderer } from './keiRenderer';
import { CaVoiRenderer, clamp } from './caVoiRenderer';
import { fanImageUrl, type FanPackId } from './character';

function packSources(id: FanPackId, extra: string[] = []) {
  const u = (part: string) => fanImageUrl(id, part);
  const layers = Object.fromEntries(['tocL', 'tocR', 'dongtu', 'may', 'tuc', 'saomat', ...extra].map((part) => [part, u(part)]));
  return { mo: u('mo'), nham: u('nham'), cuoi: u('cuoi'), truoc: u('truoc'), hocmat: u('hocmat'), layers };
}

/**
 * Miku va Teto: nhan vat fan, hinh do Kaizy tao, cat boi scripts/tach_vocaloid.py. Hinh nam trong goi tai rieng (character.ts), kem GHI-CONG.txt.
 * Dung chung khung voi Co ca voi; rieng hai bim toc rong hon khung va tay ao loe la cua hai ban nay.
 */
abstract class VocaloidRenderer extends CaVoiRenderer {
  protected override readonly armExtra: number = 26;
  /** Goc xoay cua hai bim toc va do nay (toa do sprite 224x278). */
  protected abstract readonly tails: { readonly L: readonly [number, number]; readonly R: readonly [number, number]; readonly swing: number };
  protected abstract readonly cloth: { readonly sleeve: string; readonly shade: string; readonly trim: string; readonly dots: string };
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[36, 66, 22, 92], [24, 150, 28, 182], [190, 66, 204, 92], [200, 150, 196, 182]],
    veins: [[158, 66, 18, 0.35, 0], [56, 74, 12, -0.1, 1.6]],
  };

  /** Lop toc rong 336 don vi: them 56 moi ben so voi khung 224. */
  protected drawTail(ctx: CanvasRenderingContext2D, name: 'tocL' | 'tocR', ang: number): void {
    const img = this.layerImage(name);
    if (!img) return;
    const [px, py] = name === 'tocL' ? this.tails.L : this.tails.R;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.drawImage(img, -px - 56, -py, 336, 278);
    ctx.restore();
  }

  protected override drawBackHair(ctx: CanvasRenderingContext2D): void {
    const k = this.tails.swing;
    const sway = Math.sin(this.tail.wagPhaseY * 0.5) * 0.014 * k;
    this.drawTail(ctx, 'tocL', clamp(this.hairAng * 0.5 * k + this.hit * 0.035 * k + sway, 0.12 * k));
    this.drawTail(ctx, 'tocR', clamp(this.hairAng * 0.5 * k - this.hit * 0.035 * k + sway, 0.12 * k));
  }

  /** Mat tuc: lop mi xech rieng, che luon mi cong goc de khong thanh hai net. */
  protected override renderLiveEyes(ctx: CanvasRenderingContext2D, gazeX: number, gazeY: number, sparkle = false): void {
    super.renderLiveEyes(ctx, gazeX, gazeY, sparkle);
    if (this.fear <= 0.5 && this.rage > 0.5) {
      this.drawLayer(ctx, 'tuc', 0, 0, 0);
      this.drawFeelingBrows(ctx, false);
    }
  }

  /** Vai tran, ong tay roi loe dan toi co tay, vien mau hai dau. */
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
    const wrist = Math.max(10, len - 9);
    const bow = (side === 'left' ? 1 : -1) * Math.min(6, len * 0.08);
    // Diem tren canh tay: u 0..1 doc theo tay, v lech ngang
    const at = (u: number, v: number): [number, number] => {
      const b = v + bow * 4 * u * (1 - u);
      return [sx + ux * wrist * u + nx * b, sy + uy * wrist * u + ny * b];
    };
    const top = 0.3;
    const r0 = 6.4;
    const r1 = Math.min(15.5, 9 + len * 0.08);
    const width = (u: number) => r0 + 1.6 + (r1 - r0 - 1.6) * ((u - top) / (1 - top)) ** 1.3;
    const band = (from: number, to: number) => {
      ctx.beginPath();
      for (let i = 0; i <= 8; i += 1) {
        const u = from + ((to - from) * i) / 8;
        ctx.lineTo(...at(u, width(u)));
      }
      for (let i = 8; i >= 0; i -= 1) {
        const u = from + ((to - from) * i) / 8;
        ctx.lineTo(...at(u, -width(u)));
      }
      ctx.closePath();
    };
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Bap tay
    ctx.beginPath();
    ctx.moveTo(...at(0, 0));
    ctx.lineTo(...at(0.2, 0));
    ctx.lineTo(...at(0.42, 0));
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = r0 * 2 + 2.6;
    ctx.stroke();
    ctx.strokeStyle = this.skin;
    ctx.lineWidth = r0 * 2 - 2.4;
    ctx.stroke();
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.5;
    band(top, 1);
    ctx.fillStyle = this.cloth.sleeve;
    ctx.fill();
    if (wrist > 26) {
      band(top, 1);
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = this.cloth.shade;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(...at(top, side === 'left' ? -r0 : r0));
      ctx.lineTo(...at(1, side === 'left' ? -r1 : r1));
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = this.cloth.trim;
      ctx.lineWidth = 1.7;
      for (const [a, b] of [[top, top + 5 / wrist], [1 - 5.5 / wrist, 1]] as const) {
        band(a, b);
        ctx.fill();
        ctx.stroke();
      }
      if (wrist > 48) {
        // Bang den nho tren ong tay
        ctx.strokeStyle = this.cloth.dots;
        ctx.lineWidth = 2;
        ctx.lineCap = 'butt';
        for (const v of [-2.2, 2.2]) {
          for (const u of [0.62, 0.73]) {
            ctx.beginPath();
            ctx.moveTo(...at(u, v));
            ctx.lineTo(...at(u + 0.075, v));
            ctx.stroke();
          }
        }
      }
    }
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.5;
    band(top, 1);
    ctx.stroke();
    ctx.restore();
  }

  /** Gio tay len mat: co ao khong duoc de len ong tay, nen ve lai ong tay o tren. */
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
    if (ty < sy - 6) this.drawSleeve(ctx, sx, sy, tx, ty, side, maxLen);
    super.drawHand(ctx, sx, sy, tx, ty, side, squash, maxLen, scale);
  }
}

export class MikuRenderer extends VocaloidRenderer {
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: [0.42, 0.65], shR: [0.603, 0.65], eye: [0.492, 0.474], crown: [0.5, 0.165], head: [0.5, 0.4], fishCrown: [0.5, 0.2],
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: [0.389, 0.488], coverR: [0.594, 0.461], cheekL: 0.367, cheekR: 0.626, cheekY: 0.54, chin: [0.475, 0.592],
  };
  protected override readonly sources = packSources('miku');
  protected override readonly ink: string = '#212230';
  protected override readonly skin: string = '#fef0e5';
  protected override readonly browInk: string = '#1f5f70';
  protected override readonly brows = { L: [82, 106], R: [131, 101] } as const;
  protected override readonly mouth = { x: 113, y: 151.5, tilt: -0.2, scale: 0.95 };
  protected override readonly eyes = { L: [87.2, 135.6], R: [133.1, 128.1], split: 112 } as const;
  protected override readonly tails = { L: [35, 63], R: [172, 63], swing: 1 } as const;
  protected override readonly cloth = { sleeve: '#38363c', shade: 'rgba(20, 20, 28, 0.45)', trim: '#5fd6d8', dots: '#8fe0b4' };
}

export class TetoRenderer extends VocaloidRenderer {
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: [0.439, 0.677], shR: [0.618, 0.677], eye: [0.516, 0.509], crown: [0.5, 0.165], head: [0.51, 0.4], fishCrown: [0.51, 0.2],
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: [0.404, 0.515], coverR: [0.629, 0.504], cheekL: 0.392, cheekR: 0.644, cheekY: 0.59, chin: [0.505, 0.632],
  };
  protected override readonly sources = packSources('teto', ['chom']);
  protected override readonly ink: string = '#3a1624';
  protected override readonly skin: string = '#feeee8';
  protected override readonly browInk: string = '#5a1c2e';
  protected override readonly brows = { L: [87, 116], R: [139.5, 113] } as const;
  protected override readonly mouth = { x: 117.8, y: 163, tilt: -0.05, scale: 1 };
  protected override readonly eyes = { L: [90.5, 143.2], R: [140.8, 140.2], split: 115.5 } as const;
  protected override readonly tails = { L: [30, 78], R: [193, 78], swing: 1.1 } as const;
  protected override readonly cloth = { sleeve: '#4d4a58', shade: 'rgba(40, 20, 36, 0.4)', trim: '#e86383', dots: '#ee7d98' };

  protected override drawBackHair(ctx: CanvasRenderingContext2D): void {
    super.drawBackHair(ctx);
    const sway = Math.sin(this.tail.wagPhaseY * 0.5) * 0.02;
    this.drawLayer(ctx, 'chom', 117, 51, clamp(this.hairAng * 1.3 + this.hit * 0.05 + sway, 0.24));
  }
}
