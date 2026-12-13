// tests/unit/modules/conta/pdf1/letras.test.ts
//
// PDF1 · El signo menos en los PDF de Facturación (13/12). La retención salía `" 1 2 6 , 0 0` (Helvetica, factura de venta)
// o sin signo y corrida (Inter incrustada, modelo «Sumied»): se escribía «−» (U+2212) y ninguna de las letras lo tiene.
// El arreglo es _shared/pdfLetras.ts (letrasSeguras), en todos los PDF que escriben texto. Aquí se mira:
//   · que cada carácter que llega a jsPDF está en la letra puesta en ese momento: la incrustada, contra su propio cmap
//     (el que jsPDF lee del TTF); la Helvetica, contra WinAnsi (medido con pdfjs carácter a carácter el 13/12). Con datos
//     que traen de todo (comillas tipográficas, «…», espacios raros, una letra con una tilde que Inter no tiene);
//   · que el texto del PDF, leído con pdfjs como lo lee cualquiera, dice «-126,00 €» en la retención (y «-126,00» en la
//     de venta, que no lleva «€» en esa columna) en los tres modelos de factura y en el PDF de todas las de QBO;
//   · que ningún PDF de _shared ni de src/modules/conta que escribe texto se queda sin letrasSeguras.
// Datos inventados (T11).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { jsPDF } from 'jspdf'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { aLasLetras, letrasSeguras, WIN_ANSI } from '../../../../../supabase/functions/_shared/pdfLetras'
import { facturaSumiedPdf, type DatosFacturaSumied } from '../../../../../supabase/functions/_shared/facturaSumiedPdf'
import { facturaVentaPdf, type DatosFacturaPdf } from '../../../../../supabase/functions/_shared/facturaVentaPdf'
import { facturaQboPdf, type DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { pdfDeTodas } from '../../../../../src/modules/conta/gestoria/r22/pdf'

// Lo que traen los datos de verdad: comillas de Word, «…», un espacio fino, un guion largo y una «ō» que Inter no tiene.
const RARO = 'Bar “El Rincón” de Prueba’s… ōno – ver.'

type Escrito = { texto: string; letra: string; dentro: (cp: number) => boolean }
/** Un jsPDF que apunta todo lo que le llega a `text` (después de letrasSeguras) con la letra puesta en ese momento. */
function conEspia() {
  const escrito: Escrito[] = []
  const Espia = function (this: unknown, o: ConstructorParameters<typeof jsPDF>[0]) {
    const doc = new jsPDF(o)
    const text = doc.text.bind(doc)
    doc.text = ((t: string | string[], ...resto: unknown[]) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const f = doc.getFont() as any
      const mapa: Record<string, number> | undefined = f.encoding === 'Identity-H' ? f.metadata?.cmap?.unicode?.codeMap : undefined
      const dentro = mapa ? (cp: number) => cp !== 0xffff && (mapa[cp] ?? 0) > 0 : (cp: number) => WIN_ANSI.has(cp)
      for (const x of Array.isArray(t) ? t : [t]) escrito.push({ texto: x, letra: `${f.fontName}/${f.fontStyle}`, dentro })
      return (text as (...a: unknown[]) => jsPDF)(t, ...resto)
    }) as typeof doc.text
    return doc
  } as unknown as typeof jsPDF
  return { Espia, escrito }
}
/** Lo que no está en su letra: «letra · carácter (U+XXXX) en "texto"». Vacío = todo dentro. */
const fuera = (escrito: Escrito[]) => escrito.flatMap((e) => [...e.texto].filter((c) => c !== '\n' && !e.dentro(c.codePointAt(0)!))
  .map((c) => `${e.letra} · «${c}» (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}) en "${e.texto}"`))
