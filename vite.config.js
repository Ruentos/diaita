import { defineConfig } from 'vite';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Écrit dist/precache.json : la liste des fichiers que le service worker met en cache.
function precacheList() {
  let outDir;
  return {
    name: 'diaita-precache',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files = [];
      const walk = d => readdirSync(d).forEach(f => {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else files.push(relative(outDir, p).replace(/\\/g, '/'));
      });
      walk(outDir);
      writeFileSync(join(outDir, 'precache.json'),
        JSON.stringify(['./', ...files.filter(f => f !== 'sw.js' && f !== 'precache.json')]));
    },
  };
}

export default defineConfig({
  base: '/diaita/',
  plugins: [precacheList()],
  test: { environment: 'jsdom', include: ['tests/**/*.test.js'] },
});
