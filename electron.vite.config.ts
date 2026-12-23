import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: { rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') } } }
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          settings: resolve(__dirname, 'src/preload/settings.ts'),
          menu: resolve(__dirname, 'src/preload/menu.ts'),
          outfits: resolve(__dirname, 'src/preload/outfits.ts'),
          diary: resolve(__dirname, 'src/preload/diary.ts'),
          setup: resolve(__dirname, 'src/preload/setup.ts')
        }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    // Live2D's code, which scripts/setup-cubism.ts puts there. Without it she cannot be shown.
    publicDir: resolve(__dirname, 'vendor/cubism/public'),
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          settings: resolve(__dirname, 'src/renderer/settings.html'),
          menu: resolve(__dirname, 'src/renderer/menu.html'),
          outfits: resolve(__dirname, 'src/renderer/outfits.html'),
          diary: resolve(__dirname, 'src/renderer/diary.html'),
          setup: resolve(__dirname, 'src/renderer/setup.html')
        }
      }
    }
  }
});
