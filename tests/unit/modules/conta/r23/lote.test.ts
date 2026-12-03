// tests/unit/modules/conta/r23/lote.test.ts
//
// R23g · Emitir el mes de QBO de una vez, con las series de Cegid y en segundo plano: la frase de la confirmación, la barra de
// avance, el periodo del servicio y el PDF de una factura emitida hecho con lo guardado. Datos inventados (T11). La numeración
// sin huecos, Cegid releído, Contasimple y las tandas los prueba la base (supabase/staging/sql/20261130_r23g_emitir_series_prueba.sql).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { deLaBase } from '@/modules/conta/gestoria/r23/numeracion'
import { avanceDeLaBase, datosDeEmitida, emitidaDeLaBase, fechaDeEmision, fraseConfirmar, lineaDeAvance, porcentaje, tramo } from '@/modules/conta/gestoria/r23/lote'
import { facturaQboPdf, periodoDelServicio, type DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const n = deLaBase({
  encendido: true, desde: '2026-11-30', quien: 'Prueba', cuando: '2026-11-30T08:00:00Z', ejercicio: 2026, cegid_leido_at: null,
  series: [
    { serie: '1', ultimo_cegid: 2749, ultimo_sumied: 2749, siguiente: 2750, siguiente_texto: '2026/1/2750', con_formato: true, cegid_por_delante: false },
    { serie: '3', ultimo_cegid: 134, ultimo_sumied: 134, siguiente: 135, siguiente_texto: '2026/3/135', con_formato: true, cegid_por_delante: false },
  ],
})
const emisor: DatosFacturaQbo['emisor'] = { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000000', direccion: ['Calle Inventada 1', '28000 Madrid'], contacto: null, logo: null }

describe('la confirmación antes de emitir', () => {
  it('dice cuántas, de qué número a qué número en cada serie y por cuánto', () => {
    expect(fraseConfirmar(n, [{ serie: '1', nombre: 'serie 1', facturas: 187, cent: 2109459 }, { serie: '3', nombre: 'Contasimple', facturas: 10, cent: 48400 }]))
      .toBe('Vas a emitir 197 facturas, de la 2026/1/2750 a la 2026/1/2936 y de la 2026/3/135 a la 2026/3/144, por 21.578,59 €. ¿Emitir?')
  })
  it('una sola serie, o una sola factura, en singular', () => {
    expect(fraseConfirmar(n, [{ serie: '1', nombre: 'serie 1', facturas: 1, cent: 7260 }, { serie: '3', nombre: 'Contasimple', facturas: 0, cent: 0 }]))
      .toBe('Vas a emitir 1 factura, la 2026/1/2750, por 72,60 €. ¿Emitir?')
    expect(tramo(n, '3', 1)).toBe('la 2026/3/135')
    expect(tramo(n, '3', 0)).toBeNull()
  })
})

describe('A20a · la fecha de las facturas del mes', () => {
  it('el último día del mes que se factura, aunque se emita después', () => {
    expect(fechaDeEmision('2026-11', '2026-12-03')).toBe('2026-11-30')
    expect(fechaDeEmision('2026-02', '2026-03-10')).toBe('2026-02-28')
    expect(fechaDeEmision('2026-12', '2026-12-31')).toBe('2026-12-31')
  })
  it('hoy, si el mes aún no ha acabado (nunca una fecha que no ha llegado)', () => {
    expect(fechaDeEmision('2026-12', '2026-12-03')).toBe('2026-12-03')
  })
  it('la confirmación dice la fecha', () => {
    expect(fraseConfirmar(n, [{ serie: '1', nombre: 'serie 1', facturas: 1, cent: 7260 }], '2026-11-30'))
      .toBe('Vas a emitir 1 factura, la 2026/1/2750, por 72,60 €, con fecha 30/11/2026. ¿Emitir?')
  })
})

describe('la barra de avance', () => {
  it('comprobando, emitiendo (con cuántas y de qué número a qué número), hecho y parado', () => {
    const c = avanceDeLaBase({ estado: 'comprobando', n: 197, hechas: 0, series: [] })
    expect(lineaDeAvance(c)).toBe('Comprobando las 197 facturas antes de emitir…')
    expect(porcentaje(c)).toBe(2)
    const e = avanceDeLaBase({ estado: 'emitiendo', n: 197, hechas: 100, series: [{ serie: '1', n: 187, hechas: 100, cent: 0, primera: '2026/1/2750', ultima: '2026/1/2849' }, { serie: '3', n: 10, hechas: 0 }] })
    expect(lineaDeAvance(e)).toBe('Emitiendo: 100 de 197 facturas (serie 1: de la 2026/1/2750 a la 2026/1/2849)…')
    expect(porcentaje(e)).toBe(53)
    const h = avanceDeLaBase({ estado: 'hecho', n: 197, hechas: 197, series: [{ serie: '1', n: 187, hechas: 187, primera: '2026/1/2750', ultima: '2026/1/2936' }, { serie: '3', n: 10, hechas: 10, primera: '2026/3/135', ultima: '2026/3/144' }] })
    expect(lineaDeAvance(h)).toBe('Emitidas las 197 facturas: serie 1: de la 2026/1/2750 a la 2026/1/2936 · Contasimple (serie 3): de la 2026/3/135 a la 2026/3/144.')
    expect(porcentaje(h)).toBe(100)
    const f = avanceDeLaBase({ estado: 'fallo', n: 197, hechas: 50, texto: 'Al cliente 1060 le falta el NIF en su ficha: no se emite. Lo emitido hasta aquí se queda: 50 de 197 facturas.' })
    expect(lineaDeAvance(f)).toContain('Lo emitido hasta aquí se queda: 50 de 197')
    expect(avanceDeLaBase(null).estado).toBe('nada')
  })
})

describe('el periodo del servicio (art. 6.1.j del Reglamento de facturación)', () => {
  it('los meses de las líneas, sin repetir; una línea sin mes es del mes del servicio', () => {
    expect(periodoDelServicio([{ mes: 'octubre 2026' }, { mes: 'octubre 2026' }], null)).toBe('octubre 2026')
    expect(periodoDelServicio([{ mes: 'septiembre 2026' }, { mes: 'octubre 2026' }], null)).toBe('septiembre y octubre 2026')
    expect(periodoDelServicio([{ mes: 'diciembre 2025' }, { mes: 'enero 2026' }], null)).toBe('diciembre 2025 y enero 2026')
    expect(periodoDelServicio([{ mes: null }], 'octubre 2026')).toBe('octubre 2026')
    expect(periodoDelServicio([{ mes: null }], null)).toBeNull()
  })
})

describe('el PDF de una factura emitida, con lo guardado', () => {
  const guardada = emitidaDeLaBase({
    invoice_id: 'inv-1', serie: '3', cliente: 2001, numero: '2026/3/135', fecha: '2026-11-30', con_pdf: false,
    customer: { nombre: 'Cliente de Prueba, S.L.', nif: 'B00000001', calle: 'Calle Inventada 2', cp: '28000', ciudad: 'Madrid' },
    base_cent: 13000, iva_cent: 2730, total_cent: 15730, retencion_cent: 0, suplidos: [],
    datos: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 13000, importeCent: 13000 }],
      pago: { forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• 0001' }, pagado: { fecha: '2026-11-04', cent: 15730 }, mes_servicio: 'octubre 2026' },
  })
  it('el cliente y las cifras son los de la factura (la ficha de Sumied), con su número, su fecha y el periodo', () => {
    const d = datosDeEmitida(guardada, emisor)
    expect(d.numero).toBe('2026/3/135')
    expect(d.fecha).toBe('2026-11-30')
    expect(d.periodo).toBe('octubre 2026')
    expect(d.cliente).toEqual({ nombre: 'Cliente de Prueba, S.L.', nif: 'B00000001', codigo: 2001, direccion: ['Calle Inventada 2', '28000 Madrid'] })
    expect([d.baseCent, d.ivaCent, d.totalCent]).toEqual([13000, 2730, 15730])
    const pdf = facturaQboPdf(jsPDF, d)
    expect(pdf.length).toBeGreaterThan(1000)
  })
  it('sin lo guardado, no hay PDF (no se hace con la revisión del navegador)', () => {
    expect(() => datosDeEmitida({ ...guardada, datos: null }, emisor)).toThrow('no tiene guardado lo que pinta su PDF')
  })
  it('si lo guardado no cuadra con la factura, el PDF no sale', () => {
    expect(() => facturaQboPdf(jsPDF, datosDeEmitida({ ...guardada, baseCent: 12999 }, emisor))).toThrow('no cuadra')
  })

  // A14 (02/12): el PDF de una emitida con retención decía «Retención IRPF 0 %» (el porcentaje iba a 0 escrito a mano).
  const conRetencion = emitidaDeLaBase({
    invoice_id: 'inv-2', serie: '1', cliente: 2002, numero: '2026/1/574', fecha: '2026-11-30', con_pdf: false,
    customer: { nombre: 'Cliente de Prueba Dos', nif: '00000000T', calle: 'Calle Inventada 3', cp: '28000', ciudad: 'Madrid' },
    base_cent: 10000, iva_cent: 2100, total_cent: 10600, retencion_cent: 1500, retencion_pct: 15, retencion_tipos: 1, suplidos: [],
    datos: { filas: [{ tipo: 'linea', nombre: 'Gestoría mensual', mes: 'noviembre 2026', explicacion: null, cantidad: 1, precioCent: 10000, importeCent: 10000 }],
      pago: { forma: 'Domiciliación bancaria SEPA', detalle: null }, pagado: null, mes_servicio: 'noviembre 2026' },
  })
  const textosDelPdf = (d: DatosFacturaQbo) => {
    const textos: string[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
      return doc
    }
    facturaQboPdf(Espia as unknown as typeof jsPDF, d)
    return textos
  }
  it('A14 · con retención del 15 %, el PDF dice «Retención IRPF 15 %» (no 0 %)', () => {
    const d = datosDeEmitida(conRetencion, emisor)
    expect(d.retencion).toEqual({ pct: 15, cent: 1500 })
    const textos = textosDelPdf(d)
    expect(textos).toContain('Retención IRPF 15 %')
    expect(textos.some((t) => /Retención IRPF 0 %/.test(t))).toBe(false)
  })
  it('A14 · sin retención, el PDF no lleva la fila', () => {
    expect(datosDeEmitida(guardada, emisor).retencion).toBeNull()
    expect(textosDelPdf(datosDeEmitida(guardada, emisor)).some((t) => /Retención/.test(t))).toBe(false)
  })
  it('A14 · con retención y sin porcentaje, o con dos porcentajes distintos en sus líneas, no hay PDF', () => {
    expect(() => datosDeEmitida({ ...conRetencion, retencionPct: null }, emisor)).toThrow('no se sabe su porcentaje')
    expect(() => datosDeEmitida({ ...conRetencion, retencionPct: 0 }, emisor)).toThrow('no se sabe su porcentaje')
    expect(() => datosDeEmitida({ ...conRetencion, retencionPct: null, retencionTipos: 2 }, emisor)).toThrow('porcentajes distintos')
  })
})
