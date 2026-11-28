import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// start-dev.ps1 injects the ports it resolved; plain `npm run dev` keeps the historical defaults.
const backendPort = process.env.BACKEND_PORT ?? '8088';
const frontendPort = process.env.FRONTEND_PORT ?? '5173';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    port: Number(frontendPort),
    // Same-origin API calls in dev, so the image auth cookie works exactly as it will in production.
    proxy: {
      '/api': {
        target: `http://localhost:${backendPort}`,
        changeOrigin: false,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries change far less often than the app; a separate chunk stays cached across releases.
        manualChunks(id) {
          if (/node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/.test(id))
            return 'react';
          if (/node_modules[\\/]@tanstack[\\/]/.test(id)) return 'query';
          return undefined;
        },
      },
    },
  },
});
