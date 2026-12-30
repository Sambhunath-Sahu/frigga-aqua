import fs from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const target = process.env.API_PROXY || 'http://localhost:5000';
const proxy = { '/api': target, '/socket.io': { target, ws: true } };

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (process.env.VERCEL) {
    // Fail the build instead of publishing a site that cannot reach its API.
    if (fs.readFileSync('vercel.json', 'utf8').includes('REPLACE-ME')) throw new Error('Put your Render URL in client/vercel.json before deploying');
    for (const k of ['VITE_SOCKET_URL', 'VITE_SITE_URL']) if (!env[k]) throw new Error(`Set ${k} in the Vercel project settings`);
  }
  return {
    plugins: [react(), tailwindcss(), { name: 'site-url', transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%VITE_SITE_URL%', env.VITE_SITE_URL ?? '') } }],
    server: { port: 5173, proxy },
    preview: { port: 5173, proxy },
  };
});
