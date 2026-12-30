// tests/unit/modules/conta/erp10/ventasPapel.test.ts
// VEN2 · La venta que llega en papel va a ERP10 una sola vez, copiando de las anteriores lo que el papel no dice. Todo inventado.
import { describe, expect, it } from 'vitest'
import { mandarVenta, prepararVenta, yaEsta, type VentaLeida } from '../../../../../supabase/functions/_shared/erp10VentasPapel'

const venta = (x: Partial<VentaLeida> = {}): VentaLeida => ({
  numero: 'A-000071', fecha: '2026-12-02', base: 100, cuota: 21, total: 121, tipos: [{ tipo: 21, base: 100, cuota: 21, recargo: 0 }], retencion: null,
  destinatario: { nif: 'B00000018', nombre: 'Cliente Inventado, S.L.' }, ...x,
})
const fila = (x: Record<string, unknown> = {}) => ({
  Ejercicio: 2026, Actividad: 1, Numero: 27, NumeroFactura: '0027', Fecha: 20261127, NombreCliente: 'CLIENTE INVENTADO SL', CifCliente: 'B00000018', GrupoIngresos: '01', ConceptoIngreso: 'INGRESOS DE EXPLOTACIÓN',
  Base1: 50, Iva1: 21, Cuota1: 10.5, Total: 60.5, TipoFactura: 1, Clave340: 1, ...x,
})
const o = { empresa: 99999, hoy: '2026-12-30' }
const sinIva = (x: Partial<VentaLeida> = {}) => venta({ cuota: 0, total: 100, tipos: [{ tipo: 0, base: 100, cuota: 0 }], ...x })
const bien = (r: ReturnType<typeof prepararVenta>) => { if ('porque' in r) throw new Error(r.porque); return r }
const porque = (v: VentaLeida, filas = [fila()]) => { const r = prepararVenta(v, filas, o); return 'porque' in r ? r.porque : null }

