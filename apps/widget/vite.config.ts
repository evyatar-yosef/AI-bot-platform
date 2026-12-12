import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'AiBotWidget',
      formats: ['iife'],
      fileName: () => 'widget.iife.js',
    },
    minify: 'esbuild',
    sourcemap: false,
  },
  server: {
    port: 5174,
  },
});
