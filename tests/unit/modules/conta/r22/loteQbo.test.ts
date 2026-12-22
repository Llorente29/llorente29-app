// tests/unit/modules/conta/r22/loteQbo.test.ts
//
// QF2a · El armado del lote de QBO en _shared/factura/loteQbo.ts: lo que antes hacía `armarLaRevision` dentro de la página, ahora
// compartido con el servidor. Datos inventados (T11).
//   · armarElLote da el mismo resultado que armarRevision + loteAEmitir llamados a mano con las mismas lecturas (lo que hacía la página).
//   · Desde diciembre de 2026 (sinCegid) solo entra lo nuevo (sin las líneas ya facturadas) y sin saber cuáles son, no se arma.
//   · loteDelMes: cada cobro del mes en una factura; suma de lo emitido = suma de lo cobrado al céntimo.
//   · Las lecturas con el cliente inyectado piden las mismas tablas y guardan el mismo error de la base.

import { describe, expect, it } from 'vitest'
import { armarElLote, leerElLote, loteDelMes, type LeidoDelLote } from '../../../../../supabase/functions/_shared/factura/loteQbo'
import { armarRevision } from '../../../../../supabase/functions/_shared/factura/loteQbo/borradores'
import { loteAEmitir } from '../../../../../supabase/functions/_shared/factura/loteQbo/emitir'
import { leerCobrosFacturados, leerIncluye, type Db } from '../../../../../supabase/functions/_shared/factura/loteQbo/leer'

const QBO = '58e574ec-0000-0000-0000-000000000000'
const MES = '2026-12'

const linea = (gc: string, cliente: number, base: number, total: number) => ({ gcCobroId: gc, cliente, incidencia: null, estado: 'mandada', total, serie: '1', serieFactura: null, origen: null, concepto: '0039', texto: 'GESTION MENSUAL', base })
const d = {
  empresa: {}, cobros: [{ gcId: 'PM1', estado: 'paid_out', fecha: '2026-12-02', importe: 121, suscripcionId: null, mandatoId: 'MD1', motivo: null, descripcion: null },
    { gcId: 'PM2', estado: 'paid_out', fecha: '2026-12-03', importe: 60.5, suscripcionId: null, mandatoId: 'MD2', motivo: null, descripcion: null },
    { gcId: 'PM3', estado: 'paid_out', fecha: '2026-12-04', importe: 24.2, suscripcionId: null, mandatoId: 'MD2', motivo: null, descripcion: null }],
  elegidos: new Map(), suscripciones: [], mandatos: [{ gcId: 'MD1', gcClienteId: 'C1', final: '1234', pais: 'ES' }, { gcId: 'MD2', gcClienteId: 'C2', final: '5678', pais: 'ES' }], enlaces: [],
  fichas: [{ partyId: 'P1', nombre: 'Cliente Uno, S.L.', nif: 'B00000000', direccion: 'Calle Ejemplo 1 · 28000 Madrid' }], cuentas: new Map(), cobroCliente: [], codigoCliente: new Map([['P1', 101]]),
  correos: new Map(), nombresGc: new Map(), notas: new Map(),
} as unknown as LeidoDelLote['d']
const leido = (o: Partial<LeidoDelLote> = {}): LeidoDelLote => ({
  d, banco: [], mandado: [linea('PM1', 101, 100, 121), linea('PM2', 102, 50, 60.5), linea('PM3', 102, 20, 24.2)],
  cegid: { clientes: [{ codigo: 101, nombre: 'Cliente Uno, S.L.', nif: 'B00000000', conceptos: null }, { codigo: 102, nombre: 'Cliente Dos, S.L.', nif: 'B00000002', conceptos: null }],
    conceptos: [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false, ivaIncluido: null }], facturas: [], leidoAt: null, revisados: [] },
  suplidos: [], correcciones: [], facturados: new Set(), retienen: null, incluye: new Map(), anterioresAntes: [], ...o })

