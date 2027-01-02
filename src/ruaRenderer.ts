import { KeiRenderer, drawHeart } from './keiRenderer';
import type { DaFeiYuFishingMetrics, DaFeiYuFishingPose, DaFeiYuLayout } from './dafeiyuRenderer';

/**
 * Rua (mau G): ve hoan toan bang ma, ke thua nhip go / lo xo / anh mat cua Kei.
 * Toa do hinh "art" theo anh goc 373x300: tam ngang 186, day bung 250, ti le K tren khung 262.
 */
const K = 0.74;
const nx = (ax: number) => 0.5 + ((ax - 186) * K) / 262;
const ny = (ay: number) => ((ay - 250) * K + 277) / 325;
const C = {
  skin: '#bdd147',
  shade: '#97ad33',
  far: '#a9bf3c',
  shell: '#6e853a',
  line: '#4b4d20',
  ink: '#2b2b2b',
  blush: '#f2a48f',
};
const P = (d: string) => new Path2D(d);

let paths: Record<'tail' | 'back' | 'body' | 'shell' | 'scutes' | 'head', Path2D> | null = null;
function art() {
  return (paths ??= {
    tail: P('M325 172Q366 128 373 104Q374 92 358 98L318 122Z'),
    back: P('M236 190L330 150Q343 196 348 228Q350 252 330 252H302Q285 252 283 238Q262 238 236 214Z'),
    body: P('M50 232Q100 256 180 250Q250 246 300 206L340 160L170 90L80 80Z'),
    shell: P('M86 78Q128 6 216 5Q318 8 344 118Q350 206 224 208Q180 206 172 182Q162 100 86 78Z'),
    scutes: P(
      'M104 14L136 58L204 66L268 38L278 -6M136 58Q120 68 112 88M204 66L224 170M268 38L326 108M172 180Q286 200 338 84',
    ),
    head: P('M0 158Q2 80 84 77Q150 80 166 160Q176 200 210 210L180 250L56 236Q0 214 0 158Z'),
  });
}

type Mood = 'calm' | 'type' | 'joy' | 'laugh' | 'pet' | 'shy' | 'scared' | 'angry';

export class RuaRenderer extends KeiRenderer {
  protected override readonly anchors: KeiRenderer['anchors'] = {
    shL: [nx(78), ny(226)],
    shR: [nx(228), ny(228)],
    eye: [nx(71), ny(134)],
    crown: [nx(84), ny(80)],
    head: [nx(84), ny(150)],
    fishCrown: [nx(84), ny(84)],
  };
  protected override get nosePoint(): [number, number] {
    return [nx(66), ny(158)];
  }

  protected override metrics(layout: DaFeiYuLayout) {
    const m = super.metrics(layout);
    // Chan ngan nen ca than truot ve phia phim nhieu hon Kei.
    // Cam chuot: mep trai cua dau dung ngay ben phai con chuot, de chan vuon ra chu khong bi cam de len.
    const k = (m.drawW / 262) * K;
    const want = layout.mouseBtnX + (186 - 4) * k + 24 - m.charX;
    const shift = Math.max(-130, Math.min(52, want));
    return { ...m, typingShiftAmp: m.typingShiftAmp + 24, mouseShiftTyping: shift, mouseShiftIdle: shift };
  }

  // Toa do hinh art
  protected override readonly marks: KeiRenderer['marks'] = {
    lines: [[20, 66, -2, 96], [-8, 146, -10, 182], [96, 40, 112, 10]],
    veins: [[142, 78, 27, 0.35, 0]],
  };
  protected override readonly veinInks: KeiRenderer['veinInks'] = [[0.66, '#ffffff'], [0.46, '#c81e23'], [0.28, '#ff636c']];

  // Chan rua khong nam lai duoc nen khong co tay len
  protected override fists(): null {
    return null;
  }

