import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4100',
      '/jobs': 'http://127.0.0.1:4100',
      '/health': 'http://127.0.0.1:4100'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
