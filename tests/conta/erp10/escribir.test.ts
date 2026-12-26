// tests/conta/erp10/escribir.test.ts — X10b · Sacar una recibida a ERP10 sin que salga dos veces
// (supabase/functions/_shared/erp10Escribir.ts), contra un puerto de mentira: la fila de cada
// asiento con las MISMAS reglas que conta_erp10_envio_tomar (nuevo, no pudo o a medias hace más
// de 3 minutos) y un ERP10 simulado que guarda lo que se le escribe. Con un fallo a la mitad,
// dos clics a la vez y ERP10 diciendo que no. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { asientoEsperado, facturaRecibidaErp10, lineasCorregidas, mesesDeBusqueda, sacarRecibida, type AsientoCorregido, type Envio, type PuertoEscribir, type RecibidaParaApi } from '../../../supabase/functions/_shared/erp10Escribir'
import { ClienteErp10, ErrorErp10, sumarPorCuenta, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const HOY = '2026-11-19'
const recibida = (o: Partial<RecibidaParaApi> = {}): RecibidaParaApi => ({
  entryId: 'asiento-1', numero: 'F-0001', fechaFactura: '2026-10-03', fechaAsiento: '2026-10-05', nif: 'B00000000', nombre: 'Proveedor Inventado, S.L.',
  proveedor: '40000009', tipoOperacion: 'OI', gastos: [{ cuenta: '62300000', importe: 10000 }], iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: null, total: 12100, ...o,
})

function mundo(o: { altaFalla?: number; ponerFallaEnErp10?: boolean; subidaFalla?: boolean; yaEnErp10?: number; tiene?: string[] } = {}) {
  let reloj = Date.parse('2026-11-19T10:00:00Z')
  const filas = new Map<string, Envio & { cambiado: number }>()
  const erp = { facturas: [] as Record<string, unknown>[], altas: 0, subcuentas: [...(o.tiene ?? ['40000009', '62300000'])], creadas: [] as string[], subidas: 0, intentosAlta: 0 }
  for (let i = 0; i < (o.yaEnErp10 ?? 0); i++) erp.facturas.push({ Ejercicio: '2026', Serie: '2', Documento: 50 + i, NumeroFactura: 'F-0001', CuentaCliente: '40000009', Fecha: 20261005 })
  let fallaPoner = o.ponerFallaEnErp10 ?? false
  let fallaAlta = o.altaFalla ?? 0
  const p: PuertoEscribir = {
    hoy: HOY,
    // Las reglas de conta_erp10_envio_tomar, en una sola «sentencia» (síncrona).
    tomar: async (entryId) => {
      const f = filas.get(entryId)
      if (!f) {
        const n = { id: `envio-${entryId}`, entry_id: entryId, estado: 'enviando' as const, erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: 1, lote_id: null, cambiado: reloj }
        filas.set(entryId, n)
        return { tomado: true, envio: { ...n } }
      }
      if (f.estado === 'no_pudo' || (f.estado === 'enviando' && reloj - f.cambiado > 3 * 60_000)) {
        Object.assign(f, { estado: 'enviando', intentos: f.intentos + 1, motivo: null, cambiado: reloj })
        return { tomado: true, envio: { ...f } }
      }
      return { tomado: false, envio: { ...f } }
    },
    poner: async (id, cambios) => {
      if (fallaPoner && cambios.estado === 'en_erp10') { fallaPoner = false; throw new Error('se ha cortado (inventado)') }
      const f = [...filas.values()].find((x) => x.id === id)!
      Object.assign(f, cambios, { cambiado: reloj })
    },
    pdf: async () => new Uint8Array([37, 80, 68, 70]),
    erp10: {
      tieneSubcuenta: async (k) => erp.subcuentas.includes(k),
      crearSubcuenta: async (sc) => { erp.subcuentas.push(sc.Codigo); erp.creadas.push(sc.Codigo) },
      facturasDelMes: async (m) => erp.facturas.filter((f) => String(f.Fecha).startsWith(m.replace('-', ''))),
      altaFactura: async (fd) => {
        erp.intentosAlta++
        if (fallaAlta > 0) { fallaAlta--; throw new Error('ERP10 no ha dado de alta la factura (500): inventado') }
        await Promise.resolve()
        const doc = 100 + erp.facturas.length
        const f = { ...fd, Documento: doc }
        erp.facturas.push(f); erp.altas++
        return f
      },
      subirDocumento: async () => { erp.subidas++; return o.subidaFalla ? { status: 500, motivo: 'The specified container does not exist.' } : { status: 200, motivo: null } },
    },
  }
  return { p, filas, erp, pasan: (min: number) => { reloj += min * 60_000 } }
}
const PDF = { ruta: 'cuenta/x/f-0001.pdf', nombre: 'f-0001.pdf' }

describe('la factura de ERP10 de una recibida', () => {
  it('la serie 2, con el proveedor, su NIF, el IVA y los gastos en Apuntes (las cuentas, las de ERP10)', () => {
    const r = facturaRecibidaErp10(recibida({ iva: [{ pct: 10, base: 4000, cuota: 400 }, { pct: 21, base: 6000, cuota: 1260 }], total: 11660, gastos: [{ cuenta: '62900000', importe: 4000 }, { cuenta: '62300000', importe: 6000 }] }))
    expect('factura' in r && r.factura).toEqual({
      Ejercicio: '2026', Serie: '2', TipoAsiento: 2, TipoFactura: 1, Fecha: 20261005, FechaFactura: 20261003, FechaIntroduccionFactura: 20261005,
      CuentaCliente: '40000009', CifCliente: 'B00000000', NombreCliente: 'Proveedor Inventado, S.L.', NumeroFactura: 'F-0001',
      Descripcion: 'F-0001-Proveedor Inventado, S.L.',
      BaseImponible1: 60, PorcentajeIVA1: 21, CuotaIVA1: 12.6, BaseImponible2: 40, PorcentajeIVA2: 10, CuotaIVA2: 4,
      TotalFactura: 116.6, TotalGastosIngresos: 100,
      Apuntes: [
        { Linea: 1, Cuenta: '62300000', Concepto: 'F-0001-Proveedor Inventado, S.L.', Fecha: 20261005, Importe: 60 },
        { Linea: 2, Cuenta: '62900000', Concepto: 'F-0001-Proveedor Inventado, S.L.', Fecha: 20261005, Importe: 40 },
      ],
    })
  })
  it('A20z · el nombre del proveedor, como mucho 40 letras (con más, ERP10 contesta 500)', () => {
    const largo = 'BERNAL ALCALA, VERIUSKA ALEXANDRA DEL CARMEN'
    const r = facturaRecibidaErp10(recibida({ nombre: largo }))
    expect('factura' in r && r.factura.NombreCliente).toBe(largo.slice(0, 40))
  })
  it('lo no medido no sale por aquí, y dice que sale con el Excel', () => {
    const porque = (x: Partial<RecibidaParaApi>) => { const r = facturaRecibidaErp10(recibida(x)); return 'porque' in r ? r.porque : '' }
    expect(porque({ retencion: { tipo: 'ALQ', cuenta: '47510000', base: 10000, pct: 19, cuota: 1900 }, total: 10200 })).toContain('Lleva una retención del 19 % (cuenta 47510000)')
    expect(porque({ tipoOperacion: 'ISP' })).toContain('Sácala con el Excel')
    expect(porque({ numero: ' ' })).toContain('número')
    expect(porque({ total: 12000 })).toContain('No cuadra')
    expect(porque({ gastos: [{ cuenta: '62300000', importe: 9000 }] })).toContain('suma de las bases')
    expect(porque({ iva: [1, 2, 3, 4].map((i) => ({ pct: i, base: 2500, cuota: 0 })), total: 10000 })).toContain('hasta tres')
  })
  it('los meses de la búsqueda: del asiento hasta hoy', () => {
    expect(mesesDeBusqueda('2026-10-05', HOY)).toEqual(['2026-10', '2026-11'])
  })
})

describe('nada sale dos veces', () => {
  it('nueva: da de alta la cuenta que falta, la escribe, apunta su número y sube su PDF; otra vez, ya estaba', async () => {
    const m = mundo({ tiene: ['62300000'] })
    const r = await sacarRecibida(recibida(), [{ codigo: '40000009', nombre: 'Proveedor Inventado, S.L.', nif: 'B00000000' }], PDF, m.p)
    expect(r).toMatchObject({ estado: 'en_erp10', serie: '2', documento: 100, enlazada: false, pdf: 'subido', sinApuntar: true })
    expect(m.erp.creadas).toEqual(['40000009'])
    expect(m.filas.get('asiento-1')).toMatchObject({ estado: 'en_erp10', erp10_documento: 100, pdf: 'subido' })
    const otra = await sacarRecibida(recibida(), [], PDF, m.p)
    expect(otra).toMatchObject({ estado: 'ya_estaba', documento: 100 })
    expect(m.erp.altas).toBe(1)
  })
  it('se corta a la mitad (ERP10 ya la tiene, Sumied no lo ha apuntado): enseguida, en marcha; pasados 3 minutos, la encuentra y la enlaza', async () => {
    const m = mundo({ ponerFallaEnErp10: true })
    await expect(sacarRecibida(recibida(), [], PDF, m.p)).rejects.toThrow('se ha cortado')
    expect(m.erp.altas).toBe(1)
    expect(m.filas.get('asiento-1')!.estado).toBe('enviando')
    expect(await sacarRecibida(recibida(), [], PDF, m.p)).toMatchObject({ estado: 'en_marcha' })
    m.pasan(4)
    const r = await sacarRecibida(recibida(), [], PDF, m.p)
    expect(r).toMatchObject({ estado: 'en_erp10', documento: 100, enlazada: true })
    expect(m.erp.altas).toBe(1)
    expect(m.filas.get('asiento-1')).toMatchObject({ estado: 'en_erp10', intentos: 2, enlazada: true })
  })
  it('dos clics a la vez: una sola alta', async () => {
    const m = mundo()
    const [a, b] = await Promise.all([sacarRecibida(recibida(), [], PDF, m.p), sacarRecibida(recibida(), [], PDF, m.p)])
    expect([a.estado, b.estado].sort()).toEqual(['en_erp10', 'en_marcha'])
    expect(m.erp.altas).toBe(1)
  })
  it('ERP10 dice que no: queda «no pudo» con su motivo; la siguiente vez se vuelve a intentar y entra una', async () => {
    const m = mundo({ altaFalla: 1 })
    const r = await sacarRecibida(recibida(), [], PDF, m.p)
    expect(r).toMatchObject({ estado: 'no_pudo', porque: 'ERP10 no ha dado de alta la factura (500): inventado' })
    expect(m.filas.get('asiento-1')).toMatchObject({ estado: 'no_pudo', motivo: 'ERP10 no ha dado de alta la factura (500): inventado' })
    expect(await sacarRecibida(recibida(), [], PDF, m.p)).toMatchObject({ estado: 'en_erp10', documento: 100 })
    expect([m.erp.intentosAlta, m.erp.altas]).toEqual([2, 1])
  })
  it('alguien ya la metió a mano: X31 · no se enlaza sola ni se escribe otra; queda en duda, con su número y los dos totales; si hay dos, no se toca nada', async () => {
    const m1 = mundo({ yaEnErp10: 1 })
    expect(await sacarRecibida(recibida(), [], PDF, m1.p)).toMatchObject({ estado: 'duda', porque: 'Ya está en ERP10 (asiento 50).',
      duda: { que: 'factura', documento: 50, cuantos: 1, numero: 'F-0001' } })
    expect(m1.filas.get('asiento-1')).toMatchObject({ estado: 'duda', motivo: 'Ya está en ERP10 (asiento 50).' })
    expect(m1.erp.altas).toBe(0)
    // Otra vez: sigue en duda, sin volver a buscar ni escribir (espera a una persona).
    expect(await sacarRecibida(recibida(), [], PDF, m1.p)).toMatchObject({ estado: 'duda' })
    expect(m1.erp.altas).toBe(0)
    const m2 = mundo({ yaEnErp10: 2 })
    expect(await sacarRecibida(recibida(), [], null, m2.p)).toMatchObject({ estado: 'no_pudo', porque: 'Hay 2 facturas F-0001 de este proveedor en ERP10: no se toca nada. Míralo en ERP10.' })
    expect(m2.erp.altas).toBe(0)
  })
  it('el PDF no sube: la factura sigue en ERP10 (no se puede borrar) y se dice', async () => {
    const m = mundo({ subidaFalla: true })
    const r = await sacarRecibida(recibida(), [], PDF, m.p)
    expect(r).toMatchObject({ estado: 'en_erp10', pdf: 'fallo', porque: 'ERP10 no ha guardado el PDF (500): The specified container does not exist.' })
    expect(m.filas.get('asiento-1')).toMatchObject({ estado: 'en_erp10', pdf: 'fallo' })
  })
  it('una que no sale por aquí no coge el asiento (no deja fila)', async () => {
    const m = mundo()
    expect(await sacarRecibida(recibida({ tipoOperacion: 'ISP' }), [], PDF, m.p)).toMatchObject({ estado: 'no_pudo' })
    expect(m.filas.size).toBe(0)
  })
})

// ── Con el cliente de verdad contra el ERP10 simulado ─────────────────────────────────

const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const clienteDe = (empresa: EmpresaSimulada, escribir: boolean) => {
  const sim = erp10Simulado({ empresas: { 101: empresa } })
  return new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: 'sociedad-a', codEmpresa: '101', nif: 'B00000000' }], codEmpresa: '101', almacen: sinToken, fetch: sim.fetch, escribir,
  })
}

