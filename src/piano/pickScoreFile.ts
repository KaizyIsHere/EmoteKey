import { invoke } from '@tauri-apps/api/core';

let busy = false;

/**
 * Chon ban nhac bang hop chon file cua Windows: `<input type="file">` cua WebView2 khong mo duoc
 * khi app chay quyen Quan tri. Ngoai app, hoac hop cua Windows khong mo duoc, thi dung `input`.
 * Loi doc file duoc nem ra cho noi goi hien len.
 */
export async function pickScoreFile(title: string, input: HTMLInputElement | null): Promise<File | null> {
  if (!('__TAURI_INTERNALS__' in window)) {
    input?.click();
    return null;
  }
  if (busy) return null;
  busy = true;
  try {
    const picked = await invoke<{ name: string; data: string } | null>('pick_piano_score', { title });
    if (!picked) return null;
    return new File([Uint8Array.from(atob(picked.data), (c) => c.charCodeAt(0))], picked.name);
  } catch (err) {
    if (!String(err).startsWith('dialog')) throw err;
    input?.click();
    return null;
  } finally {
    busy = false;
  }
}
