// scripts/pr/dondeVive.mjs
//
// NAV0 (18/12) · «## Dónde vive»: una pantalla nace con su botón. Si el diff añade un `path:` en
// src/modules/conta/module.tsx o un botón en src/modules/conta/nucleo/mapa.ts, la descripción del PR lleva la sección
// «## Dónde vive» con «Módulo › Pestaña › Grupo» (o «desde: <lista>» para una ficha). Si no añade pantallas, basta con
// «no añade pantallas». Puro (sin red ni disco): lo llama revisar-pr.mjs con las líneas añadidas; lo prueba tests/conta/dondeVive.test.ts.

export const FICHERO_RUTAS = 'src/modules/conta/module.tsx'
export const FICHERO_BOTONES = 'src/modules/conta/nucleo/mapa.ts'

/** Las líneas que un diff (-U0) añade, sin la cabecera `+++`. */
export function lineasAnadidas(diff) {
  return String(diff ?? '').split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1))
}

/** Lo que añade el diff: rutas montadas y botones de la cinta. */
export function pantallasAnadidas({ diffModule, diffMapa }) {
  const rutas = lineasAnadidas(diffModule).filter((l) => /\bpath:\s*\S/.test(l) && !/^\s*\/\//.test(l)).map((l) => l.trim())
  // Un botón: `b('id', …)` (el constructor de mapa.ts) o `const X: Boton = …`.
  const botones = lineasAnadidas(diffMapa).filter((l) => !/^\s*\/\//.test(l) && (/(^|[^\w.])b\(\s*'[^']+'/.test(l) || /:\s*Boton\s*=/.test(l))).map((l) => l.trim())
  return { rutas, botones }
}

/** Lo que dice la sección «## Dónde vive» del cuerpo: su texto, o null si no está. */
export function dondeViveDelCuerpo(cuerpo) {
  const lineas = String(cuerpo ?? '').split(/\r?\n/)
  const i = lineas.findIndex((l) => /^#{1,6}\s*d[oó]nde vive\s*:?\s*$/i.test(l.trim()))
  if (i < 0) return null
  const nivel = lineas[i].trim().match(/^#+/)[0].length
  const out = []
  for (const l of lineas.slice(i + 1)) {
    const h = l.trim().match(/^(#{1,6})\s/)
    if (h && h[1].length <= nivel) break
    out.push(l)
  }
  return out.join('\n').trim()
}

/** Los fallos de «## Dónde vive», en frases; [] si cumple. */
export function revisarDondeVive({ cuerpo, diffModule, diffMapa }) {
  const { rutas, botones } = pantallasAnadidas({ diffModule, diffMapa })
  const anade = rutas.length + botones.length > 0
  const texto = dondeViveDelCuerpo(cuerpo)
  const que = anade ? `${rutas.length} ruta(s) en module.tsx y ${botones.length} botón(es) en nucleo/mapa.ts` : ''
  if (texto === null) {
    return [`Falta la sección «## Dónde vive» en la descripción: ${anade ? `el diff añade ${que}; di «Módulo › Pestaña › Grupo» (o «desde: <lista>» para una ficha)` : 'escribe «no añade pantallas»'}.`]
  }
  if (!texto) return ['«## Dónde vive» está vacía: di «Módulo › Pestaña › Grupo», «desde: <lista>» o «no añade pantallas».']
  if (anade) {
    if (/no a[ñn]ade pantallas/i.test(texto)) return [`«## Dónde vive» dice «no añade pantallas», pero el diff añade ${que}.`]
    if (!/›|desde:/i.test(texto)) return [`«## Dónde vive» no dice dónde: usa «Módulo › Pestaña › Grupo» o «desde: <lista>» (el diff añade ${que}).`]
    return []
  }
  if (!/no a[ñn]ade pantallas|›|desde:/i.test(texto)) return ['«## Dónde vive» no dice nada claro: «Módulo › Pestaña › Grupo», «desde: <lista>» o «no añade pantallas».']
  return []
}
