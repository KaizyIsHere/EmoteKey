import { invoke } from '@tauri-apps/api/core';

/** Id nhan vat: mot trong cac ban co san, `kei`, hoac id cua goi da nhap. */
export type CharacterId = string;

/** Nhan vat co san trong app, luon chon duoc. */
const BUILTIN: readonly string[] = ['meo', 'cavoi', 'claude', 'capy', 'cao', 'canhcut', 'tho'];

/**
 * Kei la nhan vat rieng cua Kaizy va KHONG nam trong app. Hinh duoc doc tu thu muc
 * `nhan-vat\kei` (canh EmoteKey.exe hoac trong %APPDATA%\emotekey). Khong co thu muc do thi app chi co rua.
 */
const KEI_PARTS = ['idle', 'blink', 'eyemask', 'front', 'laugh', 'brow', 'ahoge', 'tuftL', 'tuftR'] as const;
/** Thieu thi bo qua: thu muc Kei doi cu van chay. */
const KEI_EXTRA_PARTS = ['scared', 'eye'] as const;
export type KeiPart = (typeof KEI_PARTS)[number] | (typeof KEI_EXTRA_PARTS)[number];

export type Pt = readonly [number, number];
/** Thong so mot goi, toa do tren khung 224 x 278. Khop `Rig` trong packs.rs. */
export interface PackRig {
  shoulderL: Pt; shoulderR: Pt; eyeL: Pt; eyeR: Pt; browL: Pt; browR: Pt; cheekL: Pt; cheekR: Pt; chin: Pt; crown: Pt;
  /** style line: mieng net vien; soft: mieng hong mem khong vien. */
  mouth: { x: number; y: number; tilt: number; scale: number; style: 'line' | 'soft' };
  hairL?: Pt; hairR?: Pt; tuft?: Pt; tail?: Pt;
  swing: number;
  /** long: tay ao lien tu vai; flare: ong tay roi, ho bap tay. */
  sleeves: 'long' | 'flare';
  colors: { ink: string; skin: string; brow: string; sleeve: string; trim: string };
}
/** Mot buoc ve cua goi net dam. Khop `Step` trong packs.rs. */
export type DrawStep =
  | { do: 'part'; path: string; fill?: string; line?: string; w?: number }
  | { do: 'skin'; path: string; top: number }
  | { do: 'oval'; x: number; y: number; a: number; b: number; fill: string }
  | { do: 'mirror'; steps: DrawStep[] }
  | { do: 'clip'; path: string; steps: DrawStep[] }
  | { do: 'spin'; x: number; y: number; by: Partial<Record<'hair' | 'hit' | 'fear' | 'rage' | 'wag' | 'pet' | 'laugh', number>>; steps: DrawStep[] };
type XY = [number, number];
/** Goi net dam: ca nhan vat ve bang so lieu, khong co anh. Khop `Draw` trong packs.rs. */
export interface PackDraw {
  frame: { cx: number; by: number; s: number };
  eyes: { y: number; gap: number };
  mouthY: number;
  chinY: number;
  skin: string;
  sleeve: string;
  cuff?: string;
  fists: { fear: XY; rage: XY };
  points: Record<'shoulderL' | 'shoulderR' | 'eye' | 'crown' | 'head' | 'fishCrown' | 'coverL' | 'coverR' | 'cheekL' | 'cheekR' | 'chin', XY>;
  marks: { lines: [number, number, number, number][]; veins: [number, number, number, number, number][] };
  paths: Record<string, string>;
  torso: DrawStep[];
  head: DrawStep[];
}
export interface PackInfo {
  id: string;
  name: string;
  credit: string;
  /** Nhap bang nut trong menu thi go duoc; goi chep tay canh app thi khong. */
  removable: boolean;
  parts: string[];
  /** Goi Miku, Teto doi dau khong co thong so rieng. */
  rig: PackRig | null;
  draw?: PackDraw | null;
}

/** Goi nhan vat tai rieng, khong nam trong app. packs.rs da kiem tra tung goi truoc khi dua ra day. */
const packs = new Map<string, PackInfo>();
const packUrls = new Map<string, Record<string, string>>();
const packVersions = new Map<string, number>();
let loading = 0;
let lastShown: CharacterId | null = null;