describe('el cliente escribe solo si se le pide, y solo tres rutas', () => {
  it('sin escribir, el alta para; con escribir, una ruta que no está en la lista también', async () => {
    const e: EmpresaSimulada = { cif: 'B00000000', apuntes: [] }
    await expect(clienteDe(e, false).altaFactura({})).rejects.toThrow('no escribe nada en ERP10')
    const c = clienteDe(e, true)
    // @ts-expect-error: llamar es privado; se prueba el freno.
    await expect(c.llamar('POST', '/api/apuntes/update', undefined, {})).rejects.toThrow('no está en la lista')
  })
  it('FRC2 · un asiento de antes del 01/10/2026, o que no cuadra, no se corrige: no sale ninguna petición', async () => {
    const e: EmpresaSimulada = { cif: 'B00000000', apuntes: [] }
    const l = (Linea: number, Cuenta: string, Debe: number, Haber: number) => ({ Linea, Cuenta, Debe, Haber })
    const a = { Ejercicio: '2026', Serie: '2', Documento: 7, Fecha: 20260930, Detalles: [l(1, '62900000', -10, 0), l(2, '40000001', 0, -10)] }
    const c = clienteDe(e, true)
    await expect(c.corregirAsiento(a)).rejects.toThrow('solo los del 01/10/2026 en adelante')
    await expect(c.corregirAsiento({ ...a, Fecha: 20261001, Detalles: [l(1, '62900000', -10, 0), l(2, '40000001', 0, -9.99)] })).rejects.toThrow('no cuadra')
    await expect(clienteDe(e, false).corregirAsiento({ ...a, Fecha: 20261001 })).rejects.toThrow('no escribe nada en ERP10')
  })
  it('una recibida entera: da de alta el proveedor que falta, la factura con su asiento y su PDF; en el paso 3 su asiento suma lo de Sumied', async () => {
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['62300000', '47200000'] }
    const c = clienteDe(empresa, true)
    const filas = new Map<string, Envio>()
    const p: PuertoEscribir = {
      hoy: HOY,
      tomar: async (id) => {
        const f = filas.get(id)
        if (f) return { tomado: false, envio: f }
        const n: Envio = { id: `e-${id}`, entry_id: id, estado: 'enviando', erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: 1, lote_id: null }
        filas.set(id, n)
        return { tomado: true, envio: n }
      },
      poner: async (id, cambios) => { Object.assign([...filas.values()].find((x) => x.id === id)!, cambios) },
      pdf: async () => new Uint8Array([37, 80, 68, 70, 45]),
      erp10: c,
    }
    const r = await sacarRecibida(recibida(), [{ codigo: '40000009', nombre: 'Proveedor Inventado, S.L.', nif: 'B00000000' }], PDF, p)
    expect(r).toMatchObject({ estado: 'en_erp10', serie: '2', enlazada: false, pdf: 'subido' })
    expect(empresa.subcuentas).toContain('40000009')
    expect(empresa.facturas).toHaveLength(1)
    expect(empresa.pdfs).toEqual([{ Ejercicio: '2026', Serie: '2', Documento: r.documento, NombreArchivo: 'f-0001.pdf', bytes: 8 }])
    expect(sumarPorCuenta(empresa.apuntes).map((x) => [x.subcuenta, x.debe, x.haber])).toEqual([['40000009', 0, 12100], ['47200000', 2100, 0], ['62300000', 10000, 0]])
    // Otra vez, con otra fila (como si Sumied la hubiera perdido): ERP10 la tiene; X31 · como Sumied no sabe que la
    // escribió él, no se enlaza sola ni se escribe otra: en duda, con los dos totales (iguales).
    filas.clear()
    expect(await sacarRecibida(recibida(), [], PDF, p)).toMatchObject({ estado: 'duda', duda: { que: 'factura', documento: r.documento } })
    const d = (await sacarRecibida(recibida(), [], PDF, p)).duda!
    expect(d.totalErp10Cent).toBe(d.totalSumiedCent)
    expect(empresa.facturas).toHaveLength(1)
    expect(empresa.pdfs, 'a la que ya estaba no se le sube el PDF').toHaveLength(1)
  })
  it('sin almacén de documentos en ERP10 (como Diez): la factura entra y el PDF se dice que no', async () => {
    const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['62300000', '40000009'], sinAlmacen: true }
    const c = clienteDe(empresa, true)
    const p: PuertoEscribir = { ...mundo().p, erp10: c }
    expect(await sacarRecibida(recibida(), [], PDF, p)).toMatchObject({ estado: 'en_erp10', pdf: 'fallo', porque: 'ERP10 no ha guardado el PDF (500): The specified container does not exist.' })
  })
})