describe('yaEsta (regla de oro)', () => {
  const ver = (v: VentaLeida, f: Record<string, unknown>, otras: string[] = []) => yaEsta(v, Math.round(Number(v.total) * 100), [fila(f)], otras)
  const igual = { Total: 121, Fecha: 20261202, NumeroFactura: 'x' } // el mismo día y el mismo total que venta()
  it('el mismo número, aunque se escriba con otros ceros', () => {
    expect(ver(venta(), { ...igual, NumeroFactura: 'A-71' })).toMatchObject({ suya: true, numero: 27 })
    expect(ver(venta({ numero: '000-0099' }), { ...igual, NumeroFactura: '0099' })).toMatchObject({ suya: true })
    expect(ver(venta({ numero: 'X-0012' }), { ...igual, NumeroFactura: 'X-12' })).toMatchObject({ suya: true })
  })
  it('el mismo número con otro total, otro cliente, o dos veces: la mira una persona', () => {
    expect(ver(venta(), { NumeroFactura: 'A-000071', Total: 90 })).toMatchObject({ suya: false })
    expect(ver(venta(), { NumeroFactura: 'A-000071', Total: 121, CifCliente: 'B00000026', NombreCliente: 'OTRO' })).toMatchObject({ suya: false })
    expect(yaEsta(venta(), 12100, [fila({ NumeroFactura: 'A-71', Total: 121 }), fila({ NumeroFactura: 'A-71', Total: 121, Numero: 28 })])).toMatchObject({ suya: false })
  })
  it('importada con otro número: mismo total y número corto, o mismo cliente en fechas cercanas', () => {
    expect(ver(venta({ numero: 'ZZ2026/099' }), { NumeroFactura: '099', Total: 121, CifCliente: 'B00000026', Fecha: 20260101 })).toMatchObject({ suya: false })
    expect(ver(venta(), { NumeroFactura: 'DICIEMBRE', Total: 121, Fecha: 20261215 })).toMatchObject({ suya: false })
    expect(ver(venta(), { NumeroFactura: 'DICIEMBRE', Total: 121, Fecha: 20260615 })).toBeNull()
  })
  it('con el número mal tecleado, el mismo día y el mismo total: se para, sea cual sea el cliente', () => {
    expect(ver(venta({ numero: '0098' }), { ...igual, NumeroFactura: '0089' })).toMatchObject({ suya: false })
    expect(ver(venta({ numero: '98' }), { ...igual, NumeroFactura: '27', CifCliente: 'B00000026', NombreCliente: 'OTRO' })).toMatchObject({ suya: false })
  })
  it('un N.I.F. escrito distinto no la esconde: basta el nombre, y el prefijo ES no cuenta', () => {
    const cerca = { Total: 121, Fecha: 20261203, NumeroFactura: 'DIC' }
    expect(ver(venta(), { ...cerca, CifCliente: 'B00000081' })).toMatchObject({ suya: false })
    expect(ver(venta(), { ...cerca, CifCliente: 'ESB00000018', NombreCliente: 'ESCRITO DE OTRA FORMA' })).toMatchObject({ suya: false })
    expect(ver(venta(), { ...cerca, CifCliente: 'B00000026', NombreCliente: 'OTRO' })).toBeNull()
  })
  it('el mismo número con otra fecha: la mira una persona (quien numera desde 1 cada mes)', () => {
    expect(ver(venta({ numero: '1' }), { NumeroFactura: '1', Total: 121, Fecha: 20261002 })).toMatchObject({ suya: false })
  })
  it('dos facturas iguales son dos si está el papel de la otra, o si van con sus fechas', () => {
    expect(ver(venta({ numero: '0099' }), { ...igual, NumeroFactura: '0098', Fecha: 20261201 }, ['0098'])).toBeNull()
    expect(ver(venta({ numero: '0099' }), { ...igual, NumeroFactura: '0098', CifCliente: 'B00000026', NombreCliente: 'OTRO' }, ['0098'])).toBeNull()
    // El mismo papel dos veces, uno con el número mal leído: mismo cliente, día y total. Solo si alguien ha visto que son dos.
    expect(ver(venta({ numero: '0099' }), { ...igual, NumeroFactura: '0098' }, ['0098'])).toMatchObject({ suya: false })
    expect(yaEsta(venta({ numero: '0099' }), 12100, [fila({ ...igual, NumeroFactura: '0098' })], ['0098'], true)).toBeNull()
    expect(yaEsta(venta({ numero: 'ZZ2026/099' }), 12100, [fila({ ...igual, NumeroFactura: '099' })], [], true)).toMatchObject({ suya: false })
    expect(ver(venta({ numero: '0099' }), { NumeroFactura: '27', Total: 121, Fecha: 20261201 })).toMatchObject({ suya: false })
    expect(ver(venta({ numero: '0099' }), { NumeroFactura: '0098', Total: 121, Fecha: 20261102 })).toBeNull()
    expect(ver(venta({ numero: '0099' }), { NumeroFactura: '0100', Total: 121, Fecha: 20261102 })).toMatchObject({ suya: false })
    expect(ver(venta({ numero: '12/26' }), { NumeroFactura: '12.1/26', Total: 90 })).toBeNull()
  })
})

