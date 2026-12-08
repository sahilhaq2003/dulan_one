import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * Deployment knobs (all optional):
 *   VITE_BASE        sub-path the app is served from, e.g. /dp1/ (default /)
 *   VITE_API_ORIGIN  API on another origin, e.g. https://dp1-api.example.com (default same origin)
 * The API origin is also added to the page's Content-Security-Policy connect-src.
 */
const apiOrigin = (process.env.VITE_API_ORIGIN ?? '').replace(/\/$/, '');
const cspApi = {
  name: 'csp-api-origin',
  transformIndexHtml: (html: string) => html.replace("connect-src 'self'", `connect-src 'self'${apiOrigin ? ` ${apiOrigin} ${apiOrigin.replace(/^http/, 'ws')}` : ''}`),
};

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), cspApi],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:4000', changeOrigin: true, ws: true } },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    // Only always-needed libraries get a fixed chunk. Recharts is left to the lazy dashboard
    // chunks — a manual "charts" chunk made every page (even login) preload ~425 kB.
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], query: ['@tanstack/react-query'] } } },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
} as never);
