// LIB2 · Las anotaciones de los libros del autónomo en el formato de la AEAT.
import { describe, expect, it } from 'vitest'
import { armarLibro, type FacturaParaLibro, type GrupoPuesto, type Grupo, type ReglasGrupo } from '@/modules/conta/estimacion/libro'
import { anotacionesAeat, actividadAeat } from '@/modules/conta/estimacion/formatoAeat'
import { filaExpedidas } from '@/modules/conta/lib/libroRegistro'

const act = { id: 'a1', numero: 1, descripcion: 'X', grupoIngresos: '01', grupoGastos: '10', kind: 'professional' }
const grupos: Grupo[] = [{ codigo: '01', descripcion: 'Ingresos', tipoOficial: 'I01', casilla130: '01', noComputa: false }, { codigo: '10', descripcion: 'Gastos', tipoOficial: 'G13', casilla130: '02', noComputa: false }]
const reglas = { actividadPorDefecto: act, porSerie: {}, contexto: {} } as unknown as ReglasGrupo
const f = (o: Partial<FacturaParaLibro>): FacturaParaLibro => ({ id: 'f1', fecha: '2026-02-10', numero: '2026-7', serie: '', tercero: 'Cliente', nif: 'B12345678', base: 10000, iva: 2100, retencion: 1500, total: 10600, concepto: 'c', retencionPct: 15, ...o })
const libro = (facturas: FacturaParaLibro[]) => {
  const puestos = new Map<string, GrupoPuesto>(facturas.map((x) => [x.id, { grupo: '01', actividadId: 'a1', quien: null }]))
  return armarLibro({ tipo: 'ingresos', facturas, otros: [], puestos, actividades: [act], reglas, grupos })
}

describe('LIB2 · anotacionesAeat', () => {
  it('una emitida: una fila, en euros, con retención y actividad profesional', () => {
    const [a, ...resto] = anotacionesAeat(libro([f({})]), [f({})], [{ ...act, iae: '841.1' }])
    expect(resto).toHaveLength(0)
    expect(a).toMatchObject({ book: 'issued', invoiceType: 'F1', taxBase: 100, taxAmount: 21, taxRate: 21, total: 106, withholdingRate: 15, withholdingAmount: 15, activityCode: 'A', activityType: '05', activityIae: '8411' })
    expect(filaExpedidas(a)).toHaveLength(36)
  })
  it('dos tipos de I.V.A.: dos filas, la retención solo en la primera y el total de la factura en las dos', () => {
    const fx = f({ base: 20000, iva: 2100, total: 22100, retencion: 0, ivas: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 0, base: 10000, cuota: 0 }] })
    const xs = anotacionesAeat(libro([fx]), [fx], [act])
    expect(xs.map((x) => [x.taxRate, x.taxBase, x.total])).toEqual([[21, 100, 221], [0, 100, 221]])
  })
  it('un abono sale como R1 y un NIF extranjero con su país', () => {
    const fx = f({ base: -10000, iva: -2100, total: -12100, retencion: 0, nif: 'FR12345678901' })
    const [a] = anotacionesAeat(libro([fx]), [fx], [act])
    expect(a).toMatchObject({ invoiceType: 'R1', counterpartIdType: '02', counterpartCountry: 'FR', taxBase: -100 })
  })
  it('actividadAeat: empresarial es 03 y sin actividad no hay código', () => {
    expect(actividadAeat({ id: 'x', numero: 2, kind: 'business', iae: '653.3' })).toEqual({ code: 'A', tipo: '03', iae: '6533' })
    expect(actividadAeat(null).code).toBeNull()
  })
})
