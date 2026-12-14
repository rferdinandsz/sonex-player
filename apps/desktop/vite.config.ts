import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  optimizeDeps: {
    exclude: ['@player/core', '@player/ui'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