describe('prepararVenta', () => {
  it('con I.V.A.: 1 y 1, y el grupo y la actividad de las suyas', () => {
    const r = bien(prepararVenta(venta(), [fila({ GrupoIngresos: '07', ConceptoIngreso: 'OTROS INGRESOS', Actividad: 5 })], o))
    expect(r.cuerpo).toMatchObject({ Empresa: 99999, Ejercicio: 2026, Fecha: 20261202, NumeroFactura: 'A-000071', TipoFactura: 1, Clave340: 1, GrupoIngresos: '07', Actividad: 5, Total: 121, NombreCliente: 'CLIENTE INVENTADO, S.L.', IncluirEn347: true })
    expect(bien(prepararVenta(venta(), [fila({ IncluirEn347: false })], o)).cuerpo.IncluirEn347).toBe(false)
  })
  it('un cliente nuevo va al grupo de siempre, no al de la última', () => {
    const otro = { CifCliente: 'B00000026', NombreCliente: 'OTRO' }
    const r = bien(prepararVenta(venta(), [fila({ ...otro, GrupoIngresos: '07', Fecha: 20261201, Numero: 9 }), fila(otro), fila({ ...otro, Numero: 26 })], o))
    expect(r.cuerpo).toMatchObject({ GrupoIngresos: '01', ConceptoIngreso: 'INGRESOS DE EXPLOTACIÓN' })
  })
  it('la retención: 15 y 7 tipo 1, el 1 de módulos tipo 5, otra como la de antes o nada', () => {
    const con = (pct: number) => venta({ retencion: { tipo: pct, importe: pct }, total: 121 - pct })
    expect(bien(prepararVenta(con(15), [fila()], o)).cuerpo.TipoRetencion).toBe(1)
    expect(bien(prepararVenta(con(1), [fila()], o)).cuerpo).toMatchObject({ TipoRetencion: 5, CuotaRetencion: 1, Total: 120 })
    expect(porque(con(19))).toMatch(/tipo de retención/)
    expect(bien(prepararVenta(con(19), [fila({ PorcentajeRetencion: 19, CuotaRetencion: 9.5, TipoRetencion: 2 })], o)).cuerpo.TipoRetencion).toBe(2)
  })
  it('sin I.V.A.: como las suyas; y si el cliente es nuevo y las demás no van todas igual, no se adivina', () => {
    const exenta = { Cuota1: 0, Iva1: 0, Total: 50 }
    expect(bien(prepararVenta(sinIva(), [fila({ ...exenta, TipoFactura: 7, Clave340: 2 })], o)).cuerpo).toMatchObject({ TipoFactura: 7, Clave340: 2, Cuota1: 0 })
    expect(porque(sinIva())).toMatch(/No lleva I.V.A./)
    expect(porque(sinIva(), [fila({ ...exenta, TipoFactura: 7, CifCliente: 'B00000026', NombreCliente: 'OTRO' }), fila({ ...exenta, CifCliente: 'B00000034', NombreCliente: 'OTRO MAS' })])).toMatch(/No lleva I.V.A./)
    expect(bien(prepararVenta(sinIva({ destinatario: { nif: null, nombre: 'Cliente Inventado' } }), [fila({ ...exenta, CifCliente: '', TipoFactura: 7 })], o)).cuerpo).toMatchObject({ TipoFactura: 7, CifCliente: '' })
  })
  it('el céntimo de redondeo del papel: va el total que cuadra', () => {
    expect(bien(prepararVenta(venta({ base: 10.05, cuota: 2.11, total: 12.15, tipos: [{ tipo: 21, base: 10.05, cuota: 2.11 }] }), [fila()], o)).cuerpo.Total).toBe(12.16)
    expect(porque(venta({ total: 121.05 }))).toMatch(/total del papel/)
  })
  it('para lo que no toca o no se sabe', () => {
    expect(porque(venta({ fecha: '2026-09-30' }))).toMatch(/01\/10\/2026/)
    expect(porque(venta({ fecha: '2026-12-31' }))).toMatch(/no ha llegado/)
    expect(porque(venta({ moneda: 'USD' }))).toMatch(/moneda/)
    expect(porque(venta({ queEs: 'presupuesto' }))).toMatch(/No es una factura/)
    expect(porque(venta({ queEs: 'factura' }))).toBeFalsy()
    expect(porque(venta({ numero: null }))).toMatch(/número/)
    expect(porque(venta({ destinatario: { nif: null, nombre: 'Cliente Inventado' } }))).toMatch(/N.I.F./)
    expect(porque(venta({ cuota: 20, total: 120, tipos: [{ tipo: 21, base: 100, cuota: 20 }] }))).toMatch(/cuota/)
    expect(porque(venta(), [])).toMatch(/ninguna venta/)
    expect(porque(venta({ destinatario: { nif: 'B00000034', nombre: 'Uno nuevo' } }), [fila(), fila({ Actividad: 2, Numero: 3 })])).toMatch(/varias actividades/)
  })
})