describe('QF2a · armarElLote', () => {
  it('es lo que hacía la página: armarRevision + loteAEmitir con las mismas lecturas, al céntimo', () => {
    const x = armarElLote(leido(), { empresa: QBO, mes: MES })!
    // Lo que hacía la página, a mano: armarRevision con las mismas lecturas (sin fechas ni cuentas, que son del cobro).
    const l = leido()
    const aMano = armarRevision({ mes: MES, serie: '1', mandado: l.mandado!.map((m) => ({ ...m, concepto: m.concepto ?? null, texto: m.texto ?? null, base: m.base ?? null, origen: null })),
      clientes: l.cegid!.clientes, conceptos: l.cegid!.conceptos, anteriores: [], incluye: new Map(), suplidos: [], correcciones: [] })
    expect(x.revision.noCuadran).toEqual([])
    expect(x.revision.facturas.map((f) => [f.clave, f.totalCent])).toEqual([['1|101', 12100], ['1|102', 8470]])
    expect(aMano.facturas.map((f) => [f.clave, f.baseCent, f.ivaCent, f.totalCent])).toEqual(x.revision.facturas.map((f) => [f.clave, f.baseCent, f.ivaCent, f.totalCent]))
    const lote = loteAEmitir(x.revision.facturas)
    expect(lote.fuera).toEqual([])
    expect(lote.totalCent).toBe(12100 + 8470)
    expect(lote.facturas.flatMap((f) => f.cobros).sort()).toEqual(['PM1', 'PM2', 'PM3'])
  })
  it('A32 · desde diciembre de 2026 solo lo nuevo: lo ya facturado no entra; sin saber qué está facturado, no se arma', () => {
    expect(armarElLote(leido({ facturados: new Set(['PM1']) }), { empresa: QBO, mes: MES })!.revision.facturas.map((f) => f.clave)).toEqual(['1|102'])
    expect(armarElLote(leido({ facturados: null }), { empresa: QBO, mes: MES })).toBeNull()
    // Hasta noviembre no hace falta saberlo.
    expect(armarElLote(leido({ facturados: null }), { empresa: QBO, mes: '2026-11' })).not.toBeNull()
  })
  it('sin alguna lectura, no se arma', () => {
    expect(armarElLote(leido({ d: null }), { empresa: QBO, mes: MES })).toBeNull()
    expect(armarElLote(leido({ mandado: null }), { empresa: QBO, mes: MES })).toBeNull()
    expect(armarElLote(leido({ cegid: null }), { empresa: QBO, mes: MES })).toBeNull()
  })
  it('loteDelMes: lo que se pide a la base suma lo cobrado y cada factura lleva lo que pinta su PDF', () => {
    const x = loteDelMes(leido(), { empresa: QBO, mes: MES })!
    expect(x.paraPedir.reduce((t, f) => t + f.total_cent, 0)).toBe(20570)
    expect(x.paraPedir.every((f) => f.pdf.filas.length > 0 && f.pdf.pago.forma.length > 0)).toBe(true)
    expect(x.paraPedir[0].pdf.pago).toEqual({ forma: 'Domiciliación bancaria SEPA', detalle: expect.stringContaining('1234') })
  })
})

// Un cliente de la base de mentira: guarda qué tablas se le piden y devuelve lo que se le dé.
function dbDe(filas: Record<string, Record<string, unknown>[]>, errores: Record<string, { message: string }> = {}): { db: Db; pedidas: string[] } {
  const pedidas: string[] = []
  const q = (t: string) => {
    pedidas.push(t)
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'in', 'is', 'order', 'limit', 'gte', 'lte']) b[m] = () => b
    b.range = (a: number, z: number) => Promise.resolve({ data: (filas[t] ?? []).slice(a, z + 1), error: errores[t] ?? null })
    b.maybeSingle = () => Promise.resolve({ data: (filas[t] ?? [])[0] ?? null, error: errores[t] ?? null })
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: filas[t] ?? [], error: errores[t] ?? null, count: (filas[t] ?? []).length }).then(ok)
    return b
  }
  return { db: { from: q, rpc: () => Promise.resolve({ data: [], error: null }) }, pedidas }
}

describe('QF2a · las lecturas con el cliente inyectado', () => {
  it('leerIncluye lee conta_servicio y se queda con los que tienen texto', async () => {
    const { db, pedidas } = dbDe({ conta_servicio: [{ clave: 'a', incluye: ' Todo ' }, { clave: 'b', incluye: '  ' }] })
    expect([...(await leerIncluye(db, QBO))]).toEqual([['a', 'Todo']])
    expect(pedidas).toEqual(['conta_servicio'])
  })
  it('leerCobrosFacturados: un error de la base lanza con su texto (nunca una lista a medias)', async () => {
    const { db } = dbDe({}, { conta_gc_cobro_factura: { message: 'boom' } })
    await expect(leerCobrosFacturados(db, QBO, ['PM1'])).rejects.toThrow('No se ha podido leer qué cobros ya tienen factura: boom. Sin eso no se emite.')
  })
  it('leerElLote con ignorarFacturados no mira qué está facturado (la prueba en seco de un mes ya emitido)', async () => {
    const { db, pedidas } = dbDe({ company: [{ id: QBO }] })
    await leerElLote(db, () => Promise.resolve([]), { cuenta: 'A', empresa: QBO, mes: MES, ignorarFacturados: true }).catch(() => null)
    expect(pedidas).not.toContain('conta_gc_cobro_factura')
  })
})
