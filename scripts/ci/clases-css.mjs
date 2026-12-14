// scripts/ci/clases-css.mjs — FIX-RL (14/12): una clase CSS «de primer nivel» de un módulo
// no puede usarse también en otro módulo.
//
// El CSS de la app se carga entero para todas las pantallas: una regla `.x { … }` escrita
// en un módulo pinta TODO elemento con la clase `x`, sea de la pantalla que sea. El 13/12 el
// CRM17 escribió `.rl { display: grid; grid-template-columns: 340px … }` para su pestaña
// «Roles», y la tabla de «Recibos y cobros» (`.e9 .rl`, en otro módulo) se partió en dos
// columnas en producción.
//
// Qué se mira:
//   - «define de primer nivel»: la clase va en un selector sin antepasado (`.x`, `.x:hover`,
//     `.x.y`, `.x[aria-…]`, `.x > li` — la de la izquierda del todo, sin nada delante).
//     Ésa no está acotada: pinta en cualquier sitio.
//   - «usa»: la clase sale en cualquier parte de cualquier selector (`.e9 .rl td`).
//   - Choque: una clase definida de primer nivel en un módulo y usada en otro módulo.
//
// Solo cuentan las hojas que de verdad carga una misma página: se sigue el árbol de imports
// desde cada entrada de Vite (los .html de la raíz con su `<script type="module">`), con los
// `import()` perezosos incluidos —una pantalla perezosa, una vez abierta, deja su CSS puesto
// para el resto de la sesión—. Dos hojas de páginas distintas (la app y el portal) no se ven.
//
// Qué es un módulo: `src/modules/conta/<área>` (todo lo que cuelga de ahí, p. ej.
// `conta/crm/equipo` es `conta/crm`), `src/modules/<m>` fuera de conta, y fuera de
// `src/modules` la primera carpeta (`src/marca`, `src/shell`); `src/index.css` es `src`.
// `conta/estilo` guarda una hoja por pantalla, así que allí cada fichero es su módulo.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

