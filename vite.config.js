import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));

// GitHub Pages serves this project from https://demerest.github.io/psn-wrap-up/
export default defineConfig({
  base: '/psn-wrap-up/',
  build: {
    rollupOptions: {
      input: {
        main: root('./index.html'),
        deep: root('./deep.html'),
        ballad: root('./ballad.html'),
      },
    },
  },
});