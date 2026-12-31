// GRE1 · El informe de un grupo de empresas, con el modelo oficial de verdad (el mismo fichero de referencia que las pruebas de C05) y tres
// empresas inventadas. La vara de cada columna es calcularEstado con sus saldos: lo que enseñan su Balance y sus Pérdidas y ganancias.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { calcularEstado, type FilaMapeo, type LineaModelo, type Modelo } from '@/modules/conta/lib/cuentasAnuales'
import { aSaldoCuenta } from '@/modules/conta/lib/saldoDelEstado'
import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import {
  bancoDelGrupo, estadoDelGrupo, fechasDelInforme, ivaDelGrupo, loQueNoCasa, modeloComun, nombreCorto, paraElegir, trimestresDelInforme,
  type EmpresaConSaldos, type TablaGrupo,
} from '@/modules/conta/grupos/informeGrupo'

type Ref = {
  lineas: { model: Modelo; statement: string; code: string; parent_code: string | null; text: string; level: number; sort_order: number; side: 'activo' | 'pn_pasivo' | null; is_total: boolean; to_create: boolean; legal_ref: string }[]
  mapeo: { model: Modelo; statement: string; line_code: string; account_prefix: string; sign: 'suma' | 'resta'; by_balance: 'deudor' | 'acreedor' | null; origin: FilaMapeo['origin']; note: string | null }[]
}
const ref = JSON.parse(readFileSync('supabase/conta/pgc/cuentas-anuales.json', 'utf8')) as Ref

const lineasDe = (m: Modelo, e: string): LineaModelo[] => ref.lineas.filter((l) => l.model === m && l.statement === e).map((l) => ({
  code: l.code, parentCode: l.parent_code, text: l.text, level: l.level, sortOrder: l.sort_order, side: l.side, isTotal: l.is_total, toCreate: l.to_create, legalRef: l.legal_ref,
}))
const mapeoDe = (m: Modelo, e: string): FilaMapeo[] => ref.mapeo.filter((x) => x.model === m && x.statement === e).map((x) => ({
  lineCode: x.line_code, prefix: x.account_prefix, sign: x.sign, byBalance: x.by_balance, origin: x.origin, note: x.note,
}))

const cero = { inicialDebe: 0, inicialHaber: 0, aperturaDebe: 0, aperturaHaber: 0, regularizacionDebe: 0, regularizacionHaber: 0, cierreDebe: 0, cierreHaber: 0 }
/** Un saldo deudor (positivo) o acreedor (negativo). */
const s = (code: string, saldo: number): SaldoPartido => ({ ...cero, code, name: code, templateCode: null, periodoDebe: saldo > 0 ? saldo : 0, periodoHaber: saldo < 0 ? -saldo : 0 })
const con = (id: string, code: string, saldo: number) => ({ ...s(code, saldo), con: id })
const empresa = (id: string, saldos: SaldoPartido[], entre: EmpresaConSaldos['entre'] = [], modelo: Modelo = 'pymes'): EmpresaConSaldos =>
  ({ id, nombre: `${id} Inventada, S.L.`, modelo, ejercicio: { inicio: '2026-01-01', fin: '2026-12-31' }, saldos, entre, mezclados: 0, mapeo: [] })

// Norte ha facturado 1.000 + 210 de I.V.A. a Sur, que no le ha pagado. Fuera, Norte vende 5.000 y Sur compra 300.
const norte = empresa('Norte', [s('57200001', 6050), s('43000001', 1210), s('47700001', -1260), s('70000001', -6000)], [con('Sur', '43000001', 1210), con('Sur', '70000001', -1000)])
const sur = empresa('Sur', [s('57200001', -363), s('40000001', -1210), s('47200001', 273), s('62300001', 1000), s('62800001', 300)], [con('Norte', '40000001', -1210), con('Norte', '62300001', 1000)])

const informe = (e: 'balance' | 'pyg', empresas: EmpresaConSaldos[], modelo: Modelo = 'pymes') => estadoDelGrupo(e, modelo, lineasDe(modelo, e), mapeoDe(modelo, e), empresas)
const fila = (tablas: TablaGrupo[], id: string) => { const f = tablas.flatMap((t) => t.filas).find((x) => x.id === id); if (!f) throw new Error(`falta la línea ${id}`); return f }
const total = (t: TablaGrupo) => t.filas.filter((f) => f.total).at(-1)!

describe('GRE1 · cada columna es la de la empresa', () => {
  it.each(['balance', 'pyg'] as const)('%s: cada línea es la de su pantalla, y el grupo suma la fila entera', (e) => {
    const r = informe(e, [norte, sur])
    const suyos = [norte, sur].map((x) => calcularEstado(e, lineasDe('pymes', e), mapeoDe('pymes', e), x.saldos.map((y) => aSaldoCuenta(y, e))))
    const filas = r.tablas.flatMap((t) => t.filas)
    expect(filas.length).toBeGreaterThan(5)
    for (const f of filas) {
      expect(f.empresas, f.texto).toEqual(suyos.map((x) => x.lineas.find((l) => l.code === f.id)!.importe))
      expect(Math.round((f.empresas[0] + f.empresas[1] + f.entre!) * 100), f.texto).toBe(Math.round(f.grupo * 100))
    }
  })
  it('una línea que nadie usa no sale; un total sale siempre', () => {
    const r = informe('pyg', [norte, sur])
    expect(r.tablas[0].filas.every((f) => f.total || f.empresas.some((x) => x !== 0) || f.entre !== 0)).toBe(true)
    expect(r.tablas[0].filas.filter((f) => f.total)).toHaveLength(lineasDe('pymes', 'pyg').filter((l) => l.isTotal).length)
  })
})

