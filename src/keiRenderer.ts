import { keiImageUrl } from './character';
import {
  mapDaFeiYuLocalGaze,
  resolveDaFeiYuPointerGaze,
} from './dafeiyuGaze';
import type {
  DaFeiYuFishingMetrics,
  DaFeiYuFishingPose,
  DaFeiYuLayout,
} from './dafeiyuRenderer';

function resolveBigFishLayoutMetrics(layout: DaFeiYuLayout) {
  const id = layout.keyboardLayout ?? (layout.is108 ? '108' : '65');
  if (id === '108') {
    return {
      charX: 268,
      baseCharY: 366,
      drawW: 268,
      mouseShiftTyping: -88,
      mouseShiftIdle: -125,
      typingShiftAmp: 22,
      maxMouseReach: 96,
    };
  }
  if (id === '98') {
    return {
      charX: 232,
      baseCharY: 365,
      drawW: 265,
      mouseShiftTyping: -64,
      mouseShiftIdle: -84,
      typingShiftAmp: 18,
      maxMouseReach: 92,
    };
  }
  return {
    charX: 192,
    baseCharY: 364,
    drawW: 262,
    mouseShiftTyping: -38,
    mouseShiftIdle: -38,
    typingShiftAmp: 13,
    maxMouseReach: 88,
  };
}

export interface HandState {
  x: number;
  y: number;
  tx: number;
  ty: number;
  lastAt: number;
  squash: number;
  heldVks: Set<number>;
}

interface WaterRipple {
  x: number;
  y: number;
  r: number;
  life: number;
}

/** Tim do vien dam, co dom sang, tam o (0, 0). */
export function drawHeart(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.scale(r, r);
  ctx.beginPath();
  ctx.moveTo(0, 0.95);
  ctx.bezierCurveTo(-0.5, 0.55, -1.1, 0.15, -1.05, -0.35);
  ctx.bezierCurveTo(-1, -0.95, -0.25, -1, 0, -0.45);
  ctx.bezierCurveTo(0.25, -1, 1, -0.95, 1.05, -0.35);
  ctx.bezierCurveTo(1.1, 0.15, 0.5, 0.55, 0, 0.95);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.36;
  ctx.strokeStyle = '#c4161f';
  ctx.stroke();
  ctx.fillStyle = '#ff5f6b';
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 214, 218, 0.95)';
  ctx.beginPath();
  ctx.ellipse(-0.58, -0.4, 0.17, 0.25, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Xoan oc trang quay tren con mat (Eye1_Spiral cua EmoteLab, ve lai bang net). */
export function drawEyeSpiral(e: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const spin = performance.now() * 0.0095;
  e.save();
  e.lineCap = 'round';
  e.lineJoin = 'round';
  e.strokeStyle = '#ffffff';
  e.lineWidth = r * 0.265;
  e.beginPath();
  for (let k = 0; k <= 64; k++) {
    const a = 0.5 + (k / 64) * 12.1;
    const d = r * 0.07 * a;
    e.lineTo(x + Math.cos(a + spin) * d, y + Math.sin(a + spin) * d);
  }
  e.stroke();
  e.restore();
}

interface FloatingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  kind: 'heart' | 'drop';
}

/**
 * Kei: chep tu DaFeiYuRenderer (giu nguyen giao dien ham de thay vao cho BigFish).
 * Khac: khong duoi, tay ve theo net Kei, mat dong tu bang lop kei_eyemask.
 * Anh tao boi scripts/tach_kei.py.
 */
export type VoiceTone = 'normal' | 'scream' | 'shout';
/** Bieu cam nhanh (menu, Alt+Shift+1~6). */
export type QuickAct = 'happy' | 'angry' | 'sneeze' | 'love' | 'dizzy' | 'sleep';

export class KeiRenderer {
  /** Khop noi theo ti le 0-1 tren khung hinh; nhan vat khac ghi de. */
  protected readonly anchors: Record<'shL' | 'shR' | 'eye' | 'crown' | 'head' | 'fishCrown', [number, number]> = {
    shL: [0.386, 0.742],
    shR: [0.614, 0.742],
    eye: [0.5, 0.545],
    crown: [0.5, 0.1],
    head: [0.5, 0.48],
    fishCrown: [0.5, 0.175],
  };

  /** Cho tay che mat, ma hong, cam (ti le 0-1). */
  protected readonly face: Record<'coverL' | 'coverR' | 'chin', [number, number]> & Record<'cheekL' | 'cheekR' | 'cheekY', number> = {
    coverL: [0.386, 0.55],
    coverR: [0.614, 0.55],
    cheekL: 0.35,
    cheekR: 0.65,
    cheekY: 0.628,
    chin: [0.56, 0.655],
  };
  /** Nhan vat ghep tu anh: choang thi mat xoay tron oc, bam nut vui thi cuoi tit mat (^^). */
  protected readonly swirlEyes: boolean = false;
  /** Cho nuoc ban ra khi hat hoi. */
  protected get nosePoint(): [number, number] {
    return [(this.face.cheekL + this.face.cheekR) / 2, this.face.cheekY + 0.005];
  }
  protected acting(kind: QuickAct): boolean {
    return this.act === kind;
  }
  /** Dang dien mat choang kieu tron oc. */
  protected get swirling(): boolean {
    return this.act === 'dizzy' && (this.swirlEyes || this.emoteDizzy);
  }
  /** Choang kieu emote Dizzy cua EmoteLab: xoan trang quay tren con mat, mieng meo, nguoi lac vong tron, khong co sao. */
  protected get emoteDizzy(): boolean {
    return this.act === 'dizzy' && Boolean(this.eyeImg?.complete && this.eyeImg.naturalWidth > 0);
  }
  /** Dang doi non cau ca (capybara cat qua quyt di). Canh piano thi khong. */
  public strawHat = false;
  /** Tay dai them (nhan vat co vai cao). */
  protected readonly armExtra: number = 0;
  /** Duong cat duoi cua than, theo chieu cao ban phim tinh tu tam (am = phia tren). */
  protected readonly clipLine: number = -0.36;

  protected metrics(layout: DaFeiYuLayout) {
    return resolveBigFishLayoutMetrics(layout);
  }

  /** Dich ngang ca hinh (rua: dua dau vao giua khi nup canh man hinh). */
  protected centerOffsetX(_layout: DaFeiYuLayout): number {
    return 0;
  }

  protected parts: Record<'brow' | 'ahoge' | 'tuftL' | 'tuftR', HTMLImageElement> | null = null;
  /** Nhip phim: bat len 1 moi lan bam roi tat dan, lai mieng / long may / mat. */
  protected hit = 0;
  protected hitSide = 0;
  /** Mieng theo mic: voice = do mo hien tai (0..1), talk = dang trong mot luot noi. */
  protected voice = 0;
  protected talk = 0;
  private voiceTarget = 0;
  private voiceAt = -10000;
  /** Cam xuc theo giong: het cao = so, quat to = tuc. Giu them mot luc sau khi im. */
  protected fear = 0;
  protected rage = 0;
  private feeling: VoiceTone = 'normal';
  private feelingUntil = -10000;
  /** Bieu cam nhanh dang dien. */
  private act: Exclude<QuickAct, 'angry'> | null = null;
  private actAt = -10000;
  private actUntil = -10000;
  private actFired = false;
  protected hairAng = 0;
  protected hairVel = 0;
  protected frontImg: HTMLImageElement | null = null;
  protected scaredImg: HTMLImageElement | null = null;
  protected eyeMaskImg: HTMLImageElement | null = null;
  /** Ca hai con mat (phan dam + phan sang), lia cung nhau. Thu muc Kei doi cu khong co. */
  private eyeImg: HTMLImageElement | null = null;
  protected eyeCanvas: HTMLCanvasElement | null = null;
  /** Dang duoc vuot ve: do dam cua tim va luc bat dau. */
  private patGlow = 0;
  private patSince = -10000;

  protected sprites: Record<'idle' | 'blink' | 'shy' | 'happy', HTMLImageElement> | null = null;
  protected lastKeyAt = -10000;
  protected lastKeyGazeAt = -10000;
  protected lastKeyPtX = 214;
  protected lastKeyPtY = 353;
  protected lastMouseClickAt = -10000;
  protected keyTimes: number[] = [];
  protected typingHeat = 0;
  protected blushLevel = 0;
  protected moodTier: 0 | 1 | 2 = 0;
  protected moodChangedAt = -10000;
  protected nextBlinkAt = performance.now() + 3600 + Math.random() * 2600;
  protected blinkUntil = 0;

  // Live2D eye gaze offset in native 224x278 sprite pixel coordinates
  protected eyeGazeX = 0;
  protected eyeGazeY = 0;
  protected eyeGazeTargetX = 0;
  protected eyeGazeTargetY = 0;

  protected bodyShiftX = 0;
  protected bodyShiftVel = 0;
  protected bodyShiftTarget = 0;
  protected bodyTilt = 0;
  protected bodyTiltVel = 0;
  protected bodyTiltTarget = 0;
  protected bodyDiveY = 0;
  protected bodyDiveTarget = 0;
  protected bodyBob = 0;
  protected leftHandTargetX = 155;
  protected leftHandTargetY = 312;
  protected rightHandTargetX = 235;
  protected rightHandTargetY = 312;
  protected handsInitialized = false;
  protected lastLayoutKey = '';
  protected lastIsPeeking = false;
  protected lastPrivacyMode = false;
  protected lastThinkAmt = 0;
  protected gpTailWasActive = false;
  protected gpTailLastKey = '';

  protected leftHand: HandState = {
    x: 155,
    y: 312,
    tx: 155,
    ty: 312,
    lastAt: -10000,
    squash: 0,
    heldVks: new Set(),
  };
  protected rightHand: HandState = {
    x: 235,
    y: 312,
    tx: 235,
    ty: 312,
    lastAt: -10000,
    squash: 0,
    heldVks: new Set(),
  };

  protected tail = {
    relX: 84,
    relY: -36,
    activeWag: 0,
    wagPhaseX: 0,
    wagPhaseY: 0,
    slapAt: -10000,
    releaseAt: -10000,
    slapTargetX: 340,
    slapTargetY: 355,
    heldVks: new Set<number>(),
    squash: 0,
    phase: 0,
  };

  protected ripples: WaterRipple[] = [];
  protected particles: FloatingParticle[] = [];

  constructor() {
    // Sprites are lazy-loaded on first render so default cat skins never decode 4 PNGs into RAM.
  }

  /** Du hinh de ve chua (nhan vat nhieu lop ghi de de khong hien nua voi). */
  protected ready(): boolean {
    return true;
  }

