import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        compress: resolve(import.meta.dirname, 'compress-pdf/index.html'),
        headshot: resolve(import.meta.dirname, 'headshot-sens/index.html'),
      },
    },
  },
  worker: { format: 'es' },
});
