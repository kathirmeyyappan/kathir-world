import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { renderChangelog } from './src/changelog/render';

const CHANGELOG = fileURLToPath(new URL('../../changelog.csv', import.meta.url));

// Writes the changelog into its page in place of its marker, so the page is served whole.
function changelog(): Plugin {
  return {
    name: 'changelog',
    configureServer(server) {
      server.watcher.add(CHANGELOG);
      server.watcher.on('change', (file) => {
        if (file === CHANGELOG) server.ws.send({ type: 'full-reload' });
      });
    },
    transformIndexHtml: (html) =>
      html.replace('<!-- weeks -->', () => renderChangelog(readFileSync(CHANGELOG, 'utf8'))),
  };
}

// In dev the browser only talks to this port; /ws is proxied to the room server so a devbox
// behind a single forwarded port works.
// Five pages: the world, the guide at /guide/, the gallery at /gallery/, the logins at /logins/
// and the changelog at /changelog/.
export default defineConfig({
  base: '/',
  plugins: [changelog()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        guide: fileURLToPath(new URL('guide/index.html', import.meta.url)),
        gallery: fileURLToPath(new URL('gallery/index.html', import.meta.url)),
        logins: fileURLToPath(new URL('logins/index.html', import.meta.url)),
        changelog: fileURLToPath(new URL('changelog/index.html', import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/rooms': (process.env.ROOM_SERVER_URL ?? 'ws://localhost:8787').replace(/^ws/, 'http'),
      '/ws': {
        target: process.env.ROOM_SERVER_URL ?? 'ws://localhost:8787',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
