// tests/conta/api3/otrosBienes.test.ts
// API3 · Otros ingresos/gastos y bienes de inversión por la API de ERP10: cuerpo, «ya estaba», número ocupado y lo que no sale. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente'
import { cuerpoBienApi, cuerpoOtroApi, mandarBien, mandarOtro, porQueNoVaBien, porQueNoVaOtro, repartirBienes, type BienLibro, type OtroLibro } from '../../../supabase/functions/_shared/erp10OtrosBienesApi'

const gasto: OtroLibro = { id: 'g1', tipo: 'gasto', numeroLibro: 7, fecha: '2026-03-15', grupo: '03', concepto: 'Cuota de prueba', importe: 5000, tercero: { nombre: 'PROVEEDOR INVENTADO', nif: '00000000T' } }
const bien: BienLibro = { id: 'b1', codigo: 3, descripcion: 'Ordenador inventado', proveedorErp10: null, fechaFuncionamiento: '2026-02-01', fechaCompra: '2026-01-20', facturaCompra: 'F-1', precio: 120000, valorResidual: 0, porcentaje: 26, inmaterial: false, fechaBaja: null, motivoBaja: null, importeVenta: null }

/** Un ERP10 de mentira: guarda lo que se le manda y lo devuelve tal cual. */
function erp10Falso() {
  const otros: Record<string, unknown>[] = []
  const bienes: Record<string, unknown>[] = []
  const altas: string[] = []
  return {
    otros, bienes, altas,
    otrosEstimacion: async (tipo: 'ingreso' | 'gasto', o: { numero?: number }) => otros.filter((f) => f._tipo === tipo && (!o.numero || Number(f.Numero) === o.numero)),
    altaOtroEstimacion: async (tipo: 'ingreso' | 'gasto', c: Record<string, unknown>) => { altas.push(`otro ${tipo}`); otros.push({ ...c, _tipo: tipo }); return c },
    inmovilizadosEstimacion: async () => bienes,
    altaInmovilizadoEstimacion: async (c: Record<string, unknown>) => { altas.push('bien'); bienes.push(c); return { status: 200, json: c } },
  }
}

describe('API3 · otros', () => {
  it('el cuerpo del gasto lleva su grupo, su concepto y su proveedor; el importe en euros', () => {
    const c = cuerpoOtroApi(gasto, { empresa: 99999, actividad: 1 })
    expect(c).toMatchObject({ Ejercicio: 2026, Empresa: 99999, Actividad: 1, Numero: 7, Fecha: 20260315, TipoGasto: '03', Concepto: 'Cuota de prueba', Importe: 50, NombreProveedor: 'PROVEEDOR INVENTADO', NifProveedor: '00000000T' })
  })
  it('se escribe una vez y la segunda se reconoce («ya estaba»)', async () => {
    const e = erp10Falso()
    const a = await mandarOtro(e, gasto, { actividad: 1, empresa: 99999 })
    expect(a.r.estado).toBe('escrita'); expect(a.entro).toBe(true)
    const b = await mandarOtro(e, gasto, { actividad: 1, empresa: 99999 })
    expect(b.r.estado).toBe('ya_estaba'); expect(e.altas).toEqual(['otro gasto'])
  })
  it('si el número es de otro apunte, no escribe', async () => {
    const e = erp10Falso()
    await mandarOtro(e, gasto, { actividad: 1, empresa: 99999 })
    const r = await mandarOtro(e, { ...gasto, importe: 9999 }, { actividad: 1, empresa: 99999 })
    expect(r.r.estado).toBe('no_pudo'); expect(r.entro).toBe(false); expect(e.altas).toHaveLength(1)
  })
  it('el ingreso no sale por la API (ERP10 da 500) y no toca ERP10', async () => {
    const e = erp10Falso()
    const ing: OtroLibro = { ...gasto, tipo: 'ingreso', tercero: null }
    expect(porQueNoVaOtro(ing)).toMatch(/500/)
    const r = await mandarOtro(e, ing, { actividad: 1, empresa: 99999 })
    expect(r.r.estado).toBe('no_pudo'); expect(e.altas).toHaveLength(0)
  })
  it('sin importe, fecha o grupo, no va', () => {
    expect(porQueNoVaOtro({ ...gasto, importe: 0 })).toMatch(/cero/)
    expect(porQueNoVaOtro({ ...gasto, grupo: '' })).toMatch(/grupo/)
    expect(porQueNoVaOtro({ ...gasto, fecha: '' })).toMatch(/fecha/)
  })
})

