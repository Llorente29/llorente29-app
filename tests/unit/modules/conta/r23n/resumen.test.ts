// tests/unit/modules/conta/r23n/resumen.test.ts
//
// R23n · «Lo que se factura en <mes>» para QBO: los cuatro apartados (normales por serie, simplificadas, suplidos recibidos y
// pagos de facturas que ya existían) y el cuadre (cobrado = 1 + 2 + 3 + 4 + pendientes = 0,00 € de diferencia), su Excel y su
// PDF (todo el texto, también la nota larga, sale entero). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { relacionDe } from '@/modules/conta/gestoria/r23/relacion'
import { simplificadasDeLaBase } from '@/modules/conta/gestoria/r23n/simplificadas'
import { filasExcelResumen, lineasCuadre, resumenDelMes, tablasResumen, TEXTO_SUPLIDO } from '@/modules/conta/gestoria/r23n/resumen'
import { ALTO_LOGO_PDF, resumenPdf } from '@/modules/conta/gestoria/r23n/resumenPdf'
import { pngDePrueba } from './logoDePrueba'

const NOTA_LARGA = 'Persona Inventada, pagó con tarjeta el 16/11; en Cegid puede ser el 900880 o el 900911 y no se sabe cuál, así que va sin destinatario hasta que QBO lo aclare.'
const rel = relacionDe({
  mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 179181, con_factura_nueva_cent: 25060, con_factura_existente_cent: 45161, pendiente_cent: 5330 + 3630,
  suplido_recibido_cent: 100000, diferencia_cent: 0, cuadra: true, frase: '',
  cobros: [
    { clave: 'G1', fecha: '2026-11-04', via: 'GoCardless', cliente: 900001, nombre: 'Cliente Uno', importe_cent: 7260, nueva_cent: 7260, partes: [{ que: 'nueva', cent: 7260, factura: null, porque: '' }] },
    { clave: 'tpv:S', fecha: '2026-11-16', via: 'Tarjeta', cliente: null, nombre: null, importe_cent: 9680, nueva_cent: 9680,
      partes: [{ que: 'nueva', cent: 9680, factura: null, simplificada: true, serie: 'S', porque: '' }] },
    { clave: 'mov:S2', fecha: '2026-11-10', via: 'Banco', cliente: null, nombre: null, importe_cent: 8120, nueva_cent: 8120,
      partes: [{ que: 'nueva', cent: 8120, factura: null, simplificada: true, serie: 'S', porque: '' }] },
    { clave: 'tpv:SUP', fecha: '2026-11-05', via: 'Tarjeta', cliente: 900266, nombre: 'Cliente Tres', importe_cent: 100000,
      partes: [{ que: 'suplido_recibido', cent: 100000, cuenta: '55500024', titular: 'Sociedad Inventada SL', asiento: { id: 'a1', estado: 'propuesto', numero: null, fecha: '2026-11-06', cent: 100000 }, porque: '' }] },
    { clave: 'mov:P1', fecha: '2026-11-25', via: 'Banco', cliente: 901006, nombre: 'Cliente Cuatro', importe_cent: 35161, partes: [{ que: 'existente', cent: 35161, factura: '2026/1/2515', porque: '' }] },
    { clave: 'mov:P2', fecha: '2026-11-01', via: 'Banco', cliente: 900645, nombre: 'Cliente Cinco', importe_cent: 10000, partes: [{ que: 'existente', cent: 10000, factura: '2026/1/2275', porque: '' }] },
    { clave: 'mov:Q', fecha: '2026-11-20', via: 'Banco', cliente: null, nombre: null, importe_cent: 5330, partes: [{ que: 'pendiente', cent: 5330, factura: null, porque: 'Falta saber.' }] },
    { clave: 'GCS', fecha: '2026-11-04', via: 'GoCardless', cliente: 902001, nombre: 'Cliente Seis', importe_cent: 3630, partes: [{ que: 'pendiente', cent: 3630, factura: null, porque: '' }] },
  ],
  facturas: [{ numero: null, fecha: null, cliente: 900001, nombre: 'Cliente Uno', total_cent: 7260, origen: 'sumied', estado: 'por_emitir', serie: '1' },
    { numero: null, fecha: null, cliente: null, nombre: 'Factura simplificada (sin destinatario)', total_cent: 9680, origen: 'sumied', estado: 'por_emitir', serie: 'S', simplificada: true }],
  pagos_a_cuenta: [
    { factura: '2026/1/2515', cliente: 901006, total_cent: 135161, pagado_mes_cent: 35161, pagado_antes_cent: 100000, queda_cent: 0, antes_conocido: true, antes_nota: 'Ingreso en cajero del 28/08/2026.' },
    { factura: '2026/1/2275', cliente: 900645, total_cent: 12100, pagado_mes_cent: 10000, pagado_antes_cent: 0, queda_cent: 2100, antes_conocido: true, antes_nota: 'Sin pago anterior localizado.' },
  ],
})
const simpl = simplificadasDeLaBase({ mes: '2026-11', serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [
  { clave: 'mov:S2', fecha: '2026-11-10', via: 'Banco', cent: 8120, abonado: true, texto: 'Gestoría mensual', nota: 'Transferencia sin nombre.' },
  { clave: 'tpv:S', fecha: '2026-11-16', via: 'Tarjeta', cent: 9680, abonado: true, texto: 'Otros trámites y gestiones', nota: NOTA_LARGA },
] })
const cs = { facturas: [{ cliente: 902001, nombre: 'Cliente Seis', cobros: ['GCS'], total_cent: 3630 }] }