  protected override centerOffsetX(layout: DaFeiYuLayout): number {
    return Math.max(0, Math.min(1, layout.peekAmount ?? 0)) * (186 - 84) * K;
  }

  protected override computeHandTargets(
    now: number,
    layout: DaFeiYuLayout,
    _g: ReturnType<KeiRenderer['computeGeom']>,
    shL: { x: number; y: number },
    shR: { x: number; y: number },
    isHappy: boolean,
    mouseMode: boolean,
  ) {
    const restY = (layout.kbCenterY - layout.kbHeight * 0.2) + 2;
    const out = { lTargetX: shL.x - 2, lTargetY: restY, rTargetX: shR.x + 2, rTargetY: restY };
    if (layout.privacyMode) return out;
    if (isHappy) {
      const step = Math.sin(now * 0.012) * 7;
      out.lTargetY -= Math.max(0, step);
      out.rTargetY -= Math.max(0, -step);
      return out;
    }
    if (layout.gamepadActive && layout.gamepadLeftHand && layout.gamepadRightHand) {
      return {
        lTargetX: layout.gamepadLeftHand.x,
        lTargetY: layout.gamepadLeftHand.y,
        rTargetX: layout.gamepadRightHand.x,
        rTargetY: layout.gamepadRightHand.y,
      };
    }
    const L = this.leftHand;
    const R = this.rightHand;
    if (mouseMode) {
      out.lTargetX = layout.mouseBtnX;
      out.lTargetY = layout.mouseBtnY + (layout.mouseLeft || layout.mouseRight ? 2.5 : 0);
    } else if (now - L.lastAt < 380 || L.heldVks.size > 0) {
      out.lTargetX = L.tx;
      out.lTargetY = L.ty;
    }
    if (now - R.lastAt < 380 || R.heldVks.size > 0) {
      out.rTargetX = R.tx;
      out.rTargetY = R.ty;
    }
    return out;
  }

  /** Ve ca con (tru hai chan truoc) trong he toa do art. */
  private paint(ctx: CanvasRenderingContext2D, mood: Mood, blink: boolean): void {
    const a = art();
    const lag = this.hairAng;
    const wag = Math.sin(this.tail.wagPhaseX) * (0.1 + this.typingHeat * 0.16 + (mood === 'pet' ? 0.12 : 0));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.save();
    ctx.translate(318, 150);
    ctx.rotate(wag - lag * 0.6);
    ctx.translate(-318, -150);
    ctx.fillStyle = C.skin;
    ctx.fill(a.tail);
    ctx.restore();
    ctx.fillStyle = C.far;
    ctx.fill(a.back);
    ctx.strokeStyle = C.shade;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (const x of [303, 316, 329]) {
      ctx.moveTo(x, 248);
      ctx.lineTo(x, 241);
    }
    ctx.stroke();
    ctx.fillStyle = C.skin;
    ctx.fill(a.body);

    // Mai nay tre hon than mot nhip
    ctx.save();
    ctx.translate(216, 200);
    ctx.rotate(lag * 0.22);
    ctx.scale(1 + this.hit * 0.012, 1 - this.hit * 0.022);
    ctx.translate(-216, -200);
    ctx.fillStyle = C.shell;
    ctx.fill(a.shell);
    ctx.save();
    ctx.clip(a.shell);
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 15;
    ctx.stroke(a.scutes);
    ctx.restore();
    ctx.restore();

    this.paintHead(ctx, mood, blink);
  }

