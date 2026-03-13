import { defineConfig } from 'vite';
export default defineConfig({
  root: '.',
  server: { port: 3007, open: true },
  build: { outDir: 'dist' },
});
