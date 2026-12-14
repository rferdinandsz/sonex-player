import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@player/core', '@player/ui'],
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3456',
      '/stream': 'http://127.0.0.1:3456',
      '/ws/jam': {
        target: 'ws://127.0.0.1:3456',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
