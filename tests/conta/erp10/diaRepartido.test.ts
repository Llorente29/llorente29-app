// tests/conta/erp10/diaRepartido.test.ts — R16b · Un día del TPV sale por la conexión con ERP10 como su libro de IVA: la factura
// de los tickets (con todas sus cuentas de ventas, también más de cuatro), cada factura con NIF a su cliente, cada devolución en
// negativo y, si el día lleva una invitación a gasto, su asiento; y su cobro, repartido. Cada factura se apunta en cuanto entra:
// si se corta a la mitad, al volver no se repite ninguna. Y una recibida con más de dos cuentas de gasto. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { sacarUno, type Envio, type PuertoEscribir, type Resultado } from '../../../supabase/functions/_shared/erp10Escribir'
import { pasadaDeLaCola, PARADO_PRIMER_DIA, type Partida, type PuertoApuntar } from '../../../supabase/functions/_shared/erp10Sacar'
import { loQueSaleDesdeLaBase, type BaseCruda } from '../../../supabase/functions/_shared/erp10DesdeLaBase'
import { ClienteErp10, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { armarSalida, fueraEnPalabras, paraElExcel, prepararDescarga } from '@/modules/conta/erp10/salida'
import { aAsientos, aDias, aEmitidas, aPorSalir, aRecibidas } from '@/modules/conta/services/erp10Service'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const DIA = id(1), COBRO = id(91), RECIBIDA = id(2)
const VENTAS = ['70500000', '70500001', '70500002', '70500003', '70500004']
const NOMBRES = new Map([['57000000', '570'], ['43000099', '4300'], ['43000101', '4300'], ['47700000', '477'], ['62700001', '627'], ...VENTAS.map((k) => [k, '705'] as [string, string]),
  ['47200000', '472'], ['41000001', '4100'], ['62900001', '629'], ['62900002', '629'], ['62300001', '623']])
const CUENTAS = [...NOMBRES].map(([codigo, plantilla]) => ({ codigo, plantilla, nombre: `Cuenta inventada ${codigo}` }))
const L = (cuenta: string, debe: number, haber: number, iva?: [number, number], libro = 'issued') =>
  ({ cuenta, plantilla: NOMBRES.get(cuenta)!, nombre: `Cuenta inventada ${cuenta}`, debe, haber, tipoIva: iva?.[0] ?? null, baseIva: iva?.[1] ?? null, libro: iva ? libro : null })
const partida = (entry_id: string, o: Record<string, unknown> = {}) => ({
  entry_id, serie: 1, numero: 1, fecha: '2026-10-05', concepto: 'Inventado R16b', origen: 'sales_day', clase: 'emitida', importe: 561, base_iva: 510,
  numero_factura: null, nif: null, tercero: null, cuentas_base: 5, tiene_pdf: false, de_otro_mes: false, sale: true, avisos: [], ...o,
})
const fila = (o: Record<string, unknown>) => ({ serie: 'Facturas', hasta: null, documentos: 1, nif: null, nombre: null, pct: 10, cliente: null, ...o })

// 561,00 € en 10 facturas: ocho tickets (500 de base, 100 por canal), una con NIF (20, del local) y una devolución (−10). 11,00 € fueron invitación.
const VENTAS_DEL_DIA = [
  ...VENTAS.map((cuenta) => ({ tipo: null, serie: 'Facturas', numero: null, cuenta, base: 100 })),
  { tipo: 'F1', serie: 'Facturas', numero: '5005', cuenta: '70500000', base: 20 }, { tipo: 'R5', serie: 'Facturas', numero: '5008', cuenta: '70500001', base: -10 },
]
function base(o: { ventas?: unknown[]; aMedias?: string[]; soloUna?: boolean } = {}): BaseCruda {
  const libro = [
    fila({ tipo: 'F4', numero: '5001', hasta: '5010', documentos: 8, base: 500, cuota: 50, total: 550 }),
    fila({ tipo: 'F1', numero: '5005', nif: '00000000T', nombre: 'Cliente de ejemplo', base: 20, cuota: 2, total: 22, cliente: '43000101' }),
    fila({ tipo: 'R5', numero: '5008', base: -10, cuota: -1, total: -11 }),
  ]
  return {
    carpeta: 'C:\\Sumied\\0007\\',
    porSalir: { mes: '2026-10-01', desde: '2026-10-01', codigo: '0007', largo: 8, cuentas_nuevas: [], partidas: [
      partida(DIA), partida(COBRO, { origen: 'sales_day_payment', clase: 'asiento' }),
      partida(RECIBIDA, { origen: 'supplier_invoice', clase: 'recibida', numero_factura: 'INV-1', cuentas_base: 3, importe: 121, base_iva: 100 }),
    ] },
    recibidas: { recibidas: [{
      entryId: RECIBIDA, fecha: '2026-10-05', factura: { numero: 'INV-1', fecha: '2026-10-05' }, proveedor: { nombre: 'Proveedor inventado', nif: 'B00000000' }, operacion: 'interior', tienePdf: false, pdf: null,
      lineas: [L('62900001', 50, 0), L('62900002', 30, 0), L('62300001', 20, 0), L('47200000', 21, 0, [21, 100], 'received'), L('41000001', 0, 121)],
    }], cuentas: CUENTAS, yaSalidas: {} },
    emitidas: { emitidas: [], cuentas: [], yaSalidas: {}, corregidas: [] },
    asientos: { asientos: [{ entryId: COBRO, serie: 1, numero: 2, fecha: '2026-10-05', concepto: 'Cobro del día · TPV inventado', origen: 'sales_day_payment', lineas: [
      { cuenta: '57000000', plantilla: '570', nombre: 'Caja inventada', concepto: 'Cobra Efectivo', debe: 550, haber: 0 },
      { cuenta: '43000099', plantilla: '4300', nombre: 'Clientes de contado', concepto: 'El cobro del día · Clientes de contado', debe: 0, haber: 550 },
    ] }], cuentas: CUENTAS, yaSalidas: {} },
    dias: { dias: [{
      entryId: DIA, serie: 1, numero: 1, fecha: '2026-10-05', concepto: 'Factura del día · TPV inventado', origen: 'revo', local: 'Local inventado', localId: null,
      primero: '5001', ultimo: '5010', facturas: 10, contadores: 1, cobroId: COBRO,
      lineas: [L('43000099', 550, 0), L('62700001', 11, 0), L('47700000', 0, 51, [10, 510]), L('70500000', 0, 120), L('70500001', 0, 90), ...VENTAS.slice(2).map((k) => L(k, 0, 100))],
    }], contado: [{ codigo: '43000099', plantilla: '4300', nombre: 'Clientes de contado' }], cuentas: CUENTAS, yaSalidas: {} },
    libroDias: { dias: { [DIA]: libro }, cuentas: [{ codigo: '43000101', plantilla: '4300', nombre: 'Cliente de ejemplo', nif: '00000000T', gastoHabitual: null }] },
    ventasDias: { dias: { [DIA]: o.ventas ?? VENTAS_DEL_DIA }, aMedias: o.aMedias ?? [] },
  }
}

function mundo(empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [] }) {
  const sim = erp10Simulado({ empresas: { 101: empresa } })
  const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const c = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: 'sociedad-a', codEmpresa: '101', nif: 'B00000000' }], codEmpresa: '101', almacen: sinToken, fetch: sim.fetch, escribir: true,
  })
  const filas = new Map<string, Envio>()
  const m = {
    empresa, filas,
    /** Se corta justo después de que ERP10 guarde la factura con este número, antes de apuntarla. */
    cortaTras: null as string | null,
    altas: () => sim.vistas.filter((v) => v.metodo === 'POST' && (v.ruta === '/api/facturas/add' || v.ruta === '/api/apuntes/add')).length,
    lecturasDelMes: () => sim.vistas.filter((v) => v.metodo === 'GET' && v.ruta === '/api/facturas').length,
    p: null as unknown as PuertoEscribir,
  }
  m.p = {
    hoy: '2026-10-20',
    tomar: async (entryId) => {
      const f = filas.get(entryId)
      if (!f) {
        const n: Envio = { id: `e-${entryId}`, entry_id: entryId, estado: 'enviando', erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: 1, lote_id: null }
        filas.set(entryId, n)
        return { tomado: true, envio: { ...n } }
      }
      if (f.estado === 'no_pudo') { f.estado = 'enviando'; return { tomado: true, envio: structuredClone(f) } }
      return { tomado: false, envio: { ...f } }
    },
    poner: async (eid, cambios) => {
      const suya = (cambios as Partial<Envio>).partes?.find((q) => q.numero === m.cortaTras && q.documento)
      if (suya) { m.cortaTras = null; throw new Error('se ha cortado (inventado)') }
      Object.assign([...filas.values()].find((x) => x.id === eid)!, structuredClone(cambios))
    },
    pdf: async () => new Uint8Array(),
    usados: async () => new Set<string>(),
    erp10: c,
  }
  return m
}
const sacar = async (m: ReturnType<typeof mundo>, pedidas: string[], b = base()) => {
  const r = await loQueSaleDesdeLaBase(b, pedidas)
  const resultados: Resultado[] = []
  for (const x of r.salen) resultados.push(...(await sacarUno(x, r.cuentasNuevas, m.p)))
  return { ...r, resultados }
}
/** Lo que queda en cada cuenta de ERP10, en céntimos, sin las que quedan a cero. */
const saldos = (m: ReturnType<typeof mundo>) => {
  const s: Record<string, number> = {}
  for (const l of m.empresa.apuntes.flatMap((a) => a.Detalles)) s[l.Cuenta] = (s[l.Cuenta] ?? 0) + Math.round(Number(l.Debe ?? 0) * 100) - Math.round(Number(l.Haber ?? 0) * 100)
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== 0).sort())
}
const facturas = (m: ReturnType<typeof mundo>) => (m.empresa.facturas ?? []).map((f) => [f.NumeroFactura, f.CuentaCliente, f.TotalFactura])
const TODAS = [['5001-5010', '43000099', 550], ['5005', '43000101', 22], ['5008', '43000099', -11]]
/** Regla 31: los saldos del día en Sumied (la factura y su cobro). Los dos clientes quedan a cero. */
const EN_SUMIED = { 47700000: -5100, 57000000: 55000, 62700001: 1100, 70500000: -12000, 70500001: -9000, 70500002: -10000, 70500003: -10000, 70500004: -10000 }

