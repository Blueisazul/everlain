import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const basePath = process.env.VITE_BASE_PATH || '/';

function resolveBuildCommit(): string {
  const envSha = (process.env.GITHUB_SHA || process.env.VITE_APP_COMMIT || '').trim();
  if (envSha) return envSha.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

const buildCommit = resolveBuildCommit();
const buildTime = new Date().toISOString().slice(0, 10);

export default defineConfig({
  base: basePath,
  define: {
    __EVERLAIN_COMMIT__: JSON.stringify(buildCommit),
    __EVERLAIN_BUILD_TIME__: JSON.stringify(buildTime),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.ico',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'everlain-logo.png',
      ],
      manifest: {
        name: 'Everlain — Notas Offline-First',
        short_name: 'Everlain',
        description: 'Aplicación personal de gestión de notas offline-first y autohospedable.',
        theme_color: '#059669',
        background_color: '#f8fafc',
        display: 'standalone',
        start_url: basePath,
        scope: basePath,
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Security requirement: NEVER cache private API responses in Service Worker
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-core': ['@everlain/core'],
          'vendor-rxdb': ['rxdb', 'rxdb/plugins/migration-schema', 'dexie', 'rxjs'],
          'vendor-search-icons': ['minisearch', 'lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
