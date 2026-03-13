import { defineConfig } from 'vite';
export default defineConfig({
  root: '.',
  server: { port: 3006, open: true },
  build: { outDir: 'dist' },
});
