// tests/conta/erp10/rectificativas.test.ts — ESP5 (Julio, 22/12: «debería ser un proceso automático») · Las rectificativas de venta
// salen solas a ERP10 y la cola no choca consigo misma. Con el cliente de verdad contra el ERP10 simulado y una base de mentira.
// La forma de la rectificativa, la medida en ERP10 el 22/12 en tres de QBO metidas a mano (serie 1, TipoRectificativa 2, el número y
// la fecha de la que corrige, todos los importes en negativo). Nombres, NIF y cifras, inventados (T11).

import { describe, expect, it } from 'vitest'
import { ClienteErp10, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { loQueSaleDesdeLaBase, type BaseCruda } from '../../../supabase/functions/_shared/erp10DesdeLaBase'
import type { Envio, PuertoEscribir } from '../../../supabase/functions/_shared/erp10Escribir'
import { RECTIFICATIVA_NO_SALE } from '../../../supabase/functions/_shared/erp10Ficheros'
import { aEmitidas, aPorSalir, aRecibidas } from '../../../supabase/functions/_shared/erp10Lectura'
import { armarSalida, fueraEnPalabras, paraElExcel } from '../../../supabase/functions/_shared/erp10Salida'
import { pasadaDeLaCola, type EnCola, type Partida, type PuertoApuntar } from '../../../supabase/functions/_shared/erp10Sacar'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const EMPRESA = '00000000-0000-4000-8000-0000000050f0'
const CUENTA = '00000000-0000-4000-8000-0000000050f9'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const L = (cuenta: string, plantilla: string, debe: number, haber: number, iva: [number, number] | null = null) =>
  ({ cuenta, plantilla, debe, haber, tipoIva: iva?.[0] ?? null, baseIva: iva?.[1] ?? null })

/** 1: la factura. 2 y 3: rectificativas suyas (con el asiento al revés, como los guarda Sumied, y con los importes en negativo). */
const emitidas = (rectifica: boolean, espera = false) => [
  { entryId: id(1), fecha: '2026-10-05', factura: { numero: '2026/3/901', fecha: '2026-10-05' }, cliente: { nombre: 'Cliente Inventado ESP5, S.L.', nif: 'B00000000' }, origen: 'automatica',
    rectificativa: false, tipoFactura: 'F1', operacion: 'interior', recargo: 0, retencion: 0, serie: '1', tienePdf: true, pdf: { ruta: 'inventado/1.pdf', nombre: '1.pdf' },
    lineas: [L('43000001', '430', 121, 0), L('70500000', '705', 0, 100), L('47700021', '477', 0, 21, [21, 100])] },
  ...[[2, -30, -6.3], [3, -10, -2.1]].map(([n, base, iva]) => ({
    entryId: id(n), fecha: '2026-10-20', factura: { numero: `2026/2/90${n}`, fecha: '2026-10-20' }, cliente: { nombre: 'Cliente Inventado ESP5, S.L.', nif: 'B00000000' }, origen: 'a_mano',
    rectificativa: true, rectifica: rectifica ? { numero: '2026/3/901', fecha: '2026-10-05', espera } : null, tipoFactura: 'R4', operacion: 'interior', recargo: 0, retencion: 0, serie: rectifica ? '1' : '2',
    tienePdf: true, pdf: { ruta: `inventado/${n}.pdf`, nombre: `${n}.pdf` },
    lineas: [L('43000001', '430', 0, -(base + iva)), L('70500000', '705', -base, 0), L('47700021', '477', -iva, 0, [21, base])],
  })),
]
const partida = (n: number) => ({ entry_id: id(n), serie: 1, numero: n, fecha: n === 1 ? '2026-10-05' : '2026-10-20', concepto: `Inventado ESP5 ${n}`, origen: 'customer_invoice', clase: 'emitida', importe: 121, base_iva: 100,
  numero_factura: `ESP5-${n}`, nif: 'B00000000', tercero: 'Cliente Inventado ESP5, S.L.', cuentas_base: 1, tiene_pdf: true, de_otro_mes: false, sale: true, avisos: [] })
function base(fuera: ReadonlySet<string>, rectifica = true, espera = false): BaseCruda {
  return {
    carpeta: 'C:\\Sumied\\0007\\',
    porSalir: { mes: '2026-10-01', desde: '2026-10-01', codigo: '0007', largo: 8, cuentas_nuevas: [], partidas: [1, 2, 3].map(partida).filter((x) => !fuera.has(x.entry_id)) },
    recibidas: { recibidas: [], cuentas: [], yaSalidas: {} },
    emitidas: { emitidas: emitidas(rectifica, espera).filter((x) => !fuera.has(x.entryId)), yaSalidas: {}, corregidas: [],
      cuentas: [{ codigo: '43000001', plantilla: '430', nombre: 'Cliente Inventado ESP5', nif: 'B00000000', gastoHabitual: null }, { codigo: '70500000', plantilla: '705', nombre: 'Servicios inventados', nif: null, gastoHabitual: null }] },
    asientos: { asientos: [], cuentas: [], yaSalidas: {} },
    dias: { dias: [], contado: [], cuentas: [], yaSalidas: {} },
  }
}

function mundo(o: { rectifica?: boolean; pierde?: boolean; aMano?: number; esperaALaSuya?: boolean } = {}) {
  const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['43000001', '70500000', '47700021'], pierdeRectificativa: o.pierde }
  const sim = erp10Simulado({ empresas: { 101: empresa } })
  const almacen: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const cliente = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: EMPRESA, codEmpresa: '101', nif: 'B00000000' }], codEmpresa: '101', almacen, fetch: sim.fetch, escribir: true,
  })
  const envios = new Map<string, Envio>()
  if (o.aMano) envios.set(id(o.aMano), { id: `e-${id(o.aMano)}`, entry_id: id(o.aMano), estado: 'en_erp10', erp10_ejercicio: '2026', erp10_serie: '1', erp10_documento: 3341, enlazada: false, pdf: null, motivo: null, intentos: 2, lote_id: null, como: 'excel' })
  const apuntadas = new Set<string>()
  const lotes: Partida[][] = []
  let igualado = false
  let turno: string | null = null
  let turnos = 0
  const puerto: PuertoEscribir & PuertoApuntar = {
    hoy: '2026-11-20',
    tomar: async (entryId) => {
      const f = envios.get(entryId)
      if (f && f.estado !== 'no_pudo') return { tomado: false, envio: { ...f } }
      const n: Envio = { id: `e-${entryId}`, entry_id: entryId, estado: 'enviando', erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: (f?.intentos ?? 0) + 1, lote_id: null, como: f?.como ?? null }
      envios.set(entryId, n)
      return { tomado: true, envio: { ...n } }
    },
    poner: async (eid, cambios) => { Object.assign([...envios.values()].find((x) => x.id === eid)!, { como: 'sola' }, cambios) },
    pdf: async () => new Uint8Array([37, 80, 68, 70]),
    usados: async () => new Set(),
    erp10: cliente,
    apuntar: async (partidas) => { lotes.push(partidas); for (const x of partidas) apuntadas.add(x.entry_id); return { lote: `lote-${lotes.length}` } },
    apuntado: async (lote, r) => { envios.get(r.entryId)!.lote_id = lote },
  }
  // Las reglas de conta_erp10_cola que cuentan aquí.
  const pendientes = async (): Promise<EnCola[]> => [1, 2, 3].map(id).filter((x) => {
    if (apuntadas.has(x)) return false
    const e = envios.get(x)
    if (!e) return true
    if (e.estado === 'en_erp10') return !e.lote_id && !(e.como === 'excel' && e.intentos >= 3)
    return e.estado === 'no_pudo' && e.intentos < 3 && e.como !== 'excel'
  }).map((x) => ({ entry_id: x, account_id: CUENTA, company_id: EMPRESA, entry_date: '2026-10-05' }))
  const pasada = (antes?: () => Promise<void>) => pasadaDeLaCola({
    pendientes,
    turno: async () => { if (turno) return null; const mio = `t-${++turnos}`; turno = mio; return { soltar: async () => { if (turno === mio) turno = null } } },
    empresa: async () => ({
      base: async () => { await antes?.(); return base(apuntadas, o.rectifica ?? true, !!o.esperaALaSuya && !apuntadas.has(id(1))) },
      puerto: () => puerto,
      rectificativaSinMirar: async () => igualado ? null : [...envios.values()].find((x) => x.estado === 'en_erp10' && x.por_mirar)?.por_mirar ?? null,
    }),
  })
  const altas = () => sim.vistas.filter((v) => v.metodo === 'POST' && v.ruta === '/api/facturas/add').length
  const subidas = () => sim.vistas.filter((v) => v.metodo === 'POST' && v.ruta === '/api/facturas/upload').length
  return { empresa, envios, apuntadas, lotes, pasada, altas, subidas, sim, libre: () => turno === null, igualar: () => { igualado = true } }
}

