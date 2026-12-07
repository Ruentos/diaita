import { defineConfig } from 'vite';
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

// Écrit dist/precache.json (fichiers mis en cache) et tamponne la version du service worker
// avec une empreinte du contenu : chaque build différent installe un nouveau cache, sans y penser.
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
      const list = files.filter(f => f !== 'sw.js' && f !== 'precache.json').sort();
      writeFileSync(join(outDir, 'precache.json'), JSON.stringify(['./', ...list]));
      const hash = createHash('sha256');
      for (const f of list) hash.update(f).update(readFileSync(join(outDir, f)));
      const sw = join(outDir, 'sw.js');
      hash.update(readFileSync(sw)); // le service worker lui-même compte aussi
      writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const VERSION = "([^"]+)";/, (_, v) => `const VERSION = "${v}-${hash.digest('hex').slice(0, 10)}";`));
    },
  };
}

export default defineConfig({
  base: '/diaita/',
  plugins: [precacheList()],
  test: { environment: 'jsdom', include: ['tests/**/*.test.js'] },
});