/** Lista los .css bajo `dir`, con su ruta relativa a `raiz` en formato «a/b/c.css». */
export function ficherosCss(raiz, dir = 'src') {
  const out = []
  const andar = (d) => {
    for (const e of readdirSync(join(raiz, d), { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) andar(p)
      else if (e.name.endsWith('.css')) out.push(p.split(sep).join('/'))
    }
  }
  andar(dir)
  return out.sort()
}

const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js']
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g
const IMPORT_CSS = /@import\s+(?:url\()?\s*['"]([^'"]+)['"]/g

/** Resuelve un import relativo o con `@/` a un fichero de `raiz` (o null si es de un paquete). */
function resolver(raiz, desde, spec) {
  let base
  if (spec.startsWith('@/')) base = join('src', spec.slice(2))
  else if (spec.startsWith('.')) base = join(dirname(desde), spec)
  else if (spec.startsWith('/src/')) base = spec.slice(1)
  else return null
  base = base.replace(/\?.*$/, '')
  for (const e of EXT) {
    const p = base + e
    const abs = join(raiz, p)
    if (existsSync(abs) && statSync(abs).isFile()) return p.split(sep).join('/')
  }
  return null
}

/** Las entradas de Vite: cada .html de la raíz con su script de módulo. */
export function entradas(raiz) {
  const out = []
  for (const f of readdirSync(raiz)) {
    if (!f.endsWith('.html')) continue
    const m = readFileSync(join(raiz, f), 'utf8').match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)
    if (m) out.push({ pagina: f, script: m[1].replace(/^\//, '') })
  }
  return out.sort((a, b) => a.pagina.localeCompare(b.pagina))
}

/** Las hojas .css que carga una entrada, siguiendo imports estáticos y perezosos. */
export function hojasDe(raiz, script) {
  const vistos = new Set()
  const hojas = new Set()
  const pila = [script]
  while (pila.length) {
    const f = pila.pop()
    if (vistos.has(f)) continue
    vistos.add(f)
    const txt = readFileSync(join(raiz, f), 'utf8')
    if (f.endsWith('.css')) {
      hojas.add(f)
      for (const m of txt.matchAll(IMPORT_CSS)) { const r = resolver(raiz, f, m[1]); if (r) pila.push(r) }
      continue
    }
    if (!/\.(tsx?|jsx?|mjs)$/.test(f)) continue
    for (const m of txt.matchAll(IMPORT)) { const r = resolver(raiz, f, m[1]); if (r) pila.push(r) }
  }
  return [...hojas].sort()
}

/** El módulo de un fichero (ver la cabecera). */
export function moduloDe(ruta) {
  const p = ruta.split('/')
  if (p[0] !== 'src') return p.slice(0, -1).join('/')
  if (p.length === 2) return 'src'
  if (p[1] === 'modules') {
    if (p[2] === 'conta') {
      if (p[3] === 'estilo') return p.slice(0, 5).join('/').replace(/\.css$/, '')
      return p.length > 4 ? `conta/${p[3]}` : 'conta'
    }
    return p.length > 3 ? p[2] : 'modules'
  }
  return p[1]
}

/** Parte por comas de primer nivel (no las de dentro de `:is(…)`, `:not(…)`, `[…]`). */
function partirPorComas(s) {
  const out = []
  let prof = 0
  let cur = ''
  for (const c of s) {
    if (c === '(' || c === '[') prof++
    else if (c === ')' || c === ']') prof--
    if (c === ',' && prof === 0) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

/** Los selectores de reglas de estilo (dentro de @media/@supports/@container/@layer también;
 *  los fotogramas de @keyframes y las @font-face no). */
export function selectores(css) {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""')
  const out = []
  const pila = [] // por cada «{» abierto: 'regla' | 'grupo' | 'otro'
  let buf = ''
  for (const c of limpio) {
    if (c === '{') {
      const cab = buf.trim()
      buf = ''
      const dentroDeRegla = pila.includes('regla') || pila.includes('otro')
      if (dentroDeRegla) { pila.push('otro'); continue }
      if (cab.startsWith('@')) {
        pila.push(/^@(media|supports|container|layer|scope|document)\b/.test(cab) ? 'grupo' : 'otro')
      } else {
        pila.push('regla')
        out.push(...partirPorComas(cab))
      }
    } else if (c === '}') {
      pila.pop()
      buf = ''
    } else if (c === ';' && !pila.includes('regla')) {
      buf = '' // @import, @charset… sueltos
    } else {
      buf += c
    }
  }
  return out
}

const CLASE = /\.(-?[_a-zA-Z][\w-]*)/g

/** Las clases que «define de primer nivel» un selector: las del primer compuesto, si ese
 *  compuesto no lleva antepasado (o sea, siempre: el primero no tiene nada delante) y
 *  empieza por clase, por `:is(`/`:where(` o por un elemento (`button.x`). Un selector
 *  que empieza por otra clase no define de primer nivel las que van detrás. */
export function clasesDePrimerNivel(sel) {
  // Quitamos lo de dentro de :not(…) (no pinta esa clase) y aplanamos :is/:where.
  let s = sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '')
  s = s.replace(/:(?:is|where)\(((?:[^()]|\([^()]*\))*)\)/g, '$1')
  const primero = s.trim().split(/\s*[>+~]\s*|\s+/)[0] ?? ''
  if (!primero || /^(html|body|:root)\b/.test(primero)) return []
  return [...primero.matchAll(CLASE)].map((m) => m[1])
}

/** Todas las clases que salen en un selector. */
export function clasesUsadas(sel) {
  return [...sel.matchAll(CLASE)].map((m) => m[1])
}

/** Los choques dentro de un juego de hojas que se cargan juntas: por cada clase definida de
 *  primer nivel en un módulo y usada en otro, { clase, define: [ficheros], usan: [ficheros
 *  de otros módulos] }. */
export function choquesEntre(raiz, hojas) {
  const define = new Map() // clase → Set(fichero)
  const usa = new Map()
  for (const f of hojas) {
    const css = readFileSync(join(raiz, f), 'utf8')
    for (const sel of selectores(css)) {
      for (const c of clasesDePrimerNivel(sel)) (define.get(c) ?? define.set(c, new Set()).get(c)).add(f)
      for (const c of clasesUsadas(sel)) (usa.get(c) ?? usa.set(c, new Set()).get(c)).add(f)
    }
  }
  const out = []
  for (const [clase, defs] of define) {
    const usan = [...(usa.get(clase) ?? [])].filter((f) => [...defs].some((d) => moduloDe(d) !== moduloDe(f))).sort()
    if (usan.length) out.push({ clase, define: [...defs].sort(), usan })
  }
  return out.sort((a, b) => a.clase.localeCompare(b.clase))
}

/** Los choques de todas las páginas, juntos (una clase sale una vez, con todos sus ficheros). */
export function choques(raiz) {
  const porClase = new Map()
  for (const e of entradas(raiz)) {
    for (const c of choquesEntre(raiz, hojasDe(raiz, e.script))) {
      const v = porClase.get(c.clase) ?? { clase: c.clase, define: new Set(), usan: new Set(), paginas: new Set() }
      c.define.forEach((f) => v.define.add(f)); c.usan.forEach((f) => v.usan.add(f)); v.paginas.add(e.pagina)
      porClase.set(c.clase, v)
    }
  }
  return [...porClase.values()]
    .map((v) => ({ clase: v.clase, define: [...v.define].sort(), usan: [...v.usan].sort(), paginas: [...v.paginas].sort() }))
    .sort((a, b) => a.clase.localeCompare(b.clase))
}

// node scripts/ci/clases-css.mjs → el recuento, para medir (regla 31).
if (import.meta.url === `file://${process.argv[1]}`) {
  const raiz = process.cwd()
  const cs = choques(raiz)
  for (const c of cs) console.log(`.${c.clase}\n  define: ${c.define.join(', ')}\n  usan:   ${c.usan.join(', ')}`)
  for (const e of entradas(raiz)) console.log(`${e.pagina}: ${hojasDe(raiz, e.script).length} hojas`)
  const cargadas = new Set(entradas(raiz).flatMap((e) => hojasDe(raiz, e.script)))
  for (const f of ficherosCss(raiz)) if (!cargadas.has(f)) console.log(`sin cargar en ninguna página: ${relative(raiz, join(raiz, f))}`)
  console.log(`\n${cs.length} clases chocan`)
}