describe('R23n · lo que se factura en el mes, para QBO', () => {
  const r = resumenDelMes(rel, simpl, cs)
  it('cada cosa en su apartado, con su total, y el cuadre a 0,00 €', () => {
    expect(r.normales.map((s) => [s.serie, s.facturas.length, s.totalCent])).toEqual([['1', 1, 7260], ['3', 1, 3630]])
    expect(r.simplificadas.lista.map((x) => [x.numero, x.cent, x.nota])).toEqual([['2026/S/1', 8120, 'Transferencia sin nombre.'], ['2026/S/2', 9680, NOTA_LARGA]])
    expect(r.suplidos.lista).toEqual([{ titular: 'Sociedad Inventada SL', fecha: '2026-11-05', cent: 100000, cuenta: '55500024 Sociedad Inventada SL',
      asiento: 'Asiento propuesto (por validar) del 06/11/2026: banco a la 55500024, 1.000,00 €' }])
    expect(r.pagos.lista.map((x) => [x.factura, x.pagadoMesCent, x.queda])).toEqual([
      ['2026/1/2275', 10000, 'le quedan 21,00 € (Sin pago anterior localizado.)'], ['2026/1/2515', 35161, 'antes 1.000,00 € · ya está pagada entera (Ingreso en cajero del 28/08/2026.)']])
    expect(lineasCuadre(r)).toEqual([['Cobrado del mes', 179181], ['− 1 · Facturas normales', 7260 + 3630], ['− 2 · Facturas simplificadas', 17800],
      ['− 3 · Suplidos recibidos, sin factura', 100000], ['− 4 · Pagos de facturas que ya existían', 45161], ['− Pendientes (falta saber de quién son)', 5330], ['Diferencia', 0]])
    expect(r.cuadre.cuadra).toBe(true)
  })
  it('una factura de antes sin lo pagado antes comprobado no dice lo que le queda', () => {
    const r2 = resumenDelMes(relacionDe({ ...rel, total_cobros: 0, total_facturas: 0, facturas: [], cobros: [], pagos_a_cuenta: [] }), null, null)
    expect(r2.pagos.lista).toEqual([])
    const otra = relacionDe({ mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 5000, con_factura_existente_cent: 5000, facturas: [],
      cobros: [{ clave: 'mov:Z', fecha: '2026-11-25', via: 'Banco', cliente: 900700, nombre: 'Cliente Siete', importe_cent: 5000, partes: [{ que: 'existente', cent: 5000, factura: '2026/1/2600', porque: '' }] }],
      pagos_a_cuenta: [{ factura: '2026/1/2600', cliente: 900700, total_cent: 20000, pagado_mes_cent: 5000, pagado_antes_cent: 0, queda_cent: null, antes_conocido: false,
        antes_nota: 'Pagos anteriores al 01/11/2026: no están en Sumied.' }] })
    expect(resumenDelMes(otra, null, null).pagos.lista[0].queda).toBe('Pagos anteriores al 01/11/2026: no están en Sumied.')
  })
  it('el Excel lleva cada apartado con su título, su frase, su tabla y su total, y el cuadre', () => {
    const f = filasExcelResumen(r, { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa Inventada' })
    const textos = f.map((x) => String(x[0] ?? ''))
    for (const t of tablasResumen(r)) expect(textos).toContain(t.titulo)
    expect(f.some((x) => x.includes(NOTA_LARGA))).toBe(true)
    expect(f.some((x) => String(x[4] ?? '').startsWith(TEXTO_SUPLIDO))).toBe(true)
    expect(f.at(-2)).toEqual(['Diferencia', 0])
  })
  it('el PDF se lee entero: los títulos, la nota larga en varias líneas y el cuadre', () => {
    const textos: string[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
      return doc
    }
    const bytes = resumenPdf(Espia as unknown as typeof jsPDF, r, { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa Inventada · para QBO' })
    expect(new TextDecoder('latin1').decode(bytes.slice(0, 5))).toBe('%PDF-')
    for (const t of tablasResumen(r)) expect(textos).toContain(t.titulo)
    expect(textos.join(' ').replace(/\s+/g, ' ')).toContain(NOTA_LARGA)
    expect(textos).toContain('Diferencia')
    expect(textos).toContain('Cuadra al céntimo.')
  })
  // A11 · El logo de la empresa arriba a la izquierda, sin deformar, y el título a su derecha; sin logo, como antes.
  const conEspia = () => {
    const imagenes: { x: number; y: number; w: number; h: number; formato: string }[] = []
    const textos: { t: string; x: number }[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const add = doc.addImage.bind(doc), text = doc.text.bind(doc)
      doc.addImage = ((img: string, formato: string, x: number, y: number, w: number, h: number) => { imagenes.push({ x, y, w, h, formato }); return (add as (...a: unknown[]) => typeof doc)(img, formato, x, y, w, h) }) as typeof doc.addImage
      doc.text = ((t: string | string[], x: number, ...resto: unknown[]) => { textos.push({ t: Array.isArray(t) ? t.join(' ') : t, x }); return (text as (...a: unknown[]) => typeof doc)(t, x, ...resto) }) as typeof doc.text
      return doc
    }
    return { Espia: Espia as unknown as typeof jsPDF, imagenes, textos }
  }
  const CAB = { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa Inventada · para QBO' }
  it('A11 · con logo: arriba a la izquierda, con su proporción, discreto, y el título a su derecha', () => {
    const { Espia, imagenes, textos } = conEspia()
    const bytes = resumenPdf(Espia, r, { ...CAB, logo: { base64: pngDePrueba(300, 200), formato: 'PNG' } })
    expect(new TextDecoder('latin1').decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(imagenes).toHaveLength(1)
    const [l] = imagenes
    expect(l.x).toBe(14)
    expect(l.h).toBe(ALTO_LOGO_PDF)
    expect(l.w / l.h).toBeCloseTo(1.5)
    const titulo = textos.find((x) => x.t === CAB.titulo)!
    expect(titulo.x).toBeCloseTo(14 + l.w + 5)
    // Las tablas, a todo el ancho: empiezan en el margen, no al lado del logo.
    expect(textos.find((x) => x.t === tablasResumen(r)[0].titulo)!.x).toBe(14)
  })
  it('A11 · un logo alargado: hasta 4 veces el alto, entero; más, se encoge entero (4 veces de ancho) sin deformarse', () => {
    const a = conEspia()
    resumenPdf(a.Espia, r, { ...CAB, logo: { base64: pngDePrueba(400, 100), formato: 'PNG' } })
    expect([a.imagenes[0].w, a.imagenes[0].h]).toEqual([4 * ALTO_LOGO_PDF, ALTO_LOGO_PDF])
    const { Espia, imagenes } = conEspia()
    resumenPdf(Espia, r, { ...CAB, logo: { base64: pngDePrueba(800, 100), formato: 'PNG' } })
    expect(imagenes[0].w).toBe(4 * ALTO_LOGO_PDF)
    expect(imagenes[0].w / imagenes[0].h).toBeCloseTo(8)
  })
  it('A11 · sin logo (o con uno que no se puede leer), como antes: el título en el margen y ninguna imagen', () => {
    for (const logo of [null, undefined, { base64: btoa('no es una imagen'), formato: 'PNG' as const }]) {
      const { Espia, imagenes, textos } = conEspia()
      resumenPdf(Espia, r, { ...CAB, logo })
      expect(imagenes).toHaveLength(0)
      expect(textos.find((x) => x.t === CAB.titulo)!.x).toBe(14)
    }
  })
})
