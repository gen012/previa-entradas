// Una página por evento de ejemplo, para que WhatsApp y las redes muestren el flyer al compartir.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const SITE = process.env.SITE_URL || 'https://gen012.github.io/previa-entradas/', d = readFileSync('src/data.ts', 'utf8')
const ven = Object.fromEntries([...d.matchAll(/\{ id: '([a-z]+)', n: '([^']+)', b: '[^']*', c: '([^']+)' \}/g)].map(m => [m[1], `${m[2]}, ${m[3]}`]))
const evs = [...d.matchAll(/^\s+E\('([a-z0-9-]+)', '([^']+)', '[a-z]+', '([a-z]+)'/gm)]
if (!evs.length || evs.some(m => !ven[m[3]])) throw new Error('No se pudieron leer los eventos')
for (const [, id, t, v] of evs) {
  const to = `../../#evento-${id}`
  mkdirSync(`docs/e/${id}`, { recursive: true })
  writeFileSync(`docs/e/${id}/index.html`, `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><title>${t} | Nocheo</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="description" content="Entradas para ${t} en ${ven[v]}."><meta property="og:site_name" content="Nocheo"><meta property="og:type" content="website"><meta property="og:title" content="${t}"><meta property="og:description" content="${ven[v]}. Entradas en Nocheo."><meta property="og:url" content="${SITE}e/${id}/"><meta property="og:image" content="${SITE}flyers/${id}.jpg"><meta property="og:image:width" content="1000"><meta property="og:image:height" content="1000"><meta name="twitter:card" content="summary_large_image"><style>html{background:#000;color:#fff;font-family:sans-serif}a{color:#fff}</style><script>location.replace('${to}')</script><noscript><meta http-equiv="refresh" content="0;url=${to}"></noscript></head><body><a href="${to}">Ver ${t}</a></body></html>\n`)
}
console.log(`compartir: ${evs.length} páginas`)
