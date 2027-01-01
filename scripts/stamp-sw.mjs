// Writes the precache list and a content hash into sw.js. Run before every commit: npm run stamp
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const files = [
  'index.html', 'boot-guard.js', 'offline.html', 'offline.js', 'manifest.webmanifest',
  ...walk(join(root, 'src')).map((p) => relative(root, p)),
  ...walk(join(root, 'assets/fonts')).filter((p) => p.endsWith('.woff2')).map((p) => relative(root, p)),
  ...walk(join(root, 'assets/icons')).map((p) => relative(root, p)),
].sort();

// These two also carry the build itself (src/ui/mixcheck.js compares them), so the value is left out of the hash.
const MARKED = { 'src/build.js': /(export const BUILD = ')[^']*(')/, 'src/styles/components.css': /(--dg-build: ")[^"]*(")/ };
const content = (f) => (MARKED[f] ? readFileSync(join(root, f), 'utf8').replace(MARKED[f], '$1$2') : readFileSync(join(root, f)));
const hash = createHash('sha256');
for (const f of files) { hash.update(f); hash.update(content(f)); }
const build = hash.digest('hex').slice(0, 10);

for (const [f, mark] of Object.entries(MARKED)) {
  const path = join(root, f), text = readFileSync(path, 'utf8');
  if (!mark.test(text)) throw new Error(`no build marker in ${f}`);
  writeFileSync(path, text.replace(mark, `$1${build}$2`));
}

const swPath = join(root, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
const block = `/*PRECACHE_START*/\nconst BUILD = '${build}';\nconst PRECACHE = ${JSON.stringify(files, null, 2)};\n/*PRECACHE_END*/`;
writeFileSync(swPath, sw.replace(/\/\*PRECACHE_START\*\/[\s\S]*?\/\*PRECACHE_END\*\//, block));
console.log(`sw.js stamped: build ${build}, ${files.length} files`);
