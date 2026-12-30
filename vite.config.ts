import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

// Ban Kei chi co 2D va chay offline: cac mo-dun nay khong duoc dong goi vao app.
const NOT_IN_KEI =
  /\/src\/(catEngine3d|fishingDesktop|catCafeDesktop|wardrobeParts3d|piano\/pianoStage3d|visit\/desktopVisit|visit\/demos\/(catCafeDuoDemo|dualFishingDemo))\.ts$/;

export default defineConfig({
  plugins: [
    {
      // Chi cho may chu thu: hinh Kei nam ngoai ma nguon, app that doc bang Rust (config.rs).
      name: 'kei-dev',
      configureServer(server) {
        server.middlewares.use('/nhan-vat/kei/', (req, res, next) => {
          const name = path.basename((req.url ?? '').split('?')[0]);
          const file = path.resolve(__dirname, '../nhan-vat/kei', name);
          if (!/^kei_\w+\.webp$/.test(name) || !fs.existsSync(file)) return next();
          res.setHeader('Content-Type', 'image/webp');
          res.end(fs.readFileSync(file));
        });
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
