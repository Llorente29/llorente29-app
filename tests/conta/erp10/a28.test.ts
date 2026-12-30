// tests/conta/erp10/a28.test.ts — A28 (05/12) · Las recibidas con retención, por la conexión con ERP10, con lo medido en el ERP10
// de QBO INTEGRITY («Mirar una factura de ERP10», solo leyendo): 2026/2/385 (módulos, 1 %: TipoRetencion 5, 47510001) y
// 2026/2/368 (profesionales, 15 %: TipoRetencion 1, 47510015); TotalFactura = bases + cuotas − retención. Con las cifras
// exactas de las cuatro de noviembre que estaban paradas. La inversión del sujeto pasivo (HUB STRIPE-1261) sigue sin salir
// hasta medirla. Y «Mirar»: nunca se queda colgado (la 2026/2/372 daba 502 a los 91 s).

import { describe, expect, it } from 'vitest'
import { leerRecibida, recibidaParaApi, salePorLaConexion, type LineaRecibida, type RecibidaLeida, type RecibidaParaErp10 } from '../../../supabase/functions/_shared/erp10Ficheros'
import { facturaRecibidaErp10, PRIMERA_SUBCLASE, RETENCIONES_RECIBIDAS, SIN_COMPROBAR_SUBCLASE, subclaseDe, type RecibidaParaApi } from '../../../supabase/functions/_shared/erp10Escribir'
import { apartarSubclase } from '../../../supabase/functions/_shared/erp10Sacar'
import { ClienteErp10, facturaEnTexto, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const L = (cuenta: string, debe: number, haber: number, o: Partial<LineaRecibida> = {}): LineaRecibida =>
  ({ cuenta, debe, haber, tipoIva: null, baseIva: null, deducible: null, recargo: null, modeloRetencion: null, ...o })
const iva = (cuota: number, base: number) => L('47200021', cuota, 0, { tipoIva: 21, baseIva: base, deducible: 'yes' })
const ret = (cuota: number, cuenta = '47510001', modelo: '111' | '115' = '111') => L(cuenta, 0, cuota, { modeloRetencion: modelo })
const asiento = (numero: string, lineas: LineaRecibida[], operacion: RecibidaParaErp10['operacion'] = 'interior'): RecibidaParaErp10 => ({
  entryId: `a28-${numero}`, fecha: '2026-11-27', factura: { numero, fecha: '2026-11-27' }, proveedor: { nombre: 'Proveedor Inventado A28', nif: 'B00000000' },
  lineas, operacion, tienePdf: false,
})
/** Lo que sale por la conexión: la leída, con las cuentas de ERP10 (las de QBO ya son de 8 cifras: las mismas). */
const api = (r: RecibidaParaErp10): RecibidaParaApi => {
  const x = leerRecibida(r)
  if (!('fechaAsiento' in x)) throw new Error(`no se lee: ${x.porque}`)
  return recibidaParaApi(x as RecibidaLeida, new Map())
}
const factura = (x: RecibidaParaApi) => { const r = facturaRecibidaErp10(x); if ('porque' in r) throw new Error(r.porque); return r.factura }
const porque = (x: RecibidaParaApi) => { const r = facturaRecibidaErp10(x); return 'porque' in r ? r.porque : '' }

// Las cuatro de noviembre de QBO con retención del 1 % (módulos), tal como están en Sumied.
const NOVIEMBRE = [
  { numero: '2026/1/20', gasto: '62300000', base: 2228.50, cuota: 467.99, retencion: 22.29, prov: '40000333', total: 2674.20 },
  { numero: '2026/1/21', gasto: '62300000', base: 1600.00, cuota: 336.00, retencion: 16.00, prov: '40000333', total: 1920.00 },
  { numero: '2026/1/28', gasto: '62900022', base: 1781.46, cuota: 374.11, retencion: 17.81, prov: '40000118', total: 2137.76 },
  { numero: '2026/1/29', gasto: '62900022', base: 1570.00, cuota: 329.70, retencion: 15.70, prov: '40000118', total: 1884.00 },
]

describe('A28 · lo medido en ERP10', () => {
  it('módulos 1 % → TipoRetencion 5 en la 47510001; profesionales 15 % → TipoRetencion 1 en la 47510015; nada más', () => {
    expect(RETENCIONES_RECIBIDAS.map((m) => [m.tipo, m.pct, m.cuenta, m.tipoRetencion])).toEqual([['PRO', 1, '47510001', 5], ['PRO', 15, '47510015', 1]])
  })
})

describe('A28 · las cuatro de noviembre con retención salen por la conexión, con sus cifras exactas', () => {
  for (const n of NOVIEMBRE) {
    it(`${n.numero}: base ${n.base} + IVA ${n.cuota} − retención ${n.retencion} = ${n.total}`, () => {
      const x = api(asiento(n.numero, [L(n.gasto, n.base, 0), iva(n.cuota, n.base), ret(n.retencion), L(n.prov, 0, n.total)]))
      expect(x.retencion).toMatchObject({ tipo: 'PRO', cuenta: '47510001', pct: 1 })
      expect(salePorLaConexion(x)).toBe(true)
      expect(subclaseDe({ clase: 'recibida', api: x })).toBe('recibida_retencion')
      expect(factura(x)).toMatchObject({
        Serie: '2', TipoAsiento: 2, TipoFactura: 1, CuentaCliente: n.prov, NumeroFactura: n.numero,
        BaseImponible1: n.base, PorcentajeIVA1: 21, CuotaIVA1: n.cuota,
        TipoRetencion: 5, BaseRetencion: n.base, PorcentajeRetencion: 1, CuotaRetencion: n.retencion,
        TotalFactura: n.total, TotalGastosIngresos: n.base,
        Apuntes: [{ Linea: 1, Cuenta: n.gasto, Importe: n.base }],
      })
    })
  }
  it('la de la medición (2026/2/385): 2300 + 483 − 23 = 2760, TipoRetencion 5', () => {
    const x = api(asiento('M-385', [L('62300000', 2300, 0), iva(483, 2300), ret(23), L('40000333', 0, 2760)]))
    expect(factura(x)).toMatchObject({ TipoRetencion: 5, BaseRetencion: 2300, PorcentajeRetencion: 1, CuotaRetencion: 23, TotalFactura: 2760 })
  })
  it('profesionales al 15 % (como la 2026/2/368): TipoRetencion 1, 3288,35 + 690,55 − 493,25 = 3485,65', () => {
    const x = api(asiento('M-368', [L('62300000', 3288.35, 0), iva(690.55, 3288.35), ret(493.25, '47510015'), L('40000012', 0, 3485.65)]))
    expect(salePorLaConexion(x)).toBe(true)
    expect(factura(x)).toMatchObject({ TipoRetencion: 1, BaseRetencion: 3288.35, PorcentajeRetencion: 15, CuotaRetencion: 493.25, TotalFactura: 3485.65 })
  })
  it('sin retención, la factura no lleva ningún campo de retención (como antes)', () => {
    const x = api(asiento('S-1', [L('62300000', 100, 0), iva(21, 100), L('40000333', 0, 121)]))
    expect(Object.keys(factura(x)).filter((k) => /Retencion/.test(k))).toEqual([])
    expect(subclaseDe({ clase: 'recibida', api: x })).toBeNull()
  })
})

describe('A28 · lo que sigue sin salir por la conexión, con su porqué', () => {
  it('HUB STRIPE-1261, inversión del sujeto pasivo, sin saber si es de España: no sale (A30: la de España, sí; tests/conta/erp10/a30.test.ts)', () => {
    const x = api(asiento('STRIPE-1261', [L('62900003', 40, 0), iva(8.40, 40), L('47700021', 0, 8.40), L('40000017', 0, 40)], 'isp'))
    expect(x.tipoOperacion).toBe('ISP')
    expect(salePorLaConexion(x)).toBe(false)
    expect(porque(x)).toBe('Es de inversión del sujeto pasivo y no se ha podido leer si es de España o de fuera de la UE. Sácala con el Excel.')
  })
  it('ESP9 · una intracomunitaria de servicios sale; con retención, no', () => {
    const x = api(asiento('UE-1', [L('62900003', 100, 0), iva(21, 100), L('47700021', 0, 21), L('40000017', 0, 100)], 'intra_servicios'))
    expect(salePorLaConexion(x)).toBe(true)
    expect(porque(x)).toBe('')
    const conRet = { ...x, retencion: { tipo: 'PRO' as const, cuenta: '47510015', base: 10000, pct: 15, cuota: 1500 } }
    expect(salePorLaConexion(conRet)).toBe(false)
    expect(porque(conRet)).toContain('Es intracomunitaria y lleva retención')
  })
  it('una retención sin medir: el 7 %, la de alquiler (115) o el 1 % en otra cuenta', () => {
    const siete = api(asiento('R-7', [L('62300000', 1000, 0), iva(210, 1000), ret(70, '47510015'), L('40000001', 0, 1140)]))
    const alquiler = api(asiento('R-19', [L('62100000', 1000, 0), iva(210, 1000), ret(190, '47510000', '115'), L('41000001', 0, 1020)]))
    const otra = api(asiento('R-1', [L('62300000', 1000, 0), iva(210, 1000), ret(10, '47510015'), L('40000001', 0, 1200)]))
    for (const x of [siete, alquiler, otra]) {
      expect(salePorLaConexion(x)).toBe(false)
      expect(porque(x)).toContain('solo está medido para actividades en módulos (1 %), en la 47510001 y profesionales (15 %), en la 47510015. Sácala con el Excel.')
    }
  })
  it('más de tres tipos de IVA: tampoco', () => {
    const x: RecibidaParaApi = { ...api(asiento('S-2', [L('62300000', 100, 0), iva(21, 100), L('40000333', 0, 121)])), iva: [1, 2, 3, 4].map((p) => ({ pct: p, base: 25, cuota: 0 })), total: 100 }
    expect(salePorLaConexion(x)).toBe(false)
    expect(porque(x)).toContain('hasta tres')
  })
  it('una retención que no cuadra con el total no sale', () => {
    const x = api(asiento('2026/1/21', [L('62300000', 1600, 0), iva(336, 1600), ret(16), L('40000333', 0, 1920)]))
    expect(porque({ ...x, total: 1936 })).toContain('No cuadra: bases 1600 + cuotas 336 − retención 16 no son el total 19.36')
  })
})

describe('A28 · la primera con retención sale sola (el botón)', () => {
  const sale = (n: number, conRet: boolean) => ({ clase: 'recibida', entryId: `e${n}`, api: { retencion: conRet ? { tipo: 'PRO' } : null } })
  const salen = [sale(1, false), sale(2, true), sale(3, true), sale(4, false), sale(5, true)]
  it('sin ninguna probada: sale la primera con retención y las demás de ellas vuelven sin mandarse; las otras salen', () => {
    const a = apartarSubclase(salen, 'recibida_retencion', { primera: null, igualada: false })
    expect(a.salen.map((x) => x.entryId)).toEqual(['e1', 'e2', 'e4'])
    expect(a.apartadas).toEqual([{ entryId: 'e3', porque: PRIMERA_SUBCLASE.recibida_retencion }, { entryId: 'e5', porque: PRIMERA_SUBCLASE.recibida_retencion }])
  })
  it('con la de prueba fuera y sin igualar en el paso 3: no sale ninguna con retención', () => {
    const a = apartarSubclase(salen, 'recibida_retencion', { primera: '2026-12-05T10:00:00Z', igualada: false })
    expect(a.salen.map((x) => x.entryId)).toEqual(['e1', 'e4'])
    expect(a.apartadas.map((x) => x.porque)).toEqual(Array(3).fill(SIN_COMPROBAR_SUBCLASE.recibida_retencion))
  })
  it('igualada: salen todas', () => {
    expect(apartarSubclase(salen, 'recibida_retencion', { primera: '2026-12-05T10:00:00Z', igualada: true })).toEqual({ salen, apartadas: [] })
  })
})

describe('A28 · «Mirar una factura de ERP10» nunca se queda colgado', () => {
  const HUB: Record<string, unknown> = {
    Ejercicio: '2026', Serie: '2', Documento: 372, Fecha: 20261007, FechaFactura: 20261007, TipoAsiento: 2, TipoFactura: 1, ClaveRegimenIva1: '99',
    CuentaCliente: '40000017', NombreCliente: 'HUB INVENTADO, S.L.', CifCliente: 'B00000000', NumeroFactura: 'INV-372', Descripcion: 'INV-372 HUB INVENTADO',
    BaseImponible1: 40, PorcentajeIVA1: 21, CuotaIVA1: 8.4, TotalFactura: 40, TotalGastosIngresos: 40, EsInversionInventada: true,
    Apuntes: [{ Linea: 1, Cuenta: '62900003', Importe: 40 }],
  }
  const asientoHub = { Serie: '2', Documento: 372, TipoAsiento: 2, Fecha: 20261007, Detalles: [
    { Cuenta: '62900003', Debe: 40, Haber: 0 }, { Cuenta: '47200021', Debe: 8.4, Haber: 0 }, { Cuenta: '47700021', Debe: 0, Haber: 8.4 }, { Cuenta: '40000017', Debe: 0, Haber: 40 },
  ] }
  /** El ERP10 simulado, con las rutas que se cuelgan (no contestan hasta que se cansa quien pregunta). */
  const cliente = (cuelgan: RegExp) => {
    const e: EmpresaSimulada = { cif: 'B00000000', apuntes: [asientoHub], facturas: [HUB] }
    const sim = erp10Simulado({ empresas: { 1000: e } })
    const f = ((url: string | URL, init?: RequestInit) => {
      if (cuelgan.test(new URL(String(url)).pathname)) {
        return new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(init.signal!.reason)))
      }
      return sim.fetch(url, init)
    }) as typeof fetch
    const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
    return new ClienteErp10({
      base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
      lista: [{ companyId: 'qbo', codEmpresa: '1000', nif: 'B00000000' }], codEmpresa: '1000', almacen: sinToken, fetch: f,
    })
  }
  it('la factura no contesta: la busca en el listado; su asiento, también; y dice lo que no contestó', async () => {
    const r = await cliente(/^\/api\/(facturas\/factura|apuntes\/asiento)\//).facturaConSuAsiento('2026', '2', 372, { ms: 50 })
    expect(r.factura).toMatchObject({ Documento: 372 })
    expect(r.asiento?.Detalles).toHaveLength(4)
    expect(r.pasos).toEqual([
      'La factura (/api/facturas/factura): ERP10 no contesta en 0 s.',
      'El asiento (/api/apuntes/asiento): ERP10 no contesta en 0 s.',
    ])
    const t = facturaEnTexto(r.factura, r.asiento, r.pasos)
    expect(t).toContain('Más campos con valor: Fecha 20261007 · FechaFactura 20261007 · ClaveRegimenIva1 99 · CuentaCliente 40000017 · PorcentajeIVA1 21 · EsInversionInventada true')
    expect(t).toContain('Sus Apuntes (de la factura): 62900003 40')
    expect(t).toContain('  47700021 · debe 0 · haber 8.4')
    expect(t).toContain('Lo que no se ha podido leer:\n  La factura (/api/facturas/factura): ERP10 no contesta en 0 s.')
    for (const x of ['HUB INVENTADO', 'B00000000', 'INV-372']) expect(t).not.toContain(x)
  })
  it('nada contesta: no lanza, dice que no hay factura y por qué', async () => {
    const r = await cliente(/^\/api\/(facturas|apuntes)/).facturaConSuAsiento('2026', '2', 372, { ms: 50 })
    expect(r.factura).toBeNull()
    const t = facturaEnTexto(r.factura, r.asiento, r.pasos)
    expect(t.split('\n')[0]).toBe('ERP10 no da ninguna factura con ese asiento.')
    expect(t).toContain('La factura, en el listado (/api/facturas?$filter): ERP10 no contesta en 0 s.')
  })
  it('todo contesta: como antes, sin «Lo que no se ha podido leer»', async () => {
    const r = await cliente(/^$/).facturaConSuAsiento('2026', '2', 372, { ms: 5000 })
    expect(r.pasos).toEqual([])
    expect(facturaEnTexto(r.factura, r.asiento, r.pasos)).not.toContain('Lo que no se ha podido leer')
  })
})

