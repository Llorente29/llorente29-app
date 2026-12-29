// tests/conta/a21e/loNuevo.test.ts — A21e · «Traer lo nuevo de ERP10»: de lo leído de ERP10 en un periodo, menos lo que Sumied
// ya conoce (lo salido de Sumied y lo ya traído), a la lista que se enseña y a los trozos para la base
// (src/modules/conta/lib/traer/loNuevo.ts); y el lector de un periodo (src/modules/conta/erp10/leerLoNuevo.ts).
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import type { ApunteT, FacturaT, Pagina, PedirPagina, SubcuentaT } from '../../../supabase/functions/_shared/erp10Traer'
import { claveErp10, conocidosDe, fraseAlAcabar, fraseDeLaLista, loNuevo, porQueNoSeTrae, type Conocidos } from '@/modules/conta/lib/traer/loNuevo'
import { leerEntre, mesesEntre } from '@/modules/conta/erp10/leerLoNuevo'

const sub = (codigo: string, nombre: string, x: Partial<SubcuentaT> = {}): SubcuentaT =>
  ({ codigo, nombre, nombreComercial: '', nif: '', direccion: '', codigoPostal: '', poblacion: '', provincia: '', pais: '', ...x })
const SUBS: SubcuentaT[] = [
  sub('43000901', 'CLIENTE INVENTADO', { nif: 'B12345678' }), sub('41000901', 'ACREEDOR INVENTADO', { nif: 'B00000000' }),
  sub('70500000', 'PRESTACIONES DE SERVICIOS'), sub('47700000', 'HP IVA REPERCUTIDO'), sub('62900000', 'OTROS SERVICIOS'),
  sub('47200000', 'HP IVA SOPORTADO'), sub('57200000', 'BANCO INVENTADO'), sub('62300000', 'PROFESIONALES'),
]
const l = (cuenta: string, debe: number, haber: number) => ({ cuenta, concepto: '', debe, haber })
const ap = (serie: string, documento: number, fecha: number, lineas: ApunteT['lineas'], concepto = 'INVENTADO'): ApunteT => ({ serie, documento, fecha, tipo: 1, concepto, lineas })
const fac = (serie: string, documento: number, fecha: number, cuenta: string, x: Partial<FacturaT> = {}): FacturaT => ({
  serie, documento, fecha, fechaFactura: fecha, fechaOperacion: null, cuenta, numero: `N-${documento}`, nombre: 'INVENTADA', nif: '', claveTipo: 'F1', tipoErp: 1,
  tramos: [{ base: 10000, tipo: 21, cuota: 2100 }], total: 12100, retencion: null, ...x,
})

// Noviembre inventado de ERP10: una emitida metida a mano (1/2738), una recibida con su fecha de factura de antes (2/400),
// un cobro por el banco (3/5000), lo que salió de Sumied (1/2932 y su cobro 3/4081), uno ya traído (3/4999), uno repetido
// por las páginas y uno de octubre (fuera del periodo).
const EMITIDA = ap('1', 2738, 20261103, [l('43000901', 12100, 0), l('70500000', 0, 10000), l('47700000', 0, 2100)], 'FRA EMITIDA INVENTADA')
const RECIBIDA = ap('2', 400, 20261105, [l('62900000', 5000, 0), l('47200000', 1050, 0), l('41000901', 0, 6050)], 'FRA RECIBIDA INVENTADA')
const COBRO = ap('3', 5000, 20261110, [l('57200000', 12100, 0), l('43000901', 0, 12100)], 'COBRO INVENTADO')
const DE_SUMIED = ap('1', 2932, 20261130, [l('43000901', 100, 0), l('70500000', 0, 100)])
const SU_COBRO = ap('3', 4081, 20261130, [l('57200000', 100, 0), l('43000901', 0, 100)])
const TRAIDO = ap('3', 4999, 20261102, [l('57200000', 100, 0), l('43000901', 0, 100)])
const OCTUBRE = ap('3', 3999, 20261031, [l('57200000', 100, 0), l('43000901', 0, 100)])
const APUNTES = [EMITIDA, RECIBIDA, COBRO, DE_SUMIED, SU_COBRO, TRAIDO, OCTUBRE, { ...COBRO }]
const FACTURAS = [
  fac('1', 2738, 20261103, '43000901', { numero: '2026-1-0007', nombre: 'CLIENTE INVENTADO', nif: 'B12345678' }),
  fac('2', 400, 20261105, '41000901', { numero: 'R-77', nombre: 'ACREEDOR INVENTADO', nif: 'B00000000', fechaFactura: 20261101, tramos: [{ base: 5000, tipo: 21, cuota: 1050 }], total: 6050 }),
  fac('1', 2932, 20261130, '43000901', { numero: 'S-1', nombre: 'CLIENTE INVENTADO', nif: 'B12345678', tramos: [{ base: 100, tipo: 0, cuota: 0 }], total: 100 }),
]
const CONOCIDOS: Conocidos = conocidosDe({ inicio: '2026-11-01', de_sumied: ['2026|1|2932', '2026|3|4081'], traidos: ['2026|3|04999'] })

