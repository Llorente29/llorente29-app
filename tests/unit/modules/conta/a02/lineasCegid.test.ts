// tests/unit/modules/conta/a02/lineasCegid.test.ts
//
// A02 · Las líneas de la autónoma como en su Cegid (lineasCegid.ts): su texto de 2026, sin mes; la laboral, el texto de ESE
// cliente para ese trabajador; si no casa, el del cobro y a «Para mirar». QBO no cambia. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { filasComoSuCegid, laboralDelCliente, textosDe2026, type FacturaCegidConLineas } from '@/modules/conta/gestoria/r22/lineasCegid'
import { armarRevision, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { TABLA_AUTONOMA, TABLA_QBO } from '../../../../../supabase/functions/_shared/cegidMandar'

const linea = (codigoConcepto: string, tituloConcepto: string, n = 1) => ({ linea: n, codigoConcepto, tituloConcepto, texto: '', llevaRetencion: codigoConcepto === '00026' })
const cegid: FacturaCegidConLineas[] = [
  { serie: '1', cliente: 18, codigo: 200, fecha: 20260715, lineas: [linea('00026', 'Asesoria Emprendimiento'), linea('0002', 'GESTION LABORAL  ANA PRUEBA EJEMPLO', 2), linea('0002', 'GESTION LABORAL BEATRIZ OTRA', 3)] },
  { serie: '1', cliente: 18, codigo: 300, fecha: 20261016, lineas: [linea('00026', 'Servicio de Facturacion'), linea('0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 2), linea('', 'PAGO 16.10.26', 3)] },
  { serie: '1', cliente: 19, codigo: 301, fecha: 20261016, lineas: [linea('00026', 'Asesoria Emprendimiento'), linea('0023', 'VIGILANCIA DE NOTIFICACIONES', 2)] },
  { serie: '1', cliente: 20, codigo: 302, fecha: 20261016, lineas: [linea('00026', 'Asesoria Emprendimiento')] },
  // De 2025: no cuenta.
  { serie: '1', cliente: 21, codigo: 9, fecha: 20251220, lineas: [linea('00026', 'Texto de 2025')] },
]
const textos = textosDe2026(cegid)
const titulos = new Map<string, string | null>([['00026', 'Asesoria Emprendimiento'], ['0002', 'GESTION LABORAL'], ['0023', 'VIGILANCIA DE NOTIFICACIONES'], ['0017', 'RENTA ANUAL AÑO 2024']])
const como = (cliente: number) => ({ laboral: '0002', cliente, textos, titulos, orden: TABLA_AUTONOMA.comoSuCegid!.orden })
const nombres = (cliente: number, ls: { concepto: string; texto: string; baseCent?: number }[]) =>
  filasComoSuCegid(ls.map((l, i) => ({ clave: `k${i}`, baseCent: 2000, ...l })), como(cliente), 'Cliente de Prueba').map((f) => [f.fila.tipo === 'linea' ? f.fila.nombre : '', f.fila.mes, f.avisos.map((a) => a.tipo)])

describe('A02 · la asesoría y lo demás, con el texto de su Cegid y sin mes', () => {
  it('de sus textos de ese concepto, el que casa con el cobro; si ninguno, el más usado del año (y, si no es su último, a «Para mirar»)', () => {
    expect(nombres(18, [{ concepto: '00026', texto: 'Servicios de facturacion Mensual' }])).toEqual([['Servicio de Facturacion', null, []]])
    expect(nombres(18, [{ concepto: '00026', texto: 'GESTORIA MENSUAL' }])).toEqual([['Asesoria Emprendimiento', null, ['sin_servicio']]])
    expect(nombres(19, [{ concepto: '00026', texto: 'SERVICIOS MENSUALES' }, { concepto: '0023', texto: 'Vigilancia de Notificaciones' }]))
      .toEqual([['Asesoria Emprendimiento', null, []], ['VIGILANCIA DE NOTIFICACIONES', null, []]])
  })
  it('sin línea suya de ese concepto: el texto más usado de 2026; sin ninguno, el título del concepto', () => {
    expect(nombres(20, [{ concepto: '0023', texto: 'Vigilancia de Notificaciones' }])).toEqual([['VIGILANCIA DE NOTIFICACIONES', null, []]])
    expect(nombres(20, [{ concepto: '0017', texto: 'FISCALIZACION IRPF 2025' }])).toEqual([['RENTA ANUAL AÑO 2024', null, []]])
  })
  it('lo de 2025 no cuenta y un concepto sin nada: el texto del cobro y a «Para mirar»', () => {
    expect(nombres(21, [{ concepto: '0099', texto: 'TRAMITE RARO Cliente de Prueba' }])).toEqual([['Trámite raro', null, ['sin_servicio']]])
  })
  it('el orden de sus facturas: la asesoría primero', () => {
    expect(nombres(19, [{ concepto: '0023', texto: 'Vigilancia' }, { concepto: '00026', texto: 'GESTORIA MENSUAL' }]).map((x) => x[0])).toEqual(['Asesoria Emprendimiento', 'VIGILANCIA DE NOTIFICACIONES'])
  })
})

describe('A02 · la gestión laboral, una línea por trabajador con su texto', () => {
  it('casa por las palabras del nombre, aunque GoCardless lo escriba distinto', () => {
    expect(nombres(18, [{ concepto: '0002', texto: 'GESTION LABORAL (ANA P. EJEMPLO)' }, { concepto: '0002', texto: 'GESTION LABORAL OTRA BEATRIZ' }]))
      .toEqual([['GESTION LABORAL ANA PRUEBA EJEMPLO', null, []], ['GESTION LABORAL BEATRIZ OTRA', null, []]])
  })
  it('un trabajador que no está en sus facturas: el texto del cobro en mayúsculas y a «Para mirar»', () => {
    expect(nombres(18, [{ concepto: '0002', texto: 'GESTION LABORAL Carla Nueva Inventada' }])).toEqual([['GESTION LABORAL CARLA NUEVA INVENTADA', null, ['sin_servicio']]])
  })
  it('una sola palabra en común no basta; un empate entre dos textos, tampoco', () => {
    expect(laboralDelCliente('ANA OTRA', ['GESTION LABORAL ANA PRUEBA EJEMPLO', 'GESTION LABORAL BEATRIZ OTRA'])).toBeNull()
    expect(laboralDelCliente('PRUEBA EJEMPLO', ['GESTION LABORAL ANA PRUEBA EJEMPLO'])).toBe('GESTION LABORAL ANA PRUEBA EJEMPLO')
  })
  it('dos líneas con el mismo texto: las dos y a «Para mirar»', () => {
    expect(nombres(19, [{ concepto: '0023', texto: 'Vigilancia' }, { concepto: '0023', texto: 'Vigilancia 2' }]).map((x) => x[2])).toEqual([[], ['iguales']])
  })
})

let n = 0
const l = (cliente: number, concepto: string, texto: string, base: number, total: number): LineaMandada => ({ gcCobroId: `A2${++n}`, cliente, serie: '1', estado: 'mandada', concepto, texto, base, total, origen: null })
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-11', serie: '1', mandado, clientes: [{ codigo: 18, nombre: 'Cliente de Prueba, S.L.', nif: 'B00000000' }],
  conceptos: [{ codigo: '00026', descripcion: 'Asesoria Emprendimiento', porIva: 21, conRetencion: true }, { codigo: '0002', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  anteriores: cegid, ...o })

describe('A02 · en la revisión', () => {
  const ls = [l(18, '00026', 'GESTION FISCAL CONTABLE', 100, 106), l(18, '0002', 'GESTION LABORAL (ANA P. EJEMPLO)', 20, 21.2), l(18, '0002', 'GESTION LABORAL OTRA BEATRIZ', 10, 12.1)]
  it('la autónoma: sus textos, sin mes y sin agrupar; la retención y el total, los de A01', () => {
    const r = armarRevision(entrada(ls.map((x, i) => (i === 0 ? { ...x, texto: 'SERVICIOS DE FACTURACION' } : x)), { retiene: true, comoSuCegid: TABLA_AUTONOMA.comoSuCegid }))
    const f = r.facturas[0]
    expect(f.filas.map((x) => x.fila)).toEqual([
      { tipo: 'linea', nombre: 'Servicio de Facturacion', mes: null, explicacion: null, cantidad: 1, precioCent: 10000, importeCent: 10000 },
      { tipo: 'linea', nombre: 'GESTION LABORAL ANA PRUEBA EJEMPLO', mes: null, explicacion: null, cantidad: 1, precioCent: 2000, importeCent: 2000 },
      { tipo: 'linea', nombre: 'GESTION LABORAL BEATRIZ OTRA', mes: null, explicacion: null, cantidad: 1, precioCent: 1000, importeCent: 1000 },
    ])
    expect(f).toMatchObject({ baseCent: 13000, ivaCent: 2730, retencion: { pct: 15, cent: 1800 }, totalCent: 13930 })
    expect(f.lineas.map((x) => x.laboral)).toEqual([false, true, true])
  })
  it('QBO (sin comoSuCegid): como siempre, su tabla no lo lleva', () => {
    expect(TABLA_QBO.comoSuCegid).toBeUndefined()
    const q = [l(18, '00001', 'GESTORIA MENSUAL', 100, 121)]
    const a = armarRevision(entrada(q, { anteriores: [] })), b = armarRevision(entrada(q, { comoSuCegid: null }))
    expect(a.facturas[0].filas).toEqual(b.facturas[0].filas)
    expect(a.facturas[0].filas[0].fila).toMatchObject({ nombre: 'Gestoría mensual', mes: 'octubre 2026' })
  })
})