describe('A28 · la pantalla de «Mirar» no se queda en «Leyendo la factura en ERP10…»', () => {
  it('si la función no contesta a tiempo, falla con un porqué en palabras', async () => {
    const { mirarFacturaErp10 } = await import('@/modules/conta/services/erp10ApiService')
    const nunca = () => new Promise<Record<string, unknown>>(() => {})
    await expect(mirarFacturaErp10('qbo', '2026', '2', 372, { esperaMs: 20, invocar: nunca })).rejects.toThrow('ERP10 no ha contestado a tiempo. No se ha escrito nada: vuelve a pulsar «Mirar» dentro de un rato.')
  })
  it('contesta vacío: lo dice; contesta: el texto', async () => {
    const { mirarFacturaErp10 } = await import('@/modules/conta/services/erp10ApiService')
    await expect(mirarFacturaErp10('qbo', '2026', '2', 372, { invocar: async () => ({ ok: true, texto: '' }) })).rejects.toThrow('ERP10 no ha devuelto nada de esa factura.')
    expect(await mirarFacturaErp10('qbo', '2026', '2', 372, { invocar: async () => ({ ok: true, texto: 'Empresa 1000 de ERP10 · asiento 2026/2/372' }) })).toBe('Empresa 1000 de ERP10 · asiento 2026/2/372')
  })
})
