// Completa docs/sw.js con la lista de archivos y una versión que cambia solo si cambió algo.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const h = createHash('sha1'), all = readdirSync('docs', { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'sw.js').map(f => `${f.parentPath}/${f.name}`).sort()
all.forEach(f => h.update(f).update(readFileSync(f)))
const list = ['./', ...all.map(f => './' + f.slice(5)).filter(f => /assets\/.*\.(js|css)$|-latin-w.*\.woff2$|icono\.svg$/.test(f))]
writeFileSync('docs/sw.js', readFileSync('scripts/sw.js', 'utf8').replace("'nocheo-__V__'", `'nocheo-${h.digest('hex').slice(0, 10)}'`).replace('= __LISTA__', '= ' + JSON.stringify(list)))
console.log(`app: ${list.length} archivos listos sin conexión`)
