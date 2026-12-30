import { invoke } from '@tauri-apps/api/core';

export type CharacterId = 'kei' | 'rua' | 'meo' | 'cavoi' | 'claude';

/**
 * Kei la nhan vat rieng cua Kaizy va KHONG nam trong app. Hinh duoc doc tu thu muc
 * `nhan-vat\kei` (canh EmoteKey.exe hoac trong %APPDATA%\emotekey). Khong co thu muc do thi app chi co rua.
 */
const KEI_PARTS = ['idle', 'blink', 'eyemask', 'front', 'laugh', 'brow', 'ahoge', 'tuftL', 'tuftR'] as const;
/** Thieu thi bo qua: thu muc Kei doi cu van chay. */
const KEI_EXTRA_PARTS = ['scared'] as const;
export type KeiPart = (typeof KEI_PARTS)[number] | (typeof KEI_EXTRA_PARTS)[number];

let keiAvailable = false;
let keiUrls: Partial<Record<KeiPart, string>> = {};

export function hasKei(): boolean {
  return keiAvailable;
}

export function keiImageUrl(part: KeiPart): string {
  return keiUrls[part] ?? '';
}

/** Goi mot lan luc mo cua so. `images: false` khi chi can biet co Kei hay khong (menu). */
export async function loadKeiPack(images = true): Promise<boolean> {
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
  return raw === 'rua' || !keiAvailable ? 'rua' : 'kei';
}
