// tests/conta/erp10/x38.test.ts — X38 · Que la conexión con ERP10 haga lo mismo que el Excel (para QBO; la retención, para la autónoma en 2027):
//   · la retención de las emitidas (tipo, base, %, cuota; el total, lo que paga el cliente);
//   · cada factura en su serie (la 1 y la 3), y si la empresa de ERP10 no tiene la serie, no entra;
//   · si ERP10 no respeta la serie pedida, se para y lo dice (la API no dejaría elegirla);
//   · sin lista cerrada: cualquier sociedad con su código de empresa en Ajustes, con el NIF comprobado;
//   · la empresa de pruebas: otro código, el mismo NIF; el token de una no vale para la otra;
//   · nada sale dos veces.
// Contra el ERP10 simulado (tests/conta/erp10/simulado.ts) y el cliente de verdad. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { facturaEmitidaErp10, sacarEmitida, TIPO_RETENCION_PROFESIONALES, type EmitidaParaApi, type Envio, type PuertoEscribir } from '../../../supabase/functions/_shared/erp10Escribir'
import { ClienteErp10, facturaEnTexto, FRASES, nombreDeParametros, sumarPorCuenta, tokenConLaEmpresa, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { clienteErp10, listaYCodigo } from '../../../supabase/functions/_shared/erp10Despacho'
import { sacarYApuntar } from '../../../supabase/functions/_shared/erp10Sacar'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const HOY = '2026-12-02'
const emitida = (o: Partial<EmitidaParaApi> = {}): EmitidaParaApi => ({
  entryId: 'asiento-1', numero: '2026/1/000001', fechaFactura: '2026-11-30', fechaAsiento: '2026-11-30', nif: 'B00000000', nombre: 'Cliente Inventado, S.L.',
  cliente: '43000001', ingresos: [{ cuenta: '70500000', importe: 100000 }], iva: [{ pct: 21, base: 100000, cuota: 21000 }],
  // 1.000,00 + 210,00 − 150,00 (15 %) = 1.060,00: lo que paga el cliente.
  retencion: { cuenta: '47300000', base: 100000, pct: 15, cuota: 15000 }, total: 106000, serie: '1', ...o,
})
const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const clienteDe = (empresas: Record<string, EmpresaSimulada>, cod = '101', almacen = sinToken) => {
  const sim = erp10Simulado({ empresas })
  const c = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: 'sociedad-a', codEmpresa: cod, nif: 'B00000000' }], codEmpresa: cod, almacen, fetch: sim.fetch, escribir: true,
  })
  return { c, sim }
}
/** Un puerto con las filas de conta_erp10_envio en memoria (las reglas de conta_erp10_envio_tomar) y el cliente de verdad. */
function puerto(c: ClienteErp10, empresa = '101') {
  const filas = new Map<string, Envio>()
  const p: PuertoEscribir & { empresa: string } = {
    hoy: HOY, empresa,
    tomar: async (id) => {
      const f = filas.get(id)
      if (f && f.estado !== 'no_pudo') return { tomado: false, envio: f }
      const n: Envio = { id: `e-${id}`, entry_id: id, estado: 'enviando', erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: (f?.intentos ?? 0) + 1, lote_id: null }
      filas.set(id, n)
      return { tomado: true, envio: n }
    },
    poner: async (id, cambios) => { Object.assign([...filas.values()].find((x) => x.id === id)!, cambios) },
    pdf: async () => new Uint8Array([37, 80, 68, 70, 45]),
    erp10: c,
  }
  return { p, filas }
}
const PDF = { ruta: 'cuenta/x/f.pdf', nombre: 'f.pdf' }

describe('la retención de una emitida', () => {
  it('va en FacturaData como en el Excel (AQ a AT): tipo de profesionales, base, % y cuota; el total, lo que paga el cliente', () => {
    const h = facturaEmitidaErp10(emitida(), { hoy: HOY })
    if ('porque' in h) throw new Error(h.porque)
    expect(h.factura).toMatchObject({
      Serie: '1', TipoAsiento: 1, TipoFactura: 1, Fecha: 20261130, FechaFactura: 20261130,
      TipoRetencion: TIPO_RETENCION_PROFESIONALES, BaseRetencion: 1000, PorcentajeRetencion: 15, CuotaRetencion: 150,
      BaseImponible1: 1000, CuotaIVA1: 210, TotalFactura: 1060, TotalGastosIngresos: 1000, CuentaCliente: '43000001', CifCliente: 'B00000000',
    })
  })
  it('sin retención, ningún campo de retención; y si no cuadra (bases + cuotas − retención ≠ total), no sale y dice por qué', () => {
    const sin = facturaEmitidaErp10(emitida({ retencion: null, total: 121000 }), { hoy: HOY })
    if ('porque' in sin) throw new Error(sin.porque)
    expect(Object.keys(sin.factura).filter((k) => /Retencion/.test(k))).toEqual([])
    expect(facturaEmitidaErp10(emitida({ total: 121000 }), { hoy: HOY })).toEqual({ porque: 'No cuadra: bases 1000 + cuotas 210 − retención 150 no son el total 1210.' })
    expect(facturaEmitidaErp10(emitida({ retencion: { cuenta: '47300000', base: 0, pct: 15, cuota: 15000 } }), { hoy: HOY })).toMatchObject({ porque: expect.stringContaining('sin su base') })
  })
})

