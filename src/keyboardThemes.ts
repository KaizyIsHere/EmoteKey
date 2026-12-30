/** Keycap looks for the drawn keyboard; the mouse follows the same colors. */
export type KeyboardThemeId =
  | 'classic' | 'night' | 'sakura' | 'matcha' | 'ocean' | 'lavender' | 'retro' | 'typewriter' | 'rainbow' | 'rgb';

interface Cap {
  top: string;
  side: string;
  ink: string;
}

export interface KeyboardTheme {
  shell: string;
  edge: string;
  base: string;
  /** Between the keys; a list becomes a left-to-right gradient. */
  plate: string | readonly string[];
  key: Cap;
  mod: Cap;
  accent: Cap;
  /** Round typewriter caps with a metal rim of this color. */
  rim?: string;
  /** 'pastel': caps colored across the board; 'glow': only the letters are. */
  hue?: 'pastel' | 'glow';
}

const cap = (top: string, side: string, ink: string): Cap => ({ top, side, ink });

export const KEYBOARD_THEMES: Record<Exclude<KeyboardThemeId, 'classic'>, KeyboardTheme> = {
  night: {
    shell: '#17181d', edge: '#33353f', base: '#0d0e11', plate: '#101116',
    key: cap('#41444f', '#282a32', '#eef0f6'), mod: cap('#31333c', '#1f2027', '#c3c7d4'), accent: cap('#ffcf4a', '#b98a14', '#2b2208'),
  },
  sakura: {
    shell: '#f3a9bf', edge: '#dd86a1', base: '#c56e8a', plate: '#f9d3dd',
    key: cap('#fffafb', '#eec3cf', '#a34b68'), mod: cap('#ffdde6', '#e9a8bb', '#a34b68'), accent: cap('#f0789c', '#c04d72', '#ffffff'),
  },
  matcha: {
    shell: '#8fae74', edge: '#718f58', base: '#5b7646', plate: '#cbdab5',
    key: cap('#fbfaee', '#d2d9b8', '#4c6236'), mod: cap('#dce8c6', '#b0c493', '#4c6236'), accent: cap('#6f9a50', '#4d7233', '#ffffff'),
  },
  ocean: {
    shell: '#2c5f96', edge: '#20486f', base: '#173654', plate: '#b8d8ee',
    key: cap('#f6fbff', '#bdd6ea', '#24507d'), mod: cap('#a9d3f0', '#78aed3', '#1d466f'), accent: cap('#ff9d6b', '#cf6b3c', '#ffffff'),
  },
  lavender: {
    shell: '#8d7cc3', edge: '#7060a6', base: '#584a88', plate: '#d9d0f0',
    key: cap('#fcfaff', '#d3c8ec', '#5b4a92'), mod: cap('#e2d8f8', '#b9a8e0', '#5b4a92'), accent: cap('#ffd166', '#cf9d2c', '#5b4410'),
  },
  retro: {
    shell: '#d9ceb6', edge: '#b7a98c', base: '#968a70', plate: '#8f8470',
    key: cap('#f4ecd8', '#cbbd9d', '#4a4132'), mod: cap('#b5ab98', '#8a806d', '#37312a'), accent: cap('#cf5a43', '#983a28', '#ffffff'),
  },
  typewriter: {
    shell: '#2b2622', edge: '#5d4a33', base: '#171310', plate: '#1d1916', rim: '#d8b46a',
    key: cap('#26221f', '#0f0d0c', '#f7ecd2'), mod: cap('#f3e7cc', '#b9a67f', '#3a2f20'), accent: cap('#a83a2c', '#6f2118', '#fff3dc'),
  },
  rainbow: {
    shell: '#fdfcff', edge: '#d5d2e2', base: '#b8b4c9', plate: '#ece9f5', hue: 'pastel',
    key: cap('#ffffff', '#dddddd', '#4e4a63'), mod: cap('#ffffff', '#dddddd', '#4e4a63'), accent: cap('#ffffff', '#cfcadd', '#4e4a63'),
  },
  rgb: {
    shell: '#121318', edge: '#2d2f3a', base: '#08090b', hue: 'glow',
    plate: ['#ff4d6d', '#ffb13d', '#6bf178', '#35d6ff', '#7a7bff', '#ff5fd2'],
    key: cap('#24262e', '#121318', '#ffffff'), mod: cap('#1b1c23', '#0d0e12', '#ffffff'), accent: cap('#24262e', '#121318', '#ffffff'),
  },
};

export function normalizeKeyboardTheme(id: unknown): KeyboardThemeId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(KEYBOARD_THEMES, id) ? (id as KeyboardThemeId) : 'classic';
}

export function keyboardThemeOf(id: KeyboardThemeId): KeyboardTheme | null {
  return id === 'classic' ? null : KEYBOARD_THEMES[id];
}

/** Colors of one cap; `at` is its center across the board, 0..1. */
export function capColors(theme: KeyboardTheme, accent: string | undefined, at: number): Cap {
  const base = accent === 'orange' ? theme.accent : accent === 'mod' ? theme.mod : theme.key;
  const hue = Math.round(at * 300);
  if (theme.hue === 'glow') return { ...base, ink: `hsl(${hue}, 100%, 74%)` };
  if (theme.hue === 'pastel' && accent !== 'orange') return cap(`hsl(${hue}, 88%, 87%)`, `hsl(${hue}, 52%, 72%)`, base.ink);
  return base;
}
