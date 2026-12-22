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

describe('Hoy del despacho · solo detrás de la barra', () => {
  it('SegunCinta enseña Hoy del despacho solo con la barra; si no, lo de siempre', () => {
    const txt = readFileSync('src/modules/conta/cinta360/SegunCinta.tsx', 'utf8')
    expect(txt).toContain("if (barra === 'barra' && conLaBarra !== undefined) return <>{conLaBarra}</>")
  })
})