describe('cada factura en su serie', () => {
  it('la de la serie 3 va a la serie 3; sin serie, a la 1; una serie que no cabe en ERP10 no sale', () => {
    const tres = facturaEmitidaErp10(emitida({ serie: '3' }), { hoy: HOY })
    const sinSerie = facturaEmitidaErp10(emitida({ serie: undefined }), { hoy: HOY })
    if ('porque' in tres || 'porque' in sinSerie) throw new Error('tenían que salir')
    expect(tres.factura.Serie).toBe('3')
    expect(sinSerie.factura.Serie).toBe('1')
    expect(facturaEmitidaErp10(emitida({ serie: 'SERIE1' }), { hoy: HOY })).toMatchObject({ porque: expect.stringContaining('no cabe en ERP10') })
  })
  it('entera, con retención en la serie 3: entra en su serie, su asiento lleva la 473 al debe y su PDF; otra vez, ya estaba', async () => {
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['43000001', '70500000', '47300000'], series: ['1', '3'] }
    const { c } = clienteDe({ 101: empresa })
    const { p } = puerto(c)
    const r = await sacarEmitida(emitida({ serie: '3' }), [], PDF, p)
    expect(r).toMatchObject({ estado: 'en_erp10', serie: '3', enlazada: false, pdf: 'subido' })
    expect(empresa.facturas).toHaveLength(1)
    expect(sumarPorCuenta(empresa.apuntes).map((x) => [x.subcuenta, x.debe, x.haber])).toEqual([
      ['43000001', 106000, 0], ['47300000', 15000, 0], ['47700000', 0, 21000], ['70500000', 0, 100000],
    ])
    // Nada dos veces: la misma fila, ya en ERP10.
    expect(await sacarEmitida(emitida({ serie: '3' }), [], PDF, p)).toMatchObject({ estado: 'ya_estaba', serie: '3' })
    expect(empresa.facturas).toHaveLength(1)
  })
  it('la empresa de ERP10 no tiene la serie 3: no entra, queda «no pudo» con qué hacer, y nada se escribe', async () => {
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['43000001', '70500000', '47300000'], series: ['1'] }
    const { c } = clienteDe({ 1001: empresa }, '1001')
    const { p, filas } = puerto(c, '1001')
    const r = await sacarEmitida(emitida({ serie: '3' }), [], PDF, p)
    expect(r).toMatchObject({ estado: 'no_pudo', porque: 'En la empresa 1001 de ERP10 no está la serie 3: créala allí (Series) con ese código y vuelve a enviar.' })
    expect(empresa.facturas ?? []).toHaveLength(0)
    expect(filas.get('asiento-1')?.estado).toBe('no_pudo')
  })
  it('si ERP10 la guarda en otra serie (la API no dejaría elegirla): queda apuntada donde está y no se manda ninguna más', async () => {
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['43000001', '70500000', '47300000'], ignoraSerie: '1' }
    const { c } = clienteDe({ 101: empresa })
    const { p } = puerto(c)
    const apuntadas: string[] = []
    const una = (id: string, numero: string, serie: string) => ({ clase: 'emitida' as const, entryId: id, numero, huella: `h-${id}`, pdf: null, api: emitida({ entryId: id, numero, serie }) })
    const r = await sacarYApuntar({ salen: [una('a-1', '2026/3/000001', '3'), una('a-2', '2026/3/000002', '3')], noSalen: [], cuentasNuevas: [] }, {
      ...p, apuntar: async (ps) => { apuntadas.push(...ps.map((x) => x.entry_id)); return { lote: 'lote-1' } }, apuntado: async () => {},
    })
    expect(r.resultados[0]).toMatchObject({ estado: 'en_erp10', serie: '1', parar: true, porque: expect.stringContaining('en la serie 1') })
    expect(r.resultados[1]).toMatchObject({ estado: 'no_pudo', porque: expect.stringContaining('No se ha mandado') })
    expect(empresa.facturas).toHaveLength(1)
    expect(apuntadas, 'la que ha entrado se apunta igual: no sale dos veces').toEqual(['a-1'])
  })
})

