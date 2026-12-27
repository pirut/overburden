// Run on every deployment (see vercel.json). Lists every file of the game with its checksum and writes the list into sw.js,
// which is how installed copies know that there is a new version and what changed.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.argv[2] ?? process.cwd(), files = {}, sum = b => createHash('sha256').update(b).digest('hex').slice(0, 16);
const add = p => { files[relative(root, p).split(sep).join('/')] = sum(readFileSync(p)); };
const walk = d => { for (const n of readdirSync(d).sort()) { if (n.startsWith('.')) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else add(p); } };
for (const d of ['js', 'css', 'data', 'icons']) walk(join(root, d)); for (const f of ['index.html', 'manifest.webmanifest']) add(join(root, f));
const sw = join(root, 'sw.js'), src = readFileSync(sw, 'utf8'), line = /^const BUILD = .*;$/m; if (!line.test(src)) throw new Error('sw.js has no BUILD line');
const v = sum(JSON.stringify(files) + src.replace(line, '')); writeFileSync(sw, src.replace(line, () => `const BUILD = ${JSON.stringify({ v, files })};`)); console.log(`Version ${v}, ${Object.keys(files).length} files`);