  protected ensureSprites(): Record<'idle' | 'blink' | 'shy' | 'happy', HTMLImageElement> {
    if (!this.sprites) {
      const mk = (src: string) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
        return img;
      };
      this.sprites = {
        idle: mk(keiImageUrl('idle')),
        blink: mk(keiImageUrl('blink')),
        shy: mk(keiImageUrl('idle')),
        happy: mk(keiImageUrl('laugh')),
      };
      const scared = keiImageUrl('scared');
      this.scaredImg = scared ? mk(scared) : null;
      this.frontImg = mk(keiImageUrl('front'));
      this.parts = { brow: mk(keiImageUrl('brow')), ahoge: mk(keiImageUrl('ahoge')), tuftL: mk(keiImageUrl('tuftL')), tuftR: mk(keiImageUrl('tuftR')) };
      this.eyeMaskImg = mk(keiImageUrl('eyemask'));
      const eye = keiImageUrl('eye');
      this.eyeImg = eye ? mk(eye) : null;
    }
    return this.sprites;
  }

  public releaseSprites(): void {
    if (this.sprites) for (const img of Object.values(this.sprites)) img.src = '';
    this.sprites = null;
    this.frontImg = null;
    this.scaredImg = null;
    this.parts = null;
    this.eyeMaskImg = null;
    this.eyeImg = null;
    this.eyeCanvas = null;
  }

  public onPrivacyModeChanged(active: boolean): void {
    if (active) {
      this.leftHand.heldVks.clear();
      this.rightHand.heldVks.clear();
      this.tail.heldVks.clear();
      this.ripples.length = 0;
    }
  }

  public onPrivacyTyping(): void {
    this.bodyBob = Math.min(0.65, this.bodyBob + 0.42);
  }

  public resetLeftHandForMouse(): void {
    this.leftHand.lastAt = -10000;
  }

  public onMouseAction(now: number = performance.now()): void {
    this.lastMouseClickAt = now;
  }

  public getHandBusyState(now: number): { leftHeld: number; rightHeld: number; rightBusy: boolean } {
    const leftHeld = this.leftHand.heldVks.size;
    const rightHeld = this.rightHand.heldVks.size;
    const rightBusy = rightHeld > 0 || now - this.rightHand.lastAt < 135;
    return { leftHeld, rightHeld, rightBusy };
  }

  public triggerTailPreview(pt: { x: number; y: number }, layout: DaFeiYuLayout): void {
    if (layout.privacyMode) return;
    const now = performance.now();
    this.lastKeyGazeAt = now;
    this.lastKeyPtX = pt.x;
    this.lastKeyPtY = pt.y;
    this.tail.slapAt = now;
    this.tail.releaseAt = now + 220;
    this.tail.slapTargetX = pt.x;
    this.tail.slapTargetY = pt.y;
    this.tail.squash = 1;
    this.bodyBob = Math.min(1.0, this.bodyBob + 0.55);
    const normX = Math.max(-1, Math.min(1, (pt.x - layout.kbCenterX) / (layout.kbWidth * 0.46)));
    this.bodyTiltTarget = normX * 0.065;
    this.bodyShiftTarget = normX * 8;
    this.ripples.push({ x: pt.x, y: pt.y, r: 6, life: 1 });
    this.ripples.push({ x: pt.x, y: pt.y, r: 2, life: 0.85 });
    this.spawnParticles(pt.x, pt.y - 8, 3, true);
  }

  public onKeyDown(
    vk: number,
    pt: { x: number; y: number },
    layout: DaFeiYuLayout,
    repeat: boolean,
    useTail: boolean,
  ): void {
    if (layout.privacyMode || repeat) return;
    const now = performance.now();
    // Go phim thi danh thuc; cac bieu cam khac van dien het
    if (this.act === 'sleep' && now - this.actAt > 1200) this.stopAct();
    this.lastKeyAt = now;
    this.lastKeyGazeAt = now;
    this.lastKeyPtX = pt.x;
    this.lastKeyPtY = pt.y;
    this.keyTimes.push(now);
    this.bodyBob = Math.min(1.35, this.bodyBob + 1.0);
    this.hit = 1;
    this.hitSide = pt.x < layout.kbCenterX ? -1 : 1;
    this.hairVel += this.hitSide * 2.6;

    const metrics = this.metrics(layout);
    const charX = metrics.charX;
    const normX = Math.max(-1, Math.min(1, (pt.x - layout.kbCenterX) / (layout.kbWidth * 0.46)));
    const mouseBusy = layout.mouseLeft || layout.mouseRight || now - layout.mouseActiveAt < 900;
    const isLeftSide = pt.x < layout.kbCenterX - 2;
    if (this.moodTier > 0 && Math.random() < (this.moodTier === 2 ? 0.45 : 0.22)) {
      this.spawnParticles(pt.x, pt.y - 14, 1, true);
    }

    if (useTail) {
      // Animated ocean-blue whale tail slap onto any configured/smart key!
      this.tail.slapAt = now;
      this.tail.releaseAt = -10000;
      this.tail.heldVks.add(vk);
      this.tail.slapTargetX = pt.x;
      this.tail.slapTargetY = pt.y;
      this.tail.squash = 1;
      if (!mouseBusy) {
        this.bodyTiltTarget = normX >= 0 ? -0.075 : 0.055;
        this.bodyShiftTarget = normX >= 0 ? -7 : 8;
      }
      this.ripples.push({ x: pt.x, y: pt.y, r: 6, life: 1 });
      this.ripples.push({ x: pt.x, y: pt.y, r: 2, life: 0.85 });
      this.spawnParticles(pt.x, pt.y - 8, 3, true);
    } else if (mouseBusy) {
      // Simultaneous mouse + keyboard: left hand stays glued on mouse, right hand taps main keyboard!
      const shiftBase = metrics.mouseShiftTyping;
      const curCharX = charX + shiftBase;
      const comfortX = Math.max(curCharX - 10, Math.min(curCharX + 112, pt.x));
      const comfortY = Math.min(layout.kbCenterY + 6, pt.y);
      this.rightHand.tx = comfortX;
      this.rightHand.ty = comfortY;
      this.rightHand.lastAt = now;
      this.rightHand.squash = 1;
      this.rightHand.heldVks.add(vk);
    } else {
      // Cozy two-handed typing with gentle micro-sway (±5.5°)
      this.bodyTiltTarget = normX * 0.125;
      this.bodyShiftTarget = normX * metrics.typingShiftAmp;
      const comfortX =
        charX +
        this.bodyShiftTarget +
        Math.max(-104, Math.min(104, (pt.x - charX) * 0.92));
      const comfortY = Math.min(layout.kbCenterY + 10, pt.y);
      if (isLeftSide) {
        this.leftHand.tx = comfortX;
        this.leftHand.ty = comfortY;
        this.leftHand.lastAt = now;
        this.leftHand.squash = 1;
        this.leftHand.heldVks.add(vk);
      } else {
        this.rightHand.tx = comfortX;
        this.rightHand.ty = comfortY;
        this.rightHand.lastAt = now;
        this.rightHand.squash = 1;
        this.rightHand.heldVks.add(vk);
      }
    }
  }

  public onKeyUp(vk: number): void {
    const now = performance.now();
    this.leftHand.heldVks.delete(vk);
    this.rightHand.heldVks.delete(vk);
    if (this.tail.heldVks.has(vk)) {
      this.tail.heldVks.delete(vk);
      if (this.tail.heldVks.size === 0) {
        this.tail.releaseAt = now;
      }
    }
  }

  protected spawnParticles(x: number, y: number, count: number, onlyDrop: boolean, onlyHeart = false): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * (onlyDrop ? 28 : 48),
        y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * (onlyDrop ? 2.2 : 0.8),
        vy: -1.1 - Math.random() * 1.2,
        life: 1,
        kind: onlyDrop ? 'drop' : onlyHeart || Math.random() > 0.45 ? 'heart' : 'drop',
      });
    }
  }

  public setVoiceLevel(level: number, tone: VoiceTone = 'normal'): void {
    if (tone !== 'normal') {
      if (this.feeling !== tone || performance.now() > this.feelingUntil) this.hairVel += tone === 'scream' ? 4 : -4;
      this.feeling = tone;
      this.feelingUntil = performance.now() + (tone === 'scream' ? 1500 : 1300);
    }
    // Am bat dau: nay nguoi + toc mot chut, noi cang to nay cang manh
    const rise = level - this.voiceTarget;
    if (rise > 0.2) {
      this.bodyBob = Math.min(1.1, this.bodyBob + rise * 0.7);
      this.hairVel += (Math.random() < 0.5 ? -1 : 1) * rise * 1.6;
    }
    this.voiceTarget = level;
    this.voiceAt = performance.now();
  }

  /** Khau hinh khi noi; null = khong noi, dung mieng theo cam xuc. */
  protected voiceMouth(maxOpen: number, minHalf: number, maxHalf: number): { open: number; half: number } | null {
    if (this.talk < 0.12) return null;
    const v = this.voice;
    return { open: v > 0.06 ? maxOpen * (0.14 + v * 0.86) : 0, half: minHalf + (maxHalf - minHalf) * v };
  }

  public playAct(kind: QuickAct, ms: number): void {
    const now = performance.now();
    this.stopAct();
    this.feelingUntil = -10000;
    this.bodyBob = Math.min(1.1, this.bodyBob + 0.7);
    if (kind === 'angry') {
      this.feeling = 'shout';
      this.feelingUntil = now + ms;
      this.hairVel -= 4;
      return;
    }
    this.act = kind;
    this.actAt = now;
    this.actUntil = now + ms;
    this.actFired = false;
  }

  public stopAct(): void {
    if (!this.act) return;
    if (this.act === 'dizzy') {
      this.moodTier = 0;
      this.moodChangedAt = performance.now();
    }
    this.act = null;
    this.blinkUntil = -10000;
  }

  /** Chay truoc phan tinh net mat: nham mat, nghieng nguoi, hat hoi... */
  private stepAct(dt: number, now: number, layout: DaFeiYuLayout): void {
    if (!this.act) return;
    if (layout.privacyMode || now >= this.actUntil) {
      this.stopAct();
      return;
    }
    const t = now - this.actAt;
    const x = this.metrics(layout).charX + this.bodyShiftX;
    if (this.act === 'dizzy') {
      this.moodTier = 2;
      this.moodChangedAt = now;
      if (this.emoteDizzy) {
        const a = (t / 1320) * Math.PI * 2;
        this.bodyTiltVel += Math.sin(a) * 15 * dt;
        this.bodyBob = 1 - Math.cos(a * 2) * 0.9;
      } else this.bodyTiltVel += Math.cos(t * 0.0062) * 2.6 * dt;
    } else if (this.act === 'sleep') {
      this.moodTier = 0;
      this.blinkUntil = now + 120;
      this.bodyTiltVel += Math.sin(t * 0.0017) * 0.7 * dt;
    } else if (this.act === 'love') {
      if (Math.random() < dt * 9) this.spawnParticles(x + (Math.random() - 0.5) * 90, 130, 1, false, true);
    } else if (this.act === 'sneeze') {
      // Hat hoi: nham mat lay hoi, roi "hat xi" nay manh va van nuoc
      this.moodTier = 0;
      if (t < 1300) this.blinkUntil = now + 120;
      // "Ha..." mieng he dan, "xi!" ha to, roi ngam lai
      if (t > 180 && t < 980) {
        this.voiceTarget = t < 560 ? 0.3 : 1;
        this.voiceAt = now;
      } else if (t >= 980 && this.voiceAt > this.actAt) this.voiceAt = -10000;
      if (t > 560 && !this.actFired) {
        this.actFired = true;
        this.bodyBob = 1.35;
        this.hit = 1;
        this.hairVel += 6;
        this.bodyTiltVel += 1.1;
      }
    }
  }

  /** Hat xi: giot nuoc ban toe tu mui xuong hai ben, kem hai cum hoi trang. */
  private renderSneeze(ctx: CanvasRenderingContext2D, t: number, nose: { x: number; y: number }): void {
    if (t < 0 || t > 950) return;
    const s = t / 1000;
    ctx.save();
    ctx.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const p = Math.min(1, t / 620);
      ctx.globalAlpha = (1 - p) * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#8fb8d8';
      ctx.lineWidth = 2;
      const px = nose.x + side * (16 + 40 * Math.sqrt(p));
      const py = nose.y + 10 + 10 * p;
      const puff = new Path2D();
      for (const [ox, oy, r] of [[-6, 2, 6], [0, -3, 8], [7, 2, 6]] as const) {
        puff.moveTo(px + ox + r * (0.6 + p), py + oy);
        puff.arc(px + ox, py + oy, r * (0.6 + p), 0, Math.PI * 2);
      }
      ctx.stroke(puff);
      ctx.fill(puff);
    }
    for (let i = 0; i < 13; i++) {
      // Moi giot mot goc, toc do, do tre rieng de khong xep thanh vong
      const r1 = (i * 0.618) % 1;
      const r2 = (i * 0.381 + 0.17) % 1;
      const q = s - r2 * 0.09;
      if (q <= 0) continue;
      const a = Math.PI * (0.02 + 0.96 * ((i + 0.5) / 13)) + (r1 - 0.5) * 0.3;
      const k = ((1 - Math.exp(-4 * q)) / 4) * (150 + r1 * 330);
      const dx = nose.x + Math.cos(a) * k * 1.15;
      const dy = nose.y + 8 + Math.sin(a) * k * 0.62 + 110 * q * q;
      ctx.globalAlpha = Math.max(0, Math.min(1, (950 - t) / 350));
      ctx.beginPath();
      ctx.arc(dx, dy, 1.8 + r2 * 3.2, 0, Math.PI * 2);
      ctx.strokeStyle = '#3f86bd';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#a9e0ff';
      ctx.fill();
    }
    ctx.restore();
  }

  /** Duoc vuot ve: hai tim do nay ra hai ben dau roi bay len, theo emote Pat cua EmoteLab. */
  private renderPatHearts(ctx: CanvasRenderingContext2D, now: number, layout: DaFeiYuLayout): void {
    if (this.patGlow < 0.02) return;
    const g = this.computeGeom(now, layout);
    const eye = g.spritePointToWorld(...this.anchors.eye);
    for (const [side, size, lag] of [[-1, 9.5, 0], [1, 12.5, 90]] as const) {
      const t = now - this.patSince - lag;
      if (t < 0) continue;
      const turn = Math.floor(t / 950);
      const p = (t % 950) / 950;
      const pop = Math.min(1, p / 0.16);
      const grow = pop < 1 ? pop * (1.25 - 0.25 * pop) : 1;
      const wob = Math.sin(turn * 2.4 + side) * 5;
      ctx.save();
      ctx.globalAlpha = this.patGlow * Math.min(1, (1 - p) / 0.28);
      ctx.translate(eye.x + side * (74 + p * 5) + wob, eye.y - 4 - p * 46 - (side > 0 ? 8 : 0));
      ctx.rotate(side * (0.55 - p * 0.5) + Math.sin(p * 9) * 0.08);
      ctx.scale(grow * (1 + (1 - pop) * 0.5), grow * (1 - (1 - pop) * 0.35));
      drawHeart(ctx, size);
      ctx.restore();
    }
  }

  /** Sao xoay quanh dau / chu Z bay len, ve tren cung. */
  public renderAct(ctx: CanvasRenderingContext2D, now: number, layout: DaFeiYuLayout): void {
    if (!layout.privacyMode) this.renderPatHearts(ctx, now, layout);
    if (this.emoteDizzy) return;
    if (!this.act || this.act === 'love' || this.act === 'happy' || layout.privacyMode) return;
    const g = this.computeGeom(now, layout);
    if (this.act === 'sneeze') {
      this.renderSneeze(ctx, now - this.actAt - 560, g.spritePointToWorld(...this.nosePoint));
      return;
    }
    const top = g.spritePointToWorld(...this.anchors.crown);
    const t = now - this.actAt;
    const fade = Math.max(0, Math.min(1, t / 250, (this.actUntil - now) / 350));
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3a3346';
    if (this.act === 'dizzy') {
      for (let i = 0; i < 4; i++) {
        const a = t * 0.0046 + (i * Math.PI) / 2;
        const r = 9 + Math.sin(a) * 2.5;
        ctx.globalAlpha = fade * (0.72 + Math.sin(a) * 0.28);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const q = a * 0.8 + (k * Math.PI) / 5;
          const d = k % 2 ? r * 0.48 : r;
          ctx.lineTo(top.x + Math.cos(a) * 52 + Math.cos(q) * d, top.y + 4 + Math.sin(a) * 13 + Math.sin(q) * d);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffd34d';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
      }
    } else {
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const p = (t / 2600 + i / 3) % 1;
        if (t < 300 + i * 500 && p > t / 2600) continue;
        ctx.globalAlpha = fade * Math.sin(p * Math.PI);
        ctx.font = `900 ${Math.round(13 + p * 15)}px "Segoe UI", sans-serif`;
        const zx = top.x + 50 + p * 26 + Math.sin(p * 7) * 4;
        const zy = top.y + 42 - p * 58;
        ctx.lineWidth = 4;
        ctx.strokeText('Z', zx, zy);
        ctx.fillStyle = '#bfe0ff';
        ctx.fillText('Z', zx, zy);
      }
    }
    ctx.restore();
  }

  public update(dt: number, now: number, layout: DaFeiYuLayout): void {
    this.stepAct(dt, now, layout);
    const feels = (tone: VoiceTone) => (!layout.privacyMode && this.feeling === tone && now < this.feelingUntil ? 1 : 0);
    const ease = (v: number, goal: number) => {
      const next = v + (goal - v) * (1 - Math.exp(-(goal > v ? 30 : 9) * dt));
      return next < 0.02 && goal === 0 ? 0 : next;
    };
    this.fear = ease(this.fear, feels('scream'));
    this.rage = ease(this.rage, feels('shout'));
    const voiceGoal = now - this.voiceAt < 350 ? this.voiceTarget : 0;
    this.voice += (voiceGoal - this.voice) * (1 - Math.exp(-(voiceGoal > this.voice ? 38 : 20) * dt));
    if (this.voice < 0.01) this.voice = 0;
    this.talk = this.voice > 0.06 ? 1 : this.talk * Math.exp(-2.4 * dt);
    this.bodyBob *= Math.exp(-12 * dt);
    this.hit *= Math.exp(-7.5 * dt);
    if (this.hit < 0.01) this.hit = 0;
    const hs = Math.max(1, Math.ceil(dt * 240));
    for (let i = 0; i < hs; i++) {
      const lag = -this.bodyTiltVel * 0.05 - this.bodyShiftVel * 0.0006;
      this.hairVel += ((lag - this.hairAng) * 260 - this.hairVel * 9) * (dt / hs);
      this.hairAng += this.hairVel * (dt / hs);
    }
    this.hairAng = Math.max(-0.26, Math.min(0.26, this.hairAng));

    const isHappy = !layout.privacyMode && layout.petEnergy > 0.25;
    const isTyping =
      !layout.privacyMode &&
      !layout.gamepadActive &&
      (now - this.lastKeyAt < 550 ||
        this.tail.heldVks.size > 0 ||
        this.leftHand.heldVks.size > 0 ||
        this.rightHand.heldVks.size > 0);
    const mouseMode =
      !layout.privacyMode &&
      !layout.gamepadActive &&
      !isHappy &&
      (layout.mouseLeft || layout.mouseRight || now - layout.mouseActiveAt < 900);

    // 1) Calm 2.8s typing-speed window + hysteresis-locked blush mood (min 2.2s dwell, zero flicker!)
    while (this.keyTimes.length && now - this.keyTimes[0] > 2800) {
      this.keyTimes.shift();
    }
    const typingCPS = this.keyTimes.length / 2.8;
    const heatTarget = layout.privacyMode
      ? 0
      : Math.min(1, Math.max(0, (typingCPS - 2.4) / 5.4));
    if (heatTarget > this.typingHeat) {
      this.typingHeat += (heatTarget - this.typingHeat) * (1 - Math.exp(-2.2 * dt));
    } else {
      this.typingHeat += (heatTarget - this.typingHeat) * (1 - Math.exp(-0.65 * dt));
    }

    const dwell = now - this.moodChangedAt;
    if (this.moodTier === 0) {
      if (this.typingHeat >= 0.22 && dwell >= 700) {
        this.moodTier = 1;
        this.moodChangedAt = now;
      }
    } else if (this.moodTier === 1) {
      if (this.typingHeat >= 0.6 && dwell >= 1500) {
        this.moodTier = 2;
        this.moodChangedAt = now;
      } else if (this.typingHeat < 0.10 && dwell >= 2000) {
        this.moodTier = 0;
        this.moodChangedAt = now;
      }
    } else if (this.moodTier === 2) {
      if (this.typingHeat < 0.40 && dwell >= 2200) {
        this.moodTier = 1;
        this.moodChangedAt = now;
      }
    }

    const targetBlush = Math.max(
      this.typingHeat * 0.92,
      isHappy ? 0.45 : 0,
      layout.privacyMode ? 0.46 : 0,
      this.moodTier === 1 ? 0.55 : this.moodTier === 2 ? 0.85 : 0,
    );
    this.blushLevel += (targetBlush - this.blushLevel) * (1 - Math.exp(-3.2 * dt));

    // Natural calm blinking every 4.5 - 7.2s
    if (now >= this.nextBlinkAt) {
      this.blinkUntil = now + 135;
      this.nextBlinkAt = now + 4500 + Math.random() * 2700;
    }

    const metrics = this.metrics(layout);
    const charX = metrics.charX;
    const patted = isHappy && (!this.act || this.act === 'happy');
    this.patGlow += ((patted ? 1 : 0) - this.patGlow) * (1 - Math.exp(-(patted ? 14 : 7) * dt));
    if (!patted && this.patGlow < 0.02) this.patSince = now;
    if (!isHappy && !layout.privacyMode && this.moodTier === 2 && !this.emoteDizzy && Math.random() < 0.025) {
      this.spawnParticles(charX + this.bodyShiftX, 124, 1, false);
    }

    const peekAmt = Math.max(0, Math.min(1, layout.peekAmount ?? 0));
    const isPeeking = peekAmt > 0.08;
    const gamepadMode = Boolean(layout.gamepadActive) && !layout.privacyMode && !isHappy && !isPeeking;
    this.lastIsPeeking = isPeeking;
    this.lastPrivacyMode = layout.privacyMode;
    const thinkAmt =
      !layout.privacyMode && !isHappy && !isPeeking && !mouseMode && !isTyping && !gamepadMode
        ? Math.max(0, Math.min(1, layout.thinkingAmt ?? 0))
        : 0;
    const thinkPhase = layout.thinkingPhase ?? 0;
    this.lastThinkAmt = thinkAmt;

    // 2) Body spring physics
    if (isPeeking) {
      // Keep head cleanly anchored on the peek pivot (no off-center mouse-lean shift or typing dive)
      this.bodyShiftTarget = 0;
      this.bodyTiltTarget = Math.sin(now * 0.0026) * 0.025;
      this.bodyDiveTarget = 0;
      this.bodyDiveY *= Math.exp(-10 * dt);
    } else if (layout.privacyMode) {
      this.bodyShiftTarget = 0;
      const shySway =
        Math.sin(now * 0.0042) * 0.032 +
        (now - layout.privacyTypingAt < 240 ? Math.sin(now * 0.04) * 0.024 : 0);
      this.bodyTiltTarget = shySway;
      this.bodyDiveTarget = 0;
      this.bodyDiveY *= Math.exp(-9 * dt);
    } else if (gamepadMode) {
      const gx = Math.max(-1, Math.min(1, layout.gamepadStickX ?? 0));
      this.bodyShiftTarget = gx * 10;
      this.bodyTiltTarget = gx * 0.075;
      this.bodyDiveTarget = 10;
      this.bodyDiveY += (10 - this.bodyDiveY) * (1 - Math.exp(-10 * dt));
    } else if (mouseMode) {
      const baseShift = metrics.mouseShiftIdle;
      this.bodyShiftTarget = baseShift + (layout.mouseNX - 0.5) * 12;
      this.bodyTiltTarget = -0.10;
      this.bodyDiveTarget = 8;
      this.bodyDiveY += (8 - this.bodyDiveY) * (1 - Math.exp(-10 * dt));
    } else if (thinkAmt > 0.005) {
      this.bodyShiftTarget = 0;
      this.bodyTiltTarget = (0.085 + Math.sin(thinkPhase) * 0.026) * thinkAmt;
      this.bodyDiveTarget = 0;
      this.bodyDiveY *= Math.exp(-9 * dt);
    } else if (!isTyping) {
      this.bodyShiftTarget = 0;
      this.bodyTiltTarget = 0;
      this.bodyDiveTarget = 0;
      this.bodyDiveY *= Math.exp(-9 * dt);
    } else {
      this.bodyDiveTarget = 0;
      this.bodyDiveY *= Math.exp(-9 * dt);
    }

    const steps = Math.max(1, Math.ceil(dt * 240));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const shiftAcc = (this.bodyShiftTarget - this.bodyShiftX) * 160 - this.bodyShiftVel * 18;
      this.bodyShiftVel += shiftAcc * h;
      this.bodyShiftX += this.bodyShiftVel * h;

      const tiltAcc = (this.bodyTiltTarget - this.bodyTilt) * 180 - this.bodyTiltVel * 17;
      this.bodyTiltVel += tiltAcc * h;
      this.bodyTilt += this.bodyTiltVel * h;
    }

    const g = this.computeGeom(now, layout);

    // 2a) Follow the pointer between glances at keys and tail slap targets.
    const lastClickTs = Math.max(this.lastMouseClickAt, layout.mouseClickAt || -10000);
    const activeMouseClick =
      !layout.privacyMode &&
      !isHappy &&
      !isPeeking &&
      (layout.mouseLeft || layout.mouseRight || now - lastClickTs < 950);
    const activeKeyGaze =
      !layout.privacyMode &&
      !isHappy &&
      !isPeeking &&
      (now - this.lastKeyGazeAt < 950 ||
        this.leftHand.heldVks.size > 0 ||
        this.rightHand.heldVks.size > 0 ||
        this.tail.heldVks.size > 0);

    const canGaze = !layout.privacyMode && !isHappy;
    const pointerGazeAvailable =
      canGaze &&
      (Boolean(layout.cursor) ||
        (layout.eyeGazeMode === 'screen' && Boolean(layout.hasGlobalScreenCursor)));
    let gazeTarget = pointerGazeAvailable ? layout.cursor : null;
    let pointerDriven = pointerGazeAvailable;
    if (
      gamepadMode &&
      layout.gamepadLeftHand &&
      layout.gamepadRightHand &&
      (layout.gamepadInputLive || now - (layout.gamepadLastInputAt ?? -10000) < 2500)
    ) {
      const gx = Math.max(-1, Math.min(1, layout.gamepadStickX ?? 0));
      const gy = Math.max(-1, Math.min(1, layout.gamepadStickY ?? 0));
      gazeTarget = {
        x: (layout.gamepadLeftHand.x + layout.gamepadRightHand.x) * 0.5 + gx * 26,
        y: (layout.gamepadLeftHand.y + layout.gamepadRightHand.y) * 0.5 - gy * 14,
      };
      pointerDriven = false;
    } else if (activeKeyGaze && (!activeMouseClick || this.lastKeyGazeAt > lastClickTs)) {
      gazeTarget = { x: this.lastKeyPtX, y: this.lastKeyPtY };
      pointerDriven = false;
    } else if (!pointerDriven && !gazeTarget && !isPeeking && (activeMouseClick || mouseMode)) {
      gazeTarget = { x: layout.mouseBtnX, y: layout.mouseBtnY };
      pointerDriven = false;
    }

    let gazeTx = 0;
    let gazeTy = 0;
    const hasGazeTarget = pointerDriven || Boolean(gazeTarget);
    if (hasGazeTarget) {
      const eyeWorld = g.spritePointToWorld(...this.anchors.eye);
      if (pointerDriven) {
        const pointerGaze = resolveDaFeiYuPointerGaze({
          mode: layout.eyeGazeMode,
          eyeWorld,
          bodyTilt: this.bodyTilt,
          logicalW: layout.logicalW,
          logicalH: layout.logicalH,
          cursor: layout.cursor,
          cursorOverCat: Boolean(layout.cursorOverCat),
          screenGazeAnchor: layout.screenGazeAnchor ?? null,
          hasGlobalScreenCursor: Boolean(layout.hasGlobalScreenCursor),
          globalMouseNX: layout.globalMouseNX ?? 0.5,
          globalMouseNY: layout.globalMouseNY ?? 0.5,
        });
        gazeTx = pointerGaze.x;
        gazeTy = pointerGaze.y;
      } else if (gazeTarget) {
        const localGaze = mapDaFeiYuLocalGaze(gazeTarget, eyeWorld, this.bodyTilt);
        gazeTx = localGaze.x;
        gazeTy = localGaze.y;
      }
    }
    if (thinkAmt > 0.005) {
      const w = thinkAmt * 0.85;
      const thinkGazeX = -2.2 + Math.sin(thinkPhase * 0.5) * 1.1;
      const thinkGazeY = -2.4;
      gazeTx = gazeTx * (1 - w) + thinkGazeX * w;
      gazeTy = gazeTy * (1 - w) + thinkGazeY * w;
    }
    this.eyeGazeTargetX = gazeTx;
    this.eyeGazeTargetY = gazeTy;

    const gazeRate = hasGazeTarget || thinkAmt > 0.05 ? 20 : 8.5;
    const gazeLerp = 1 - Math.exp(-gazeRate * dt);
    this.eyeGazeX += (gazeTx - this.eyeGazeX) * gazeLerp;
    this.eyeGazeY += (gazeTy - this.eyeGazeY) * gazeLerp;

    // 2b) Whale tail physics (relative to waist anchor so rapid body shifts NEVER detach the tail!)
    const tailRoot = g.spritePointToWorld(0.56, 0.785);
    const wagSpeed = isHappy
      ? 0.015
      : this.typingHeat > 0.45
        ? 0.014
        : isTyping
          ? 0.0082
          : 0.0042;
    const wagRate = wagSpeed * 1000;
    this.tail.wagPhaseX = (this.tail.wagPhaseX + dt * wagRate) % (Math.PI * 2);
    this.tail.wagPhaseY = (this.tail.wagPhaseY + dt * wagRate * 1.15) % (Math.PI * 2);
    const idleWag = Math.sin(this.tail.wagPhaseX) * (isHappy ? 0.34 : 0.16 + this.typingHeat * 0.16);
    const maxIdleOffX = Math.max(54, Math.min(86, layout.logicalW - 26 - tailRoot.x));
    const idleOffX = maxIdleOffX + Math.sin(this.tail.wagPhaseX) * 9;
    const idleOffY = -36 + Math.cos(this.tail.wagPhaseY) * 7;

    if (gamepadMode && layout.gamepadTailTarget) {
      const tailKey = layout.gamepadTailKey ?? '';
      const switched = !this.gpTailWasActive || tailKey !== this.gpTailLastKey;
      this.tail.slapTargetX = layout.gamepadTailTarget.x;
      this.tail.slapTargetY = layout.gamepadTailTarget.y;
      if (switched) {
        this.tail.slapAt = now;
        this.tail.squash = 0.85;
        this.ripples.push({
          x: layout.gamepadTailTarget.x,
          y: layout.gamepadTailTarget.y + 2,
          r: 4,
          life: 0.72,
        });
        if (this.ripples.length > 8) this.ripples.shift();
      }
      this.tail.releaseAt = now + 80;
      this.gpTailWasActive = true;
      this.gpTailLastKey = tailKey;
    } else if (this.gpTailWasActive) {
      this.gpTailWasActive = false;
      this.gpTailLastKey = '';
      if (this.tail.heldVks.size === 0) {
        this.tail.releaseAt = now;
      }
    }

    const tailAge = Math.max(0, now - this.tail.slapAt);
    const holdingSlap =
      !layout.privacyMode &&
      (this.gpTailWasActive ||
        this.tail.heldVks.size > 0 ||
        (this.tail.slapAt > 0 && tailAge < 260));
    let targetPhase = 0;
    if (holdingSlap) {
      targetPhase = Math.min(1, tailAge / 65);
    } else if (!layout.privacyMode && this.tail.slapAt > 0) {
      const holdEnd = Math.max(this.tail.slapAt + 260, this.tail.releaseAt);
      const retElapsed = Math.max(0, now - holdEnd);
      targetPhase = Math.max(0, 1 - retElapsed / 220);
    }
    this.tail.phase += (targetPhase - this.tail.phase) * (1 - Math.exp(-34 * dt));
    if (this.tail.phase < 0.002 && targetPhase === 0) this.tail.phase = 0;

    const slapOffX = this.tail.slapTargetX - tailRoot.x;
    const slapOffY = this.tail.slapTargetY - tailRoot.y;
    const targetRelX = idleOffX + (slapOffX - idleOffX) * this.tail.phase;
    const targetRelY = idleOffY + (slapOffY - idleOffY) * this.tail.phase;
    const tLerp = 1 - Math.exp(-36 * dt);
    this.tail.relX += (targetRelX - this.tail.relX) * tLerp;
    this.tail.relY += (targetRelY - this.tail.relY) * tLerp;
    this.tail.squash *= Math.exp(-11 * dt);
    this.tail.activeWag = idleWag * (1 - this.tail.phase) + -0.08 * this.tail.phase;

    // 2c) Pure round chibi hand target & exponential smoothing (lives in update() so isAnimating() sees exact hand convergence)
    const shL = g.spritePointToWorld(...this.anchors.shL);
    const shR = g.spritePointToWorld(...this.anchors.shR);
    let { lTargetX, lTargetY, rTargetX, rTargetY } = this.computeHandTargets(
      now,
      layout,
      g,
      shL,
      shR,
      isHappy,
      mouseMode,
    );
    // So / tuc: tay nao dang ranh thi co len, tay dang go hay cam chuot van lam viec
    const fists = this.fists();
    if (fists && !layout.privacyMode && !isHappy && !layout.gamepadActive) {
      const busy = (h: HandState) => now - h.lastAt < 380 || h.heldVks.size > 0;
      if (!mouseMode && !busy(this.leftHand)) ({ x: lTargetX, y: lTargetY } = g.spritePointToWorld(...fists.l));
      if (!busy(this.rightHand)) ({ x: rTargetX, y: rTargetY } = g.spritePointToWorld(...fists.r));
    }
    this.leftHandTargetX = lTargetX;
    this.leftHandTargetY = lTargetY;
    this.rightHandTargetX = rTargetX;
    this.rightHandTargetY = rTargetY;

    const layoutKey = layout.keyboardLayout ?? (layout.is108 ? '108' : '65');
    if (!this.handsInitialized || this.lastLayoutKey !== layoutKey) {
      this.handsInitialized = true;
      this.lastLayoutKey = layoutKey;
      this.leftHand.x = lTargetX;
      this.leftHand.y = lTargetY;
      this.rightHand.x = rTargetX;
      this.rightHand.y = rTargetY;
    } else {
      const hLerp = 1 - Math.exp(-26 * dt);
      this.leftHand.x += (lTargetX - this.leftHand.x) * hLerp;
      this.leftHand.y += (lTargetY - this.leftHand.y) * hLerp;
      this.rightHand.x += (rTargetX - this.rightHand.x) * hLerp;
      this.rightHand.y += (rTargetY - this.rightHand.y) * hLerp;
    }
    this.leftHand.squash *= Math.exp(-14 * dt);
    this.rightHand.squash *= Math.exp(-14 * dt);

    // 3) Ripples & particles
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += 58 * dt;
      rp.life -= 2.2 * dt;
      if (rp.life <= 0) this.ripples.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.022 * (dt * 60);
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  public isAnimating(): boolean {
    if (this.act) return true;
    if (
      Math.abs(this.bodyShiftTarget - this.bodyShiftX) > 0.6 ||
      Math.abs(this.bodyShiftVel) > 2.5
    ) {
      return true;
    }
    if (
      !this.lastIsPeeking &&
      !this.lastPrivacyMode &&
      (Math.abs(this.bodyTiltTarget - this.bodyTilt) > 0.004 ||
        Math.abs(this.bodyTiltVel) > 0.02)
    ) {
      return true;
    }
    if (Math.abs(this.bodyDiveTarget - this.bodyDiveY) > 0.2 || this.bodyBob > 0.02 || this.hit > 0.02 || this.voice > 0 || this.fear > 0 || this.rage > 0) {
      return true;
    }
    if (Math.abs(this.hairVel) > 0.03 || Math.abs(this.hairAng) > 0.006) {
      return true;
    }
    if (
      !this.lastPrivacyMode &&
      this.handsInitialized &&
      (Math.hypot(this.leftHand.x - this.leftHandTargetX, this.leftHand.y - this.leftHandTargetY) > 1.5 ||
        Math.hypot(this.rightHand.x - this.rightHandTargetX, this.rightHand.y - this.rightHandTargetY) > 1.5)
    ) {
      return true;
    }
    if (this.tail.phase > 0.01 || this.ripples.length > 0 || this.particles.length > 0) {
      return true;
    }
    if (this.lastThinkAmt > 0.02) {
      return true;
    }
    if (
      Math.hypot(this.eyeGazeTargetX - this.eyeGazeX, this.eyeGazeTargetY - this.eyeGazeY) > 0.12
    ) {
      return true;
    }
    return false;
  }

  protected computeHandTargets(
    now: number,
    layout: DaFeiYuLayout,
    g: ReturnType<KeiRenderer['computeGeom']>,
    shL: { x: number; y: number },
    shR: { x: number; y: number },
    isHappy: boolean,
    mouseMode: boolean,
  ): { lTargetX: number; lTargetY: number; rTargetX: number; rTargetY: number } {
    const leftTyping =
      !layout.privacyMode &&
      !mouseMode &&
      (now - this.leftHand.lastAt < 380 || this.leftHand.heldVks.size > 0);
    const rightTyping =
      !layout.privacyMode &&
      (now - this.rightHand.lastAt < 380 || this.rightHand.heldVks.size > 0);

    let lTargetX: number;
    let lTargetY: number;
    let rTargetX: number;
    let rTargetY: number;
    if (layout.privacyMode) {
      const eyeL = g.spritePointToWorld(...this.face.coverL);
      const eyeR = g.spritePointToWorld(...this.face.coverR);
      const shyBob = Math.sin(now * 0.008) * 1.4;
      lTargetX = eyeL.x;
      lTargetY = eyeL.y + shyBob;
      rTargetX = eyeR.x;
      rTargetY = eyeR.y - shyBob;
    } else if (isHappy) {
      const cheer = Math.sin(now * 0.016) * 5.0;
      lTargetX = shL.x - 14;
      lTargetY = shL.y + 4 + cheer;
      rTargetX = shR.x + 14;
      rTargetY = shR.y + 4 - cheer;
    } else if (layout.gamepadActive && layout.gamepadLeftHand && layout.gamepadRightHand) {
      lTargetX = layout.gamepadLeftHand.x;
      lTargetY = layout.gamepadLeftHand.y;
      rTargetX = layout.gamepadRightHand.x;
      rTargetY = layout.gamepadRightHand.y;
    } else {
      if (mouseMode) {
        const pressOff = layout.mouseLeft || layout.mouseRight ? 2.5 : 0;
        lTargetX = layout.mouseBtnX;
        lTargetY = layout.mouseBtnY + pressOff;
      } else if (leftTyping) {
        lTargetX = this.leftHand.tx;
        lTargetY = this.leftHand.ty;
      } else {
        lTargetX = shL.x - 8;
        lTargetY = shL.y + 30;
      }
      if (rightTyping) {
        rTargetX = this.rightHand.tx;
        rTargetY = this.rightHand.ty;
      } else {
        const restRX = shR.x + 8;
        const restRY = shR.y + 30;
        const anyTypingNow =
          now - this.lastKeyAt < 550 ||
          this.tail.heldVks.size > 0 ||
          this.leftHand.heldVks.size > 0 ||
          this.rightHand.heldVks.size > 0;
        const thinkW =
          !mouseMode && !layout.privacyMode && !isHappy && !anyTypingNow
            ? Math.max(0, Math.min(1, layout.thinkingAmt ?? 0))
            : 0;
        if (thinkW > 0.05) {
          const chinPt = g.spritePointToWorld(...this.face.chin);
          const bob = Math.sin((layout.thinkingPhase ?? 0) * 2.0) * 2.0;
          rTargetX = restRX + (chinPt.x - restRX) * thinkW;
          rTargetY = restRY + (chinPt.y + bob - restRY) * thinkW;
        } else {
          rTargetX = restRX;
          rTargetY = restRY;
        }
      }
    }
    return { lTargetX, lTargetY, rTargetX, rTargetY };
  }

  protected computeGeom(now: number, layout: DaFeiYuLayout) {
    const metrics = this.metrics(layout);
    const charX = metrics.charX;
    const baseCharY = metrics.baseCharY;
    const breath = Math.sin(now * 0.0034) * 2.2 + this.bodyBob * 5.5 + this.bodyDiveY;
    const charCenterX = charX + this.bodyShiftX + this.centerOffsetX(layout);
    const charBaseY = baseCharY + breath;
    const drawW = metrics.drawW;
    const drawH = drawW * (278 / 224);
    const pivotOff = 48;
    const pivotY = charBaseY - pivotOff;

    const spritePointToWorld = (normX: number, normY: number) => {
      const lx = (normX - 0.5) * drawW;
      const ly = normY * drawH - drawH + pivotOff;
      const c = Math.cos(this.bodyTilt);
      const s = Math.sin(this.bodyTilt);
      return {
        x: charCenterX + lx * c - ly * s,
        y: pivotY + lx * s + ly * c,
      };
    };

    return {
      charCenterX,
      charBaseY,
      drawW,
      drawH,
      pivotOff,
      pivotY,
      spritePointToWorld,
    };
  }

  /** Chom toc va hai tai toc, ve SAU lung than, nay theo nhip go. Toa do sprite 224x278. */
  protected drawBackHair(ctx: CanvasRenderingContext2D): void {
    if (!this.parts) return;
    const bits = [
      [this.parts.tuftL, 67, 48, this.hairAng * 0.6 + this.hit * 0.1],
      [this.parts.tuftR, 157, 48, this.hairAng * 0.6 - this.hit * 0.1],
      [this.parts.ahoge, 112, 43, this.hairAng * 1.25],
    ] as const;
    for (const [img, px, py, ang] of bits) {
      if (!img.complete || img.naturalWidth <= 0) continue;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.max(-0.2, Math.min(0.2, ang)));
      ctx.drawImage(img, -px, -py, 224, 278);
      ctx.restore();
    }
  }

  /** Cho dat hai nam tay khi so / tuc (ti le tren hinh); null = khong co kieu nay. */
  protected fists(): { l: [number, number]; r: [number, number] } | null {
    if (this.fear > 0.5) return { l: [0.385, 0.705], r: [0.615, 0.705] };
    if (this.rage > 0.5) return { l: [0.31, 0.675], r: [0.69, 0.675] };
    return null;
  }

  /** Vi tri net run [x0, y0, x1, y1] va gan do [x, y, ban kinh, goc, lech nhip]. */
  protected readonly marks: {
    readonly lines: readonly (readonly [number, number, number, number])[];
    readonly veins: readonly (readonly [number, number, number, number, number])[];
  } = {
    lines: [[40, 72, 25, 102], [20, 150, 25, 184], [186, 74, 200, 104], [204, 150, 194, 184]],
    veins: [[158, 94, 25, 0.35, 0], [50, 172, 14, -0.1, 1.6]],
  };

  protected readonly veinInks: readonly (readonly [number, string])[] = [[0.5, '#c81e23'], [0.3, '#ff636c']];

  /** Net run den quanh nguoi khi so, dau gan do khi tuc (theo GIF Scared / Angry). Toa do 224x278. */
  protected drawFeelingMarks(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (this.fear > 0) {
      ctx.globalAlpha = this.fear;
      const flip = Math.floor(now / 70) % 2 ? 1 : -1;
      for (const [x0, y0, x1, y1] of this.marks.lines) {
        const nx = (y1 - y0) / 34;
        const ny = -(x1 - x0) / 34;
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const u = i / 12;
          const w = Math.sin(u * Math.PI * 3) * 3.4 * flip;
          ctx.lineTo(x0 + (x1 - x0) * u + nx * w, y0 + (y1 - y0) * u + ny * w);
        }
        // Vien trang de van thay tren nen toi
        for (const [w, color] of [[5, '#fff'], [2.6, '#111']] as const) {
          ctx.lineWidth = w;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      }
    }
    if (this.rage > 0) {
      ctx.globalAlpha = Math.min(1, this.rage * 1.4);
      for (const [x, y, r, spin, beat] of this.marks.veins) {
        const s = r * this.rage * (1 + 0.1 * Math.sin(now * 0.014 + beat));
        for (const [w, color] of this.veinInks) {
          ctx.lineWidth = s * w;
          ctx.strokeStyle = color;
          for (let i = 0; i < 4; i++) {
            const a = spin + (i * Math.PI) / 2;
            const at = (f: number, side: number): [number, number] => [
              x + (Math.cos(a) * f - Math.sin(a) * side) * s,
              y + (Math.sin(a) * f + Math.cos(a) * side) * s,
            ];
            ctx.beginPath();
            ctx.moveTo(...at(0.86, -0.4));
            ctx.lineTo(...at(0.46, 0));
            ctx.lineTo(...at(0.86, 0.4));
            ctx.stroke();
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Mieng hong mem khong vien (kieu EmoteLab): Kei va cac goi co `mouth.style = soft`. */
  protected drawSoftMouth(
    ctx: CanvasRenderingContext2D,
    mood: 'calm' | 'type' | 'joy' | 'laugh' | 'pet' | 'shy' | 'think',
    x: number,
    y: number,
  ): void {
    const h = this.hit;
    ctx.save();
    ctx.fillStyle = '#ff9f9f';
    ctx.strokeStyle = '#ff9f9f';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let open = 0;
    let half = 5.5;
    if (mood === 'laugh') {
      open = 12 + h * 4;
      half = 9;
    } else if (mood === 'joy') {
      open = 6.5 + h * 6;
      half = 6.8;
    } else if (mood === 'pet') {
      open = 6;
      half = 7;
    } else if (mood === 'type' && h > 0.3) {
      open = 1.5 + h * 6.5;
      half = 4.6;
    }
    const say = this.voiceMouth(13, 4.6, 8);
    if (say) ({ open, half } = say);
    if (this.emoteDizzy) {
      // Mieng meo, hai nua nhap nho so le
      const q = performance.now() * 0.0095;
      for (const side of [-1, 1]) ctx.ellipse(x + side * 2.7, y + 4.5 + side * Math.sin(q) * 0.8, 4.6, 6.2 + Math.sin(q + side) * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.fear > 0.5) {
      // Mieng ha run hinh "w" up nguoc
      const w = 4.6 + this.voice * 1.4;
      const t = 6.5 + this.voice * 3.5;
      for (const side of [-1, 1]) ctx.ellipse(x + side * w * 0.72, y + 5.5, w, t, side * 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.rage > 0.5 && this.voice > 0.06) {
      ctx.ellipse(x, y + 4.5, 5.2 + this.voice * 2, 5 + this.voice * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.rage > 0.5) {
      ctx.moveTo(x - 6, y + 3);
      ctx.quadraticCurveTo(x, y - 4, x + 6, y + 3);
      ctx.stroke();
    } else if (open > 0) {
      const top = y - 3;
      ctx.moveTo(x - half, top);
      ctx.quadraticCurveTo(x, top + 1.6, x + half, top);
      ctx.bezierCurveTo(x + half, top + open * 1.25, x - half, top + open * 1.25, x - half, top);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (mood === 'shy' || mood === 'think') {
      ctx.moveTo(x - 5, y + 1);
      ctx.quadraticCurveTo(x - 2.5, y - 2, x, y);
      ctx.quadraticCurveTo(x + 2.5, y - 2, x + 5, y + 1);
      ctx.stroke();
    } else {
      ctx.moveTo(x - 7, y - 1.5);
      ctx.quadraticCurveTo(x - 4, y + 3, x, y);
      ctx.quadraticCurveTo(x + 4, y + 3, x + 7, y - 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Mieng + long may doi theo cam xuc va nhip bam. */
  protected drawExpression(
    ctx: CanvasRenderingContext2D,
    mood: 'calm' | 'type' | 'joy' | 'laugh' | 'pet' | 'shy' | 'think',
  ): void {
    const h = this.hit;
    this.drawSoftMouth(ctx, mood, 112, 169);

    const brow = this.parts?.brow;
    if (!brow?.complete || brow.naturalWidth <= 0) return;
    const lift =
      mood === 'laugh' || mood === 'pet' ? -3.5 : mood === 'joy' ? -3 - h * 2.5 : mood === 'type' ? 1 - h * 4.5 : mood === 'think' ? 1 : 0;
    const speakLift = this.voice * 2.4;
    const slant = this.rage > 0.5 ? 0.3 : this.fear > 0.5 ? -0.14 : mood === 'type' ? 0.13 * (1 - h) : mood === 'shy' ? -0.16 : mood === 'joy' || mood === 'laugh' ? -0.07 : 0;
    for (const side of [-1, 1] as const) {
      const cx = 112 + side * 35.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(side < 0 ? 50 : 112, 85, 62, 40);
      ctx.translate(cx, 105);
      ctx.rotate(-side * slant);
      ctx.translate(-cx, -105 + lift - speakLift);
      ctx.clip();
      ctx.drawImage(brow, 0, 0, 224, 278);
      ctx.restore();
    }
  }

  /** Dong tu xanh truot trong hoc mat, cat theo kei_eyemask. Toa do sprite 224x278. */
  protected renderLiveEyes(ctx: CanvasRenderingContext2D, gazeX: number, gazeY: number, sparkle = false): void {
    const mask = this.eyeMaskImg;
    if (!mask?.complete || mask.naturalWidth <= 0) return;
    const c = (this.eyeCanvas ??= Object.assign(document.createElement('canvas'), { width: 672, height: 834 }));
    const e = c.getContext('2d');
    if (!e) return;
    e.globalCompositeOperation = 'source-over';
    e.setTransform(1, 0, 0, 1, 0, 0);
    e.clearRect(0, 0, 672, 834);
    e.setTransform(3, 0, 0, 3, 0, 0);
    const whole = this.eyeImg?.complete && this.eyeImg.naturalWidth > 0 ? this.eyeImg : null;
    if (whole) {
      // Ca con mat di chuyen nen lia it hon so voi luc chi phan sang chay trong nen dam
      gazeX = Math.max(-2.8, Math.min(2.8, gazeX * 0.62));
      gazeY = Math.max(-1.8, Math.min(1.8, gazeY * 0.5));
      const s = 1 + this.hit * 0.07;
      for (const [i, x] of [82.3, 141.8].entries()) {
        e.save();
        e.translate(x + gazeX, 158.2 + gazeY - this.hit * 0.8);
        e.scale(s, s);
        e.drawImage(whole, i * 448, 0, 448, 1112, i * 112 - x, -158.2, 112, 278);
        e.restore();
      }
    } else {
      e.fillStyle = '#36beff';
      for (const x of [82.3, 141.8]) {
        e.beginPath();
        e.ellipse(x + gazeX, 158.2 + gazeY - this.hit * 1.6, 12.8 + this.hit * 1.5, 11.4 + this.hit * 1.5, 0, 0, Math.PI * 2);
        e.fill();
      }
    }
    if (whole && this.emoteDizzy) for (const x of [82.3, 141.8]) drawEyeSpiral(e, x + gazeX, 153.5 + gazeY, 13.8);
    if (sparkle && !this.emoteDizzy) {
      const s = 1 + this.hit * 0.25;
      e.fillStyle = '#ffffff';
      for (const x of [82.3, 141.8]) {
        const cx = x + gazeX * 0.6;
        const cy = 154.5 + gazeY * 0.6;
        e.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          e.lineTo(cx + Math.cos(a) * 11.5 * s, cy + Math.sin(a) * 11.5 * s);
          e.lineTo(cx + Math.cos(a + Math.PI / 4) * 3.4 * s, cy + Math.sin(a + Math.PI / 4) * 3.4 * s);
        }
        e.closePath();
        e.fill();
      }
    }
    e.globalCompositeOperation = 'destination-in';
    e.drawImage(mask, 0, 0, 224, 278);
    ctx.drawImage(c, 0, 0, 224, 278);
  }

  /** Layer 1 (drawn BEFORE keyboard & mouse): waist-anchored whale tail + BigFish sprite + Live2D eyes + soft blush. */
  public renderBody(
    ctx: CanvasRenderingContext2D,
    now: number,
    layout: DaFeiYuLayout,
    peekAmount = 0,
  ): void {
    const g = this.computeGeom(now, layout);
    const isHappy = !layout.privacyMode && layout.petEnergy > 0.25;
    const isBlinking = now < this.blinkUntil;
    const peekP = Math.max(0, Math.min(1, peekAmount));

    let exprKey: 'idle' | 'blink' | 'shy' | 'happy' = 'idle';
    if (layout.privacyMode) exprKey = 'blink';
    else if (isHappy) exprKey = this.swirlEyes && (this.act === 'happy' || this.act === 'love') ? 'happy' : 'blink';
    else if (this.rage > 0.5 || (this.fear > 0.5 && !this.scaredImg)) exprKey = 'idle';
    else if (this.moodTier === 2) exprKey = this.swirling ? 'idle' : 'happy';
    else if (isBlinking) exprKey = 'blink';
    else if (this.moodTier === 1) exprKey = 'shy';

    const sprites = this.ensureSprites();
    const scared = this.fear > 0.5 && !layout.privacyMode && this.scaredImg?.naturalWidth ? this.scaredImg : null;
    const img = scared ?? sprites[exprKey] ?? sprites.idle;
    const imgReady = img.complete && img.naturalWidth > 0;
    if (imgReady) {
      ctx.save();
      if (peekP < 0.05) {
        ctx.beginPath();
        ctx.rect(0, 0, layout.logicalW, layout.kbCenterY + layout.kbHeight * this.clipLine);
        ctx.clip();
      }
      const shake = this.fear * 1.5 * Math.sin(now * 0.11) + this.rage * 0.7 * Math.sin(now * 0.08);
      ctx.translate(g.charCenterX + shake, g.pivotY);
      ctx.rotate(this.bodyTilt);
      ctx.scale(1 + this.bodyBob * 0.034, 1 - this.bodyBob * 0.034);
      ctx.save();
      ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
      ctx.scale(g.drawW / 224, g.drawH / 278);
      this.drawBackHair(ctx);
      ctx.restore();
      ctx.drawImage(img, -g.drawW * 0.5, -g.drawH + g.pivotOff, g.drawW, g.drawH);
      ctx.save();
      ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
      ctx.scale(g.drawW / 224, g.drawH / 278);
      this.drawExpression(
        ctx,
        layout.privacyMode
          ? 'shy'
          : isHappy
            ? 'pet'
            : this.moodTier === 2
              ? this.swirling
                ? 'shy'
                : 'laugh'
              : this.moodTier === 1
                ? 'joy'
                : now - this.lastKeyAt < 1100
                  ? 'type'
                  : this.lastThinkAmt > 0.3
                    ? 'think'
                    : 'calm',
      );
      ctx.restore();

      // Live2D eye gaze toward mouse/keyboard when eyes are open
      if (!scared && (exprKey === 'idle' || exprKey === 'shy')) {
        ctx.save();
        ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
        ctx.scale(g.drawW / 224, g.drawH / 278);
        this.renderLiveEyes(ctx, this.eyeGazeX, this.eyeGazeY, exprKey === 'shy');
        ctx.restore();
      }
      if (!layout.privacyMode && (this.fear > 0 || this.rage > 0)) {
        ctx.save();
        ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
        ctx.scale(g.drawW / 224, g.drawH / 278);
        this.drawFeelingMarks(ctx, now);
        ctx.restore();
      }

      // Soft natural watercolor cheek blush strictly BELOW her eyes
      if (this.blushLevel > 0.08) {
        const cheeks = [
          { x: (this.face.cheekL - 0.5) * g.drawW, y: this.face.cheekY * g.drawH - g.drawH + g.pivotOff },
          { x: (this.face.cheekR - 0.5) * g.drawW, y: this.face.cheekY * g.drawH - g.drawH + g.pivotOff },
        ];
        for (const ch of cheeks) {
          const rX = 11.5 + this.blushLevel * 4.5;
          const rY = 6.2 + this.blushLevel * 2.2;
          const grad = ctx.createRadialGradient(ch.x, ch.y, 1, ch.x, ch.y, rX);
          grad.addColorStop(0, `rgba(255, 110, 148, ${(this.blushLevel * 0.46).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(255, 138, 170, ${(this.blushLevel * 0.22).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 140, 170, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(ch.x, ch.y, rX, rY, 0, 0, Math.PI * 2);
          ctx.fill();

          if (this.blushLevel > 0.52) {
            const lineA = Math.min(1, (this.blushLevel - 0.52) / 0.40) * 0.36;
            ctx.strokeStyle = `rgba(235, 88, 132, ${lineA.toFixed(3)})`;
            ctx.lineWidth = 1.05;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (const ox of [-3.4, 0, 3.4]) {
              ctx.moveTo(ch.x + ox - 0.9, ch.y + 1.8);
              ctx.lineTo(ch.x + ox + 1.0, ch.y - 1.5);
            }
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }

  /** Layer 2 (drawn AFTER keyboard & mouse): water ripples, animated whale tail, plump round hands, particles. */
  public renderForeground(
    ctx: CanvasRenderingContext2D,
    _dt: number,
    now: number,
    layout: DaFeiYuLayout,
  ): void {
    const g = this.computeGeom(now, layout);
    const shL = g.spritePointToWorld(...this.anchors.shL);
    const shR = g.spritePointToWorld(...this.anchors.shR);

    const isHappy = !layout.privacyMode && layout.petEnergy > 0.25;
    const gamepadMode = Boolean(layout.gamepadActive) && !layout.privacyMode && !isHappy;
    const mouseMode =
      !layout.privacyMode &&
      !layout.gamepadActive &&
      !isHappy &&
      (layout.mouseLeft || layout.mouseRight || now - layout.mouseActiveAt < 900);

    // 1) Water slap ripples on keyboard
    for (const rp of this.ripples) {
      ctx.save();
      ctx.globalAlpha = rp.life * 0.82;
      ctx.strokeStyle = '#ffca3a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3) Pure round chibi hands (positions updated in update(); guard first frame / layout switch before update)
    const layoutKey = layout.keyboardLayout ?? (layout.is108 ? '108' : '65');
    if (!this.handsInitialized || this.lastLayoutKey !== layoutKey) {
      const { lTargetX, lTargetY, rTargetX, rTargetY } = this.computeHandTargets(
        now,
        layout,
        g,
        shL,
        shR,
        isHappy,
        mouseMode,
      );
      this.handsInitialized = true;
      this.lastLayoutKey = layoutKey;
      this.leftHand.x = lTargetX;
      this.leftHand.y = lTargetY;
      this.rightHand.x = rTargetX;
      this.rightHand.y = rTargetY;
      this.leftHandTargetX = lTargetX;
      this.leftHandTargetY = lTargetY;
      this.rightHandTargetX = rTargetX;
      this.rightHandTargetY = rTargetY;
    }

    const maxMouseReach = this.metrics(layout).maxMouseReach;
    const raised = layout.privacyMode || isHappy;
    const lMax = (gamepadMode ? 118 : mouseMode ? maxMouseReach + 14 : 122) + this.armExtra;
    const rMax = (gamepadMode ? 118 : 122) + this.armExtra;
    const L = this.leftHand;
    const R = this.rightHand;
    this.drawSleeve(ctx, shL.x, shL.y, L.x, L.y, 'left', lMax);
    this.drawSleeve(ctx, shR.x, shR.y, R.x, R.y, 'right', rMax);
    // Co ao + lon toc nam tren goc canh tay (tru khi gio tay len mat)
    const front = this.frontImg;
    if (!raised && this.ready() && front?.complete && front.naturalWidth > 0) {
      ctx.save();
      ctx.translate(g.charCenterX, g.pivotY);
      ctx.rotate(this.bodyTilt);
      ctx.scale(1 + this.bodyBob * 0.034, 1 - this.bodyBob * 0.034);
      ctx.drawImage(front, -g.drawW * 0.5, -g.drawH + g.pivotOff, g.drawW, g.drawH);
      ctx.restore();
    }
    this.drawHand(ctx, shL.x, shL.y, L.x, L.y, 'left', L.squash, lMax, layout.privacyMode ? 1.55 : 1);
    this.drawHand(ctx, shR.x, shR.y, R.x, R.y, 'right', R.squash, rMax, layout.privacyMode ? 1.55 : 1);

    // 4) Water droplets & hearts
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

  protected handPoint(sx: number, sy: number, tx: number, ty: number, maxLen: number) {
    const dx = tx - sx;
    const dy = ty - sy;
    const raw = Math.max(1, Math.hypot(dx, dy));
    const len = Math.min(raw, maxLen);
    return { ux: dx / raw, uy: dy / raw, len, px: sx + (dx / raw) * len, py: sy + (dy / raw) * len };
  }

  /** Ong tay ao xanh nhat, loe dan ve phia co tay, net vien cung mau vat ao Kei. */
  protected drawSleeve(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    side: 'left' | 'right',
    maxLen: number,
  ): void {
    const { ux, uy, len } = this.handPoint(sx, sy, tx, ty, maxLen);
    const nx = -uy;
    const ny = ux;
    const wrist = Math.max(8, len - 7);
    const wx = sx + ux * wrist;
    const wy = sy + uy * wrist;
    const r0 = 7;
    const r1 = 11.5;
    const bow = (side === 'left' ? 1 : -1) * Math.min(7, len * 0.09);
    const mx = (sx + wx) * 0.5 + nx * bow;
    const my = (sy + wy) * 0.5 + ny * bow;
    const rm = 9;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + nx * r0, sy + ny * r0);
    ctx.quadraticCurveTo(mx + nx * rm, my + ny * rm, wx + nx * r1, wy + ny * r1);
    ctx.lineTo(wx - nx * r1, wy - ny * r1);
    ctx.quadraticCurveTo(mx - nx * rm, my - ny * rm, sx - nx * r0, sy - ny * r0);
    ctx.arc(sx, sy, r0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fillStyle = '#bddef5';
    ctx.strokeStyle = '#49647a';
    ctx.lineWidth = 4.2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Ban tay tron hai vach ngon cua Kei. */
  protected drawHand(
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
    const { px, py, uy } = this.handPoint(sx, sy, tx, ty, maxLen);
    const inward = side === 'left' ? -1 : 1;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(uy < 0 ? Math.PI + inward * 0.2 : inward * 0.25);
    ctx.scale(scale * (1 + squash * 0.14), scale * (1 - squash * 0.12));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#5a798a';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 13.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (const x of [-3.9, 3.9]) {
      ctx.moveTo(x, 4.6);
      ctx.lineTo(x, 11.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  protected drawChubbyArm(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    side: 'left' | 'right',
    squash: number,
    maxLen: number,
  ): void {
    this.drawSleeve(ctx, sx, sy, tx, ty, side, maxLen);
    this.drawHand(ctx, sx, sy, tx, ty, side, squash, maxLen);
  }

  /**
   * Draws two adorable 大肥鱼 chibi sailor hands wrapping flush around the vertical left/right
   * screen edge cleanly above & below her peeking head (midY ± 72) so they never overlap her face.
   */
  public renderEdgePeekHands(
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
    const slide = (1 - Math.min(1, peekP)) * 24;

    ctx.save();
    ctx.globalAlpha *= alpha;

    for (const side of [-1, 1] as const) {
      const bob = Math.sin(now * 0.0032 + (side < 0 ? 0 : Math.PI)) * 1.4;
      const py = midY + side * 72 + bob;
      const anchorX = edgeX - dir * slide;

      ctx.save();
      ctx.translate(anchorX, py);
      ctx.scale(dir, 1);

      // Subtle soft shadow behind the gripping chibi hand & cuff
      ctx.fillStyle = 'rgba(24, 26, 46, 0.14)';
      ctx.beginPath();
      ctx.ellipse(12.8, 2.2, 10.6, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 1) Navy sailor sleeve stub emerging from behind the vertical screen border (x = -18 .. +5.2)
      const sleeveGrad = ctx.createLinearGradient(-18, 0, 5.2, 0);
      sleeveGrad.addColorStop(0, '#1f223b');
      sleeveGrad.addColorStop(0.55, '#272b4b');
      sleeveGrad.addColorStop(1, '#31365e');

      ctx.fillStyle = sleeveGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -9.4);
      ctx.quadraticCurveTo(-4, -10.2, 5.2, -11.4);
      ctx.lineTo(5.2, 11.4);
      ctx.quadraticCurveTo(-4, 10.2, -18, 9.4);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#181a2e';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-18, -9.4);
      ctx.quadraticCurveTo(-4, -10.2, 5.2, -11.4);
      ctx.moveTo(-18, 9.4);
      ctx.quadraticCurveTo(-4, 10.2, 5.2, 11.4);
      ctx.stroke();

      // Subtle silver sailor cuff trim + tiny gold button right inside the border edge
      ctx.strokeStyle = 'rgba(205, 212, 232, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(2.0, -9.4);
      ctx.lineTo(2.0, 9.4);
      ctx.stroke();
      ctx.fillStyle = '#e7c67b';
      ctx.beginPath();
      ctx.arc(2.0, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // 2) Scalloped white ruffled lace cuff flush along the border edge
      ctx.fillStyle = '#f8f9fe';
      ctx.strokeStyle = '#252844';
      ctx.lineWidth = 1.8;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(6.6, i * 4.2, 4.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(6.1, 0, 3.2, 9.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3) Plump round peach chibi hand gripping inward onto the screen (x ≈ +6 .. +22)
      ctx.fillStyle = '#fde7df';
      ctx.strokeStyle = '#3d2c35';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(14.0, 0, 8.2, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Soft warm blush shade on the lower curve of the plump hand
      ctx.fillStyle = 'rgba(235, 168, 158, 0.24)';
      ctx.beginPath();
      ctx.ellipse(14.8, 3.0, 5.2, 2.4, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Glossy white highlight dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(12.0, -2.3, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    ctx.restore();
  }

  /** Returns the world-space crown anchor on her maid headdress during normal desk mode (for 1% Golden Crown). */
  public getDesktopCrownAnchor(
    now: number,
    layout: DaFeiYuLayout,
  ): { x: number; y: number; tilt: number } {
    const g = this.computeGeom(now, layout);
    const pt = g.spritePointToWorld(...this.anchors.crown);
    return { x: pt.x, y: pt.y, tilt: this.bodyTilt };
  }

  /** Steps DaFeiYu's blink, Live2D bobber gaze, gentle blush, and whale tail sway during 2D Fishing mode. */
  public stepFishing(
    dt: number,
    now: number,
    pose: DaFeiYuFishingPose | null,
  ): void {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    if (now >= this.nextBlinkAt) {
      this.blinkUntil = now + 110 + Math.random() * 65;
      this.nextBlinkAt = now + 3200 + Math.random() * 2800;
    }

    // Return keyboard-mode body shift/slap smoothly to neutral
    this.bodyShiftX *= Math.exp(-12 * safeDt);
    this.bodyShiftVel = 0;
    this.bodyDiveY *= Math.exp(-12 * safeDt);
    this.bodyBob *= Math.exp(-10 * safeDt);
    this.tail.phase *= Math.exp(-14 * safeDt);
    this.tail.squash *= Math.exp(-12 * safeDt);

    const targetTilt = (pose?.headTilt ?? 0) * 0.65;
    this.bodyTilt += (targetTilt - this.bodyTilt) * (1 - Math.exp(-12 * safeDt));

    // Live2D sapphire eyes track the bobber/catch smoothly
    const gazeTx = Math.max(-4.2, Math.min(4.2, (pose?.eyeLookX ?? 0.25) * 4.5));
    const gazeTy = Math.max(-3.0, Math.min(4.2, (pose?.eyeLookY ?? 0.5) * 4.4));
    const gLerp = 1 - Math.exp(-14 * safeDt);
    this.eyeGazeX += (gazeTx - this.eyeGazeX) * gLerp;
    this.eyeGazeY += (gazeTy - this.eyeGazeY) * gLerp;

    // Gentle excited blush when catching or fighting a rare catch
    const blushGoal = pose?.happy ? 0.72 : (pose?.curious ?? 0) > 0.4 || (pose?.cross ?? 0) > 0.35 ? 0.46 : 0.12;
    this.blushLevel += (blushGoal - this.blushLevel) * (1 - Math.exp(-8 * safeDt));

    // Incremental phase accumulation for ocean-blue whale tail wag behind the wooden pier
    const wagRate = 3.6 + (pose?.tailBoost ?? 0) * 1.45 + (pose?.happy ? 4.8 : 0);
    this.tail.wagPhaseX = (this.tail.wagPhaseX + safeDt * wagRate) % (Math.PI * 200);
    this.tail.wagPhaseY = (this.tail.wagPhaseY + safeDt * wagRate * 1.12) % (Math.PI * 200);
    this.tail.activeWag = Math.sin(this.tail.wagPhaseX) * (pose?.happy ? 0.32 : 0.18);
  }

  /** Computes DaFeiYu's standing-on-pier geometry for 2D Fishing mode. */
  public computeFishingMetrics(
    now: number,
    layout: DaFeiYuLayout,
    pose: DaFeiYuFishingPose | null,
    centerX: number,
    pierFootY: number,
  ): DaFeiYuFishingMetrics & {
    drawW: number;
    drawH: number;
    pivotY: number;
    pivotOff: number;
    spritePointToWorld: (nx: number, ny: number) => { x: number; y: number };
  } {
    const breath = Math.sin(now * 0.0034) * 1.6;
    const hopY = pose?.hopY ?? 0;
    const charCenterX = centerX;
    const charBaseY = pierFootY + breath + hopY;
    // Scale cleanly (~206×256) so her full maid outfit + shoes rest squarely on the wooden pier
    // with generous headroom above her headdress for the 2D Straw Hat or 1% Golden Crown!
    const drawW = 206;
    const drawH = drawW * (278 / 224);
    const pivotOff = 38;
    const pivotY = charBaseY - pivotOff;
    const tilt = this.bodyTilt;

    const spritePointToWorld = (normX: number, normY: number) => {
      const lx = (normX - 0.5) * drawW;
      const ly = normY * drawH - drawH + pivotOff;
      const c = Math.cos(tilt);
      const s = Math.sin(tilt);
      return {
        x: charCenterX + lx * c - ly * s,
        y: pivotY + lx * s + ly * c,
      };
    };

    const headPt = spritePointToWorld(...this.anchors.head);
    // Sit straw hat & 1% golden crown right atop her hair crown / frilly maid headband
    const crownPt = spritePointToWorld(...this.anchors.fishCrown);
    const leftShoulder = spritePointToWorld(...this.anchors.shL);
    const rightShoulder = spritePointToWorld(...this.anchors.shR);

    return {
      charCenterX,
      charBaseY,
      headX: headPt.x,
      headY: headPt.y,
      crownX: crownPt.x,
      crownY: crownPt.y,
      headTilt: tilt,
      leftShoulder,
      rightShoulder,
      drawW,
      drawH,
      pivotY,
      pivotOff,
      spritePointToWorld,
    };
  }

  /** Renders DaFeiYu's whale tail + full maid body standing on the wooden pier during 2D Fishing mode. */
  public renderFishingBody(
    ctx: CanvasRenderingContext2D,
    now: number,
    layout: DaFeiYuLayout,
    pose: DaFeiYuFishingPose | null,
    centerX: number,
    pierFootY: number,
  ): DaFeiYuFishingMetrics {
    const g = this.computeFishingMetrics(now, layout, pose, centerX, pierFootY);

    // 2) Full unclipped maid sprite perched cozily on her nautical pier cushion!
    const isBlinking = now < this.blinkUntil;
    let exprKey: 'idle' | 'blink' | 'shy' | 'happy' = 'idle';
    if (layout.privacyMode) exprKey = 'blink';
    else if (pose?.happy) exprKey = 'happy';
    else if ((pose?.cross ?? 0) > 0.7) exprKey = 'shy';
    else if (isBlinking && !(pose?.curious && pose.curious > 0.5)) exprKey = 'blink';

    const sprites = this.ensureSprites();
    const img = sprites[exprKey] || sprites.idle;
    const imgReady = img.complete && img.naturalWidth > 0;
    if (imgReady) {
      ctx.save();
      // Cozy sky-blue nautical cushion on the wooden pier right under her shoes/dress hem
      ctx.fillStyle = 'rgba(20, 12, 6, 0.28)';
      ctx.beginPath();
      ctx.ellipse(g.charCenterX, pierFootY + 2, 48, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const cushGrad = ctx.createLinearGradient(g.charCenterX - 42, pierFootY - 8, g.charCenterX + 42, pierFootY + 6);
      cushGrad.addColorStop(0, '#bae6fd');
      cushGrad.addColorStop(0.5, '#e0f2fe');
      cushGrad.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = cushGrad;
      ctx.strokeStyle = '#1e3a5f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(g.charCenterX, pierFootY - 2, 44, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Subtle contact shadow under her little black Mary-Jane shoes
      ctx.fillStyle = 'rgba(28, 16, 40, 0.22)';
      ctx.beginPath();
      ctx.ellipse(g.charCenterX, pierFootY - 3, 28, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(g.charCenterX, g.pivotY);
      ctx.rotate(g.headTilt);
      ctx.save();
      ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
      ctx.scale(g.drawW / 224, g.drawH / 278);
      this.drawBackHair(ctx);
      ctx.restore();
      ctx.drawImage(img, -g.drawW * 0.5, -g.drawH + g.pivotOff, g.drawW, g.drawH);
      ctx.save();
      ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
      ctx.scale(g.drawW / 224, g.drawH / 278);
      this.drawExpression(ctx, layout.privacyMode ? 'shy' : pose?.happy ? 'joy' : 'calm');
      ctx.restore();

      // Live2D moving sapphire eyes gazing toward the bobber when open
      if (exprKey === 'idle' || exprKey === 'shy') {
        ctx.save();
        ctx.translate(-g.drawW * 0.5, -g.drawH + g.pivotOff);
        ctx.scale(g.drawW / 224, g.drawH / 278);
        this.renderLiveEyes(ctx, this.eyeGazeX, this.eyeGazeY, exprKey === 'shy');
        ctx.restore();
      }

      // Soft watercolor cheek blush
      if (this.blushLevel > 0.08) {
        const cheeks = [
          { x: (this.face.cheekL - 0.5) * g.drawW, y: this.face.cheekY * g.drawH - g.drawH + g.pivotOff },
          { x: (this.face.cheekR - 0.5) * g.drawW, y: this.face.cheekY * g.drawH - g.drawH + g.pivotOff },
        ];
        for (const ch of cheeks) {
          const rX = 9.5 + this.blushLevel * 3.8;
          const rY = 5.2 + this.blushLevel * 1.8;
          const grad = ctx.createRadialGradient(ch.x, ch.y, 1, ch.x, ch.y, rX);
          grad.addColorStop(0, `rgba(255, 110, 148, ${(this.blushLevel * 0.44).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 140, 170, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(ch.x, ch.y, rX, rY, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (layout.privacyMode) {
      const eyeL = g.spritePointToWorld(...this.face.coverL);
      const eyeR = g.spritePointToWorld(...this.face.coverR);
      const shyBob = Math.sin(now * 0.008) * 1.4;
      this.drawFishingArm(ctx, 'left', g.leftShoulder.x, g.leftShoulder.y, eyeL.x, eyeL.y + shyBob, 0);
      this.drawFishingArm(ctx, 'right', g.rightShoulder.x, g.rightShoulder.y, eyeR.x, eyeR.y - shyBob, 0);
    }

    return g;
  }

  /** Draws a standalone navy sailor-maid sleeve + lace cuff + chibi hand for co-op skill placement animations. */
  public drawStandaloneArm(
    ctx: CanvasRenderingContext2D,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
  ): void {
    this.drawChubbyArm(ctx, sx, sy, px, py, side, 0, 88);
  }

  /** Draws DaFeiYu's authentic navy sailor-maid sleeve + lace cuff + round chibi hand for 2D Fishing. */
  public drawFishingArm(
    ctx: CanvasRenderingContext2D,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash = 0,
  ): void {
    // Soft moonlit rim behind navy sleeve so her arms pop cleanly against her dark navy maid dress
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 224, 255, 0.34)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.restore();
    this.drawChubbyArm(ctx, sx, sy, px, py, side, squash, 88);
  }
}