  /** Dau: gat theo nhip, quay theo huong nhin; mat khau thi quay di. */
  private paintHead(ctx: CanvasRenderingContext2D, mood: Mood, blink: boolean, faceOnly = false): void {
    const a = art();
    const lag = this.hairAng;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const shy = mood === 'shy';
    ctx.save();
    ctx.translate(140, 206);
    ctx.rotate(-lag * 0.35 + (shy ? -0.1 : 0) + this.eyeGazeX * 0.004);
    // So thi rut co lai phia mai, tuc thi chom dau toi
    ctx.translate(-140 + this.fear * 13 - this.rage * 7, -206 + this.hit * 3.5 - this.fear * 2);
    if (faceOnly) {
      // Chi tu cam tro len: phan co ben duoi de lo chan truoc va chuot
      ctx.beginPath();
      ctx.rect(-40, 40, 300, 156);
      ctx.clip();
    }
    ctx.fillStyle = C.skin;
    ctx.fill(a.head);
    ctx.clip(a.head);
    this.paintFace(ctx, 71 + this.eyeGazeX * 1.5 - (shy ? 13 : 0), 134 + this.eyeGazeY * 1.35 - (shy ? 5 : 0), mood, blink);
    ctx.restore();
  }

  private paintFace(ctx: CanvasRenderingContext2D, x: number, y: number, mood: Mood, blink: boolean): void {
    const gap = 30;
    const h = this.hit;
    const lit = mood === 'joy' || mood === 'type';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 7.5;

    if (this.blushLevel > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.9, this.blushLevel);
      ctx.fillStyle = C.blush;
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(x + d * (gap + 19), y + 24, 10.5, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const d of [-1, 1]) {
      const ex = x + d * gap;
      ctx.beginPath();
      if (mood === 'laugh') {
        ctx.moveTo(ex + d * 10, y - 11);
        ctx.lineTo(ex - d * 9, y);
        ctx.lineTo(ex + d * 10, y + 11);
        ctx.stroke();
      } else if (mood === 'pet') {
        ctx.moveTo(ex - 12, y + 5);
        ctx.quadraticCurveTo(ex, y - 12, ex + 12, y + 5);
        ctx.stroke();
      } else if (mood === 'scared') {
        const j = Math.sin(performance.now() * 0.09 + d) * 1.2;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.ellipse(ex, y, 15, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(ex + j, y + 1, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.lineWidth = 6;
        ctx.moveTo(ex + d * 13, y - 23);
        ctx.quadraticCurveTo(ex, y - 32, ex - d * 10, y - 34);
        ctx.stroke();
        ctx.restore();
      } else if (mood === 'angry') {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ex + d * 24, y - 15);
        ctx.lineTo(ex - d * 20, y - 1);
        ctx.lineTo(ex - d * 20, y + 30);
        ctx.lineTo(ex + d * 24, y + 30);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.ellipse(ex, y + 1, 14, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(ex + d * 17, y - 19);
        ctx.lineTo(ex - d * 14, y - 7);
        ctx.stroke();
      } else if (blink || mood === 'shy') {
        ctx.moveTo(ex - 12, y);
        ctx.quadraticCurveTo(ex, y + 10, ex + 12, y);
        ctx.stroke();
      } else {
        const s = lit ? 1 + h * 0.13 : 1;
        ctx.fillStyle = C.ink;
        ctx.ellipse(ex, y, 14 * s, 17 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    let open = 0;
    let half = 20;
    if (mood === 'laugh') open = 21 + h * 6;
    else if (mood === 'joy') open = 11 + h * 9;
    else if (mood === 'pet') open = 13;
    else if (mood === 'type' && h > 0.3) {
      open = 3 + h * 9;
      half = 13;
    }
    const say = this.voiceMouth(26, 13, 21);
    if (say) ({ open, half } = say);
    const my = y + 24;
    if (mood === 'scared') {
      // Mieng luon song, run theo giong
      const w = 17 + this.voice * 4;
      const t = 13 + this.voice * 9;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x - w, my + 5);
      ctx.quadraticCurveTo(x - w * 0.6, my - 3, x - w * 0.2, my + 3);
      ctx.quadraticCurveTo(x + w * 0.2, my + 8, x + w * 0.55, my + 1);
      ctx.quadraticCurveTo(x + w * 0.85, my - 1, x + w, my + 5);
      ctx.bezierCurveTo(x + w, my + t * 1.4, x - w, my + t * 1.4, x - w, my + 5);
      ctx.closePath();
      ctx.fillStyle = C.ink;
      ctx.fill();
      ctx.stroke();
    } else if (mood === 'angry') {
      const v = this.voice > 0.06 ? this.voice : 0;
      ctx.lineWidth = v ? 5 : 9;
      ctx.beginPath();
      ctx.moveTo(x - 19, my + 12);
      ctx.quadraticCurveTo(x, my - 9, x + 19, my + 12);
      if (v) {
        ctx.bezierCurveTo(x + 21, my + 16 + v * 17, x - 21, my + 16 + v * 17, x - 19, my + 12);
        ctx.closePath();
        ctx.fillStyle = C.ink;
        ctx.fill();
      }
      ctx.stroke();
    } else if (open > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - half, my);
      ctx.quadraticCurveTo(x, my + 4, x + half, my);
      ctx.bezierCurveTo(x + half, my + open * 1.3, x - half, my + open * 1.3, x - half, my);
      ctx.closePath();
      ctx.fillStyle = C.ink;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.stroke();
      if (open > 9) {
        ctx.clip();
        ctx.fillStyle = C.blush;
        ctx.beginPath();
        ctx.ellipse(x, my + open * 1.02, half * 0.62, open * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const w = mood === 'shy' ? 11 : 24;
      const dip = mood === 'shy' ? 4 : 17;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x - w, my - 1);
      ctx.quadraticCurveTo(x - w * 0.42, my + dip * 0.94, x, my + dip);
      ctx.quadraticCurveTo(x + w * 0.42, my + dip * 0.94, x + w, my - 1);
      ctx.stroke();
    }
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

  private toArt(ctx: CanvasRenderingContext2D, g: ReturnType<KeiRenderer['computeGeom']>): void {
    const k = (g.drawW / 262) * K;
    const now = performance.now();
    ctx.translate(g.charCenterX + this.fear * 1.5 * Math.sin(now * 0.11) + this.rage * 0.7 * Math.sin(now * 0.08), g.pivotY);
    ctx.rotate(this.bodyTilt);
    ctx.scale(k * (1 + this.bodyBob * 0.03), k * (1 - this.bodyBob * 0.03));
    ctx.translate(-186, -250);
  }

  public override renderBody(ctx: CanvasRenderingContext2D, now: number, layout: DaFeiYuLayout, _peekAmount = 0): void {
    const g = this.computeGeom(now, layout);
    ctx.save();
    this.toArt(ctx, g);
    this.paint(ctx, this.moodNow(now, layout), now < this.blinkUntil);
    ctx.restore();
  }

  /** Chan truoc: goc rong, ban chan phang co mong, luon dung thang khi giam. */
  private drawLeg(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    squash: number,
    maxLen: number,
    scale = 1,
  ): void {
    const { px, py, len } = this.handPoint(sx, sy, tx, ty, maxLen);
    const far = Math.max(0, Math.min(1, (len - 45) / 75));
    const hip = (21 + far * 3) * scale;
    const w = (18.5 - far * 0.8) * (1 + squash * 0.16) * scale;
    const h = 13 * (1 - squash * 0.2) * scale;
    const bottom = py + 9 * scale;
    const top = bottom - h * 1.5;
    const lean = (px - sx) * 0.12;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = C.skin;
    const leg = new Path2D();
    leg.moveTo(sx - hip, sy);
    leg.quadraticCurveTo(px - w + 3 - lean, (sy + top) * 0.5, px - w, top + h * 0.8);
    leg.quadraticCurveTo(px - w - 1, bottom, px - w + 9, bottom);
    leg.lineTo(px + w - 9, bottom);
    leg.quadraticCurveTo(px + w + 1, bottom, px + w, top + h * 0.8);
    leg.quadraticCurveTo(px + w - 3 - lean, (sy + top) * 0.5, sx + hip, sy);
    leg.ellipse(sx, sy, hip, hip * 0.42, 0, 0, Math.PI, true);
    leg.closePath();
    ctx.fill(leg);
    // Vien dam nhat dan ve phia hong de chan khong tan vao than
    const edge = ctx.createLinearGradient(0, sy, 0, bottom);
    edge.addColorStop(0, 'rgba(151,173,51,0)');
    edge.addColorStop(0.45, 'rgba(151,173,51,0.9)');
    edge.addColorStop(1, C.shade);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2.4;
    ctx.stroke(leg);
    ctx.strokeStyle = C.shade;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (const d of [-1, 0, 1]) {
      ctx.moveTo(px + d * w * 0.5, bottom - 3);
      ctx.lineTo(px + d * w * 0.5, bottom - 8.5 * scale);
    }
    ctx.stroke();
    ctx.restore();
  }

  protected override drawChubbyArm(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    _side: 'left' | 'right',
    squash: number,
    maxLen: number,
  ): void {
    this.drawLeg(ctx, sx, sy, tx, ty, squash, maxLen, 0.8);
  }

  /** Vi tri hai chan: goc nam trong bung ngay tren ban chan, hai chan khong bao gio cheo nhau. */
  private layLegs(g: ReturnType<KeiRenderer['computeGeom']>, onMouse: boolean) {
    const L = this.leftHand;
    const R = this.rightHand;
    const MIN_GAP = 38;
    let lx = L.x;
    let rx = R.x;
    const miss = MIN_GAP - (rx - lx);
    if (miss > 0) {
      // Dang cam chuot thi chan trai dung yen, chi day chan phai
      if (!onMouse) lx -= miss * 0.5;
      rx = lx + MIN_GAP;
    }
    const k = (g.drawW / 262) * K;
    const root = (x: number, y: number, home: number, lo: number, hi: number, slide = 0.86) => {
      const want = 186 + (x - g.charCenterX) / k;
      const ax = Math.max(lo, Math.min(hi, home + (want - home) * slide));
      const p = g.spritePointToWorld(nx(ax), ny(222));
      return { x: p.x, y: Math.min(p.y, y - 30) };
    };
    const liftOf = (hx: number, hy: number, tx: number, ty: number) => Math.min(11, Math.hypot(tx - hx, ty - hy) * 0.3);
    const ly = L.y - liftOf(L.x, L.y, this.leftHandTargetX, this.leftHandTargetY);
    const ry = R.y - liftOf(R.x, R.y, this.rightHandTargetX, this.rightHandTargetY);
    const lHip = onMouse ? root(lx, ly, 78, 58, 205, 0.25) : root(lx, ly, 78, 34, 205);
    const rHip = root(rx, ry, 228, 84, 262);
    if (rHip.x - lHip.x < 34) rHip.x = lHip.x + 34;
    return { lx, ly, rx, ry, lHip, rHip };
  }

  public override renderForeground(ctx: CanvasRenderingContext2D, _dt: number, now: number, layout: DaFeiYuLayout): void {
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
    const onMouse =
      !layout.privacyMode &&
      !layout.gamepadActive &&
      layout.petEnergy <= 0.25 &&
      (layout.mouseLeft || layout.mouseRight || now - layout.mouseActiveAt < 900);
    const f = this.layLegs(g, onMouse);
    this.drawLeg(ctx, f.rHip.x, f.rHip.y, f.rx, f.ry, this.rightHand.squash, 128);
    this.drawLeg(ctx, f.lHip.x, f.lHip.y, f.lx, f.ly, this.leftHand.squash, 128);
    // Mat nam truoc goc chan, de chan tho ra tu duoi cam chu khong de len mieng
    ctx.save();
    this.toArt(ctx, g);
    this.paintHead(ctx, this.moodNow(now, layout), now < this.blinkUntil, true);
    if (!layout.privacyMode && (this.fear > 0 || this.rage > 0)) this.drawFeelingMarks(ctx, now);
    ctx.restore();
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

  public override renderEdgePeekHands(
    ctx: CanvasRenderingContext2D,
    edgeX: number,
    midY: number,
    isLeft: boolean,
    peekP: number,
    now: number,
  ): void {
    const alpha = Math.max(0, Math.min(1, (peekP - 0.22) / 0.38));
    if (alpha <= 0.001) return;
    const dir = isLeft ? 1 : -1;
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(edgeX - dir * (1 - Math.min(1, peekP)) * 24, midY + side * 72 + Math.sin(now * 0.0032 + side) * 1.4);
      ctx.scale(dir, 1);
      ctx.fillStyle = C.skin;
      ctx.strokeStyle = C.shade;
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

  /** Ha thap de bung va chan sau cham san cau. */
  public override computeFishingMetrics(
    ...args: Parameters<KeiRenderer['computeFishingMetrics']>
  ): ReturnType<KeiRenderer['computeFishingMetrics']> {
    const [now, layout, pose, centerX, pierFootY] = args;
    const m = super.computeFishingMetrics(now, layout, pose, centerX, pierFootY + 28);
    // Hai tay tho ra tu nguc, truoc mai, de voi toi can cau
    m.leftShoulder = m.spritePointToWorld(nx(128), ny(222));
    m.rightShoulder = m.spritePointToWorld(nx(188), ny(228));
    return m;
  }

  public override renderFishingBody(
    ctx: CanvasRenderingContext2D,
    now: number,
    layout: DaFeiYuLayout,
    pose: DaFeiYuFishingPose | null,
    centerX: number,
    pierFootY: number,
  ): DaFeiYuFishingMetrics {
    const g = this.computeFishingMetrics(now, layout, pose, centerX, pierFootY);
    const k = (g.drawW / 262) * K;
    ctx.save();
    ctx.fillStyle = 'rgba(20, 12, 6, 0.28)';
    ctx.beginPath();
    ctx.ellipse(g.charCenterX, pierFootY + 2, 84, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(g.charCenterX, g.pivotY);
    ctx.rotate(g.headTilt);
    ctx.scale(k, k);
    ctx.translate(-186, -250);
    this.paint(ctx, layout.privacyMode ? 'shy' : pose?.happy ? 'joy' : 'calm', now < this.blinkUntil);
    ctx.restore();
    return g;
  }

  public override drawFishingArm(
    ctx: CanvasRenderingContext2D,
    _side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash = 0,
  ): void {
    const { px: hx, py: hy } = this.handPoint(sx, sy, px, py, 96);
    const bow = 9 + squash * 4;
    const mx = (sx + hx) * 0.5;
    const my = (sy + hy) * 0.5 + bow;
    const ang = Math.atan2(hy - my, hx - mx);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const arm = new Path2D();
    arm.moveTo(sx, sy);
    arm.quadraticCurveTo(mx, my, hx, hy);
    const paw = new Path2D();
    paw.ellipse(hx, hy, 12, 10, ang, 0, Math.PI * 2);
    // Vien dam bao quanh ca canh tay roi moi to da, nen tay luon tach khoi than va mai
    ctx.strokeStyle = C.shade;
    ctx.lineWidth = 21.5;
    ctx.stroke(arm);
    ctx.lineWidth = 5;
    ctx.stroke(paw);
    ctx.strokeStyle = C.skin;
    ctx.lineWidth = 16.5;
    ctx.stroke(arm);
    ctx.fillStyle = C.skin;
    ctx.fill(paw);
    // Xoa vien o goc tay cho lien vao nguc
    ctx.beginPath();
    ctx.arc(sx - Math.cos(ang) * 4, sy + 1, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(hx, hy);
    ctx.rotate(ang);
    ctx.strokeStyle = C.shade;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (const d of [-4.5, 0, 4.5]) {
      ctx.moveTo(6, d);
      ctx.lineTo(10, d);
    }
    ctx.stroke();
    ctx.restore();
  }
}