describe('ESP7 · qué abonos caben por la conexión', () => {
  const abono = (x: Partial<RecibidaParaApi> = {}) => { const r = facturaRecibidaErp10(recibida({ iva: [{ pct: 21, base: -34986, cuota: -7347 }], total: -42333, gastos: [{ cuenta: '62900000', importe: -34986 }], abonoPorApi: true, ...x })); return 'porque' in r ? r.porque : r.factura }
  it('solo donde está encendido; con las tres fechas iguales, como los medidos', () => {
    expect(abono()).toMatchObject({ TotalFactura: -423.33, BaseImponible1: -349.86, CuotaIVA1: -73.47, TotalGastosIngresos: -349.86 })
    expect(abono({ abonoPorApi: undefined })).toBe('Es un abono (total negativo o cero), y por aquí no está medido. Sácalo con el Excel.')
  })
  it('con retención, con inversión del sujeto pasivo, de importe cero o mezclado, con el Excel', () => {
    expect(abono({ tipoOperacion: 'ISP', ispInterior: true, total: -34986 })).toMatch(/inversión del sujeto pasivo/)
    expect(abono({ retencion: { tipo: 'PRO', pct: 15, base: -34986, cuota: -5248, cuenta: '47510015' }, total: -37085 })).toMatch(/con retención/)
    expect(abono({ iva: [{ pct: 21, base: 0, cuota: 0 }], total: 0 })).toMatch(/gasto|abono/)
    expect(abono({ iva: [{ pct: 21, base: -34986, cuota: -7347 }, { pct: 10, base: 1000, cuota: 100 }], gastos: [{ cuenta: '62900000', importe: -33986 }], total: -41233 })).toMatch(/mezcla/)
  })
})