describe('GRE1 · «Entre ellas»', () => {
  it('quita la venta de una y el gasto de la otra, y el resultado del grupo no cambia', () => {
    const r = informe('pyg', [norte, sur])
    expect(fila(r.tablas, '1')).toMatchObject({ empresas: [6000, 0], entre: -1000, grupo: 5000 })
    expect(total(r.tablas[0])).toMatchObject({ empresas: [6000, -1300], entre: 0, grupo: 4700 })
  })
  it('quita lo que se deben, y el balance del grupo cuadra', () => {
    const r = informe('balance', [norte, sur])
    const [activo, pasivo] = r.tablas.map(total)
    expect(activo.entre).toBe(-1210)
    expect(activo.grupo).toBe(pasivo.grupo)
    expect(r.descuadreGrupo).toBe(0)
    expect(r.descuadres).toEqual([])
    expect(loQueNoCasa([norte, sur])).toEqual([])
  })
  it('lo que tiene con una del grupo que no sale no se quita: su otra mitad no está', () => {
    const r = informe('pyg', [norte])
    expect(fila(r.tablas, '1')).toMatchObject({ empresas: [6000], entre: 0, grupo: 6000 })
    expect(bancoDelGrupo([norte]).filas.map((f) => f.entre)).toEqual([0, 0, 0, 0])
  })
  it('si una no lo tiene apuntado, se dice con las dos cifras y el descuadre sale', () => {
    const surSin = empresa('Sur', [s('57200001', -363), s('47200001', 63), s('62800001', 300)])
    expect(loQueNoCasa([norte, surSin])).toEqual([
      { que: 'facturas', de: norte.nombre, con: surSin.nombre, una: 1000, otra: 0 }, { que: 'deuda', de: norte.nombre, con: surSin.nombre, una: 1210, otra: 0 },
    ])
    expect(Math.abs(informe('balance', [norte, surSin]).descuadreGrupo)).toBe(210)
  })
})

describe('GRE1 · banco, I.V.A. y lo demás', () => {
  it('banco, cobros y pagos', () => {
    expect(bancoDelGrupo([norte, sur]).filas.map((f) => [f.id, f.empresas, f.entre, f.grupo])).toEqual([
      ['banco', [6050, -363], 0, 5687], ['cobrar', [1210, 0], -1210, 0], ['pagar', [0, -1210], 1210, 0], ['quedaria', [7260, -1573], 0, 5687],
    ])
  })
  it('el I.V.A. no lleva «Entre ellas»: cada una presenta su 303', () => {
    const t = ivaDelGrupo([{ estado: 'libros', repercutido: 1260, soportado: 0 }, { estado: 'presentado', repercutido: 0, soportado: 273.1 }])
    expect(t.filas.map((f) => f.entre)).toEqual([null, null, null])
    expect(t.filas.at(-1)).toMatchObject({ empresas: [1260, -273.1], grupo: 986.9 })
  })
  it('el modelo es el de todas si coinciden; si no, el abreviado', () => {
    expect(modeloComun([norte, sur])).toBe('pymes')
    expect(modeloComun([norte, { ...sur, modelo: 'normal' }])).toBe('abreviado')
    expect(informe('balance', [norte, sur], 'abreviado').descuadreGrupo).toBe(0)
  })
  it('el título de la columna, sin la forma jurídica', () => {
    expect(['Norte Inventada, S.L.', 'Sur Inventada SLU', 'Este Inventada S.A.', 'Pan y Sal', 'S.L.'].map(nombreCorto)).toEqual(['Norte Inventada', 'Sur Inventada', 'Este Inventada', 'Pan y Sal', 'S.L.'])
  })
  it('para elegir: las del grupo arriba y ninguna otra ficha con su mismo NIF', () => {
    const f = (id: string, nif: string | null) => ({ id, nif })
    expect(paraElegir([f('a', 'B-00000011')], [f('a', 'B-00000011'), f('copia', 'b00000011'), f('b', 'B00000022'), f('x', null), f('y', null)]).map((e) => e.id)).toEqual(['a', 'b', 'x', 'y'])
    expect(paraElegir([f('x', null)], [f('y', null)]).map((e) => e.id)).toEqual(['x', 'y'])
  })
  it('las fechas y los trimestres, desde hoy hacia atrás y sin días que no existen', () => {
    expect(fechasDelInforme('2028-03-10')).toEqual(['2028-03-10', '2028-02-29', '2028-01-31', '2027-12-31', '2026-12-31', '2025-12-31'])
    expect(trimestresDelInforme('2027-02-01').slice(0, 5).map((t) => `${t.trimestre}T${t.ejercicio}`)).toEqual(['1T2027', '4T2026', '3T2026', '2T2026', '1T2026'])
    expect(trimestresDelInforme('2026-12-31')[0]).toEqual({ ejercicio: 2026, trimestre: 4 })
  })
})
