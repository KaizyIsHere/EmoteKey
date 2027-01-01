import { invoke } from '@tauri-apps/api/core';

export type CharacterId = 'kei' | 'rua' | 'meo' | 'cavoi' | 'claude' | 'miku' | 'teto';

/**
 * Kei la nhan vat rieng cua Kaizy va KHONG nam trong app. Hinh duoc doc tu thu muc
 * `nhan-vat\kei` (canh EmoteKey.exe hoac trong %APPDATA%\emotekey). Khong co thu muc do thi app chi co rua.
 */
const KEI_PARTS = ['idle', 'blink', 'eyemask', 'front', 'laugh', 'brow', 'ahoge', 'tuftL', 'tuftR'] as const;
/** Thieu thi bo qua: thu muc Kei doi cu van chay. */
const KEI_EXTRA_PARTS = ['scared'] as const;
export type KeiPart = (typeof KEI_PARTS)[number] | (typeof KEI_EXTRA_PARTS)[number];

/**
 * Goi nhan vat fan (tai rieng, khong nam trong app): `nhan-vat\\miku`, `nhan-vat\\teto`, cung cho voi Kei.
 * Danh sach lop phai khop FAN_PACKS trong config.rs.
 */
const FAN_LAYERS = ['mo', 'nham', 'cuoi', 'truoc', 'hocmat', 'tocL', 'tocR', 'dongtu', 'may', 'tuc', 'saomat'] as const;
const FAN_PACKS = { miku: FAN_LAYERS, teto: [...FAN_LAYERS, 'chom'] } as const;
export type FanPackId = keyof typeof FAN_PACKS;
const fanUrls: Partial<Record<FanPackId, Record<string, string>>> = {};

const isFanPack = (id: unknown): id is FanPackId => typeof id === 'string' && Object.keys(FAN_PACKS).includes(id);

export function hasFanPack(id: string): boolean {
  return isFanPack(id) && fanUrls[id] !== undefined;
}

export function fanImageUrl(id: FanPackId, part: string): string {
  return fanUrls[id]?.[part] ?? '';
}

async function loadFanPack(id: FanPackId, images: boolean): Promise<void> {
  try {
    const parts = FAN_PACKS[id];
    if ('__TAURI_INTERNALS__' in window) {
      if (!(await invoke<boolean>('has_fan_pack', { id }))) return;
      const urls = images
        ? await Promise.all(
            parts.map(async (part) => {
              const bytes = await invoke<ArrayBuffer>('load_fan_image', { id, part });
              return [part, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))] as const;
            }),
          )
        : [];
      fanUrls[id] = Object.fromEntries(urls);
    } else {
      const url = (part: string) => `/nhan-vat/${id}/${id}_${part}.webp`;
      const res = await fetch(url('mo'), { method: 'HEAD' });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return;
      fanUrls[id] = Object.fromEntries(parts.map((part) => [part, url(part)]));
    }
  } catch (err) {
    console.warn(`Khong doc duoc goi ${id}`, err);
  }
}

/** Goi mot lan luc mo cua so: Kei va cac goi fan co tren may. */
export async function loadCharacterPacks(images = true): Promise<void> {
  await Promise.all([loadKeiPack(images), loadFanPack('miku', images), loadFanPack('teto', images)]);
}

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
  if (raw === 'meo' || raw === 'cavoi' || raw === 'claude') return raw;
  if (isFanPack(raw) && hasFanPack(raw)) return raw;
  return raw === 'rua' || !keiAvailable ? 'rua' : 'kei';
}