describe('R16b · un día repartido, por la conexión', () => {
  it('entra como su libro de IVA, con su invitación y su cobro; y en ERP10 queda lo mismo que en Sumied, al céntimo', async () => {
    const m = mundo()
    const { resultados } = await sacar(m, [DIA])
    expect(resultados.map((r) => [r.entryId, r.clase, r.estado])).toEqual([[DIA, 'dia', 'en_erp10'], [COBRO, 'asiento', 'en_erp10']])
    expect(facturas(m)).toEqual(TODAS)
    const [tickets, nif, devolucion] = m.empresa.facturas!
    expect(tickets).toMatchObject({ NumeroFacturasIncluidas340: 8, PrimerNumeroFactura340: '5001', UltimoNumeroFactura340: '5010', BaseImponible1: 500, CuotaIVA1: 50 })
    expect((tickets.Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe])).toEqual(VENTAS.map((k) => [k, 100]))
    expect(nif).toMatchObject({ CifCliente: '00000000T', NombreCliente: 'Cliente de ejemplo' })
    expect(nif.NumeroFacturasIncluidas340).toBeUndefined()
    expect(devolucion).toMatchObject({ BaseImponible1: -10, CuotaIVA1: -1 })
    expect(devolucion.TipoRectificativa).toBeUndefined()
    expect(saldos(m)).toEqual(EN_SUMIED)
    // El envío, con cada factura y su número; el de la primera es el del envío, y las invitaciones, en su asiento.
    const v = m.filas.get(DIA)!
    expect(v.partes!.map((q) => [q.clase, q.numero, q.documento])).toEqual([['serie', '5001-5010', tickets.Documento], ['nif', '5005', nif.Documento], ['devolucion', '5008', devolucion.Documento]])
    expect(v).toMatchObject({ estado: 'en_erp10', erp10_documento: tickets.Documento })
    expect(v.cobro_documento).toBeTruthy()
    // El mes se lee una vez para todas sus facturas, no una por cada una.
    expect(m.lecturasDelMes()).toBeLessThanOrEqual(2)
  })

  it('otra vez: ya estaba, sin una sola alta más', async () => {
    const m = mundo()
    await sacar(m, [DIA])
    const n = m.altas()
    expect((await sacar(m, [DIA])).resultados.map((r) => r.estado)).toEqual(['ya_estaba', 'ya_estaba'])
    expect(m.altas()).toBe(n)
  })

  it('si ERP10 falla en una, se queda a medias con las que entraron; al volver, solo entran las que faltan', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], fallaFactura: '5005' })
    const r1 = await sacar(m, [DIA])
    expect(r1.resultados.map((r) => [r.entryId, r.estado])).toEqual([[DIA, 'no_pudo']])
    expect(facturas(m)).toEqual(TODAS.slice(0, 1))
    expect(m.filas.get(DIA)!.partes!.map((q) => [q.numero, !!q.documento])).toEqual([['5001-5010', true], ['5005', false]])
    delete m.empresa.fallaFactura
    const r2 = await sacar(m, [DIA])
    expect(r2.resultados.map((r) => r.estado)).toEqual(['en_erp10', 'en_erp10'])
    expect(facturas(m)).toEqual(TODAS)
    expect(saldos(m)).toEqual(EN_SUMIED)
  })

  it('cortado justo después de entrar una y antes de apuntarla: al volver la reconoce y no la repite', async () => {
    for (const numero of ['5001-5010', '5005', '5008']) {
      const m = mundo()
      m.cortaTras = numero
      expect((await sacar(m, [DIA])).resultados[0].estado).toBe('no_pudo')
      expect((await sacar(m, [DIA])).resultados.map((r) => r.estado)).toEqual(['en_erp10', 'en_erp10'])
      expect(facturas(m)).toEqual(TODAS)
      expect(saldos(m)).toEqual(EN_SUMIED)
    }
  })

  it('una que ya está en ERP10 y no metió Sumied para el día: ni se enlaza ni se repite, y lo dice', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], facturas: [{ Ejercicio: '2026', Serie: '1', Documento: 7, NumeroFactura: '5005', CuentaCliente: '43000101', CifCliente: '00000000T', Fecha: 20261005, TotalFactura: 22 }] })
    const [r] = (await sacar(m, [DIA])).resultados
    expect(r.estado).toBe('no_pudo')
    expect(r.porque).toMatch(/La factura 5005 de ese día ya está en ERP10 \(serie 1, asiento 7\) y no la ha metido Sumied/)
    expect(facturas(m).filter(([n]) => n === '5005')).toHaveLength(1)
  })

  it('una devolución que ERP10 guarda mal: el día entra, se dice y se paran las siguientes', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], abonoEnPositivo: true })
    const [r] = (await sacar(m, [DIA])).resultados
    expect(r).toMatchObject({ estado: 'en_erp10', pararRectificativas: true })
    expect(r.porque).toMatch(/^ERP10 no ha guardado bien la devolución 5008/)
    expect(m.filas.get(DIA)!.por_mirar).toBe(r.porque)
  })

  it('si los tickets no dan lo que el libro, el día no sale y dice cuál', async () => {
    const r = await loQueSaleDesdeLaBase(base({ ventas: VENTAS_DEL_DIA.map((v) => (v.numero === '5005' ? { ...v, base: 19 } : v)) }), [DIA])
    expect(r.salen).toEqual([])
    expect(r.noSalen[0].porque).toMatch(/^La factura 5005 vende 19,00 € según sus tickets y 20,00 € según el libro/)
  })
})

