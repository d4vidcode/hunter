/**
 * Genera el precacheo offline del service worker tras `vite build`:
 * - Recorre `dist/` y recoge la app completa (HTML, JS/CSS con hash,
 *   fuentes, manifiesto e iconos) para que el SW la precachee al instalarse:
 *   tras la primera visita online, el juego abre sin conexión.
 * - Excluye `sw.js` (se regenera) y las carpetas pesadas de MediaPipe
 *   (`mediapipe/`, `models/`): el modelo/WASM (~36 MB) se cachean en runtime
 *   la primera vez que se usa la cámara, no en la instalación.
 * - Sustituye `__PRECACHE_URLS__` por la lista y `__BUILD_HASH__` por un hash
 *   de las URLs+tamaños, de modo que cada build invalida la caché anterior.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const dist = join(raiz, 'dist');
const swPath = join(dist, 'sw.js');

/** Carpetas que se cachean en runtime (1er uso de cámara), no al instalar. */
const SOLO_RUNTIME = ['mediapipe/', 'models/'];

function recorrer(dir) {
  const urls = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const completa = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      urls.push(...recorrer(completa));
    } else if (entrada.isFile()) {
      const rel = relative(dist, completa).split(sep).join('/');
      if (rel === 'sw.js') continue;
      if (SOLO_RUNTIME.some((prefijo) => rel.startsWith(prefijo))) continue;
      urls.push({ url: `/${rel}`, bytes: statSync(completa).size });
    }
  }
  return urls;
}

const ficheros = recorrer(dist).sort((a, b) => a.url.localeCompare(b.url));
const urls = ['/', ...ficheros.map((f) => f.url)];

const hash = createHash('sha256');
for (const f of ficheros) hash.update(`${f.url}:${f.bytes}\n`);
const buildHash = hash.digest('hex').slice(0, 10);

let sw = readFileSync(swPath, 'utf8');
// Sustituir SOLO las líneas de código (los marcadores también se mencionan
// en el comentario cabecera y no deben tocarse).
const lineaCache = "const CACHE_NAME = 'hunter-__BUILD_HASH__';";
const lineaUrls = 'const PRECACHE_URLS = __PRECACHE_URLS__;';
if (!sw.includes(lineaCache) || !sw.includes(lineaUrls)) {
  throw new Error('gen-sw: dist/sw.js no contiene las líneas con marcadores esperadas');
}
sw = sw
  .replace(lineaCache, `const CACHE_NAME = 'hunter-${buildHash}';`)
  .replace(lineaUrls, `const PRECACHE_URLS = ${JSON.stringify(urls, null, 2)};`);
if (sw.includes(lineaCache) || sw.includes(lineaUrls)) {
  throw new Error('gen-sw: quedan marcadores sin sustituir en dist/sw.js');
}
writeFileSync(swPath, sw);

const mb = (ficheros.reduce((acc, f) => acc + f.bytes, 0) / (1024 * 1024)).toFixed(2);
console.log(`gen-sw: ${urls.length} URLs precacheadas (${mb} MB) · caché hunter-${buildHash}`);
