import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * Génère dist/sw.js à partir de src/sw.template.js avec la liste exacte des fichiers publics à mettre en cache.
 * Un service worker de 40 lignes, lisible en entier : aucune réponse de Supabase ne peut y entrer.
 */
export function pwa(): Plugin {
  return {
    name: 'pfm-pwa',
    apply: 'build',
    generateBundle: { order: 'post', handler(_options, bundle) {
      const assets = Object.keys(bundle).filter((f) => /\.(js|css|woff2|ttf)$/.test(f) && !/-(cyrillic|vietnamese|extra)/.test(f)).map((f) => `/${f}`).sort();
      const files = ['/index.html', '/manifest.webmanifest', '/theme-init.js', '/icons/icon-192.png', '/icons/icon.svg', '/icons/chevron.svg', '/icons/badge-96.png', ...assets];
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync(new URL('../src/sw.template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    } },
  };
}
