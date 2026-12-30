import './kei-theme.css';

/** `light` = "Tóc trắng", `dark` = "Đêm sao", `auto` follows Windows. */
export type UiTheme = 'light' | 'dark' | 'auto';

export function normalizeUiTheme(raw: unknown): UiTheme {
  return raw === 'dark' || raw === 'auto' ? raw : 'light';
}

/** Every UI colour is a CSS `light-dark()` pair, so switching the colour scheme is all it takes. */
export function applyUiTheme(raw: unknown): void {
  const theme = normalizeUiTheme(raw);
  document.body.style.colorScheme = theme === 'auto' ? 'light dark' : theme;
}

/** Pastel accent for dark panels, darkened enough to read on the light theme. */
export function readableTint(color: string): string {
  return `light-dark(color-mix(in srgb, ${color} 45%, #1b2f3a), ${color})`;
}