describe('sin lista cerrada: cualquier sociedad con su código en Ajustes', () => {
  const conexion = { id: 'con-a', companyId: 'sociedad-a', codEmpresa: '101', status: 'connected', nif: 'B00000000' }
  it('el código de Ajustes manda sobre el de la conexión de antes; una sociedad sin conexión propia entra con el suyo', () => {
    expect(listaYCodigo([conexion], [{ companyId: 'sociedad-a', codEmpresa: '1001', nif: 'B00000000' }], 'sociedad-a')).toMatchObject({ codEmpresa: '1001', conexion: { id: 'con-a' } })
    const r = listaYCodigo([conexion], [{ companyId: 'autonoma', codEmpresa: '7', nif: '00000000T' }], 'autonoma')
    expect(r.codEmpresa).toBe('7')
    expect(r.conexion).toBeNull()
    expect(r.lista.map((x) => x.codEmpresa).sort()).toEqual(['101', '7'])
    expect(listaYCodigo([], [], 'autonoma').codEmpresa).toBeNull()
  })
  it('desde la base: la autónoma con la salida y su código, sin conexión propia; el NIF se comprueba igual y, si no es, para', async () => {
    const tablas: Record<string, Record<string, unknown>[]> = {
      account_connector: [{ id: 'con-cuenta', account_id: 'cuenta', company_id: null, scope: 'account', status: 'connected', config: { nombre_bd: 'D', base_url: 'https://erp10.invalid' }, connector: { code: 'erp10' } }],
      company: [{ id: 'autonoma', account_id: 'cuenta', tax_id: '00000000T' }],
      conta_erp10_salida_empresa: [{ company_id: 'autonoma', account_id: 'cuenta', codigo_erp10: '1001', encendida: true }],
    }
    const desde = (t: string) => {
      const fs: ((f: Record<string, unknown>) => boolean)[] = []
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { fs.push((f) => (c.includes('.') ? (f[c.split('.')[0]] as Record<string, unknown>)?.[c.split('.')[1]] : f[c]) === v); return q },
        in: (c: string, vs: unknown[]) => { fs.push((f) => vs.includes(f[c])); return q },
        maybeSingle: async () => ({ data: (tablas[t] ?? []).filter((f) => fs.every((x) => x(f)))[0] ?? null, error: null }),
        then: (ok: (x: unknown) => unknown) => Promise.resolve({ data: (tablas[t] ?? []).filter((f) => fs.every((x) => x(f))), error: null }).then(ok),
      }
      return q
    }
    const secretos = { secrets: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' }, config: {} }
    const srv = { from: desde, rpc: async (fn: string) => ({ data: fn === 'connector_secret_read' ? secretos : null, error: null }) }
    const sim = erp10Simulado({ empresas: { 1001: { cif: '00000000T', apuntes: [], nombre: 'COPIA DE PRUEBAS INVENTADA' }, 1557: { cif: 'B99999999', apuntes: [] } } })
    const r = await clienteErp10(srv, 'cuenta', 'autonoma', { fetch: sim.fetch })
    expect(r?.cliente.codEmpresa).toBe('1001')
    expect(await r!.cliente.empresaAbierta()).toMatchObject({ codigo: '1001', nombre: 'COPIA DE PRUEBAS INVENTADA' })
    // El código de otra empresa (otro NIF): para y lo dice en palabras.
    tablas.conta_erp10_salida_empresa[0].codigo_erp10 = '1557'
    const otra = await clienteErp10(srv, 'cuenta', 'autonoma', { fetch: sim.fetch })
    await expect(otra!.cliente.probar()).rejects.toThrow(FRASES.nif)
  })
})

