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
      const m = url.match(/^\/([a-z0-9-]+)\/?$/);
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
  server: {
    port: 3000,
  },
});
