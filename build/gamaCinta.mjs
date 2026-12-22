// build/gamaCinta.mjs
//
// Sumied (Julio, 21/12: «el color varía en todas con el selector») · El color de la cinta llega a TODAS las pantallas de
// contabilidad, no solo al marco, sin reescribir a mano los más de mil azules que tienen sus hojas de estilo.
//
// Complemento de PostCSS (postcss.config.js), en dos pasos:
//   1. en las hojas de src/modules/conta (y las pocas de fuera que se abren en la cinta), cada azul o gris azulado escrito
//      a mano, `#0B4F7C`, pasa a `var(--g-0b4f7c, #0B4F7C)`: sin la cinta, --g-* no existe y se ve exactamente lo de antes;
//   2. donde está escrito `@gama-cinta;` (cinta360/gama.css) se definen esas --g-*, todas sacadas de --c360-marca: la misma
//      claridad que tenía cada azul (y con ella su contraste) con el tono del color elegido.
// Lo que se escriba mañana con un azul a mano entra solo. En un estilo dentro de un .tsx, se escribe ya `var(--g-xxxxxx, #xxxxxx)`.
//
// No se tocan los colores que significan algo (verde hecho, ámbar por mirar, rojo vence, turquesa propuesto, morado
// pruebas), ni los que distinguen cosas entre sí (el color de cada empresa, las iniciales, los iconos y etiquetas del CRM).

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const DENTRO = ['src/modules/conta', 'src/modules/personal/laboral', 'src/shell/version/cartel.css']
const FUERA = ['src/modules/conta/cinta360', 'src/modules/conta/barra', 'src/modules/conta/portal']
const PROPIAS_QUE_NO = /^--(s-empresa-|s-prueba|cx-inicial-|crm-c-|crm-t-)/
/** El papel que ve el cliente (la hoja gemela del PDF, revisarFacturas.css): se pinta como el PDF, no como la pantalla. */
const PAPEL = /\.fq-/
/** Verdes azulados puestos de adorno (cabeceras, cajas de resumen y barras de avance): también siguen al color. */
const ADORNO = new Set(['#e3f1ee', '#0e3b38', '#b9dcd5', '#f2f7f6', '#dce6e5', '#0e6f6b'])
const HEX = /#[0-9a-f]{6}(?![0-9a-f])/gi
/** El azul del ratón encima, que tiene que distinguirse del de la acción. */
const ENCIMA = new Set(['#174fa1', '#174ea0', '#1853ab', '#1c3f9f', '#093f63', '#1d47cc'])

const barras = (p) => p.split(path.sep).join('/')
const empieza = (p, lista) => lista.some((x) => p === x || p.startsWith(`${x}/`))
export const entraEnLaGama = (relativa) => empieza(barras(relativa), DENTRO) && !empieza(barras(relativa), FUERA)

/** Claridad y viveza (OKLCH) de un color. */
export function oklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(A, B), H: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

/** ¿Es un azul (o un gris azulado, que tira algo más al verde)? El turquesa y el morado, no; el gris limpio, tampoco. */
export function esAzul(hex) {
  if (ADORNO.has(hex.toLowerCase())) return true
  const { C, H } = oklch(hex)
  return C >= 0.0015 && H < 285 && H > (C < 0.045 ? 205 : 225)
}

/** Lo que vale ese azul con la cinta: la acción, su «encima», o la misma claridad con el tono del color elegido. */
export function conLaMarca(hex) {
  const h = hex.toLowerCase()
  if (ENCIMA.has(h)) return 'var(--c360-marca)'
  const { L, C } = oklch(h)
  if (C >= 0.09 && L >= 0.35 && L <= 0.65) return 'var(--c360-primario)'
  // Los claros, con menos tope: con un granate, un fondo rosa parecería un error, y un botón apagado, salmón.
  const tope = L > 0.75 ? 0.05 : C < 0.045 ? 0.06 : 0.1
  return `oklch(from var(--c360-marca) ${L.toFixed(3)} calc(min(c, ${tope}) * ${Math.min(1, C / 0.05).toFixed(2)}) h)`
}