describe('mandarVenta', () => {
  const PDF = new TextEncoder().encode('%PDF-1.4 inventado')
  const erp = (filas: Record<string, unknown>[], x: { falla?: boolean; entraYFalla?: boolean; repite?: boolean; cambia?: Record<string, unknown>; conPdf?: boolean } = {}) => {
    const hecho = { altas: 0, pdf: 0 }
    return { hecho, puerto: {
      todas: async () => [...filas, ...(x.repite ? [filas[0]] : [])] as never[],
      altaEmitidaEstimacion: async (c: Record<string, unknown>) => { hecho.altas++; if (x.falla) throw new Error('ERP10 no contesta'); filas.push({ ...c, ...x.cambia }); if (x.entraYFalla) throw new Error('ERP10 tarda'); return c },
      subirPdfEmitidaEstimacion: async () => { hecho.pdf++; return { status: 200, motivo: null } },
      pdfEmitidaEstimacion: async () => (x.conPdf ? { status: 200, bytes: 10, motivo: null } : { status: 500, bytes: 0, motivo: 'no hay' }),
    } as never }
  }
  const op = { ...o, pdf: async () => PDF, reintento: false, antes: async () => {}, pausaMs: 0 }
  it('escribe con el Numero siguiente de su actividad, relee y sube el PDF', async () => {
    const e = erp([fila(), fila({ Actividad: 2, Numero: 90, CifCliente: 'B00000026', NombreCliente: 'OTRO' })])
    expect(await mandarVenta(e.puerto, venta(), op)).toEqual({ estado: 'entrada', numero: 28, actividad: 1, sinPdf: false })
    expect(e.hecho).toEqual({ altas: 1, pdf: 1 })
  })
  it('dos veces seguidas, una sola alta', async () => {
    const e = erp([fila()])
    await mandarVenta(e.puerto, venta(), op)
    expect((await mandarVenta(e.puerto, venta(), op)).estado).toBe('ya_estaba')
    expect(await mandarVenta(e.puerto, venta(), { ...op, reintento: true })).toMatchObject({ estado: 'entrada', numero: 28, sinPdf: false })
    expect(e.hecho.altas).toBe(1)
  })
  it('la dudosa no se escribe', async () => {
    const e = erp([fila({ NumeroFactura: 'DICIEMBRE', Total: 121 })])
    expect((await mandarVenta(e.puerto, venta(), op)).estado).toBe('parada')
    expect(e.hecho.altas).toBe(0)
  })
  it('la que ERP10 guarda distinta se para y lo dice; la que no contesta, vuelve', async () => {
    expect(await mandarVenta(erp([fila()], { cambia: { Total: 999 } }).puerto, venta(), op)).toMatchObject({ estado: 'parada', numero: 28 })
    expect((await mandarVenta(erp([fila()], { falla: true }).puerto, venta(), op)).estado).toBe('fallo')
  })
  it('una lectura con filas repetidas no vale: puede faltar la buscada', async () => {
    const e = erp([fila()], { repite: true })
    expect((await mandarVenta(e.puerto, venta(), op)).estado).toBe('fallo')
    expect(e.hecho.altas).toBe(0)
  })
  it('entra y ERP10 no contesta: la vuelta siguiente la encuentra, la compara y no la repite', async () => {
    const bien1 = erp([fila()], { entraYFalla: true })
    expect((await mandarVenta(bien1.puerto, venta(), op)).estado).toBe('fallo')
    expect(await mandarVenta(bien1.puerto, venta(), { ...op, reintento: true })).toMatchObject({ estado: 'entrada', numero: 28 })
    expect(bien1.hecho.altas).toBe(1)
    for (const cambia of [{ GrupoIngresos: '07' }, { Total: 999 }]) {
      const mal = erp([fila()], { entraYFalla: true, cambia })
      await mandarVenta(mal.puerto, venta(), op)
      expect(await mandarVenta(mal.puerto, venta(), { ...op, reintento: true })).toMatchObject({ estado: 'parada', numero: 28 })
      expect(mal.hecho.altas).toBe(1)
    }
  })
  it('si otro ha cogido su Numero entre medias, se dice', async () => {
    const e = erp([fila()], { cambia: { Numero: 29 } })
    expect(await mandarVenta(e.puerto, venta(), op)).toMatchObject({ estado: 'parada', numero: 29, motivo: expect.stringMatching(/Numero/) })
    expect(e.hecho.pdf).toBe(0)
  })
  it('si no se puede apuntar que sale, no se escribe', async () => {
    const e = erp([fila()])
    expect((await mandarVenta(e.puerto, venta(), { ...op, antes: async () => { throw new Error('la base no contesta') } })).estado).toBe('fallo')
    expect(e.hecho.altas).toBe(0)
  })
})