describe('API3 · bienes', () => {
  it('el cuerpo lleva su código, su %, sus fechas en AAAAMMDD y TipoElemento y Clasificacion 1', () => {
    const c = cuerpoBienApi(bien, { empresa: 99999, actividad: 1 })
    expect(c).toMatchObject({ Empresa: 99999, Codigo: 3, Actividad: 1, FechaDisposicion: 20260201, FechaCompra: 20260120, PrecioCompra: 1200, PorcentAmortizacionAnual: 26, TipoElemento: 1, Clasificacion: 1, NumFacturaCompra: 'F-1' })
  })
  it('un bien vendido lleva su fecha e importe de venta', () => {
    const c = cuerpoBienApi({ ...bien, fechaBaja: '2026-06-30', motivoBaja: 'venta', importeVenta: 50000 }, { empresa: 1, actividad: 1 })
    expect(c).toMatchObject({ FechaVenta: 20260630, ImporteVenta: 500 })
  })
  it('se escribe una vez y la segunda se reconoce', async () => {
    const e = erp10Falso()
    expect((await mandarBien(e, bien, { actividad: 1, empresa: 99999 })).r.estado).toBe('escrita')
    expect((await mandarBien(e, bien, { actividad: 1, empresa: 99999 })).r.estado).toBe('ya_estaba')
    expect(e.altas).toEqual(['bien'])
  })
  it('si el código es de otro bien, no escribe', async () => {
    const e = erp10Falso()
    await mandarBien(e, bien, { actividad: 1, empresa: 99999 })
    const r = await mandarBien(e, { ...bien, precio: 1 + bien.precio }, { actividad: 1, empresa: 99999 })
    expect(r.r.estado).toBe('no_pudo'); expect(e.altas).toHaveLength(1)
  })
  it('el mismo código en otra actividad es de otro bien: no escribe', async () => {
    const e = erp10Falso()
    await mandarBien(e, bien, { actividad: 1, empresa: 99999 })
    const r = await mandarBien(e, bien, { actividad: 2, empresa: 99999 })
    expect(r.r.estado).toBe('no_pudo'); expect(e.altas).toHaveLength(1)
  })
  it('un inmaterial no sale: no se deduce su Clasificacion', async () => {
    const e = erp10Falso()
    expect(porQueNoVaBien({ ...bien, inmaterial: true })).toMatch(/inmaterial/)
    expect((await mandarBien(e, { ...bien, inmaterial: true }, { actividad: 1, empresa: 1 })).r.estado).toBe('no_pudo')
    expect(e.altas).toHaveLength(0)
  })
})

describe('API3 · bienes: qué falta en ERP10 (lo que mira el botón antes de mandar)', () => {
  const conAct = (b: Partial<BienLibro> = {}, actividadErp10: number | null = 1) => ({ ...bien, ...b, actividadErp10 })
  it('lee ERP10 y separa los que faltan, los que ya están y los que chocan de código, sin escribir', async () => {
    const e = erp10Falso()
    await mandarBien(e, bien, { actividad: 1, empresa: 99999 })
    await mandarBien(e, { ...bien, id: 'b2', codigo: 4 }, { actividad: 1, empresa: 99999 })
    const r = await repartirBienes(e, [conAct(), conAct({ id: 'b2', codigo: 4, precio: 1 }), conAct({ id: 'b3', codigo: 5 }), conAct({ id: 'b4' }, null)], 99999)
    expect(r.yaEstan).toBe(1)
    expect(r.porSalir.map((x) => x.id)).toEqual([])
    expect(r.noSalen.map((x) => x.id)).toEqual(['b2', 'b3', 'b4'])
    expect(r.noSalen[0].porque).toMatch(/código 4 está con otros datos \(distinto en PrecioCompra\)/)
    expect(r.noSalen[1].porque).toMatch(/Parece el bien 4 de ERP10/) // mismo precio y fecha que el 4, con otro código
    expect(r.noSalen[2].porque).toMatch(/actividad/)
    expect(e.altas).toEqual(['bien', 'bien'])
  })

  it('dos bienes iguales ya emparejados no frenan al tercero; el que no puede ir no atasca a los demás', async () => {
    const e = erp10Falso()
    await mandarBien(e, bien, { actividad: 1, empresa: 99999 })
    const r = await repartirBienes(e, [conAct(), conAct({ id: 'b2', codigo: 4 }), conAct({ id: 'b3', codigo: 1, inmaterial: true }), conAct({ id: 'b4', codigo: 6, precio: 5, fechaBaja: '2026-03-01', motivoBaja: 'baja' })], 99999)
    expect(r.porSalir.map((x) => x.id)).toEqual(['b2'])
    expect(r.noSalen.map((x) => x.id)).toEqual(['b3', 'b4'])
  })
})

describe('API3 · bienes: una lectura que no es la lista entera no es «no hay ninguno»', () => {
  const leer = (json: unknown) => ClienteErp10.prototype.inmovilizadosEstimacion.call({ get: async () => ({ status: 200, json, txt: '' }) } as never, 99999)
  it('lista o { Datos } valen; otra forma o a medias, error', async () => {
    await expect(leer([])).resolves.toEqual([])
    await expect(leer({ Datos: [{ Codigo: 1 }] })).resolves.toHaveLength(1)
    await expect(leer(null)).rejects.toThrow(/forma esperada/)
    await expect(leer({})).rejects.toThrow(/forma esperada/)
    await expect(leer({ Datos: [{ Codigo: 1 }], ResultadosTotales: 2 })).rejects.toThrow(/una parte/)
  })
})
