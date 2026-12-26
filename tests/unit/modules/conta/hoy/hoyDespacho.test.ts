// tests/unit/modules/conta/hoy/hoyDespacho.test.ts
//
// Paso 2 de Sumied (20/12) · «Hoy» del despacho: suma lo de cada empresa con su misma vara, no esconde lo que no ha
// podido contar, cuenta una sola vez lo que es de la cuenta (compras) y solo sale detrás de la barra.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import {
  clientesConAlgo, dondeEsta, estadoVencimiento, filasDeTrabajo, hechoDelDespacho, vencimientos, type EmpresaHoy,
} from '@/modules/conta/hoy/hoyDespacho'
import { nexoPorEmpresa } from '@/modules/conta/hoy/nexoHoy'
import { deFilaHoy } from '@/modules/conta/services/hoyEmpresasService'

const P = (o: Partial<Pendientes> = {}): Pendientes => ({
  comprasDecidir: 0, facturasParaMirar: 0, facturasPorAclarar: 0, asientosPorValidar: 0, bancosConfirmar: 0, bancosAclarar: 0, ...o,
})
const H = { asientosSolos: 0, asientosParaRevisar: 0, datosDeLaEmpresa: 0, pasadasSolas: null }
const E = (id: string, o: Partial<EmpresaHoy> = {}): EmpresaHoy => ({ id, nombre: `Inventada ${id}`, pendientes: P(), hecho: H, avisos: [], ...o })

describe('Hoy del despacho · lo que espera tu sí', () => {
  it('suma las empresas y lleva a la que más tiene', () => {
    const f = filasDeTrabajo([E('a', { pendientes: P({ facturasParaMirar: 4 }) }), E('b', { pendientes: P({ facturasParaMirar: 9 }) })])
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ clave: 'recibidas', numero: 13, titulo: '13 facturas recibidas para revisar', primera: { id: 'b', n: 9 } })
    expect(f[0].apoyo).toContain('en 2 clientes: Inventada b (9) y Inventada a (4)')
  })
  it('compras es de la cuenta: se cuenta una vez, no por empresa', () => {
    const f = filasDeTrabajo([E('a', { pendientes: P({ comprasDecidir: 6 }) }), E('b', { pendientes: P({ comprasDecidir: 6 }) })])
    expect(f).toEqual([expect.objectContaining({ clave: 'compras', numero: 6, primera: null })])
  })
  it('lo que no se ha podido contar no se esconde', () => {
    const f = filasDeTrabajo([E('a', { pendientes: P({ asientosPorValidar: 2 }) }), E('b', { pendientes: null })])
    expect(f[0].apoyo).toContain('sin contar en 1 cliente')
  })
  it('de más a menos urgente: por aprobar antes que por mirar', () => {
    const f = filasDeTrabajo([E('a', { pendientes: P({ bancosAclarar: 50, facturasParaMirar: 1, asientosPorValidar: 3 }) })])
    expect(f.map((x) => x.clave)).toEqual(['recibidas', 'libros', 'bancosAclarar'])
  })
  it('sin nada: ninguna fila', () => expect(filasDeTrabajo([E('a')])).toEqual([]))
  it('dondeEsta resume más de dos', () => {
    expect(dondeEsta([{ nombre: 'X', n: 5 }, { nombre: 'Y', n: 3 }, { nombre: 'Z', n: 1 }, { nombre: 'W', n: 1 }])).toBe('en 4 clientes: X (5), Y (3) y 2 más')
  })
})

describe('Hoy del despacho · clientes', () => {
  it('ordena por lo que tienen y cuenta los que están en orden', () => {
    const r = clientesConAlgo([
      E('a', { pendientes: P({ facturasParaMirar: 9, asientosPorValidar: 1 }) }),
      E('b'),
      E('c', { pendientes: P({ bancosConfirmar: 2 }) }),
      E('d', { pendientes: null }),
    ])
    expect(r.enOrden).toBe(1)
    expect(r.sinContar).toBe(1)
    expect(r.clientes.map((c) => c.id)).toEqual(['a', 'c'])
    expect(r.clientes[0].que).toBe('9 facturas recibidas para revisar y 1 asiento propuesto')
  })
})

