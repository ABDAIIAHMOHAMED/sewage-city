import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { fileURLToPath } from 'node:url';
import { gameServerPlugin } from './server/gameServerPlugin.js';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));

// `npm run dev -- --host` serves the game AND the realtime game server on the LAN.
// `npm run dev:secure -- --host` does the same over HTTPS (self-signed) — browsers only
// allow microphone access (proximity voice chat) on https:// or localhost.
export default defineConfig(({ mode }) => ({
  root: r('./client'),
  publicDir: r('./client/public'),
  plugins: [react(), gameServerPlugin(), ...(mode === 'secure' ? [basicSsl({ name: 'sewage-city' })] : [])],
  resolve: {
    alias: {
      '@shared': r('./shared'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [r('.')] },
  },
  preview: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: r('./dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
}));
