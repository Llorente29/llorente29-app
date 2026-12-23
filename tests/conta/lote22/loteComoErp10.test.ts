// LOTE22 · Lo que falló en el alta en bloque de la noche del 22/12: rechazos de un momento de ERP10, suplidos y céntimos de redondeo.
// Todo INVENTADO (T11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClienteErp10, ErrorErp10, FrenoErp10 } from '../../../supabase/functions/_shared/erp10Cliente'
import { causaDe, siLasClavesValen } from '../../../supabase/functions/_shared/erp10AltaCausa'
import { recibidaCorta, sinSuplidoRecibida, suplidoDeErp10 } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { emitidaDeApi } from '../../../supabase/functions/_shared/erp10IngresosTraer'
import { comparar, deFilaErp10, gruposSinSuplido, type DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'
import { libro130, type Datos130 } from '../../../supabase/functions/_shared/erp10Cuadre130'

/** Un ERP10 que contesta al entrar lo que diga la lista, por orden (el último, para siempre). */
function cliente(respuestas: { status: number; cuerpo: unknown }[]) {
  let n = 0
  const f = vi.fn(async () => { const r = respuestas[Math.min(n++, respuestas.length - 1)]; return new Response(JSON.stringify(r.cuerpo), { status: r.status, headers: { 'content-type': 'application/json' } }) })
  const c = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'BASE_INVENTADA', codEmpresa: '101', fetch: f as unknown as typeof fetch,
    almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} },
    claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'u', password: 'codigo-inventado' }, lista: [{ companyId: 's', codEmpresa: '101', nif: 'B00000000' }],
  })
  return { c, veces: () => n }
}
const BIEN = { status: 200, cuerpo: { access_token: 'inventado', expires_in: 600 } }
const UN_400 = { status: 400, cuerpo: { error: 'algo_de_erp10', error_description: 'No se pudo abrir.' } }

describe('LOTE22 · entrar en ERP10', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const acabar = async <T>(p: Promise<T>) => { const r = p.then((v) => ({ v, e: null }), (e: unknown) => ({ v: null, e })); await vi.runAllTimersAsync(); return r }

  it('un 400 que no habla de las claves se repite y abre', async () => {
    const { c, veces } = cliente([UN_400, BIEN])
    expect((await acabar(c.entrar())).e).toBeNull()
    expect(veces()).toBe(2)
  })
  it('si sigue, a la tercera es un fallo de ERP10 (pasajero), no de las claves', async () => {
    const { c, veces } = cliente([UN_400])
    const { e } = await acabar(c.entrar())
    expect(e).toBeInstanceOf(ErrorErp10)
    expect(e).not.toBeInstanceOf(FrenoErp10)
    expect(veces()).toBe(3)
  })
  it('invalid_grant sí es de las claves, a la primera', async () => {
    const { c, veces } = cliente([{ status: 400, cuerpo: { error: 'invalid_grant' } }, BIEN])
    expect((await acabar(c.entrar())).e).toBeInstanceOf(FrenoErp10)
    expect(veces()).toBe(1)
  })
})

describe('LOTE22 · «no valen las claves» de un solo código no frena el lote', () => {
  const claves = causaDe({ status: 502, body: { error: 'ERP10 contesta 401 al leer la empresa 9301: ¿es el código correcto?' }, resultado: { company_id: null, pasos: { alta: { ok: false, n: 0 }, recibidas: { ok: false, n: 0 }, ingresos: { ok: false, n: 0 }, bienes: { ok: false, n: 0 } }, avisos: [] } } as unknown as Parameters<typeof causaDe>[0])
  it('si otro código abre o no se sabe, pasajero; si ERP10 dice lo mismo del otro, las claves', () => {
    expect(claves).toMatchObject({ causa: 'erp10_claves' })
    expect(siLasClavesValen(claves, 'abre')).toMatchObject({ tipo: 'fallo', causa: 'erp10_5xx', pasajero: true })
    expect(siLasClavesValen(claves, 'no_se_sabe')).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(siLasClavesValen(claves, 'no')).toBe(claves)
  })
})

