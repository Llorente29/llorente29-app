// tests/conta/lec1/leerMasDeMil.test.ts
//
// LEC1 (16/12) · El 130 del 1T de Anny salía con 2.741,85 € de gastos en vez de 11.150,52: los libros de estimación leían
// las facturas guardadas (1.239 recibidas) y las emitidas traídas de ERP10 (21.117) de una vez, y la base (PostgREST)
// devuelve como mucho 1.000 filas sin avisar. Aquí, una base de mentira que corta en 1.000 como la de verdad, con más de
// 1.000 filas, y se comprueba que llegan todas, que lo leído se compara con el recuento y que el 130 se bloquea si falta algo.

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Fila = Record<string, unknown>
const TOPE = 1000

/** Las tablas de la base de mentira. */
const tablas: Record<string, Fila[]> = {}
/** Si se pone, el recuento que da la base de esa tabla (para simular que falta algo). */
const recuentoFalso: Record<string, number> = {}

/** Un constructor de consultas que entiende lo que usan los servicios: filtros, orden, tramos y recuento. Corta en 1.000. */
function consulta(nombre: string) {
  const filtros: ((f: Fila) => boolean)[] = []
  let tramo: [number, number] | null = null
  let soloCuenta = false
  const q = {
    select: (_c: string, o?: { count?: string; head?: boolean }) => { soloCuenta = !!o?.head; return q },
    eq: (k: string, v: unknown) => { filtros.push((f) => f[k] === v); return q },
    neq: (k: string, v: unknown) => { filtros.push((f) => f[k] !== v); return q },
    in: (k: string, vs: unknown[]) => { filtros.push((f) => vs.includes(f[k])); return q },
    gte: (k: string, v: string) => { filtros.push((f) => String(f[k] ?? '') >= v); return q },
    lte: (k: string, v: string) => { filtros.push((f) => String(f[k] ?? '') <= v); return q },
    is: (k: string, v: unknown) => { filtros.push((f) => (f[k] ?? null) === v); return q },
    order: () => q,
    range: (a: number, b: number) => { tramo = [a, b]; return q },
    then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => {
      const todas = (tablas[nombre] ?? []).filter((f) => filtros.every((p) => p(f)))
      if (soloCuenta) return Promise.resolve({ count: recuentoFalso[nombre] ?? todas.length, error: null }).then(ok, ko)
      const [a, b] = tramo ?? [0, TOPE - 1]
      return Promise.resolve({ data: todas.slice(a, Math.min(b, a + TOPE - 1) + 1), error: null }).then(ok, ko)
    },
  }
  return q
}

vi.mock('@/modules/conta/services/bd', () => ({ tabla: (n: string) => consulta(n), mensaje: (x: string) => x, rpc: vi.fn() }))

const { leerGruposPuestos, leerRecibidas, leerOtros } = await import('@/modules/conta/services/estimacionService')
const { comprobarLeido, leerLlegadas } = await import('@/modules/conta/services/modelo130Service')

const A = 'cuenta', C = 'empresa'
const deLaEmpresa = (x: Fila) => ({ account_id: A, company_id: C, ...x })

beforeEach(() => {
  for (const k of Object.keys(tablas)) delete tablas[k]
  for (const k of Object.keys(recuentoFalso)) delete recuentoFalso[k]
})