describe('R16b · una recibida con más de dos cuentas de gasto', () => {
  it('sale por la conexión, con todas', async () => {
    const m = mundo()
    expect((await sacar(m, [RECIBIDA])).resultados.map((r) => r.estado)).toEqual(['en_erp10'])
    expect((m.empresa.facturas![0].Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe]).sort()).toEqual([['62300001', 20], ['62900001', 50], ['62900002', 30]])
  })
})

describe('R16b · lo que no cabe en el Excel', () => {
  const armar = (b: BaseCruda) => armarSalida(aPorSalir(b.porSalir), aRecibidas(b.recibidas), aEmitidas(b.emitidas), b.carpeta, aAsientos(b.asientos), aDias(b.dias, b.libroDias, b.ventasDias))
  it('el día (con su cobro y su invitación) y la recibida se quedan fuera, y se dice cuáles', () => {
    const { salida, fuera } = paraElExcel(armar(base()))
    expect(fuera).toEqual({ rectificativas: [], recibidas: ['INV-1'], dias: ['2026-10-05'] })
    expect(fueraEnPalabras(fuera)).toBe('la recibida INV-1 y las ventas del 05/10')
    expect([salida.ficheros.dias, salida.ficheros.asientos, salida.ficheros.recibidas, salida.totalDias, salida.totalRecibidas]).toEqual([[], [], [], 0, 0])
  })
  it('un día que cabe pero se quedó a medias por la conexión tampoco va: se repetiría', () => {
    const b = base({ aMedias: [DIA] })
    const s = armar(b)
    expect(s.ficheros.dias[0].soloConexion).toBe(true)
  })
  it('la huella del día por la conexión es la misma que por la pantalla', async () => {
    const b = base()
    const pantalla = (await prepararDescarga(armar(b))).partidas.find((p) => p.entry_id === DIA)!
    const [x] = (await loQueSaleDesdeLaBase(b, [DIA])).salen
    expect(x.huella).toBe(pantalla.huella)
  })
})