/** Los azules con transparencia (velos de las ventanas y sombras): `rgba(11, 31, 59, 0.32)` → su color y su tanto por ciento. */
const RGBA = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d*\.?\d+)\s*\)/gi
const aHex = (r, g, b) => `#${[r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`
const nombreVelo = (hex, a) => `--g-${hex.slice(1)}-${Math.round(Number(a) * 1000)}`
/** Casi neutros: un velo entero del color elegido teñiría de rosa la pantalla con un granate. */
export const veloConLaMarca = (hex, a) => `oklch(from var(--c360-marca) ${oklch(hex).L.toFixed(3)} min(c, 0.02) h / ${+Number(a).toFixed(3)})`

const nombre = (hex) => `--g-${hex.slice(1).toLowerCase()}`
export const cambiar = (valor) => valor.replace(HEX, (hex, donde) => {
  // Ya envuelto: `var(--g-xxxxxx, #xxxxxx)`.
  if (!esAzul(hex) || new RegExp(`${nombre(hex)}\\s*,\\s*$`).test(valor.slice(0, donde))) return hex
  return `var(${nombre(hex)}, ${hex})`
}).replace(RGBA, (rgba, r, g, b, a, donde, entero) => {
  const hex = aHex(r, g, b)
  if (!esAzul(hex) || new RegExp(`${nombreVelo(hex, a)}\\s*,\\s*$`).test(entero.slice(0, donde))) return rgba
  return `var(${nombreVelo(hex, a)}, ${rgba})`
})

function* ficheros(p) {
  if (/\.(css|tsx?)$/.test(p)) { yield p; return }
  for (const e of readdirSync(p, { withFileTypes: true })) {
    const q = `${p}/${e.name}`
    if (e.isDirectory()) yield* ficheros(q)
    else if (/\.(css|tsx?)$/.test(e.name)) yield q
  }
}

/** Todos los azules que hay que definir: los de las hojas y los que ya van envueltos en un .tsx. */
export function azules(raiz = process.cwd()) {
  const salen = new Set()
  for (const d of DENTRO) {
    for (const f of ficheros(`${raiz}/${d}`)) {
      if (!entraEnLaGama(path.relative(raiz, f))) continue
      const txt = readFileSync(f, 'utf8')
      if (f.endsWith('.css')) for (const [hex] of txt.matchAll(HEX)) { if (esAzul(hex)) salen.add(hex.toLowerCase()) }
      else for (const [, h] of txt.matchAll(/--g-([0-9a-f]{6})/g)) salen.add(`#${h}`)
    }
  }
  return [...salen].sort()
}

/** Y los que llevan transparencia: [nombre, lo que valen con la cinta]. */
export function velos(raiz = process.cwd()) {
  const salen = new Map()
  for (const d of DENTRO) {
    for (const f of ficheros(`${raiz}/${d}`)) {
      if (!entraEnLaGama(path.relative(raiz, f))) continue
      for (const [, r, g, b, a] of readFileSync(f, 'utf8').matchAll(RGBA)) {
        const hex = aHex(r, g, b)
        // En un .tsx sobran los que no van envueltos: la prueba exige que lo vayan todos.
        if (esAzul(hex)) salen.set(nombreVelo(hex, a), veloConLaMarca(hex, a))
      }
    }
  }
  return [...salen].sort(([x], [y]) => x.localeCompare(y))
}

export default function gamaCinta() {
  return {
    postcssPlugin: 'gama-cinta',
    Once(root, { Declaration }) {
      root.walkAtRules('gama-cinta', (regla) => {
        regla.replaceWith(azules().map((hex) => new Declaration({ prop: nombre(hex), value: conLaMarca(hex) }))
          .concat(velos().map(([prop, value]) => new Declaration({ prop, value }))))
      })
      const de = root.source?.input.file
      if (!de || !entraEnLaGama(path.relative(process.cwd(), de.split('?')[0]))) return
      root.walkDecls((d) => {
        if (!/#|rgba\(/i.test(d.value) || PROPIAS_QUE_NO.test(d.prop) || PAPEL.test(d.parent?.selector ?? '')) return
        d.value = cambiar(d.value)
      })
    },
  }
}
gamaCinta.postcss = true
