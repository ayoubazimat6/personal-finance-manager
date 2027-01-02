import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { pwa } from './scripts/pwa-plugin.ts';

/** Refuse de construire l'application si une clé privilégiée se trouve dans une variable publique. */
function assertPublicKeys(env: Record<string, string>) {
  for (const [name, value] of Object.entries(env)) {
    const payload = value.split('.')[1];
    const isServiceJwt = value.startsWith('eyJ') && payload && Buffer.from(payload, 'base64url').toString().includes('service_role');
    if (value.startsWith('sb_secret_') || isServiceJwt) {
      throw new Error(`${name} contient une clé secrète Supabase. Utilise uniquement la clé publique (publishable / anon).`);
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  assertPublicKeys(env);

  // L'aperçu local applique les mêmes en-têtes que la production ; seule l'adresse de l'API locale est ajoutée.
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const headers = Object.fromEntries(vercel.headers[0]!.headers.map((h) => [h.key, h.value]));
  headers['Content-Security-Policy'] = headers['Content-Security-Policy']!
    .replace("connect-src 'self'", `connect-src 'self' ${env.VITE_SUPABASE_URL ?? ''}`).replace('; upgrade-insecure-requests', '');
  delete headers['Strict-Transport-Security'];

  return {
    plugins: [react(), tailwindcss(), pwa()],
    resolve: { alias: Object.fromEntries(['html2canvas', 'dompurify', 'canvg'].map((name) => [name, fileURLToPath(new URL('src/features/statements/unused.ts', import.meta.url))])) },
    build: { assetsInlineLimit: 0, sourcemap: false, chunkSizeWarningLimit: 600 },
    preview: { headers, port: 4173, strictPort: true },
    test: { include: ['tests/unit/**/*.test.ts'] },
  };
});
