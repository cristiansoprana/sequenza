import { defineConfig } from 'vite';
import { offline } from './vite.offline.mjs';

export default defineConfig({
  base: './',
  plugins: [offline()],
  server: { port: 5173, strictPort: true },
});
