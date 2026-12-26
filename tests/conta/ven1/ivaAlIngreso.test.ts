// VEN1 (26/12) · La venta de quien no deduce en ERP10: su grupo lleva la base y el 06 «IVA devengado», su I.V.A., que cuenta como ingreso. Los
// grupos sumaban el total y Sumied la dejaba fuera. Y la compra con tramos de signo contrario en el cuadre. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { emitidaDeApi } from '../../../supabase/functions/_shared/erp10IngresosTraer'
import { sinIvaEnIngresos } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { librosDelFichero } from '../../../supabase/functions/_shared/erp10Libros'
import { nombreDeCampo, valorEnPalabras } from '../../../src/modules/conta/erp10/cuadreVista'
import { comparar, deFilaErp10 } from '../../../supabase/functions/_shared/erp10Cuadre'
import { casillas303Libro } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { libro130, type Datos130 } from '../../../supabase/functions/_shared/erp10Cuadre130'
import { traidaParaElLibro } from '../../../supabase/functions/_shared/erp10CuadreSumied'
import { armarLibro, type FacturaParaLibro, type Grupo } from '../../../supabase/functions/_shared/estimacion/libro'
import { rendimientoRenta } from '../../../supabase/functions/_shared/estimacion/renta'
import { cuentaResultados } from '../../../src/modules/conta/estimacion/listados'

// 20,91 al 21 %: ERP10 lleva 20,91 al 01 y 4,39 al 06.
const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2031, Actividad: 1, Numero: 7, Fecha: 20311130, NombreCliente: 'CLIENTE INVENTADO', CifCliente: 'B00000000', NumeroFactura: 'INV-7', TipoFactura: 1,
  GrupoIngresos: '01', ImporteIngreso1: 20.91, GrupoIngresos2: '06', ImporteIngreso2: 4.39, Base1: 20.91, Iva1: 21, Cuota1: 4.39, Total: 25.3, ...o,
})
const ABONO = { ImporteIngreso1: -20.91, ImporteIngreso2: -4.39, Base1: -20.91, Cuota1: -4.39, Total: -25.3 }
const datos: Datos130 = {
  regimen: 'directa_simplificada', ingresos: new Map([['01', true], ['02', true], ['06', true]]), gastos: new Map([['18', true]]),
  rendimientoAnterior: null, amortizacionAnual: 0, bienes: [], anioEnCurso: 2031, personal: [], presentados: [],
}

describe('VEN1 · lo que se manda a la base', () => {
  it('el 06 no es base: sale del reparto y va aparte; el abono, con su signo', () => {
    const f = emitidaDeApi(fila()).fila!
    expect(f).toMatchObject({ grupo: '01', iva_ingreso: 4.39, total: 25.3, suplido: 0 })
    expect(f.grupos).toBeUndefined()
    expect(emitidaDeApi(fila(ABONO)).fila).toMatchObject({ grupo: '01', iva_ingreso: -4.39, total: -25.3 })
  })
  it('con recargo, el 06 lleva los dos', () => {
    expect(emitidaDeApi(fila({ CuotaRecargo1: 1.09, ImporteIngreso2: 5.48, Total: 26.39 })).fila).toMatchObject({ grupo: '01', iva_ingreso: 5.48, recargo: 1.09 })
  })
  it('una normal no cambia', () => {
    const f = emitidaDeApi(fila({ GrupoIngresos2: null, ImporteIngreso2: 0 })).fila!
    expect(f.grupo).toBe('01')
    expect('iva_ingreso' in f).toBe(false)
  })
  it('repartida en dos grupos además del 06: quedan los dos, que suman la base', () => {
    const f = emitidaDeApi(fila({ ImporteIngreso1: 10.91, GrupoIngresos3: '02', ImporteIngreso3: 10 })).fila!
    expect(f.grupos).toEqual([{ grupo: '01', importe: 10.91 }, { grupo: '02', importe: 10 }])
    expect(f.iva_ingreso).toBe(4.39)
  })
  it('del fichero de ERP10, igual que de la API', () => {
    const r = { ANO: 2031, EMP: 1, ACT: 1, NUM: 7, FEC: 20311130, CLI: 1, NUMFAC: 'INV-7', BAS1: 20.91, IVA1: 21, CUO1: 4.39, TOT: 25.3, ING: '01', IMPI1: 20.91, ING2: '06', IMPI2: 4.39 }
    const de = (o: object) => librosDelFichero((n) => (n === '009' ? [{ ...r, ...o }] : [])).emitidas[0]
    expect(de({})).toMatchObject({ grupo: '01', iva_ingreso: 4.39 })
    expect(de({}).grupos).toBeUndefined()
    expect('iva_ingreso' in de({ ING2: '', IMPI2: 0 })).toBe(false)
  })
  it('si no cuadra al céntimo, tal cual: la base la para', () => {
    const f = emitidaDeApi(fila({ ImporteIngreso2: 4.38 })).fila!
    expect('iva_ingreso' in f).toBe(false)
    expect(f.grupos).toHaveLength(2)
    expect(sinIvaEnIngresos([{ g: '06', imp: 439 }], 0, 439).ivaIngreso).toBeNull()
  })
})

