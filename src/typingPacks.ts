import { resolveKeyByVk } from './keyboardLayout';
import gains from './typingPackGains.json';

/** Real switch recordings from kbsim (Thomas Lai, MIT). See assets/audio/switches/LICENSE-kbsim.md. */
export const TYPING_PACKS = [
  { id: 'holypanda', name: 'Holy Panda', group: 'thock' },
  { id: 'blackink', name: 'Gateron Black Ink', group: 'thock' },
  { id: 'topre', name: 'Topre', group: 'thock' },
  { id: 'cream', name: 'NovelKeys Cream', group: 'smooth' },
  { id: 'alpaca', name: 'Alpaca', group: 'smooth' },
  { id: 'turquoise', name: 'Turquoise Tealios', group: 'smooth' },
  { id: 'redink', name: 'Gateron Red Ink', group: 'smooth' },
  { id: 'mxblack', name: 'Cherry MX Black', group: 'smooth' },
  { id: 'mxbrown', name: 'Cherry MX Brown', group: 'tactile' },
  { id: 'mxblue', name: 'Cherry MX Blue', group: 'clicky' },
  { id: 'boxnavy', name: 'Kailh Box Navy', group: 'clicky' },
  { id: 'bluealps', name: 'SKCM Blue Alps', group: 'clicky' },
  { id: 'buckling', name: 'Buckling Spring', group: 'clicky' },
] as const;

export type TypingPackId = (typeof TYPING_PACKS)[number]['id'];
export const DEFAULT_TYPING_PACK: TypingPackId = 'holypanda';

export function normalizeTypingPack(raw: unknown): TypingPackId {
  return TYPING_PACKS.find((p) => p.id === raw)?.id ?? DEFAULT_TYPING_PACK;
}

const URLS = import.meta.glob<string>('./assets/audio/switches/*/*/*.mp3', {
  eager: true,
  import: 'default',
  query: '?url',
});
const GAINS = gains as Record<string, Record<string, number>>;

/** Clips of one pack: `press/GENERIC_R2`, `release/SPACE`, ... with the gain that evens out packs. */
export function typingPackClips(id: TypingPackId): { key: string; url: string; gain: number }[] {
  return Object.entries(GAINS[id]).flatMap(([key, gain]) => {
    const url = URLS[`./assets/audio/switches/${id}/${key}.mp3`];
    return url ? [{ key, url, gain }] : [];
  });
}

/** Clip for a key. Packs without their own Space/Enter/Backspace fall back to a generic key. */
export function typingClipKey(vk: number, down: boolean, has: (key: string) => boolean): string {
  const special =
    vk === 0x20 ? 'SPACE' : vk === 0x0d || vk === 0x10d ? 'ENTER' : vk === 0x08 ? 'BACKSPACE' : '';
  const dir = down ? 'press' : 'release';
  if (special && has(`${dir}/${special}`)) return `${dir}/${special}`;
  if (!down) return 'release/GENERIC';
  const row = Math.max(0, Math.min(4, resolveKeyByVk(vk, '65')?.row ?? 2));
  return `press/GENERIC_R${row}`;
}