describe('la empresa de pruebas: el mismo NIF, otro código', () => {
  it('el token guardado de la copia no vale para la buena: se entra de nuevo, en la buena', async () => {
    let guardado: { token: string; expiresAt: string } | null = null
    const almacen: AlmacenToken = { leer: async () => guardado, guardar: async (token, expiresAt) => { guardado = { token, expiresAt } }, caida: async () => {} }
    const empresas = { 1001: { cif: 'B00000000', apuntes: [], nombre: 'COPIA' }, 1002: { cif: 'B00000000', apuntes: [], nombre: 'LA BUENA' } }
    const a = clienteDe(empresas, '1001', almacen)
    expect(await a.c.empresaAbierta()).toMatchObject({ codigo: '1001', nombre: 'COPIA' })
    expect(guardado!.token.startsWith(tokenConLaEmpresa('1001', ''))).toBe(true)
    const b = clienteDe(empresas, '1002', almacen)
    expect(await b.c.empresaAbierta()).toMatchObject({ codigo: '1002', nombre: 'LA BUENA' })
    expect(b.sim.vistas.filter((v) => v.ruta === '/token')).toHaveLength(1)
    expect(guardado!.token.startsWith(tokenConLaEmpresa('1002', ''))).toBe(true)
  })
})

describe('mirar una factura de ERP10 (sin escribir)', () => {
  it('el nombre de /api/parametros; y la factura con su asiento, en texto, con la retención y cómo cuadra el total', async () => {
    expect(nombreDeParametros({ NombreFiscal: 'FISCAL', NombreComercial: '' })).toBe('FISCAL')
    expect(nombreDeParametros({ NombreFiscal: 'FISCAL', NombreComercial: 'COMERCIAL' })).toBe('COMERCIAL')
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['43000001', '70500000', '47300000'], series: ['1'] }
    const { c, sim } = clienteDe({ 101: empresa })
    const r = await sacarEmitida(emitida(), [], null, puerto(c).p)
    const antes = sim.vistas.filter((v) => v.metodo !== 'GET' && v.ruta !== '/token').length
    const m = await c.facturaConSuAsiento('2026', '1', r.documento!)
    const t = facturaEnTexto(m.factura, m.asiento)
    expect(t).toContain(`TipoRetencion ${TIPO_RETENCION_PROFESIONALES} · BaseRetencion 1000 · PorcentajeRetencion 15 · CuotaRetencion 150`)
    expect(t).toContain('TotalFactura = bases + cuotas − retención: sí · = bases + cuotas: no')
    expect(t).toContain('47300000 · debe 150 · haber 0')
    expect(t).not.toContain('Cliente Inventado')
    expect(sim.vistas.filter((v) => v.metodo !== 'GET' && v.ruta !== '/token').length, 'mirar no escribe nada').toBe(antes)
  })
})

describe('la empresa de pruebas del despacho: otro NIF, sin el plan de la sociedad', () => {
  const conLista = (pruebas: boolean, empresa: EmpresaSimulada) => {
    const sim = erp10Simulado({ empresas: { 1001: empresa } })
    return new ClienteErp10({
      base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
      lista: [{ companyId: 'autonoma', codEmpresa: '1001', nif: '00000000T', pruebas }], codEmpresa: '1001', almacen: sinToken, fetch: sim.fetch, escribir: true,
    })
  }
  it('marcada de pruebas, el NIF distinto no para y se dice; sin marcar, para', async () => {
    const e: EmpresaSimulada = { cif: 'B00000099', apuntes: [], nombre: 'PRUEBAS INVENTADA' }
    expect(await conLista(true, e).empresaAbierta()).toEqual({ codigo: '1001', nombre: 'PRUEBAS INVENTADA', pruebas: true, nifDistinto: true })
    await expect(conLista(false, e).probar()).rejects.toThrow(FRASES.nif)
    expect(listaYCodigo([], [{ companyId: 'autonoma', codEmpresa: '1001', nif: '00000000T', pruebas: true }], 'autonoma').lista[0]).toMatchObject({ pruebas: true })
  })
  it('sin el plan: da de alta todas las cuentas que usa la factura y no están (la 430 del cliente, la de ventas y la 473), una vez cada una', async () => {
    const e: EmpresaSimulada = { cif: 'B00000099', apuntes: [], subcuentas: [] }
    const c = conLista(true, e)
    const { p } = puerto(c, '1001')
    const todas = [
      { codigo: '43000001', nombre: 'Cliente Inventado, S.L.', nif: 'B00000000' }, { codigo: '70500000', nombre: 'Prestaciones de servicios', nif: null },
      { codigo: '47300000', nombre: 'Retenciones y pagos a cuenta', nif: null },
    ]
    expect(await sacarEmitida(emitida(), todas, null, p)).toMatchObject({ estado: 'en_erp10' })
    expect([...(e.subcuentas ?? [])].sort()).toEqual(['43000001', '47300000', '70500000'])
    expect(await sacarEmitida(emitida({ entryId: 'asiento-2', numero: '2026/1/000002' }), todas, null, p)).toMatchObject({ estado: 'en_erp10' })
    expect(e.subcuentas).toHaveLength(3)
  })
})