describe('VEN1 · el cuadre con ERP10', () => {
  it.each([['factura', {}, 1], ['abono', ABONO, -1]])('%s: el 303 la declara como siempre y el 130 cuenta la base y el I.V.A.', (_, o, s) => {
    const d = deFilaErp10('emitida', fila(o))!
    expect(d).toMatchObject({ grupo: '01', ivaIngreso: s * 439, suplido: 0 })
    expect(casillas303Libro([d], [], 2031, 4)).toEqual(casillas303Libro([{ ...d, ivaIngreso: undefined }], [], 2031, 4))
    expect(libro130([d], datos, 2031, 4).ingresosComputables).toBe(s * 2530)
  })
  it('lo guardado en Sumied es lo mismo que ERP10; sin el I.V.A. al ingreso sale como diferencia', () => {
    const e = deFilaErp10('emitida', fila())!
    expect(comparar([e], [e])).toEqual([])
    expect(comparar([{ ...e, ivaIngreso: undefined }], [e]).map((x) => x.campo)).toContain('iva_ingreso')
    expect(traidaParaElLibro({ id: 't1', ejercicio: 2031, numero: 7, factura: 'INV-7', fecha: '2031-11-30', base: 20.91, iva: 4.39, recargo: 0, retencion: 0, total: 25.3, tramos: [], iva_ingreso: 4.39 }).ivaIngreso).toBe(439)
  })
  it('la pantalla del cuadre lo dice con palabras y en euros', () => {
    expect(nombreDeCampo('iva_ingreso')).toBe('I.V.A. que cuenta como ingreso')
    expect(valorEnPalabras('439', 'iva_ingreso', 1)).toContain('4,39')
    expect(valorEnPalabras('-272', 'iva_gasto', 1)).toContain('2,72')
  })
  it('una compra con descuento: la cuota va con su signo en los tramos y resta en la 29', () => {
    const d = deFilaErp10('recibida', { Ejercicio: 2031, Actividad: 1, Numero: 9, Fecha: 20311015, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000000', NumeroFactura: 'INV-9', TipoFactura: 1,
      GrupoGastos: '18', Base1: 170.21, Iva1: 10, Cuota1: 15.21, Base2: -85.36, Iva2: 21, Cuota2: -17.93, Total: 82.13 })!
    expect(casillas303Libro([], [d], 2031, 4)).toMatchObject({ '28': 8485, '29': -272 })
  })
})

describe('VEN1 · el libro, la cuenta de resultados y la Renta', () => {
  const g = (codigo: string, tipoOficial: string): Grupo => ({ codigo, descripcion: `GRUPO ${codigo}`, tipoOficial, casilla130: '01', noComputa: false })
  const grupos = [g('01', 'Ingresos de explotación'), g('06', 'IVA devengado')]
  const act = { id: 'a1', numero: 1, descripcion: 'ACTIVIDAD', grupoIngresos: '01', grupoGastos: '18' }
  const f: FacturaParaLibro = { id: 'v1', fecha: '2031-11-30', numero: 'INV-7', serie: '', tercero: 'CLIENTE INVENTADO', nif: 'B00000000', base: 2091, iva: 439, retencion: 0, total: 2530, concepto: '', ivaIngreso: 439 }
  const armar = (tipo: 'ingresos' | 'gastos', facturas: FacturaParaLibro[]) => armarLibro({
    tipo, facturas, otros: [], puestos: new Map(facturas.map((x) => [x.id, { grupo: '01', actividadId: 'a1', quien: 'ERP10' }])),
    actividades: [act], reglas: { porSerie: {}, actividadPorDefecto: null }, grupos,
  })
  const l = armar('ingresos', [f, { ...f, id: 'v2', ivaIngreso: undefined }])
  it('una sola factura en el libro, y los grupos suman lo que computa', () => {
    expect(l.computable).toBe(2530 + 2091)
    expect(l.porGrupo.map((x) => [x.grupo, x.n, x.base, x.computa])).toEqual([['01', 2, 4182, 4182], ['06', 0, 0, 439]])
  })
  it('la cuenta de resultados y la Renta (0171 y 0176) dan lo mismo que la 01 del 130', () => {
    const t4 = cuentaResultados(l, armar('gastos', [])).porTrimestre.find((x) => x.trimestre === 4)
    expect(t4).toMatchObject({ ingresos: l.computable })
    const r = rendimientoRenta({ regimen: 'directa_simplificada', ejercicio: 2031, actividades: [act], ingresos: l.anotaciones, gastos: [], gruposIngresos: grupos, gruposGastos: [],
      amortizacionTecleada: new Map(), del130: { ingresos: l.computable, gastosSinDificil: 0 } })
    expect(r.actividades[0].casillas).toMatchObject({ '0171': 4182, '0176': 439, '0180': 4621 })
    expect(r.cuadre130.cuadra).toBe(true)
    expect(r.noComputan).toEqual([])
  })
})
