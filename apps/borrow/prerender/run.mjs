// Prerenders the built site (`prerender.ts`). Run after `vite build`, as its
// own process, so the build's memory is freed first.
import { fileURLToPath } from 'node:url';

import { createServer, loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const mode = process.env.MODE ?? 'production';
const env = { ...loadEnv(mode, root, ''), ...process.env };

// As `vite build` sets it, so the pages render with React's production build.
process.env.NODE_ENV ??= 'production';

// Not vite.config.ts: the prerendered pages need only the `@/` alias, not its
// polyfills, Tailwind or dev proxy. The swap widget, which needs them, loads
// in the browser only.
const server = await createServer({
  root,
  mode,
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  resolve: {
    alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
  },
  // Client-side dependency pre-bundling: nothing is served to a browser.
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false },
});

try {
  const { prerenderSite } = await server.ssrLoadModule(
    '/prerender/prerender.ts',
  );

  await prerenderSite(server, {
    outDir: fileURLToPath(new URL('../dist', import.meta.url)),
    siteUrl: env.SITE_URL,
  });
} finally {
  await server.close();
}
