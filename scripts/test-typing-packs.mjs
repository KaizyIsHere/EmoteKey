import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false },
});
after(() => vite.close());
const m = await vite.ssrLoadModule('/src/typingPacks.ts');

test('every pack resolves a clip for every kind of key', () => {
  assert.equal(m.TYPING_PACKS.length, 13);
  for (const { id } of m.TYPING_PACKS) {
    const keys = new Set(m.typingPackClips(id).map((c) => c.key));
    for (const vk of [0x20, 0x0d, 0x10d, 0x08, 0x41, 0x51, 0x5a, 0x31, 0x70, 0xa0, 0xe2]) {
      for (const down of [true, false]) {
        const key = m.typingClipKey(vk, down, (k) => keys.has(k));
        assert.ok(keys.has(key), `${id} ${vk} ${key}`);
      }
    }
  }
});

test('rows, special keys and bad settings', () => {
  const all = () => true;
  assert.equal(m.typingClipKey(0x31, true, all), 'press/GENERIC_R0');
  assert.equal(m.typingClipKey(0x51, true, all), 'press/GENERIC_R1');
  assert.equal(m.typingClipKey(0x41, true, all), 'press/GENERIC_R2');
  assert.equal(m.typingClipKey(0x5a, true, all), 'press/GENERIC_R3');
  assert.equal(m.typingClipKey(0x20, false, all), 'release/SPACE');
  assert.equal(m.typingClipKey(0x20, true, (k) => !k.endsWith('SPACE')), 'press/GENERIC_R4');
  assert.equal(m.normalizeTypingPack('nope'), 'holypanda');
  assert.equal(m.normalizeTypingPack('topre'), 'topre');
});