describe('lo que Sumied ya conoce de ERP10', () => {
  it('la clave: ejercicio, serie y documento, sin ceros delante', () => {
    expect(claveErp10('2026', ' 3 ', '004081')).toBe('2026|3|4081')
    expect(claveErp10(2026, '1', 2738)).toBe('2026|1|2738')
    expect([...CONOCIDOS.traidos]).toEqual(['2026|3|4999'])
    expect(CONOCIDOS.inicio).toBe('2026-11-01')
  })
})

describe('lo nuevo de ERP10 en noviembre', () => {
  const x = loNuevo({ subcuentas: SUBS, apuntes: APUNTES, facturas: FACTURAS }, CONOCIDOS, '2026-11-01', '2026-11-30')

  it('se salta lo que salió de Sumied, lo ya traído, lo repetido y lo de fuera del periodo', () => {
    expect(x.filas.map((f) => f.numero)).toEqual(['1/2738', '2/400', '3/5000'])
    expect(x.saltados).toEqual({ deSumied: 2, traidos: 1, repetidos: 1 })
    expect(x.noSe).toEqual([])
  })

  it('cada uno dice qué es, de quién y cuánto: la factura, por lo que dice ERP10 aunque su fecha de factura sea otra', () => {
    expect(x.filas.map((f) => [f.fecha, f.que, f.factura, f.tercero, f.importe])).toEqual([
      ['2026-11-03', 'emitida', '2026-1-0007', 'CLIENTE INVENTADO', 12100],
      ['2026-11-05', 'recibida', 'R-77', 'ACREEDOR INVENTADO', 6050],
      ['2026-11-10', 'asiento', null, 'CLIENTE INVENTADO', 12100],
    ])
    expect(x.total).toBe(30250)
  })

  it('va a la base como la carga: el IVA con su tipo y su base, y cada factura atada a su asiento', () => {
    const [t] = x.trozos
    const emitida = t.asientos.find((a) => a.serie === '1')!
    expect(emitida).toMatchObject({ clave: '1.2738', documento: '2738', fecha: '2026-11-03' })
    expect(emitida.apuntes.find((a) => a.cuenta === '47700000')).toMatchObject({ haber: 2100, iva: { tipo: 21, base: 10000, libro: 'issued' } })
    const recibida = t.asientos.find((a) => a.serie === '2')!
    expect(recibida.apuntes.find((a) => a.cuenta === '47200000')).toMatchObject({ debe: 1050, iva: { tipo: 21, base: 5000, libro: 'received' } })
    expect(t.facturas.map((f) => [f.libro, f.numero, f.asiento])).toEqual([
      ['recibidas', 'R-77', '2.400|2026-11-05'],
      ['expedidas', '2026-1-0007', '1.2738|2026-11-03'],
    ])
    // Lo que salió de Sumied no va ni como factura.
    expect(t.facturas.some((f) => f.numero === 'S-1')).toBe(false)
  })

  it('cada trozo lleva solo sus asientos, sus facturas, y las cuentas y los terceros que usan', () => {
    const y = loNuevo({ subcuentas: SUBS, apuntes: APUNTES, facturas: FACTURAS }, CONOCIDOS, '2026-11-01', '2026-11-30', 1)
    expect(y.trozos.map((t) => t.asientos.map((a) => a.clave))).toEqual([['1.2738'], ['2.400'], ['3.5000']])
    expect(y.trozos[1].cuentas.map((c) => c.codigo)).toEqual(['41000901', '47200000', '62900000'])
    expect(y.trozos[1].terceros.map((t) => [t.clase, t.codigo, t.nif])).toEqual([['proveedor', '41000901', 'B00000000']])
    expect(y.trozos[2].facturas).toEqual([])
    expect(y.trozos[2].terceros.map((t) => t.codigo)).toEqual(['43000901'])
  })

  it('lo que no se puede traer se dice y no va en ningún trozo', () => {
    const malo = ap('3', 5001, 20261111, [l('57200000', 100, 0), l('43000901', 0, 89)])
    const sinCuenta = ap('3', 5002, 20261112, [l('57200000', 100, 0), l('', 0, 100)])
    const y = loNuevo({ subcuentas: SUBS, apuntes: [COBRO, malo, sinCuenta], facturas: [] }, CONOCIDOS, '2026-11-01', '2026-11-30')
    expect(y.filas.map((f) => f.numero)).toEqual(['3/5000'])
    expect(y.noSe).toEqual([
      'El asiento 3/5001 del 11/11/2026 no cuadra en ERP10 (1,00 € al debe y 0,89 € al haber): corrígelo allí.',
      'El asiento 3/5002 del 12/11/2026 lleva una línea con importe y sin cuenta: corrígelo en ERP10.',
    ])
    expect(y.trozos.flatMap((t) => t.asientos.map((a) => a.clave))).toEqual(['3.5000'])
    // Hasta 0,10 € de redondeo, tal cual.
    expect(porQueNoSeTrae(ap('3', 5004, 20261112, [l('57200000', 100, 0), l('43000901', 0, 90)]))).toBeNull()
    // Una línea sin cuenta y a 0 no impide nada (X14o).
    expect(porQueNoSeTrae(ap('3', 5003, 20261112, [l('57200000', 100, 0), l('43000901', 0, 100), l('', 0, 0)]))).toBeNull()
  })

  it('lo que se dice: arriba, cuántos y qué se salta; al acabar, lo que ha entrado', () => {
    expect(fraseDeLaLista(x)).toEqual({
      titulo: 'En ERP10 hay 1 factura emitida, 1 factura recibida y 1 asiento que no están en Sumied.',
      saltados: 'No se enseñan 3 asientos que ya están en Sumied: 2 salieron de Sumied y 1 ya estaba traído.',
    })
    expect(fraseDeLaLista(loNuevo({ subcuentas: SUBS, apuntes: [DE_SUMIED], facturas: [] }, CONOCIDOS, '2026-11-01', '2026-11-30')))
      .toEqual({ titulo: 'ERP10 no tiene nada de estas fechas que no esté ya en Sumied.', saltados: 'No se enseña 1 asiento que ya está en Sumied: 1 salió de Sumied.' })
    expect(fraseAlAcabar({ asientos: 3, emitidas: 1, recibidas: 1, saltados: 0, cuentas: 0, proveedores: 1, clientes: 0 }))
      .toBe('Traído de ERP10 y validado: 3 asientos, con 1 factura emitida y 1 factura recibida. Nuevo en Sumied: 1 proveedor.')
    expect(fraseAlAcabar({ asientos: 0, emitidas: 0, recibidas: 0, saltados: 3, cuentas: 0, proveedores: 0, clientes: 0 })).toBe('No ha entrado nada: ya estaba todo en Sumied.')
  })
})