// ── Lo que encontró la revisión (23/12) ──────────────────────────────────────────────

type Suelta = Record<string, unknown>
const elDia = (b: BaseCruda) => (b.dias as unknown as { dias: Suelta[] }).dias[0]
const suLibro = (b: BaseCruda) => (b.libroDias as unknown as { dias: Record<string, Suelta[]> }).dias
/** El mismo día, con 100 € de los tickets al 21 %: la serie viene en dos filas, una F4 y otra F2, con el mismo rango. */
function dosTipos(): BaseCruda {
  const b = base()
  const [t, ...otras] = suLibro(b)[DIA]
  suLibro(b)[DIA] = [{ ...t, documentos: 8, base: 400, cuota: 40, total: 440 }, { ...t, tipo: 'F2', documentos: 2, pct: 21, base: 100, cuota: 21, total: 121 }, ...otras]
  elDia(b).lineas = [L('43000099', 561, 0), L('62700001', 11, 0), L('47700000', 0, 41, [10, 410]), L('47700000', 0, 21, [21, 100]), L('70500000', 0, 120), L('70500001', 0, 90), ...VENTAS.slice(2).map((k) => L(k, 0, 100))]
  const cobro = (b.asientos as unknown as { asientos: { lineas: { debe: number; haber: number }[] }[] }).asientos[0].lineas
  cobro[0].debe = 561; cobro[1].haber = 561
  Object.assign(b.ventasDias!, { tickets: { [DIA]: [{ serie: 'Facturas', tickets: 8 }] } })
  return b
}