const RECIBIDA = {
  Ejercicio: 2031, Actividad: 1, Numero: 7, Fecha: 20310510, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000000', NumeroFactura: 'P-7', TipoFactura: 1,
  Base1: 100, Iva1: 21, Cuota1: 21, GrupoGastos: '14', ImporteGasto1: 100, Total: 121,
}
describe('LOTE22 · el suplido de una recibida', () => {
  const conSuplido = { ...RECIBIDA, GrupoGastos2: '29', ImporteGasto2: 8.5, Total: 129.5 }
  it('no se reparte como gasto: ni al traerla ni en el cuadre', () => {
    const { fila } = recibidaCorta(conSuplido)
    expect(fila).toMatchObject({ grupo: '14', total: 129.5, gasto: null })
    expect(fila).not.toHaveProperty('grupos')
    const d = deFilaErp10('recibida', conSuplido)!
    expect(d.grupo).toBe('14')
    expect(d.grupos).toBeUndefined()
  })
  it('un reparto normal en dos grupos sigue igual', () => {
    const { fila } = recibidaCorta({ ...RECIBIDA, ImporteGasto1: 60, GrupoGastos2: '15', ImporteGasto2: 40 })
    expect(fila?.grupos).toEqual([{ grupo: '14', importe: 60 }, { grupo: '15', importe: 40 }])
  })
  it('un céntimo de redondeo del total no quita ningún grupo; un suplido en un grupo que computa sigue contando', () => {
    const g = [{ g: '14', imp: 60 }, { g: '15', imp: 40 }]
    expect(sinSuplidoRecibida(g, 10000, 1)).toEqual({ grupos: g, fueraDelGasto: 0 })
    expect(sinSuplidoRecibida([{ g: '14', imp: 100 }, { g: '15', imp: 8.5 }], 10000, 850)).toEqual({ grupos: [{ g: '14', imp: 100 }], fueraDelGasto: 0 })
    expect(sinSuplidoRecibida([{ g: '14', imp: 100 }, { g: '29', imp: 8.5 }], 10000, 850).fueraDelGasto).toBe(850)
    expect(sinSuplidoRecibida([{ g: '14', imp: 100 }, { g: '29', imp: 8.5 }], 10000, 851).fueraDelGasto).toBe(850)
  })
  it('si el gasto y el suplido valen lo mismo, se quita el que no computa, vaya donde vaya', () => {
    expect(sinSuplidoRecibida([{ g: '29', imp: 50 }, { g: '14', imp: 50 }], 5000, 5000)).toEqual({ grupos: [{ g: '14', imp: 50 }], fueraDelGasto: 5000 })
  })
})

const EMITIDA = {
  Ejercicio: 2031, Actividad: 1, Numero: 4, Fecha: 20310510, NombreCliente: 'CLIENTE INVENTADO', CifCliente: 'B00000000', NumeroFactura: 'F-4', TipoFactura: 1, Clave340: 0,
  Base1: 100, Iva1: 21, Cuota1: 21, GrupoIngresos: '01', ImporteIngreso1: 100, Total: 121,
}
const datos: Datos130 = {
  regimen: 'directa_simplificada', ingresos: new Map([['01', true], ['07', true], ['08', true]]), gastos: new Map(), rendimientoAnterior: null, amortizacionAnual: 0,
  bienes: [], anioEnCurso: 2031, personal: [], presentados: [],
}
const ingresos = (f: Record<string, unknown>) => libro130([deFilaErp10('emitida', f)!], datos, 2031, 2).ingresosComputables

