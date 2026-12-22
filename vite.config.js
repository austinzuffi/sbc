import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// The door (/join/) and the privacy page (/privacy/) are plain pages in public/. Cloudflare
// serves public/<page>/index.html for /<page>/ on its own; the dev server would hand those
// addresses to the radio app instead, so point it at the page.
const publicPages = () => ({
  name: 'public-pages',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = (req.url || '').split('?')[0];
      // The member's folio: live at vip.softboys.club (the Worker serves public/vip/
      // there, logged in only). Here it's /vip/, open, for working on the design. Its
      // links are relative, so its shared files come from the site root.
      if (['/vip/door.css', '/vip/door-receipt.css', '/vip/look.js', '/vip/club.js', '/vip/favicon-32x32.png'].includes(url)) {
        req.url = url.slice('/vip'.length);
        return next();
      }
      // nested pages too, like /vip/dispatch/
      const m = url.match(/^\/([a-z0-9-]+(?:\/[a-z0-9-]+)*)\/?$/);
      if (m && fs.existsSync(path.resolve('public', m[1], 'index.html'))) {
        if (!url.endsWith('/')) {
          res.writeHead(307, { Location: `/${m[1]}/` });
          return res.end();
        }
        req.url = `/${m[1]}/index.html`;
      }
      next();
    });
  },
});

export default defineConfig({
  plugins: [publicPages(), react()],
  // keep the REACT_APP_ names so the existing .env and Netlify env vars still work
  envPrefix: 'REACT_APP_',
  // the Cast receiver (softboys.club/cast/) is a page of its own, built from cast/ so it can
  // import Butterchurn
  build: {
    rollupOptions: { input: { main: path.resolve('index.html'), cast: path.resolve('cast/index.html') } },
  },
  server: {
    port: 3000,
    // The backstage API (sign-up, login, the member folio) runs in the Worker: start it with
    // `npx wrangler dev --port 8787` (after `npm run build` once) and /api goes there.
    proxy: { '/api': 'http://localhost:8787' },
  },
});