/** El texto de todas las hojas, como lo lee cualquiera (pdfjs). */
async function textoDelPdf(b: Uint8Array): Promise<string> {
  const d = await getDocument({ data: b.slice(), verbosity: 0 }).promise
  const partes: string[] = []
  for (let p = 1; p <= d.numPages; p++) partes.push(...(await (await d.getPage(p)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')))
  return partes.join('|')
}

const sumied = (): DatosFacturaSumied => ({
  emisor: { nombre: 'Autónoma de Prueba', nif: '00000000T', lineas: ['Calle Ejemplo 1 · 28000 Madrid', 'hola@prueba.example'], logo: null },
  numero: '2026/1/574', fecha: '2026-11-30', pagadaEl: '2026-11-30', periodo: 'Servicios de noviembre de 2026',
  cliente: { nombre: RARO, nif: 'B00000034', codigo: 7, direccion: 'Polígono de Prueba, nave 7 · 28320 Pinto' },
  pago: { forma: 'Domiciliación SEPA', cuenta: 'Cuenta ES•• •••• •••• •••• •••• ••21', texto: 'Cargada el 30 de noviembre · pagada' },
  lineas: [{ concepto: 'Asesoría fiscal', explicacion: `Impuestos trimestrales ${RARO}`, cantidad: 1, precioCent: 84000, importeCent: 84000,
    trabajadores: [{ nombre: 'Persona Prueba Uno', desde: 'Desde el 3 de marzo de 2019' }], trabajadoresEn: 'linea' }],
  porTipo: [{ tipo: 21, baseCent: 84000, ivaCent: 17640 }], baseCent: 84000, ivaCent: 17640, retencion: { pct: 15, cent: 12600 }, totalCent: 89040,
  verifactu: null, demo: true,
})
const venta = (): DatosFacturaPdf => ({
  empresa: { nombre: 'Autónoma de Prueba', nif: '00000000T', direccion: 'Calle Ejemplo 1, 28000 Madrid' },
  numero: '2026/1/574', fecha: '2026-11-30', vence: '2026-12-30', formaCobro: 'Transferencia',
  cliente: { nombre: RARO, nif: 'B00000034', direccion: `Calle Prueba 12 ${RARO}` },
  lineas: [{ concepto: `Asesoría fiscal ${RARO}`, cantidad: 1, precio: 840, descuento: 0, tipo: 21, importe: 840 }],
  porTipo: [{ tipo: 21, base: 840, iva: 176.4, recargo: 0 }], base: 840, iva: 176.4, recargo: 0, retencion: { pct: 15, importe: 126 }, total: 890.4,
  notas: `Gracias ${RARO}`, rectifica: null,
})
const qbo = (): DatosFacturaQbo => ({
  emisor: { nombre: 'Autónoma de Prueba', nif: '00000000T', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: 'hola@prueba.example', logo: null },
  numero: '2026/1/574', fecha: '2026-11-30', periodo: 'noviembre 2026',
  cliente: { nombre: RARO, nif: 'B00000034', direccion: ['Calle Prueba 12'], codigo: 7 },
  filas: [{ tipo: 'linea', nombre: 'Asesoría fiscal', mes: 'noviembre 2026', explicacion: RARO, cantidad: 1, precioCent: 84000, importeCent: 84000 }],
  pago: { forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• ••34' },
  porTipo: [{ tipo: 21, baseCent: 84000, ivaCent: 17640 }], baseCent: 84000, ivaCent: 17640, retencion: { pct: 15, cent: 12600 }, totalCent: 89040,
  pagado: { fecha: '2026-11-30', cent: 89040 }, pie: { registro: null, datos: null },
})

describe('PDF1 · aLasLetras: solo lo que tiene la letra', () => {
  const inter = (cp: number) => WIN_ANSI.has(cp) && cp !== 0x2212
  it('el menos tipográfico es «-»; lo que la letra tiene se queda tal cual', () => {
    expect(aLasLetras('−126,00 €', inter)).toBe('-126,00 €')
    expect(aLasLetras('Retención IRPF 15 % · —', inter)).toBe('Retención IRPF 15 % · —')
  })
  it('sin el carácter, su equivalente: comillas rectas, «...», espacio, «EUR»; o la letra sin su tilde; o «?»', () => {
    const corta = (cp: number) => cp < 0x7f || (cp >= 0xc0 && cp <= 0xff)
    expect(aLasLetras('“Hola” ‘sí’ … 5 €', corta)).toBe('"Hola" \'sí\' ... 5 EUR')
    expect(aLasLetras('a b​c', corta)).toBe('a bc')
    expect(aLasLetras('ōno ﬁn ☃', corta)).toBe('ono fin ?')
    expect(aLasLetras('dos\nlíneas', corta)).toBe('dos\nlíneas')
  })
  it('es idempotente: pasar dos veces deja lo mismo', () => {
    const una = aLasLetras(RARO, inter)
    expect(aLasLetras(una, inter)).toBe(una)
  })
})

describe('PDF1 · cada carácter que llega a jsPDF está en su letra, y la retención se lee «-126,00 €»', () => {
  it('modelo «Sumied» (Inter y Space Grotesk incrustadas)', async () => {
    const { Espia, escrito } = conEspia()
    const b = facturaSumiedPdf(Espia, sumied())
    expect(fuera(escrito)).toEqual([])
    const t = await textoDelPdf(b)
    expect(t).toMatch(/Retención IRPF 15 %\|[\s|]*-126,00 €/)
    expect(t).not.toContain('"')
  })

  it('factura de venta (Helvetica): «-126,00» y sin la basura `" 1 2 6 , 0 0`', async () => {
    const { Espia, escrito } = conEspia()
    const b = facturaVentaPdf(Espia as never, venta())
    expect(fuera(escrito)).toEqual([])
    const t = await textoDelPdf(b)
    expect(t).toMatch(/Retención IRPF 15 %\|[\s|]*-126,00(\||$)/)
    expect(t).not.toMatch(/" ?1 2 6/)
  })

  it('modelo de QBO (Inter): la retención y el cobro, con su signo escrito (antes se dibujaba una raya)', async () => {
    const { Espia, escrito } = conEspia()
    const b = facturaQboPdf(Espia, qbo())
    expect(fuera(escrito)).toEqual([])
    const t = await textoDelPdf(b)
    expect(t).toMatch(/Retención IRPF 15 %\|[\s|]*-126,00 €/)
    expect(t).toMatch(/Pagado el 30\/11\/2026\|[\s|]*-890,40 €/)
  })

  it('el PDF de todas las de QBO (un mismo documento para varias facturas)', async () => {
    const { Espia, escrito } = conEspia()
    const b = pdfDeTodas([qbo(), { ...qbo(), numero: '2026/1/575' }], Espia)
    expect(fuera(escrito)).toEqual([])
    expect((await textoDelPdf(b)).match(/-126,00 €/g)?.length).toBe(2)
  })
})

describe('PDF1 · ningún PDF que escribe texto se queda sin letrasSeguras', () => {
  const raiz = join(__dirname, '../../../../..')
  const ficheros = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? ficheros(p) : /\.tsx?$/.test(n) ? [p] : []
  })
  it('en _shared y en src/modules/conta, todo el que crea un jsPDF y escribe con .text( lo crea con letrasSeguras', () => {
    const sin = [...ficheros(join(raiz, 'supabase/functions/_shared')), ...ficheros(join(raiz, 'src/modules/conta'))]
      .filter((p) => !p.endsWith('pdfLetras.ts'))
      .filter((p) => { const s = readFileSync(p, 'utf8'); return /const doc\b[^=]*=\s*new \w+\(/.test(s) && /\.text\(/.test(s) && !/letrasSeguras\(new /.test(s) })
      .map((p) => p.slice(raiz.length + 1))
    expect(sin).toEqual([])
  })
  it('letrasSeguras sobre el mismo documento dos veces no envuelve dos veces', () => {
    const doc = letrasSeguras(new jsPDF())
    const text = doc.text
    expect(letrasSeguras(doc).text).toBe(text)
  })
})