describe('LOTE22 · el suplido y los céntimos de una emitida', () => {
  const conSuplido = { ...EMITIDA, GrupoIngresos2: '08', ImporteIngreso2: 30, Total: 151 }
  it('el suplido es lo que los grupos pasan de la base, esté en el grupo que esté', () => {
    expect(suplidoDeErp10(10000, 13000, 3000)).toBe(3000)
    expect(suplidoDeErp10(10000, 13000, 2997)).toBe(3000)
    expect(emitidaDeApi(conSuplido).fila?.suplido).toBe(30)
    expect(ingresos(conSuplido)).toBe(13000)
    expect(gruposSinSuplido(deFilaErp10('emitida', conSuplido)!)).toBeUndefined()
  })
  it('los céntimos que le sobran o faltan al total no son ingreso ni suplido', () => {
    const redondeo = { ...EMITIDA, Total: 120.97 }
    expect(emitidaDeApi(redondeo).fila?.suplido).toBe(0)
    expect(deFilaErp10('emitida', redondeo)).toMatchObject({ suplido: 0 } satisfies Partial<DocCuadre>)
    expect(ingresos(redondeo)).toBe(10000)
  })
  it('si el total no confirma lo que dicen los grupos, no hay suplido: ni se inventa ni se tapa', () => {
    expect(suplidoDeErp10(10000, 13000, 0)).toBeNull()
    expect(suplidoDeErp10(10000, 9000, 0)).toBeNull()
    const f = { ...EMITIDA, GrupoIngresos2: '08', ImporteIngreso2: 30 }
    expect(emitidaDeApi(f).fila?.suplido).toBe(0)
    expect(gruposSinSuplido(deFilaErp10('emitida', f)!)).toHaveLength(2)
    expect(ingresos(f)).toBe(10000)
  })
  it('DIF10 · si los grupos suman justo la base, no hay suplido aunque el total esté mal puesto', () => {
    expect(suplidoDeErp10(10000, 10000, 14)).toBe(0)
    const malTotal = { ...EMITIDA, Total: 121.25 }, abonoMal = { ...EMITIDA, Total: -121 }
    for (const f of [malTotal, abonoMal]) {
      expect(emitidaDeApi(f).fila?.suplido).toBe(0)
      expect(deFilaErp10('emitida', f)).toMatchObject({ suplido: 0 })
      expect(ingresos(f)).toBe(10000)
    }
  })
  it('DIF10 · el suplido en el grupo 10 no es ingreso, pero se guarda y se compara', () => {
    const f = { ...EMITIDA, GrupoIngresos2: '10', ImporteIngreso2: 30, Total: 151 }
    const fila = emitidaDeApi(f).fila!
    expect(fila).toMatchObject({ grupo: '01', suplido: 30, suplido_no_computa: true })
    expect(fila.grupos).toBeUndefined()
    expect(emitidaDeApi(conSuplido).fila).not.toHaveProperty('suplido_no_computa')
    const erp = deFilaErp10('emitida', f)!
    expect(erp).toMatchObject({ grupo: '01', suplido: 3000, suplidoNoComputa: true })
    expect(gruposSinSuplido(erp)).toBeUndefined()
    expect(ingresos(f)).toBe(10000)
    const sumied: DocCuadre = { ...erp, docId: 'x' }
    expect(comparar([sumied], [erp])).toEqual([])
    expect(comparar([{ ...sumied, suplido: 0 }], [erp]).map((d) => [d.campo, d.diferencia])).toEqual([['suplido', -3000]])
    // Primero el suplido y detrás la base: el grupo de la factura es el de la base.
    expect(emitidaDeApi({ ...EMITIDA, GrupoIngresos: '10', ImporteIngreso1: 30, GrupoIngresos2: '01', ImporteIngreso2: 100, Total: 151 }).fila?.grupo).toBe('01')
    // Con el total mal puesto, en dos huecos, en un abono con los grupos en positivo y solo de suplido: lo dice el grupo.
    expect(emitidaDeApi({ ...f, Total: 121 }).fila).toMatchObject({ suplido: 30, suplido_no_computa: true })
    expect(ingresos({ ...f, Total: 151.14 })).toBe(10000)
    expect(emitidaDeApi({ ...f, ImporteIngreso2: 20, GrupoIngresos3: '10', ImporteIngreso3: 10 }).fila).toMatchObject({ grupo: '01', suplido: 30 })
    const abono = { ...f, Base1: -100, Cuota1: -21, Total: -151 }
    expect(emitidaDeApi(abono).fila).toMatchObject({ suplido: -30, suplido_no_computa: true })
    expect(ingresos(abono)).toBe(-10000)
    const solo = { ...EMITIDA, Base1: 0, Cuota1: 0, GrupoIngresos: '10', ImporteIngreso1: 30, Total: 30 }
    expect(emitidaDeApi(solo).fila).toMatchObject({ grupo: '01', suplido: 30, suplido_no_computa: true })
    expect(ingresos(solo)).toBe(0)
    // El 10 con la base dentro no es un suplido: sigue con su grupo, y la traída dice que no existe.
    expect(emitidaDeApi({ ...EMITIDA, GrupoIngresos: '10' }).fila?.grupo).toBe('10')
  })
  it('DIF10 · una emitida anulada (todo a 0) y sin grupo entra en el 01; con algún importe, sigue sin grupo', () => {
    const anulada = { ...EMITIDA, Base1: 0, Cuota1: 0, GrupoIngresos: '', ImporteIngreso1: 0, Total: 0 }
    expect(emitidaDeApi(anulada).fila?.grupo).toBe('01')
    expect(deFilaErp10('emitida', anulada)?.grupo).toBe('01')
    expect(emitidaDeApi({ ...EMITIDA, GrupoIngresos: '', ImporteIngreso1: 0 }).fila?.grupo).toBeNull()
  })
  it('un abono con su grupo en positivo resta, como siempre; con suplido y el signo bien, también', () => {
    const abono = { ...EMITIDA, Base1: -100, Cuota1: -21, Total: -121 }
    expect(emitidaDeApi(abono).fila?.suplido).toBe(0)
    expect(ingresos(abono)).toBe(-10000)
    expect(emitidaDeApi({ ...abono, ImporteIngreso1: -100, GrupoIngresos2: '08', ImporteIngreso2: -30, Total: -151 }).fila?.suplido).toBe(-30)
  })
  it('el cuadre dice el suplido que solo está en ERP10', () => {
    const erp = deFilaErp10('emitida', conSuplido)!
    const sumied: DocCuadre = { ...erp, grupos: undefined, docId: 'x' }
    expect(comparar([{ ...sumied, suplido: 0 }], [erp]).map((d) => [d.campo, d.diferencia])).toEqual([['suplido', -3000]])
    expect(comparar([sumied], [erp])).toEqual([])
  })
  it('si los grupos de ERP10 no suman la base ni la base más el suplido, el cuadre lo dice', () => {
    const f = { ...EMITIDA, ImporteIngreso1: 90 }, sumied: DocCuadre = { ...deFilaErp10('emitida', EMITIDA)!, docId: 'x' }
    expect(comparar([sumied], [deFilaErp10('emitida', f)!]).map((d) => [d.campo, d.valor_sumied, d.valor_erp10])).toEqual([['importe_grupos', '10000', '9000']])
    const abono = { ...EMITIDA, Base1: -100, Cuota1: -21, Total: -121 }
    expect(comparar([{ ...deFilaErp10('emitida', { ...abono, ImporteIngreso1: -100 })!, docId: 'x' }], [deFilaErp10('emitida', abono)!])).toEqual([])
  })
  it('el suplido se quita de su grupo, no del 07 si el 07 es de la base; y el grupo de la factura es el de la base', () => {
    const tres = deFilaErp10('emitida', { ...EMITIDA, ImporteIngreso1: 50, GrupoIngresos2: '07', ImporteIngreso2: 50, GrupoIngresos3: '08', ImporteIngreso3: 20, Total: 141 })!
    expect(gruposSinSuplido(tres)).toEqual([{ grupo: '01', importe: 5000 }, { grupo: '07', importe: 5000 }])
    expect(deFilaErp10('emitida', { ...EMITIDA, GrupoIngresos: '08', ImporteIngreso1: 30, GrupoIngresos2: '01', ImporteIngreso2: 100, Total: 151 })?.grupo).toBe('01')
  })
  it('sin importe en los grupos (no se sabe), el suplido se sigue calculando del total', () => {
    expect(ingresos({ ...EMITIDA, ImporteIngreso1: 0, Total: 151 })).toBe(13000)
  })
})