export const characterPacks = (): PackInfo[] => [...packs.values()];
export const characterPack = (id: string): PackInfo | undefined => packs.get(id);
export const hasFanPack = (id: string): boolean => packs.has(id);
export const fanImageUrl = (id: string, part: string): string => packUrls.get(id)?.[part] ?? '';
/** Tang moi lan goi duoc nhap lai, de noi dang ve biet ma nap hinh moi. */
export const packVersion = (id: string): number => packVersions.get(id) ?? 0;

async function loadFanPacks(images: boolean, changed?: string): Promise<void> {
  loading += 1;
  try {
    const native = '__TAURI_INTERNALS__' in window;
    let list: PackInfo[] = [];
    if (native) list = await invoke<PackInfo[]>('list_character_packs');
    else {
      const res = await fetch('/nhan-vat/danh-sach.json', { cache: 'no-store' });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) list = (await res.json()) as PackInfo[];
    }
    if (changed) packVersions.set(changed, packVersion(changed) + 1);
    if (images) {
      await Promise.all(
        list
          .filter((p) => p.id === changed || !packUrls.has(p.id))
          .map(async ({ id, parts }) => {
            const url = async (part: string) => {
              if (!native) return [part, `/nhan-vat/${id}/${id}_${part}.webp?v=${packVersion(id)}`] as const;
              const bytes = await invoke<ArrayBuffer>('load_pack_image', { id, part });
              return [part, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))] as const;
            };
            packUrls.set(id, Object.fromEntries(await Promise.all(parts.map(url))));
          }),
      );
    }
    packs.clear();
    for (const p of list) if (!images || packUrls.has(p.id)) packs.set(p.id, p);
    for (const id of packUrls.keys()) if (!packs.has(id)) packUrls.delete(id);
  } catch (err) {
    console.warn('Khong doc duoc goi nhan vat', err);
  } finally {
    loading -= 1;
  }
}

/** Goi luc mo cua so: Kei va cac goi co tren may. */
export async function loadCharacterPacks(images = true): Promise<void> {
  await Promise.all([loadKeiPack(images), loadFanPacks(images)]);
}

/** Goi khi co goi vua duoc nhap hoac go. */
export const reloadCharacterPacks = (id: string, images = true): Promise<void> => loadFanPacks(images, id);

let keiAvailable = false;
let keiUrls: Partial<Record<KeiPart, string>> = {};

export function hasKei(): boolean {
  return keiAvailable;
}

export function keiImageUrl(part: KeiPart): string {
  return keiUrls[part] ?? '';
}

/** `images: false` khi chi can biet co Kei hay khong (menu). */
async function loadKeiPack(images = true): Promise<boolean> {
  try {
    if ('__TAURI_INTERNALS__' in window) {
      if (!(await invoke<boolean>('has_kei_pack'))) return false;
      if (images) {
        const load = async (part: KeiPart) => {
          const bytes = await invoke<ArrayBuffer>('load_kei_image', { part });
          return [part, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))] as const;
        };
        const urls = await Promise.all(KEI_PARTS.map(load));
        const extra = await Promise.all(KEI_EXTRA_PARTS.map((part) => load(part).catch(() => null)));
        keiUrls = Object.fromEntries([...urls, ...extra.filter((x) => x !== null)]);
      }
    } else {
      // Nguon OBS va may chu thu: hinh di qua http cung nguon.
      const res = await fetch('/nhan-vat/kei/kei_idle.webp', { method: 'HEAD' });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return false;
      keiUrls = Object.fromEntries([...KEI_PARTS, ...KEI_EXTRA_PARTS].map((part) => [part, `/nhan-vat/kei/kei_${part}.webp`]));
    }
    keiAvailable = true;
  } catch (err) {
    console.warn('Khong doc duoc thu muc Kei', err);
  }
  return keiAvailable;
}

export function normalizeCharacter(raw: unknown): CharacterId {
  const id = typeof raw === 'string' ? raw : '';
  if (BUILTIN.includes(id) || id === 'rua' || packs.has(id)) return (lastShown = id);
  // Dang nap goi vua nhap: giu nhan vat cu, dung nhay ve mac dinh roi doi lai.
  if (loading > 0 && lastShown && id !== '' && id !== 'kei' && (BUILTIN.includes(lastShown) || lastShown === 'rua' || lastShown === 'kei' || packs.has(lastShown))) return lastShown;
  return (lastShown = keiAvailable ? 'kei' : 'rua');
}