describe('R16b · revisión: ninguna factura de un día se pierde ni se repite', () => {
  it('con dos tipos de I.V.A., los tickets de la serie son una sola factura con los dos, y su recuento, el de verdad', async () => {
    const m = mundo()
    expect((await sacar(m, [DIA], dosTipos())).resultados.map((r) => r.estado)).toEqual(['en_erp10', 'en_erp10'])
    expect(facturas(m)).toEqual([['5001-5010', '43000099', 561], ['5005', '43000101', 22], ['5008', '43000099', -11]])
    expect(m.empresa.facturas![0]).toMatchObject({ NumeroFacturasIncluidas340: 8 })
    const tipos = [1, 2].map((n) => [m.empresa.facturas![0][`BaseImponible${n}`], m.empresa.facturas![0][`CuotaIVA${n}`]])
    expect(tipos.sort()).toEqual([[100, 21], [400, 40]])
  })

  it('dos contadores con el mismo número al mismo cliente: el día no sale y lo dice, sin meter nada', async () => {
    const b = base({ ventas: [...VENTAS_DEL_DIA.slice(0, 6), { tipo: 'R5', serie: 'Facturas', numero: '5008', cuenta: '70500001', base: -5 }, { tipo: 'R5', serie: 'Otra', numero: '5008', cuenta: '70500001', base: -5 }] })
    const [t, n, d] = suLibro(b)[DIA]
    suLibro(b)[DIA] = [t, n, { ...d, base: -5, cuota: -0.5, total: -5.5 }, { ...d, serie: 'Otra', base: -5, cuota: -0.5, total: -5.5 }]
    const r = await loQueSaleDesdeLaBase(b, [DIA])
    expect(r.salen).toEqual([])
    expect(r.noSalen[0].porque).toMatch(/^Dos facturas del día llevan el mismo número, 5008, a Clientes de contado/)
  })

  it('un día cuyo libro no llega no sale como una sola factura', async () => {
    const b = base()
    delete suLibro(b)[DIA]
    const r = await loQueSaleDesdeLaBase(b, [DIA])
    expect(r.salen).toEqual([])
    expect(r.noSalen[0].porque).toMatch(/^No se ha podido leer su libro de I\.V\.A\./)
  })

  it('si el día cambia después de empezar, no se manda nada más', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], fallaFactura: '5005' })
    await sacar(m, [DIA])
    delete m.empresa.fallaFactura
    const b = base()
    elDia(b).ultimo = '5011'; suLibro(b)[DIA][0].hasta = '5011'
    const n = m.altas()
    const [r] = (await sacar(m, [DIA], b)).resultados
    expect(r.estado).toBe('no_pudo')
    expect(r.porque).toMatch(/^El día ha cambiado desde que se empezó a sacar: la factura 5001-5010 \(en ERP10, serie 1, asiento \d+\) ya no es la misma/)
    expect(m.altas()).toBe(n)
  })

  it('si ERP10 rechaza la primera por un dato malo, no hay nada allí y el día no se queda sujeto; si falla sin decir por qué, sí', async () => {
    const m = mundo()
    const alta = m.p.erp10.altaFactura.bind(m.p.erp10)
    let codigo = 400
    m.p.erp10.altaFactura = async () => { throw Object.assign(new Error('no (inventado)'), { status: codigo }) }
    await sacar(m, [DIA])
    expect(m.filas.get(DIA)).toMatchObject({ estado: 'no_pudo', partes: null })
    codigo = 500
    await sacar(m, [DIA])
    expect(m.filas.get(DIA)!.partes!.map((q) => [q.numero, !!q.documento])).toEqual([['5001-5010', false]])
    m.p.erp10.altaFactura = alta
    expect((await sacar(m, [DIA])).resultados.map((r) => r.estado)).toEqual(['en_erp10', 'en_erp10'])
    expect(facturas(m)).toEqual(TODAS)
  })

  it('un día empezado por partes que luego llega como una sola factura tampoco se manda', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], fallaFactura: '5005' })
    await sacar(m, [DIA])
    const n = m.altas()
    const x = await loQueSaleDesdeLaBase(base(), [DIA])
    const dia = structuredClone(x.salen[0]) as Extract<(typeof x.salen)[number], { clase: 'dia' }>
    delete dia.api.partes
    const [r] = await sacarUno(dia, x.cuentasNuevas, m.p)
    expect(r.porque).toMatch(/^Parte de las facturas de este día ya está en ERP10/)
    expect(m.altas()).toBe(n)
  })

  it('una pedida que no entró, y mientras alguien mete otra con su número y otro importe: no se enlaza', async () => {
    const m = mundo({ cif: 'B00000000', apuntes: [], fallaFactura: '5005' })
    await sacar(m, [DIA])
    delete m.empresa.fallaFactura
    m.empresa.facturas!.push({ Ejercicio: '2026', Serie: '1', Documento: 77, NumeroFactura: '5005', CuentaCliente: '43000101', CifCliente: '00000000T', Fecha: 20261005, FechaFactura: 20261005, TotalFactura: 99 })
    expect((await sacar(m, [DIA])).resultados[0].porque).toMatch(/La factura 5005 de ese día ya está en ERP10 \(serie 1, asiento 77\)/)
  })

  it('un día de una sola factura con invitación, cortado entre la factura y su asiento: al volver, ni se repite ni pregunta', async () => {
    const b = base({ ventas: VENTAS.map((cuenta) => ({ tipo: null, serie: 'Facturas', numero: null, cuenta, base: 100 })) })
    suLibro(b)[DIA] = [suLibro(b)[DIA][0]]
    elDia(b).facturas = 8
    elDia(b).lineas = [L('43000099', 539, 0), L('62700001', 11, 0), L('47700000', 0, 50, [10, 500]), ...VENTAS.map((k) => L(k, 0, 100))]
    const cobro = (b.asientos as unknown as { asientos: { lineas: { debe: number; haber: number }[] }[] }).asientos[0].lineas
    cobro[0].debe = 539; cobro[1].haber = 539
    const m = mundo({ cif: 'B00000000', apuntes: [], fallaAsiento: 'TPV' })
    m.empresa.fallaAsiento = ''
    const alta = m.p.erp10.altaApunte!.bind(m.p.erp10)
    let corta = true
    m.p.erp10.altaApunte = async (a) => { const r = await alta(a); if (corta) { corta = false; throw new Error('se ha cortado (inventado)') } return r }
    expect((await sacar(m, [DIA], b)).resultados[0].estado).toBe('no_pudo')
    expect((await sacar(m, [DIA], b)).resultados.map((r) => r.estado)).toEqual(['en_erp10', 'en_erp10'])
    expect(facturas(m)).toEqual([['5001-5010', '43000099', 550]])
    expect(saldos(m)).toEqual({ 47700000: -5000, 57000000: 53900, 62700001: 1100, ...Object.fromEntries(VENTAS.map((k) => [k, -10000])) })
  })
})

