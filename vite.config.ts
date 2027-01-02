import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

// Ban Kei chi co 2D va chay offline: cac mo-dun nay khong duoc dong goi vao app.
const NOT_IN_KEI =
  /\/src\/(catEngine3d|fishingDesktop|catCafeDesktop|wardrobeParts3d|piano\/pianoStage3d|visit\/desktopVisit|visit\/demos\/(catCafeDuoDemo|dualFishingDemo))\.ts$/;

export default defineConfig({
  plugins: [
    {
      // Chi cho may chu thu: hinh Kei va goi fan nam ngoai ma nguon, app that doc bang Rust (config.rs, packs.rs).
      name: 'kei-dev',
      configureServer(server) {
        server.middlewares.use('/nhan-vat/', (req, res, next) => {
          const url = (req.url ?? '').split('?')[0];
          const roots = ['../nhan-vat', '../nhan-vat-thu'].map((d) => path.resolve(__dirname, d)).filter((d) => fs.existsSync(d));
          if (url === '/danh-sach.json') {
            const list = roots.flatMap((root) =>
              fs.readdirSync(root).flatMap((id) => {
                const info = path.join(root, id, 'nhan-vat.json');
                const parts = fs.readdirSync(path.join(root, id)).flatMap((f) => (f.startsWith(`${id}_`) && f.endsWith('.webp') ? [f.slice(id.length + 1, -5)] : []));
                if (fs.existsSync(info)) return [{ credit: '', removable: true, parts, ...JSON.parse(fs.readFileSync(info, 'utf8')) }];
                return id === 'miku' || id === 'teto' ? [{ id, name: id[0].toUpperCase() + id.slice(1), credit: '', removable: false, parts, rig: null }] : [];
              }),
            );
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify(list));
          }
          const m = /^\/([a-z0-9-]+)\/(\1_\w+\.webp)$/.exec(url);
          const file = m ? roots.map((root) => path.join(root, m[1], m[2])).find((f) => fs.existsSync(f)) : '';
          if (!file) return next();
          res.setHeader('Content-Type', 'image/webp');
          res.end(fs.readFileSync(file));
        });
      },
    },
    {
      // Chu viet san trong menu.html la tieng Trung (goc KuroCat): thay bang tieng Anh, app dich tiep khi chay.
      name: 'menu-default-english',
      transformIndexHtml(html, ctx) {
        if (!ctx.filename.endsWith('menu.html')) return html;
        const en = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'locales/en-US.json'), 'utf8'));
        const text = (key: string): string | null => {
          const at = (full: string) => full.split('.').reduce((o, k) => o?.[k], en);
          const v = at(key) ?? at(`${key}_windows`);
          return typeof v === 'string' ? v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') : null;
        };
        return html.replace(/<[a-z][^<>]*\sdata-i18n[^<>]*>[^<]*/g, (part) => {
          const end = part.indexOf('>') + 1;
          let tag = part.slice(0, end);
          for (const [data, attr] of [['title', 'title'], ['placeholder', 'placeholder'], ['aria', 'aria-label']]) {
            const v = text(tag.match(new RegExp(`data-i18n-${data}="([^"]+)"`))?.[1] ?? '');
            if (v !== null) tag = tag.replace(new RegExp(`(\\s${attr}=")[^"]*"`), (_, a) => `${a}${v}"`);
          }
          const body = text(tag.match(/\sdata-i18n="([^"]+)"/)?.[1] ?? '');
          return tag + (body ?? part.slice(end));
        })
          // O khong gan ban dich ma co id thi menuMain.ts tu dien: de trong cho toi luc do.
          .replace(/(<(?!option)[a-z][^<>]*\sid="[^<>]*>)([^<]*[\u4e00-\u9fff][^<]*)/g, (all, tag) =>
            tag.includes('data-i18n=') ? all : tag,
          );
      },
    },
    {
      name: 'kei-exclude-modules',
      enforce: 'pre',
      load(id: string) {
        if (NOT_IN_KEI.test(id.split('?')[0].replace(/\\/g, '/'))) {
          // Vai mo-dun song tau con import tinh hai lop nay: giu ten de dong goi duoc, goi toi thi bao loi.
          return [
            "class NotInKei { constructor() { throw new Error('Module is not included in this build'); } }",
            'export { NotInKei as KuroCatEngine3D, NotInKei as PianoStage3D };',
          ].join('\n');
        }
        return null;
      },
    },
  ],
  clearScreen: false,
  assetsInclude: ['**/*.glb'],
  build: {
    // Ensure compatibility with macOS 10.15 Catalina WKWebView (Safari 13-15) and Win7 WebView2 109
    target: ['safari13', 'chrome90'],
    // Keep binary audio/webp/json assets as clean files instead of +33% Base64 data URIs in JS chunks
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        menu: path.resolve(__dirname, 'menu.html'),
        obs: path.resolve(__dirname, 'obs.html'),
        aquarium: path.resolve(__dirname, 'aquarium.html'),
        pianoMenu: path.resolve(__dirname, 'piano-menu.html'),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/.worktrees/**',
        '**/dist/**',
        '**/dist-web/**',
        '**/android/**',
        '**/website/**',
        '**/docs/**',
      ],
    },
  },
});