describe('ESP5 · una rectificativa de venta sale sola, como la guarda ERP10', () => {
  it('serie 1, tipo 2, con el número y la fecha de la que corrige, en negativo; con su PDF y apuntada en la salida', async () => {
    const m = mundo()
    expect(await m.pasada()).toMatchObject({ cogidos: 3, en_erp10: 3, no_pudo: 0, parados: 0 })
    const r = m.empresa.facturas!.find((f) => f.NumeroFactura === '2026/2/902')!
    expect(r).toMatchObject({
      Ejercicio: '2026', Serie: '1', TipoAsiento: 1, TipoFactura: 1, Fecha: 20261020, FechaFactura: 20261020, CuentaCliente: '43000001',
      TipoRectificativa: 2, NumeroFacturaRectificativa: '2026/3/901', FechaFacturaRectificativa: 20261005,
      BaseImponible1: -30, PorcentajeIVA1: 21, CuotaIVA1: -6.3, TotalFactura: -36.3, TotalGastosIngresos: -30,
    })
    expect((r.Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe])).toEqual([['70500000', -30]])
    // La factura de siempre no cambia: ni rastro de rectificativa.
    expect(Object.keys(m.empresa.facturas!.find((f) => f.NumeroFactura === '2026/3/901')!).filter((k) => /Rectificativa/.test(k))).toEqual([])
    expect(m.envios.get(id(2))).toMatchObject({ estado: 'en_erp10', como: 'sola', motivo: null })
    expect([...m.apuntadas].sort()).toEqual([id(1), id(2), id(3)])
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
    expect(m.altas()).toBe(3)
  })
  it('si ERP10 no la guarda como se mandó, lo dice en su envío y no sale ninguna más; las facturas siguen', async () => {
    const m = mundo({ pierde: true })
    expect(await m.pasada()).toMatchObject({ en_erp10: 2, no_pudo: 1 })
    expect(m.envios.get(id(2))!.por_mirar).toMatch(/^ERP10 no ha guardado bien la rectificativa 2026\/2\/902 \(serie 1, asiento \d+\): TipoRectificativa vacío en vez de 2; .*la factura que corrige, vacía en vez de 2026\/3\/901\. No sale ninguna otra rectificativa hasta que la corrijas en ERP10 y des el mes por igualado en el paso 3\.$/)
    // El aviso no va en el motivo: reponer un PDF escribe ahí.
    expect(m.envios.get(id(2))!.motivo).toBeNull()
    expect(m.altas()).toBe(2)
    expect(await m.pasada()).toMatchObject({ cogidos: 1, en_erp10: 0, parados: 1 })
    expect(m.envios.get(id(3))).toMatchObject({ estado: 'no_pudo', intentos: 3 })
    expect(m.envios.get(id(3))!.motivo).toContain('No ha salido: ERP10 no ha guardado bien la rectificativa 2026/2/902')
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
    expect(m.altas()).toBe(2)
  })
  it('dado el mes por igualado, vuelven a salir', async () => {
    const m = mundo({ pierde: true })
    await m.pasada()
    m.empresa.pierdeRectificativa = false
    m.igualar()
    expect(await m.pasada()).toMatchObject({ en_erp10: 1, parados: 0 })
    expect(m.envios.get(id(3))).toMatchObject({ estado: 'en_erp10' })
    expect(m.altas()).toBe(3)
  })
  it('si se cortó antes de comprobarla, la compara al volver, sin mandarla otra vez', async () => {
    const m = mundo({ pierde: true })
    await m.pasada()
    // Como si se hubiera cortado justo después del alta: ni aviso ni apuntada.
    Object.assign(m.envios.get(id(2))!, { por_mirar: null, lote_id: null }); m.apuntadas.delete(id(2))
    await m.pasada()
    expect(m.envios.get(id(2))!.por_mirar).toContain('ERP10 no ha guardado bien la rectificativa 2026/2/902')
    expect(m.apuntadas.has(id(2))).toBe(true)
    expect(m.altas()).toBe(2)
  })
  it('espera a que la factura que corrige esté en ERP10, sin quedarse parada, y sale en la pasada siguiente', async () => {
    const m = mundo({ esperaALaSuya: true })
    expect(await m.pasada()).toMatchObject({ en_erp10: 1, no_pudo: 0, parados: 0 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['2026/3/901'])
    expect([m.envios.get(id(2)), m.envios.get(id(3))]).toEqual([undefined, undefined])
    expect((await loQueSaleDesdeLaBase(base(new Set(), true, true), [id(2)])).noSalen).toEqual([{ entryId: id(2), porque: 'Espera a que entre en ERP10 la 2026/3/901, que es la que corrige.' }])
    expect(await m.pasada()).toMatchObject({ en_erp10: 2 })
  })
  it('en una empresa donde aún no salen por la conexión (la base no dice cuál corrige), parada con su porqué, como antes', async () => {
    const m = mundo({ rectifica: false })
    expect(await m.pasada()).toMatchObject({ en_erp10: 1, parados: 2 })
    expect(m.envios.get(id(2))).toMatchObject({ estado: 'no_pudo', como: 'excel', motivo: RECTIFICATIVA_NO_SALE })
    expect(m.altas()).toBe(1)
  })
})