describe('R16b · la cola y los días del TPV', () => {
  const EMPRESA = 'sociedad-a'
  function cola(o: { diaProbado: boolean; empresa?: EmpresaSimulada }) {
    const m = mundo(o.empresa)
    const lotes: Partida[][] = []
    const puerto = { ...m.p, apuntar: async (ps: Partida[]) => { lotes.push(ps); return { lote: `lote-${lotes.length}` } },
      apuntado: async (lote: string, r: Resultado) => { m.filas.get(r.entryId)!.lote_id = lote } } as PuertoEscribir & PuertoApuntar
    const pasada = () => pasadaDeLaCola({
      pendientes: async () => [{ entry_id: DIA, account_id: 'c', company_id: EMPRESA, entry_date: '2026-10-05' }],
      empresa: async () => ({ base: async () => base(), puerto: () => puerto, diaProbado: async () => o.diaProbado }),
    })
    return { m, lotes, pasada }
  }
  it('el primer día no sale solo: se queda parado diciendo que lo saque una persona', async () => {
    const { m, pasada } = cola({ diaProbado: false })
    expect(await pasada()).toMatchObject({ en_erp10: 0, parados: 1 })
    expect(m.altas()).toBe(0)
    expect(m.filas.get(DIA)).toMatchObject({ estado: 'no_pudo', motivo: PARADO_PRIMER_DIA, intentos: 3 })
  })
  it('el primero, sacado con el botón y con el cobro sin entrar: la cola no lo toca ni lo vuelve a coger', async () => {
    const { m, pasada } = cola({ diaProbado: false, empresa: { cif: 'B00000000', apuntes: [], fallaAsiento: 'Cobr' } })
    await sacar(m, [DIA])
    const n = m.altas()
    await pasada()
    expect(m.altas()).toBe(n)
    expect(m.filas.get(DIA)).toMatchObject({ estado: 'en_erp10', como: 'excel', intentos: 3 })
  })
  it('probado, sale solo, con su cobro, y se apuntan los dos', async () => {
    const { m, lotes, pasada } = cola({ diaProbado: true })
    await pasada()
    expect(facturas(m)).toEqual(TODAS)
    expect(lotes.flat().map((x) => x.entry_id)).toEqual([DIA, COBRO])
  })
  it('si el cobro falla, el día no se da por apuntado y el cobro sale en la siguiente; a la tercera, espera a una persona', async () => {
    const { m, lotes, pasada } = cola({ diaProbado: true, empresa: { cif: 'B00000000', apuntes: [], fallaAsiento: 'Cobr' } })
    await pasada()
    expect(facturas(m)).toEqual(TODAS)
    expect(lotes).toEqual([])
    expect(m.filas.get(DIA)).toMatchObject({ estado: 'en_erp10', lote_id: null, intentos: 2 })
    await pasada()
    await pasada()
    expect(m.filas.get(DIA)).toMatchObject({ intentos: 4, como: 'excel' })
    delete m.empresa.fallaAsiento
    await pasada()
    expect(facturas(m)).toEqual(TODAS)
    expect(lotes.flat().map((x) => x.entry_id)).toEqual([DIA, COBRO])
  })
})
