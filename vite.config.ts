import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const fields = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID'];
  if (command === 'build' && env.VITE_USE_EMULATORS !== 'true' &&
      fields.some((field) => !env[`VITE_FIREBASE_${field}`])) {
    throw new Error('Set all four Firebase values in .env.local, or set VITE_USE_EMULATORS=true for a local test build.');
  }
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        manifest: {
          name: 'Todo',
          short_name: 'Todo',
          description: 'A personal workspace for your tasks and lists.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          theme_color: '#f6f5f2',
          background_color: '#f6f5f2',
          icons: [
            { src: '/icons/todo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/todo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/todo-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/__\//],
        },
      }),
    ],
    build: { rollupOptions: { output: { manualChunks: {
      'firebase-auth': ['firebase/auth'],
      'firebase-firestore': ['firebase/firestore'],
    } } } },
  };
});
