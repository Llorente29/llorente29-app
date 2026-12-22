// tests/unit/modules/conta/cinta360/gamaCinta.test.ts
//
// Sumied (Julio, 21/12: «el color varía en todas con el selector») · build/gamaCinta.mjs: los azules escritos en las
// pantallas de contabilidad salen del color de la cinta; sin ella, los de siempre; y lo que significa algo no se toca.

import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
// @ts-expect-error · complemento de PostCSS en JavaScript, sin tipos
import gamaCinta, { azules, cambiar, conLaMarca, entraEnLaGama, esAzul, oklch } from '../../../../../build/gamaCinta.mjs'
import { moduloDeLaRuta } from '@/modules/conta/cinta360/mapaCinta'
import { GAMAS } from '@/modules/conta/cinta360/colores'

type Rgb = [number, number, number]
const hexRgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb
const rgbHex = (c: Rgb) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`
function deOklch(L: number, C: number, H: number): Rgb {
  const a = C * Math.cos((H * Math.PI) / 180); const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lineal = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return lineal.map((v) => (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * v ** (1 / 2.4) - 0.055)) as Rgb
}
const luz = (c: Rgb) => { const [r, g, b] = c.map((v) => { const x = Math.min(1, Math.max(0, v)); return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrasteConBlanco = (c: Rgb) => 1.05 / (luz(c) + 0.05)
/** Lo que pinta el navegador con ese azul y esa marca. */
function pinta(azul: string, marca: string): Rgb {
  const v = conLaMarca(azul) as string
  const d = oklch(marca)
  if (v === 'var(--c360-marca)') return hexRgb(marca)
  if (v === 'var(--c360-primario)') { const p = oklch(rgbHex(hexRgb(marca).map((x) => x * 0.8 + 0.2) as Rgb)); return deOklch(Math.min(p.L, 0.52), p.C, p.H) }
  const m = /\) ([\d.]+) calc\(min\(c, ([\d.]+)\) \* ([\d.]+)\) h\)$/.exec(v)!
  return deOklch(Number(m[1]), Math.min(d.C, Number(m[2])) * Number(m[3]), d.H)
}

describe('La gama de la cinta · qué se cambia', () => {
  it('los azules y los grises azulados, sí', () => {
    for (const h of ['#1E63C9', '#2450C8', '#0b4f7c', '#172443', '#5f6b7a', '#dce3eb', '#14232B']) expect(esAzul(h), h).toBe(true)
  })
  it('lo que significa algo y los grises limpios, no', () => {
    for (const h of ['#1B6B3A', '#8A4B00', '#B42318', '#0B6B67', '#EAF9F8', '#5B2CA0', '#FFFFFF', '#777777']) expect(esAzul(h), h).toBe(false)
  })
  it('sin la cinta queda el color de siempre, y no se envuelve dos veces', () => {
    const una = cambiar('1px solid #DCE3EB')
    expect(una).toBe('1px solid var(--g-dce3eb, #DCE3EB)')
    expect(cambiar(una)).toBe(una)
    // Los velos de las ventanas y las sombras, que llevan transparencia; el negro y el blanco, tal cual.
    const velo = cambiar('rgba(11, 31, 59, 0.32)')
    expect(velo).toBe('var(--g-0b1f3b-320, rgba(11, 31, 59, 0.32))')
    expect(cambiar(velo)).toBe(velo)
    expect(cambiar('0 1px 2px rgba(0,0,0,.2)')).toBe('0 1px 2px rgba(0,0,0,.2)')
  })
  it('solo en contabilidad, y ni en el portal ni en la propia cinta', () => {
    expect(entraEnLaGama('src/modules/conta/estilo/bancos.css')).toBe(true)
    for (const f of ['src/index.css', 'src/modules/pos/theme/tpvTokens.css', 'src/modules/conta/portal/portal.css', 'src/modules/conta/cinta360/cinta360.css']) expect(entraEnLaGama(f), f).toBe(false)
  })
  it('en una hoja: el color de cada empresa y las iniciales se quedan', () => {
    const css = postcss([gamaCinta()]).process('.x { --s-accion: #1E63C9; --s-empresa-2: #1E63C9; --cx-inicial-1: #C5D3FF; color: #172443 }', { from: `${process.cwd()}/src/modules/conta/estilo/x.css` }).css
    expect(css).toContain('--s-accion: var(--g-1e63c9, #1E63C9)')
    expect(css).toContain('--s-empresa-2: #1E63C9')
    expect(css).toContain('--cx-inicial-1: #C5D3FF')
    expect(css).toContain('color: var(--g-172443, #172443)')
  })
  it('la hoja que imita el PDF de la factura se queda como el PDF', () => {
    const css = postcss([gamaCinta()]).process(readFileSync('src/modules/conta/estilo/revisarFacturas.css', 'utf8'), { from: `${process.cwd()}/src/modules/conta/estilo/revisarFacturas.css` }).css
    expect(css).toMatch(/\.fq-hoja \{[^}]*color: #14232B/)
    expect(css).toMatch(/\.fq-factura \{[^}]*color: #0E6F6B/)
  })
})

describe('La gama de la cinta · que no falte ninguno', () => {
  it('@gama-cinta define todos los que salen en las hojas y en los .tsx', () => {
    const css = postcss([gamaCinta()]).process(readFileSync('src/modules/conta/cinta360/gama.css', 'utf8'), { from: `${process.cwd()}/src/modules/conta/cinta360/gama.css` }).css
    expect(css).not.toContain('@gama-cinta;')
    const lista = azules() as string[]
    expect(lista.length).toBeGreaterThan(300)
    for (const h of lista) expect(css).toContain(`--g-${h.slice(1)}:`)
  })
  it('ningún .tsx de contabilidad pinta un azul a mano sin envolver', () => {
    // Se quedan: el color que elige cada despacho para sus documentos y la vista previa de un correo (así le llega al cliente).
    const SIN = /\/(portal|crm|cinta360|barra|muestra)\/|empresa\/ApartadoEnvioFacturas\.tsx$/
    const sueltos = execSync("git ls-files 'src/modules/conta/*.tsx'").toString().trim().split('\n').filter((f) => !SIN.test(f)).flatMap((f) =>
      readFileSync(f, 'utf8').split('\n').flatMap((l, i) => (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l) || cambiar(l) === l ? [] : [`${f}:${i + 1}`])))
    expect(sueltos).toEqual([])
  })
})

describe('La gama de la cinta · se lee con todos los colores del selector', () => {
  it('la acción y los textos, a 4,5:1 sobre blanco como poco', () => {
    for (const g of [...GAMAS, { id: 'claro', nombre: 'Un color claro', marca: '#F2C230' }]) {
      for (const azul of ['#1E63C9', '#2450C8', '#0B4F7C', '#172443', '#4A5B73', '#5F6B7A']) {
        expect(contrasteConBlanco(pinta(azul, g.marca)), `${g.id} ${azul}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('El CRM, dentro de la cinta', () => {
  const completa = (r: string) => (r === '' ? '/conta' : `/conta/${r}`)
  it('todas sus rutas van en EnLaCinta', () => {
    const module = readFileSync('src/modules/conta/module.tsx', 'utf8')
    expect(module).toContain('const enCrm = (pagina: ReactNode) => <EmpresasProveedor><EnLaCinta>{pagina}</EnLaCinta></EmpresasProveedor>')
    for (const l of module.split('\n').filter((x) => /path: 'crm/.test(x) && !/Navigate|Ir[A-Z]/.test(x))) expect(l).toContain('enCrm(')
  })
  it('la pestaña de la cinta sigue a las pantallas de más adentro', () => {
    expect(moduloDeLaRuta('/conta/crm/clientes/abc', completa)).toBe('crm')
    expect(moduloDeLaRuta('/conta/crm/copia-bitrix', completa)).toBe('crm')
    // Con botón en varios módulos: se queda en el abierto; sin él, el de su zona.
    expect(moduloDeLaRuta('/conta/impuestos', completa)).toBe('fiscal')
    expect(moduloDeLaRuta('/conta/impuestos', completa, 'inicio')).toBe('inicio')
    expect(moduloDeLaRuta('/conta/inicio/documentos', completa, 'contabilidad')).toBe('contabilidad')
    expect(moduloDeLaRuta('/conta/crm/hoy', completa, 'contabilidad')).toBe('crm')
    expect(moduloDeLaRuta('/conta/despacho/cliente/abc', completa)).toBe('clientes')
    expect(moduloDeLaRuta('/conta/libros/mayor/sumas-saldos', completa)).toBe('contabilidad')
    expect(moduloDeLaRuta('/conta/bancos/movimientos', completa)).toBe('finanzas')
    expect(moduloDeLaRuta('/conta/estimacion/libro-gastos', completa)).toBe('contabilidad')
    expect(moduloDeLaRuta('/conta/estimacion/modelo-130', completa)).toBe('fiscal')
    expect(moduloDeLaRuta('/conta/ventas/cobros', completa)).toBe('finanzas')
    expect(moduloDeLaRuta('/conta/ventas/clientes-y-cuotas/otra', completa)).toBe('despacho')
    expect(moduloDeLaRuta('/conta/no-existe', completa)).toBe('inicio')
    expect(moduloDeLaRuta('/conta', completa)).toBe('inicio')
  })
})

describe('En la cinta, las pantallas del núcleo van con la piel nueva', () => {
  const lee = (f: string) => readFileSync(`src/modules/conta/${f}`, 'utf8')
  it('NucleoEnBarra la enciende solo en la cinta, y la quita al salir', () => {
    const t = lee('barra/NucleoEnBarra.tsx')
    expect(t).toContain("const conPiel = useVaEnLaCinta() === 'cinta' && !APAGADO_PARA_TODOS")
    expect(t).toContain('return () => html.removeAttribute(ATRIBUTO_PIEL)')
    expect(t).toContain('<ConLaPielSiempre.Provider value={conPiel}>')
  })
  it('las listas de emitidas y recibidas, siempre la nueva', () => {
    expect(lee('piel/EnPielNueva.tsx')).toContain('enCinta || enPiel ? nueva : hoy')
    expect(lee('documentos/DocumentosPage.tsx')).toContain('(aspectoNuevo && enPestana && !movil) || enCinta')
  })
})