describe('LEC1 · las lecturas de los libros pasan de 1.000 filas', () => {
  it('1.239 recibidas guardadas: llegan todas, también sin decir cuáles', async () => {
    tablas.conta_estimacion_grupo = Array.from({ length: 1239 }, (_, i) => deLaEmpresa({ id: `g${i}`, documento: 'recibida', documento_id: `r${i}`, grupo: '03' }))
    tablas.conta_estimacion_linea = tablas.conta_estimacion_grupo.map((g, i) => deLaEmpresa({ id: `l${i}`, grupo_id: g.id, posicion: 1, grupo: '03', base: 10, iva: 2.1, recargo: 0, retencion: 0 }))
    const todas = await leerGruposPuestos(A, C, 'recibida')
    expect(todas.size).toBe(1239)
    expect(todas.get('r1238')?.lineas).toHaveLength(1)
    const algunas = await leerGruposPuestos(A, C, 'recibida', ['r0', 'r1100', 'r1238', 'no-existe'])
    expect([...algunas.keys()].sort()).toEqual(['r0', 'r1100', 'r1238'])
  })

  it('21.117 emitidas traídas: con los ids del periodo salen las de ese periodo, cada una con su actividad', async () => {
    tablas.conta_estimacion_grupo = []
    tablas.conta_estimacion_emitida = Array.from({ length: 2500 }, (_, i) => deLaEmpresa({ id: `e${i}`, numero: i + 1, actividad_id: 'act2', grupo: '01' }))
    const ids = Array.from({ length: 198 }, (_, i) => `e${2302 + i}`)
    const p = await leerGruposPuestos(A, C, 'emitida', ids)
    expect(p.size).toBe(198)
    expect([...p.values()].every((x) => x.actividadId === 'act2')).toBe(true)
    expect((await leerGruposPuestos(A, C, 'emitida')).size).toBe(2500)
  })

  it('el bloqueo: si la base cuenta más de las que han llegado, no sigue con datos a medias', async () => {
    tablas.conta_estimacion_grupo = Array.from({ length: 5 }, (_, i) => deLaEmpresa({ id: `g${i}`, documento: 'recibida', documento_id: `r${i}`, grupo: '03' }))
    recuentoFalso.conta_estimacion_grupo = 1239
    await expect(leerGruposPuestos(A, C, 'recibida')).rejects.toThrow('Sumied ha leído 5 de las 1239 facturas guardadas en los libros')
  })

  it('recibidas, otros gastos y llegadas: más de 1.000 en el periodo, todas', async () => {
    tablas.supplier_invoice = Array.from({ length: 1500 }, (_, i) => deLaEmpresa({ id: `r${i}`, status: 'aprobada', doc_kind: 'invoice', invoice_date: '2026-02-01', tax_base_total: 1, tax_total: 0, grand_total: 1, created_at: '2026-02-01T10:00:00Z' }))
    tablas.conta_estimacion_erp10 = []
    expect(await leerRecibidas(A, C, '2026-01-01', '2026-03-31')).toHaveLength(1500)

    tablas.conta_otro_movimiento = Array.from({ length: 1100 }, (_, i) => deLaEmpresa({ id: `m${i}`, tipo: 'gasto', ejercicio: 2026, numero: i + 1, fecha: '2026-01-30' }))
    tablas.conta_otro_movimiento_linea = tablas.conta_otro_movimiento.map((m, i) => ({ account_id: A, id: `ml${i}`, movimiento_id: m.id, posicion: 1, grupo: '08', concepto: 'Cuota', importe: 607.35 }))
    const otros = await leerOtros(A, C, 'gasto', '2026-01-01', '2026-03-31')
    expect(otros).toHaveLength(1100)
    expect(otros.every((o) => o.lineas.length === 1)).toBe(true)

    tablas.conta_estimacion_llegada = Array.from({ length: 1300 }, (_, i) => deLaEmpresa({ documento_id: `r${i}`, llegada_en: '2026-02-02T09:00:00Z' }))
    expect((await leerLlegadas(A, C, Array.from({ length: 1300 }, (_, i) => `r${i}`))).size).toBe(1300)

  })
})

describe('LEC1 · el bloqueo del 130', () => {
  const emitida = (id: string) => ({ id, fecha: '2026-01-20', numero: id, serie: '', tercero: '', nif: '', base: 0, iva: 0, retencion: 0, total: 0, concepto: '', emitida: { origen: 'erp10' as const, erp10: { ejercicio: 2026, actividad: 2, numero: 1 } } })
  const recibida = (id: string) => ({ id, fecha: '2026-01-07', numero: id, serie: '', tercero: '', nif: '', base: 0, iva: 0, retencion: 0, total: 0, concepto: '',
    recibida: { introducida: null, aprobada: null, vence: null, pagada: null, medio: null, documento: null, proveedorId: null, recargo: 0, origen: 'erp10', erp10: { ejercicio: 2026, actividad: 2, numero: 1 }, archivo: null, sinFecha: false } })

  it('todo lo traído de ERP10 está guardado: sigue', () => {
    expect(() => comprobarLeido([emitida('e1')], new Map([['e1', {}]]), [recibida('r1')], new Map([['r1', {}]]))).not.toThrow()
  })

  it('13 recibidas traídas sin guardar: no calcula y lo dice', () => {
    const rs = Array.from({ length: 13 }, (_, i) => recibida(`r${i}`))
    expect(() => comprobarLeido([], new Map(), rs as never, new Map())).toThrow('13 recibidas traídas de ERP10 aparecen sin guardar')
  })
})