describe('Hoy del despacho · lo hecho y lo que vence', () => {
  it('suma lo hecho; las pasadas solas solo si se han podido saber', () => {
    const h = hechoDelDespacho([
      E('a', { hecho: { asientosSolos: 3, asientosParaRevisar: 1, datosDeLaEmpresa: 2, pasadasSolas: null } }),
      E('b', { hecho: { asientosSolos: 1, asientosParaRevisar: 0, datosDeLaEmpresa: 0, pasadasSolas: 4 } }),
      E('c', { hecho: null }),
    ])
    expect(h).toEqual({ asientosSolos: 4, asientosParaRevisar: 1, datosDeLaEmpresa: 2, pasadasSolas: 4, total: 11, sinContar: 1 })
  })
  it('cada plazo una vez, con cuántos clientes', () => {
    const a = { modelo: '202', que: 'Pago a cuenta, 3.er pago de 2026', desde: '2026-12-01', hasta: '2026-12-21', domiciliado: '2026-12-16' }
    const b = { modelo: '303', que: 'IVA del 4.º trimestre de 2026', desde: '2027-01-01', hasta: '2027-01-30', domiciliado: '2027-01-25' }
    const v = vencimientos([E('x', { avisos: [a, b] }), E('y', { avisos: [a] }), E('z', { avisos: null })], '2026-12-20')
    expect(v.obligaciones).toBe(3)
    expect(v.sinContar).toBe(1)
    expect(v.filas.map((f) => [f.modelo, f.clientes, f.dias])).toEqual([['202', 2, 1], ['303', 1, 41]])
  })
  it('el chip: rojo y con texto si vence ya', () => {
    expect(estadoVencimiento(1)).toEqual({ texto: 'Vence mañana', tono: 'falta' })
    expect(estadoVencimiento(10)).toEqual({ texto: 'Quedan 10 días', tono: 'neutro' })
  })
})

describe('Hoy del despacho · con la cinta o el menú nuevo', () => {
  it('SegunCinta enseña Hoy del despacho con la cinta; si no, lo de siempre', () => {
    const txt = readFileSync('src/modules/conta/cinta360/SegunCinta.tsx', 'utf8')
    expect(txt).toContain("piel === 'cinta' ? cinta : hoy")
  })
})

describe('Hoy del despacho · lo de Nexo', () => {
  const ahora = new Date('2026-12-26T10:00:00Z')
  const conv = (id: string, registro_id: string | null, horas: number, estado = 'sin_contestar') =>
    ({ id, registro_id, estado: estado as 'sin_contestar', ultima_entrada_at: new Date(ahora.getTime() - horas * 3_600_000).toISOString() })
  const tarea = (id: string, registro_id: string | null, vence_at: string | null, estado = 'pendiente') => ({ id, registro_id, vence_at, estado: estado as 'pendiente' })
  const nexo = nexoPorEmpresa({
    conversaciones: [conv('c1', 'r1', 1), conv('c2', 'r2', 50), conv('c3', 'r2', 3), conv('c4', 'r1', 90, 'abierta'), conv('c5', null, 9), conv('c6', 'suelta', 9)],
    tareas: [tarea('t1', 'r1', '2026-12-24T10:00:00Z'), tarea('t2', 'r1', '2026-12-30T10:00:00Z'), tarea('t3', 'r3', '2026-12-20T10:00:00Z'), tarea('t4', 'r3', '2026-12-20T10:00:00Z', 'hecha')],
    partyDe: new Map([['r1', 'pa'], ['r2', 'pb'], ['r3', 'pc'], ['suelta', 'sin-empresa']]), empresaDe: new Map([['pa', 'a'], ['pb', 'b'], ['pc', 'c']]),
    ficha: (p) => `/ficha/${p}`, ahora,
  })
  it('cuenta a quien espera y lo vencido, y lleva a la cosa si es una sola', () => {
    expect([...nexo.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect(nexo.get('a')).toMatchObject({ esperan: 1, vencidas: 1, texto: 'Espera respuesta desde hace 1 h · 1 tarea vencida', ruta: '/ficha/pa' })
    expect(nexo.get('b')).toMatchObject({ esperan: 2, texto: '2 esperan respuesta desde hace 2 días', urgente: true })
    expect(nexo.get('c')).toMatchObject({ texto: '1 tarea vencida', ruta: '/conta/crm/tareas?tarea=t3', desde: null })
  })
  it('primero quien espera respuesta, del que más; quien solo tiene algo en Nexo también sale y no está en orden', () => {
    const r = clientesConAlgo([E('x', { pendientes: P({ facturasParaMirar: 40 }) }), E('a'), E('b', { pendientes: null }), E('c'), E('d')], nexo)
    expect(r.clientes.map((c) => c.id)).toEqual(['b', 'a', 'x', 'c'])
    expect(r).toMatchObject({ enOrden: 1, sinContar: 1 })
    expect(r.clientes.map((c) => c.que)).toEqual(['Contabilidad sin contar', 'Contabilidad en orden', '40 facturas recibidas para revisar', 'Contabilidad en orden'])
  })
})

describe('Hoy del despacho · leído de una vez', () => {
  it('las firmas automáticas cuentan como hecho solo; un null se queda en null', () => {
    const f = deFilaHoy({
      pendientes: { facturas_para_mirar: 2, facturas_por_aclarar: null, asientos_por_validar: 0, bancos_confirmar: 1, bancos_aclarar: 0 },
      hecho: { firmas: { 'Folvy (apunta solo)': 3, 'Persona Inventada': 5 }, propuestos: 4, datos: 1, solas: null },
    }, null)
    expect(f.pendientes).toEqual({ comprasDecidir: null, facturasParaMirar: 2, facturasPorAclarar: null, asientosPorValidar: 0, bancosConfirmar: 1, bancosAclarar: 0 })
    expect(f.hecho).toEqual({ asientosSolos: 3, asientosParaRevisar: 4, datosDeLaEmpresa: 1, pasadasSolas: null })
  })
})