describe('leer ERP10 entre dos días', () => {
  it('los meses del periodo', () => {
    expect(mesesEntre('2026-11-01', '2026-11-30')).toEqual(['2026-11'])
    expect(mesesEntre('2026-11-15', '2027-01-10')).toEqual(['2026-11', '2026-12', '2027-01'])
  })

  it('las cuentas y, mes a mes, los asientos y las facturas; para cuando ERP10 vuelve a la primera página', async () => {
    const pedidas: string[] = []
    const pagina = (p: PedirPagina, filas: Pagina['filas'], ultima: boolean, primera: string | null): Pagina =>
      ({ ...p, filas, total: null, ultima, primera })
    const pedir = async (p: PedirPagina): Promise<Pagina> => {
      pedidas.push(`${p.que}:${p.mes ?? ''}:${p.pagina}`)
      if (p.que === 'subcuentas') return pagina(p, SUBS, true, SUBS[0].codigo)
      if (p.que === 'apuntes' && p.mes === '2026-11') {
        // Dos páginas «llenas» y, al pasarse, ERP10 vuelve a dar la primera.
        if (p.pagina === 0) return pagina(p, [EMITIDA], false, '1/2738/20261103')
        if (p.pagina === 1) return pagina(p, [RECIBIDA], false, '2/400/20261105')
        return pagina(p, [EMITIDA], false, '1/2738/20261103')
      }
      if (p.que === 'facturas' && p.mes === '2026-11') return pagina(p, FACTURAS.slice(0, 2), true, '1/2738/20261103')
      return pagina(p, [], true, null)
    }
    const avances: string[] = []
    const r = await leerEntre(pedir, '2026-11-01', '2026-11-30', { avance: (t) => avances.push(t), reintentosMs: [] })
    expect(r.subcuentas).toHaveLength(SUBS.length)
    expect(r.apuntes.map((a) => `${a.serie}/${a.documento}`)).toEqual(['1/2738', '2/400'])
    expect(r.facturas).toHaveLength(2)
    expect(pedidas).toEqual(['subcuentas::0', 'apuntes:2026-11:0', 'apuntes:2026-11:1', 'apuntes:2026-11:2', 'facturas:2026-11:0'])
    expect(avances).toContain('Leyendo los asientos de noviembre de 2026 en ERP10 (página 2)…')
  })

  it('si una llamada falla, lo reintenta; un freno, no', async () => {
    let n = 0
    const r = await leerEntre(async (p) => {
      if (p.que === 'subcuentas' && n++ === 0) throw new Error('se ha cortado')
      return { ...p, filas: [], total: null, ultima: true, primera: null }
    }, '2026-11-01', '2026-11-30', { reintentosMs: [0] })
    expect(r.apuntes).toEqual([])
    const freno = Object.assign(new Error('El NIF de la empresa de ERP10 no es el de esta sociedad'), { noReintentar: true })
    let veces = 0
    await expect(leerEntre(async () => { veces++; throw freno }, '2026-11-01', '2026-11-30', { reintentosMs: [0, 0] })).rejects.toThrow('El NIF')
    expect(veces).toBe(1)
  })
})