describe('ESP5 · la que metió una persona a mano en ERP10', () => {
  it('se apunta en la salida y no se toca nada en ERP10: ni alta ni PDF; la cola la suelta', async () => {
    const m = mundo({ aMano: 2 })
    expect(await m.pasada()).toMatchObject({ en_erp10: 2, ya_estaban: 1 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['2026/3/901', '2026/2/903'])
    expect(m.subidas()).toBe(2)
    expect(m.envios.get(id(2))).toMatchObject({ erp10_documento: 3341, pdf: null, lote_id: 'lote-1', como: 'excel' })
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
  })
  it('y si por aquí no se puede apuntar, también la suelta', async () => {
    const m = mundo({ aMano: 2, rectifica: false })
    await m.pasada()
    expect(m.envios.get(id(2))).toMatchObject({ estado: 'en_erp10', como: 'excel', intentos: 3, erp10_documento: 3341 })
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
  })
})

describe('ESP5 · una sola pasada a la vez', () => {
  it('la que llega mientras otra sigue no escribe nada y lo deja para la siguiente; al acabar, el turno queda libre', async () => {
    const m = mundo()
    let segunda: unknown = null
    const primera = await m.pasada(async () => { segunda ??= await m.pasada() })
    expect(segunda).toMatchObject({ cogidos: 3, ocupadas: 3, en_erp10: 0 })
    expect(primera).toMatchObject({ en_erp10: 3, ocupadas: 0 })
    expect(m.altas()).toBe(3)
    expect(m.libre()).toBe(true)
  })
  it('si la pasada se rompe a la mitad, suelta el turno', async () => {
    const m = mundo()
    expect(await m.pasada(async () => { throw new Error('inventado') })).toMatchObject({ sin_conexion: 3 })
    expect(m.libre()).toBe(true)
  })
})

describe('ESP5 · el Excel no lleva rectificativas', () => {
  it('se quedan fuera de los libros, de los PDF y del total, y se dice cuáles', async () => {
    const b = base(new Set())
    const s = armarSalida(aPorSalir(b.porSalir), aRecibidas(b.recibidas), aEmitidas(b.emitidas), b.carpeta)
    expect(s.ficheros.expedidas).toHaveLength(3)
    const { salida, fuera } = paraElExcel(s)
    expect(fuera).toEqual({ rectificativas: ['2026/2/902', '2026/2/903'], recibidas: [], dias: [] })
    expect(fueraEnPalabras(fuera)).toBe('las rectificativas 2026/2/902 y 2026/2/903')
    expect(salida.ficheros.expedidas.map((f) => f.entryId)).toEqual([id(1)])
    expect(salida.ficheros.pdfs.map((p) => p.entryId)).toEqual([id(1)])
    expect([salida.totalEmitidas, salida.listas.emitidas.length, salida.listas.pdf.length]).toEqual([121, 1, 1])
    // Sin rectificativas, la salida es la misma.
    expect(paraElExcel(salida).salida).toBe(salida)
    expect((await loQueSaleDesdeLaBase(b, [id(2)])).salen).toHaveLength(1)
  })
})