describe('ESP7 · un abono metido a mano en ERP10 con otro número', () => {
  const abono = recibida({ numero: 'AB-12', iva: [{ pct: 21, base: -10000, cuota: -2100 }], gastos: [{ cuenta: '62300000', importe: -10000 }], total: -12100, abonoPorApi: true })
  const aMano = { Ejercicio: '2026', Serie: '2', Documento: 97, NumeroFactura: 'AB.12-X', CuentaCliente: '40000009', Fecha: 20261005, FechaFactura: 20261003, TotalFactura: -121 }
  it('del mismo proveedor, día e importe: no se escribe otro y se dice cuál', async () => {
    const m = mundo()
    m.erp.facturas.push({ ...aMano })
    const r = await sacarRecibida(abono, [], null, m.p)
    expect(r).toMatchObject({ estado: 'no_pudo' })
    expect(r.porque).toContain('por el mismo importe («AB.12-X», del 03/10/2026, serie 2, asiento 97)')
    expect(m.erp.altas).toBe(0)
  })
  it('FRC5 · con otro número y otra fecha, también del mes anterior: no se escribe otro', async () => {
    for (const fecha of [20261020, 20260928]) {
      const m = mundo()
      m.erp.facturas.push({ ...aMano, Fecha: fecha, FechaFactura: fecha })
      const r = await sacarRecibida(abono, [], null, m.p)
      expect(r).toMatchObject({ estado: 'no_pudo' })
      expect(r.porque).toContain('asiento 97')
      expect(m.erp.altas).toBe(0)
    }
  })
  it('si ese ya es de otro abono de Sumied, o es de otro importe o de otro proveedor, sale', async () => {
    const m = mundo()
    m.erp.facturas.push({ ...aMano })
    m.p.usados = async () => new Set(['2026|2/97'])
    expect(await sacarRecibida(abono, [], null, m.p)).toMatchObject({ estado: 'en_erp10' })
    for (const cambio of [{ TotalFactura: -121.01 }, { CuentaCliente: '40000010' }]) {
      const otro = mundo()
      otro.erp.facturas.push({ ...aMano, ...cambio })
      expect(await sacarRecibida(abono, [], null, otro.p)).toMatchObject({ estado: 'en_erp10' })
    }
  })
  it('una factura normal igual a otra no se frena por esto', async () => {
    const m = mundo()
    m.erp.facturas.push({ ...aMano, TotalFactura: 121 })
    expect(await sacarRecibida(recibida({ numero: 'F-77' }), [], null, m.p)).toMatchObject({ estado: 'en_erp10' })
  })
})

