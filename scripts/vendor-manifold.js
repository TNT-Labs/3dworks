/* Copia in public/vendor/manifold il motore dei solidi dell'Officina (Manifold,
   compilato in WebAssembly). Come Three.js: servito da questo dominio, mai da
   una CDN. La cartella vendor resta in cache un anno, quindi js e wasm devono
   cambiare insieme: la versione in package.json è fissata senza `^`. */
import { mkdir, copyFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'manifold-3d');
const dst = join(root, 'public', 'vendor', 'manifold');
const FILES = ['manifold.js', 'manifold.wasm', 'LICENSE'];

try { await access(join(src, FILES[0])); }
catch {
  console.warn('[vendor-manifold] pacchetto "manifold-3d" non installato: salto la copia');
  process.exit(0);
}
await mkdir(dst, { recursive: true });
for (const f of FILES) await copyFile(join(src, f), join(dst, f));
console.log(`[vendor-manifold] ${FILES.length} file in public/vendor/manifold`);
