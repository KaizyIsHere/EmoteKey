import mo from './assets/claude/claude_mo.webp';
import nham from './assets/claude/claude_nham.webp';
import cuoi from './assets/claude/claude_cuoi.webp';
import truoc from './assets/claude/claude_truoc.webp';
import dongtu from './assets/claude/claude_dongtu.webp';
import hocmat from './assets/claude/claude_hocmat.webp';
import tocL from './assets/claude/claude_tocL.webp';
import tocR from './assets/claude/claude_tocR.webp';
import tua from './assets/claude/claude_tua.webp';
import may from './assets/claude/claude_may.webp';
import type { KeiRenderer } from './keiRenderer';
import { CaVoiRenderer, clamp } from './caVoiRenderer';

/**
 * Claude (hinh cong dong CrossPet), cat boi scripts/tach_claude.py. Ghi cong va giay phep: xem NOTICE.txt.
 * Dung chung khung voi Co ca voi; rieng toc dai, tua hoa cai toc va tay ao phong la cua nhan vat nay.
 */
export class ClaudeRenderer extends CaVoiRenderer {
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: [0.384, 0.652],
    shR: [0.592, 0.652],
    eye: [0.492, 0.48],
    crown: [0.5, 0.165],
    head: [0.5, 0.4],
    fishCrown: [0.5, 0.2],
  };
  protected override readonly face: KeiRenderer['face'] = {
    coverL: [0.392, 0.5],
    coverR: [0.592, 0.48],
    cheekL: 0.382,
    cheekR: 0.6,
    cheekY: 0.526,
    chin: [0.545, 0.585],
  };
  protected override readonly sources = { mo, nham, cuoi, truoc, hocmat, layers: { tocL, tocR, tua, dongtu, may } };
  protected override readonly ink: string = '#2a1414';
  protected override readonly skin: string = '#fdeae1';
  protected override readonly browInk: string = '#6a2814';
  protected override readonly brows = { L: [82, 113], R: [127.5, 108.5] } as const;
  protected override readonly mouth = { x: 109.4, y: 149.6, tilt: -0.1, scale: 0.88 };
  protected override readonly eyes = { L: [88.7, 136.2], R: [131.8, 130.5], split: 110 } as const;

  protected override drawBackHair(ctx: CanvasRenderingContext2D): void {
    const sway = Math.sin(this.tail.wagPhaseY * 0.5) * 0.01;
    this.drawLayer(ctx, 'tocL', 50, 158, clamp(this.hairAng * 0.42 + this.hit * 0.03 + sway, 0.1));
    this.drawLayer(ctx, 'tocR', 170, 150, clamp(this.hairAng * 0.42 - this.hit * 0.03 + sway, 0.1));
  }

  protected override drawExpression(ctx: CanvasRenderingContext2D, mood: Parameters<CaVoiRenderer['drawExpression']>[1]): void {
    super.drawExpression(ctx, mood);
    const sway = Math.sin(this.tail.wagPhaseY * 0.5 + 0.8) * 0.05;
    this.drawLayer(ctx, 'tua', 177, 134, clamp(this.hairAng * 1.5 + this.hit * 0.06 + sway, 0.3));
  }

  /** Tay ao phong trang kem, beo o co tay va cuc vang. */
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
    const wrist = Math.max(8, len - 12);
    const wx = sx + ux * wrist;
    const wy = sy + uy * wrist;
    const bow = (side === 'left' ? 1 : -1) * Math.min(7, len * 0.09);
    // Phong to nhat o khoang 2/3 canh tay roi that lai o co tay
    const px = sx + (wx - sx) * 0.62 + nx * bow;
    const py = sy + (wy - sy) * 0.62 + ny * bow;
    const puff = Math.min(17, 9 + len * 0.12);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.6;
    ctx.fillStyle = '#fff6ef';
    for (const k of [-1, 1, 0]) {
      ctx.beginPath();
      ctx.arc(wx + ux * 3 + nx * k * 8, wy + uy * 3 + ny * k * 8, 5.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(sx + nx * 8, sy + ny * 8);
    ctx.quadraticCurveTo(px + nx * puff, py + ny * puff, wx + nx * 9, wy + ny * 9);
    ctx.lineTo(wx - nx * 9, wy - ny * 9);
    ctx.quadraticCurveTo(px - nx * puff, py - ny * puff, sx - nx * 8, sy - ny * 8);
    ctx.arc(sx, sy, 8, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
    ctx.closePath();
    ctx.fillStyle = '#fbeee6';
    ctx.fill();
    if (wrist > 26) {
      ctx.save();
      ctx.clip();
      // Bong mem mot ben va hai nep nhun
      ctx.strokeStyle = 'rgba(214, 178, 166, 0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(sx - nx * 9, sy - ny * 9);
      ctx.quadraticCurveTo(px - nx * puff, py - ny * puff, wx - nx * 10, wy - ny * 10);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#b08a80';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const k of [-4, 4]) {
        ctx.moveTo(wx + nx * k - ux * 2, wy + ny * k - uy * 2);
        ctx.lineTo(wx + nx * k * 1.5 - ux * 9, wy + ny * k * 1.5 - uy * 9);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sx + nx * 8, sy + ny * 8);
    ctx.quadraticCurveTo(px + nx * puff, py + ny * puff, wx + nx * 9, wy + ny * 9);
    ctx.lineTo(wx - nx * 9, wy - ny * 9);
    ctx.quadraticCurveTo(px - nx * puff, py - ny * puff, sx - nx * 8, sy - ny * 8);
    ctx.arc(sx, sy, 8, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
    ctx.closePath();
    ctx.stroke();
    if (wrist > 26) {
      ctx.fillStyle = '#f0b878';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(wx - ux * 1.5, wy - uy * 1.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Gio tay len mat: ao choang khong duoc de len ong tay, nen ve lai ong tay o tren. */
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