describe('FRC2 · el asiento que ERP10 hace mal, corregido al entrar', () => {
  const abono = recibida({ numero: 'AB-20', iva: [{ pct: 21, base: -10000, cuota: -2100 }], gastos: [{ cuenta: '62300000', importe: -10000 }], total: -12100, abonoPorApi: true })
  const isp = recibida({ numero: 'ISP-20', tipoOperacion: 'ISP', ispInterior: false, iva: [{ pct: 21, base: 10000, cuota: 2100 }], gastos: [{ cuenta: '62300000', importe: 10000 }], total: 10000 })
  type Linea = { Cuenta: string; Debe: number; Haber: number }
  /** El mundo de arriba, con el diario de ERP10 como lo hace de verdad (C0009: 3367 y 3370) y lo que se le manda corregir. */
  const conDiario = (o: { malo?: Linea[]; noCorrige?: boolean; corte?: 'antes' | 'despues'; noCambia?: boolean; tocaElIva?: boolean; sinAsiento?: boolean; ponerFallaEnErp10?: boolean } = {}) => {
    const m = mundo({ ponerFallaEnErp10: o.ponerFallaEnErp10 })
    const mandados: AsientoCorregido[] = []
    let corregido: Linea[] | null = null
    const deErp10 = (f: Record<string, unknown>): Linea[] => o.malo ?? [
      { Cuenta: '62300000', Debe: 100, Haber: 0 }, { Cuenta: '47200021', Debe: 21, Haber: 0 },
      { Cuenta: '40000009', ...(Number(f.TotalFactura) < 0 ? { Debe: 121, Haber: 0 } : { Debe: 0, Haber: Number(f.TotalFactura) }) }]
    const suya = (doc: number) => m.erp.facturas.find((f) => f.Documento === doc)
    Object.assign(m.p.erp10, {
      facturaSuelta: async (_e: string, _s: string, doc: number) => { const f = suya(doc); return f ? { ...f, ...(corregido && o.tocaElIva ? { CuotaIVA1: 0 } : {}) } : null },
      asientoSuelto: async (_e: string, _s: string, doc: number) => { const f = suya(doc); return !f || o.sinAsiento ? null : { Fecha: Number(f.Fecha), Descripcion: 'inventado', Detalles: corregido ?? deErp10(f) } },
      corregirAsiento: async (ap: AsientoCorregido) => {
        mandados.push(ap)
        if (o.noCorrige) throw new ErrorErp10('ERP10 no ha corregido el asiento (400): inventado', 400)
        if (!o.noCambia && o.corte !== 'antes') corregido = ap.Detalles
        if (o.corte) throw new ErrorErp10('ERP10 no ha corregido el asiento (504): inventado', 504)
      },
    })
    return { ...m, mandados, envio: () => m.filas.get('asiento-1')! }
  }
  it('las líneas: las de ERP10 con su lado y, en la ISP, la 477 con la terminación de su 472; si no da el esperado, nada', () => {
    const malo = [{ Cuenta: '62300000', Debe: 100, Haber: 0 }, { Cuenta: '47200021', Debe: 21, Haber: 0 }, { Cuenta: abono.proveedor, Debe: 121, Haber: 0 }]
    expect(lineasCorregidas(asientoEsperado(abono), malo)?.map((l) => [l.Cuenta, l.Debe, l.Haber])).toEqual([['62300000', -100, 0], ['47200021', -21, 0], [abono.proveedor, 0, -121]])
    expect(lineasCorregidas(asientoEsperado(isp), [malo[0], malo[1], { Cuenta: isp.proveedor, Debe: 0, Haber: 100 }])?.map((l) => [l.Cuenta, l.Debe, l.Haber]))
      .toEqual([['62300000', 100, 0], ['47200021', 21, 0], [isp.proveedor, 0, 100], ['47700021', 0, 21]])
    expect(lineasCorregidas(asientoEsperado(abono), [{ ...malo[0], Cuenta: '62900000' }, malo[1], malo[2]])).toBeNull()
    expect(lineasCorregidas(asientoEsperado(recibida({})), malo)).toBeNull()
    // Una ISP con un descuento: su línea en negativo se queda como está.
    const conDescuento = { ...isp, gastos: [{ cuenta: '62300000', importe: 12000 }, { cuenta: '62900000', importe: -2000 }] }
    expect(lineasCorregidas(asientoEsperado(conDescuento), [{ Cuenta: '62300000', Debe: 120, Haber: 0 }, { Cuenta: '62900000', Debe: -20, Haber: 0 }, malo[1], { Cuenta: isp.proveedor, Debe: 0, Haber: 100 }])?.map((l) => [l.Cuenta, l.Debe, l.Haber]))
      .toEqual([['62300000', 120, 0], ['62900000', -20, 0], ['47200021', 21, 0], [isp.proveedor, 0, 100], ['47700021', 0, 21]])
  })
  it('un abono: se corrige una vez, con su mismo número y su fecha, y queda visto; sale el siguiente', async () => {
    const m = conDiario()
    const r = await sacarRecibida(abono, [], null, m.p)
    expect(r).toMatchObject({ estado: 'en_erp10', documento: 100 })
    expect([r.porque, r.pararAbonos]).toEqual([undefined, undefined])
    expect(m.mandados).toHaveLength(1)
    expect(m.mandados[0]).toMatchObject({ Ejercicio: '2026', Serie: '2', Documento: 100, Fecha: 20261005 })
    expect(m.mandados[0].Detalles.map((l) => [l.Cuenta, l.Debe, l.Haber])).toEqual([['62300000', -100, 0], ['47200021', -21, 0], ['40000009', 0, -121]])
    expect(m.envio()).toMatchObject({ estado: 'en_erp10', asiento_visto_en: expect.any(String) })
    expect(m.envio().por_mirar).toBeUndefined()
    expect(m.erp.altas).toBe(1)
  })
  it('una inversión del sujeto pasivo: se le pone su 477 y queda vista', async () => {
    const m = conDiario()
    expect(await sacarRecibida(isp, [], null, m.p)).toMatchObject({ estado: 'en_erp10' })
    expect(m.mandados[0].Detalles.map((l) => [l.Cuenta, l.Debe, l.Haber])).toEqual([['62300000', 100, 0], ['47200021', 21, 0], ['40000009', 0, 100], ['47700021', 0, 21]])
    expect(m.envio().asiento_visto_en).toEqual(expect.any(String))
  })
  it('si ERP10 corta pero lo ha corregido, se ve al volver a leerlo', async () => {
    const m = conDiario({ corte: 'despues' })
    expect((await sacarRecibida(abono, [], null, m.p)).pararAbonos).toBeUndefined()
    expect(m.envio().asiento_visto_en).toEqual(expect.any(String))
  })
  it('una inversión del sujeto pasivo mal: para las demás como ella, no los abonos', async () => {
    const r = await sacarRecibida(isp, [], null, conDiario({ noCorrige: true }).p)
    expect([r.pararSubclase, r.pararAbonos]).toEqual(['recibida_isp', undefined])
    expect(r.porque).not.toContain('ningún otro abono')
  })
  it('si ERP10 un día los hace bien, no se corrige nada', async () => {
    const m = conDiario({ malo: [{ Cuenta: '62300000', Debe: 0, Haber: 100 }, { Cuenta: '47200021', Debe: 0, Haber: 21 }, { Cuenta: '40000009', Debe: 121, Haber: 0 }] })
    await sacarRecibida(abono, [], null, m.p)
    expect(m.mandados).toHaveLength(0)
    expect(m.envio().asiento_visto_en).toEqual(expect.any(String))
  })
  it.each([
    ['no lo deja corregir', { noCorrige: true }, 'No se ha podido corregir solo: ERP10 no ha corregido el asiento (400)', 1],
    ['corta y no lo ha cambiado', { corte: 'antes' as const }, 'No se ha podido corregir solo: ERP10 no ha corregido el asiento (504)', 1],
    ['dice que sí y no lo cambia', { noCambia: true }, 'no ha dejado bien el asiento de la AB-20', 1],
    ['al corregirlo cambia el registro de IVA', { tocaElIva: true }, 'ha cambiado su registro de IVA (CuotaIVA1)', 1],
    ['no da el asiento', { sinAsiento: true }, 'No se ha podido leer en ERP10 el asiento de la AB-20', 0],
    ['ha usado otra cuenta de gasto', { malo: [{ Cuenta: '62900000', Debe: 100, Haber: 0 }, { Cuenta: '47200021', Debe: 21, Haber: 0 }, { Cuenta: '40000009', Debe: 121, Haber: 0 }] }, 'ERP10 no ha hecho bien el asiento de la AB-20', 0],
  ])('si ERP10 %s, queda por mirar y no sale otro abono', async (_que, o, dice, veces) => {
    const m = conDiario(o)
    const r = await sacarRecibida(abono, [], null, m.p)
    expect(r).toMatchObject({ estado: 'en_erp10', pararAbonos: true })
    expect(m.envio().por_mirar).toContain(dice)
    expect(m.envio().por_mirar).toContain('No sale ningún otro abono')
    expect(m.envio().asiento_visto_en).toBeUndefined()
    expect(m.mandados).toHaveLength(veces)
  })
  it('si se cortó y al volver ya estaba en ERP10, se mira y se dice, pero no se corrige: podría ser de una persona', async () => {
    const m = conDiario({ ponerFallaEnErp10: true })
    await expect(sacarRecibida(abono, [], null, m.p)).rejects.toThrow('se ha cortado')
    m.pasan(4)
    expect(await sacarRecibida(abono, [], null, m.p)).toMatchObject({ estado: 'en_erp10', enlazada: true, pararAbonos: true })
    expect(m.envio().por_mirar).toContain('al ir a mandarla ya estaba en ERP10')
    expect(m.mandados).toHaveLength(0)
    expect(m.erp.altas).toBe(1)
    // Y si se vuelve a cortar justo antes de apuntarlo, se dice a la siguiente.
    Object.assign(m.envio(), { por_mirar: null, alta_pedida_en: '2026-11-19T10:00:00Z' })
    expect(await sacarRecibida(abono, [], null, m.p)).toMatchObject({ estado: 'ya_estaba', pararAbonos: true })
    expect(m.envio().por_mirar).toContain('al ir a mandarla ya estaba en ERP10')
    expect(m.mandados).toHaveLength(0)
  })
})
