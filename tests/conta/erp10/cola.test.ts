// tests/conta/erp10/cola.test.ts — X10f · Lo validado sale solo a ERP10 (supabase/functions/_shared/
// erp10Sacar.ts: pasadaDeLaCola y sacarYApuntar, la misma pieza que el botón). Con el cliente de verdad
// contra el ERP10 simulado y una base de mentira cuyos `pendientes` siguen las reglas de
// conta_erp10_cola (20261120T2010): la salida encendida, la prueba hecha (la primera salida de la empresa,
// igualada después), lo que no ha salido, sin lo que está en ERP10, lo que se está sacando, lo que falló
// hace menos de 5 minutos, lo que ya falló tres veces y lo parado. En el orden en que se validó.
// La regla 31: la misma factura sale igual por el botón que sola (la misma huella). Inventado (T11).

import { describe, expect, it } from 'vitest'
import { ClienteErp10, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { loQueSaleDesdeLaBase, type BaseCruda } from '../../../supabase/functions/_shared/erp10DesdeLaBase'
import type { Envio, PuertoEscribir } from '../../../supabase/functions/_shared/erp10Escribir'
import { pasadaDeLaCola, PARADA_SUBCLASE, sacarYApuntar, type EnCola, type Partida, type PdfPendiente, type Probada, type PuertoApuntar } from '../../../supabase/functions/_shared/erp10Sacar'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const EMPRESA = '00000000-0000-4000-8000-0000000010f0'
const CUENTA = '00000000-0000-4000-8000-0000000010f9'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const L = (cuenta: string, plantilla: string, debe: number, haber: number, iva: [number, number] | null = null) =>
  ({ cuenta, plantilla, debe, haber, tipoIva: iva?.[0] ?? null, baseIva: iva?.[1] ?? null, deducible: iva ? 'yes' : null, recargo: null, modeloRetencion: null })
const partida = (n: number, o: Record<string, unknown> = {}) => ({
  entry_id: id(n), serie: 2, numero: n, fecha: `2026-10-0${n}`, concepto: `Inventado X10f ${n}`, origen: 'manual', clase: 'recibida', importe: 121, base_iva: 100,
  numero_factura: `X10F-${n}`, nif: 'B00000000', tercero: 'Proveedor Inventado X10f, S.L.', cuentas_base: 1, tiene_pdf: false, de_otro_mes: false, sale: true, avisos: [], ...o,
})
const recibida = (n: number, proveedor = '4000001') => ({
  entryId: id(n), fecha: `2026-10-0${n}`, factura: { numero: `X10F-${n}`, fecha: `2026-10-0${n}` }, proveedor: { nombre: 'Proveedor Inventado X10f, S.L.', nif: 'B00000000' },
  operacion: 'interior', lineas: [L('6290001', '629', 100, 0), L('47200000', '472', 21, 0, [21, 100]), L(proveedor, '400', 0, 121)], tienePdf: false, pdf: null,
})
/** A28 · La 6: una recibida con retención del 1 % (módulos, modelo 111, en la 47510001), con las cifras de la 2026/1/21 de QBO. */
const recibidaRet = (n: number) => ({
  entryId: id(n), fecha: `2026-10-0${n}`, factura: { numero: `X10F-${n}`, fecha: `2026-10-0${n}` }, proveedor: { nombre: 'Proveedor Inventado X10f, S.L.', nif: 'B00000000' },
  operacion: 'interior', lineas: [L('6290001', '629', 1600, 0), L('47200000', '472', 336, 0, [21, 1600]), { ...L('47510001', '475', 0, 16), modeloRetencion: '111' }, L('4000001', '400', 0, 1920)], tienePdf: false, pdf: null,
})
/** Las recibidas 1, 2 y 3 salen; la 4 no puede salir (su aviso); la 5, ERP10 no la deja dar de alta (fallaFactura) hasta que se arregla. A28: la 6, con retención. */
function base(fuera: ReadonlySet<string>, conRetencion = false, yOtra = false): BaseCruda {
  const quedan = <T extends { entryId?: string; entry_id?: string }>(xs: T[]) => xs.filter((x) => !fuera.has(String(x.entryId ?? x.entry_id)))
  return {
    carpeta: 'C:\\Sumied\\0007\\',
    porSalir: { mes: '2026-10-01', desde: '2026-10-01', codigo: '0007', largo: 8, cuentas_nuevas: [], partidas: quedan([
      partida(1), partida(2), partida(3), partida(4, { sale: false, avisos: ['Cae en un trimestre de I.V.A. ya presentado: no sale.'] }), partida(5),
      ...(conRetencion ? [6, ...(yOtra ? [7] : [])].map((n) => partida(n, { importe: 1920, base_iva: 1600 })) : []),
    ]) },
    recibidas: { recibidas: quedan([recibida(1), recibida(2), recibida(3), recibida(5, '4000005'), ...(conRetencion ? [6, ...(yOtra ? [7] : [])].map(recibidaRet) : [])]), yaSalidas: {},
      cuentas: [
        { codigo: '4000001', plantilla: '400', nombre: 'Proveedor Inventado X10f', nif: 'B00000000', gastoHabitual: null },
        { codigo: '4000005', plantilla: '400', nombre: 'Proveedor Inventado X10f 5', nif: 'B00000000', gastoHabitual: null },
        { codigo: '6290001', plantilla: '629', nombre: 'Otros servicios inventados', nif: null, gastoHabitual: null },
        ...(conRetencion ? [{ codigo: '47510001', plantilla: '475', nombre: 'Retenciones inventadas', nif: null, gastoHabitual: null }] : []),
      ] },
    emitidas: { emitidas: [], cuentas: [], yaSalidas: {}, corregidas: [] },
    asientos: { asientos: [], cuentas: [], yaSalidas: {} },
    dias: { dias: [], contado: [], cuentas: [], yaSalidas: {} },
  }
}

/**
 * La base de mentira: lo validado (en el orden en que se validó), el interruptor, la prueba, los envíos
 * (con las reglas de conta_erp10_envio_tomar) y lo apuntado; y la cola, con las reglas de conta_erp10_cola.
 */
function mundo(o: { prueba?: boolean; encendida?: boolean; retencion?: Probada | ((m: { envios: Map<string, Envio> }) => Probada); pdfs?: number; abono?: boolean; abonosSolos?: number[]; /** EMC13 · leer el asiento de todas; «mal»: ERP10 lo hace mal */ comprobar?: 'bien' | 'mal'; /** EMC13 · los números de ERP10 que Sumied ya trajo */ conocidos?: string[] } = {}) {
  const sinPdf: PdfPendiente[] = []
  const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [], subcuentas: ['40000001', '62900001', '47200000', '47510001'], fallaFactura: 'X10F-5' }
  if (o.comprobar) empresa.fichas = ['40000001', '40000005', '62900001', '47200000'].map((Codigo) => ({ Codigo, Descripcion: 'Inventada', ...(Codigo.startsWith('4000') ? { NIF: 'B00000000' } : {}) }))
  const sim = erp10Simulado({ empresas: { 101: empresa } })
  const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const cliente = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: EMPRESA, codEmpresa: '101', nif: 'B00000000' }], codEmpresa: '101', almacen: sinToken, fetch: sim.fetch, escribir: true,
  })
  let reloj = 0 // minutos
  const estado = { encendida: o.encendida ?? true, prueba: o.prueba ?? true }
  // Validadas en este orden (la 3 antes que la 1): la cola sigue el orden de validar, no el del número.
  const validadas = [3, 1, 2, 4, 5, ...(o.retencion ? [6] : []), ...(typeof o.retencion === 'function' ? [7] : [])].map((n) => ({ entry_id: id(n), account_id: CUENTA, company_id: EMPRESA, entry_date: `2026-10-0${n}` }))
  const envios = new Map<string, Envio & { cambiado: number }>()
  const apuntadas = new Set<string>()
  const lotes: Partida[][] = []
  const puerto = (como: 'sola' | 'a_mano'): PuertoEscribir & PuertoApuntar => ({
    hoy: '2026-11-20', ...(o.comprobar ? { comprobarAsiento: true, conocidos: async () => new Set([...(o.conocidos ?? []), ...[...envios.values()].filter((x) => x.estado === 'en_erp10').map((x) => `${x.erp10_ejercicio}|${x.erp10_serie}/${x.erp10_documento}`)]) } : {}),
    tomar: async (entryId, clase) => {
      const f = envios.get(entryId)
      if (!f || f.estado === 'no_pudo' || (f.estado === 'enviando' && reloj - f.cambiado > 3)) {
        const n = { id: `e-${entryId}`, entry_id: entryId, estado: 'enviando' as const, erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null,
          intentos: (f?.intentos ?? 0) + 1, lote_id: null, clase, como: f?.como ?? null, alta_pedida_en: f?.alta_pedida_en ?? null, cambiado: reloj }
        envios.set(entryId, n)
        return { tomado: true, envio: { ...n } }
      }
      return { tomado: false, envio: { ...f } }
    },
    poner: async (eid, cambios) => { Object.assign([...envios.values()].find((x) => x.id === eid)!, { como }, cambios, { cambiado: reloj }) },
    pdf: async () => new Uint8Array(),
    usados: async (entryId) => new Set([...envios.values()].filter((x) => x.estado === 'en_erp10' && x.entry_id !== entryId).map((x) => `${x.erp10_ejercicio}|${x.erp10_serie}/${x.erp10_documento}`)),
    erp10: o.comprobar === 'mal' ? Object.assign(Object.create(cliente) as ClienteErp10, { asientoSuelto: async () => ({ Detalles: [{ Cuenta: '62900001', Debe: 121, Haber: 0 }, { Cuenta: '40000001', Debe: 0, Haber: 121 }] }) }) : cliente,
    apuntar: async (partidas) => { lotes.push(partidas); for (const x of partidas) apuntadas.add(x.entry_id); return { lote: `lote-${lotes.length}` } },
    apuntado: async (lote, r) => { envios.get(r.entryId)!.lote_id = lote },
  })
  // Las reglas de conta_erp10_cola, sobre esta base de mentira.
  const pendientes = async (limite: number): Promise<EnCola[]> => {
    if (!estado.encendida || !estado.prueba) return []
    return validadas.filter((v) => {
      if (apuntadas.has(v.entry_id)) return false
      const e = envios.get(v.entry_id)
      if (!e) return true
      if (e.estado === 'en_erp10') return !e.lote_id && reloj - e.cambiado >= 2
      if (e.estado === 'enviando') return reloj - e.cambiado >= 10
      return e.intentos < 3 && e.como !== 'excel' && reloj - e.cambiado >= 5
    }).slice(0, limite)
  }
  const pasada = (soloPdf = false) => pasadaDeLaCola({ pendientes, sinPdf: async (n) => sinPdf.splice(0, n), empresa: async () => ({
    base: async () => {
      const b = base(apuntadas, !!o.retencion, typeof o.retencion === 'function')
      if (o.pdfs != null) for (const x of (b.recibidas as unknown as { recibidas: Record<string, unknown>[] }).recibidas) Object.assign(x, { tienePdf: true, pdf: { ruta: `inventado/${String(x.entryId)}.pdf`, tipo: 'application/pdf', nombre: 'inventado.pdf' } })
      // ESP4 · La 1, un abono: sus líneas al revés.
      // ESP7 · Y con «abonosSolos», esas, en una empresa donde los abonos suben por la conexión.
      if (o.abonosSolos) b.abonosSolos = true
      if (o.abono || o.abonosSolos) for (const x of (b.recibidas as unknown as { recibidas: { entryId: string; lineas: { debe: number; haber: number; baseIva: number | null }[] }[] }).recibidas) {
        if ((o.abonosSolos ?? [1]).some((n) => x.entryId === id(n))) for (const l of x.lineas) { [l.debe, l.haber] = [l.haber, l.debe]; if (l.baseIva) l.baseIva = -l.baseIva }
      }
      return b
    }, puerto: () => puerto('sola'),
    rectificativaSinMirar: async (clase) => [...envios.values()].find((x) => x.estado === 'en_erp10' && x.por_mirar && (x as unknown as { clase: string }).clase === clase)?.por_mirar ?? null, ...(o.retencion ? { probada: async () => (typeof o.retencion === 'function' ? o.retencion({ envios }) : o.retencion!) } : {}),
  }) }, { pdfs: o.pdfs, soloPdf })
  return { empresa, sim, sinPdf, envios, apuntadas, lotes, estado, puerto, pasada, pasan: (min: number) => { reloj += min } }
}

const altas = (m: ReturnType<typeof mundo>) => m.sim.vistas.filter((v) => v.metodo === 'POST' && v.ruta === '/api/facturas/add').length

describe('X10f · la cola: lo validado sale solo', () => {
  it('sale en el orden en que se validó, cada una apuntada en la salida de Sumied, con «sola»; la que no puede salir, parada con su porqué', async () => {
    const m = mundo()
    const r = await m.pasada()
    expect(r).toMatchObject({ cogidos: 5, en_erp10: 3, parados: 1, no_pudo: 1 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-3', 'X10F-1', 'X10F-2'])
    expect(m.lotes.flat().map((x) => x.entry_id)).toEqual([id(3), id(1), id(2)])
    expect([id(1), id(2), id(3)].map((k) => [m.envios.get(k)?.estado, m.envios.get(k)?.como, !!m.envios.get(k)?.lote_id])).toEqual(Array(3).fill(['en_erp10', 'sola', true]))
    expect(m.envios.get(id(4))).toMatchObject({ estado: 'no_pudo', como: 'excel', motivo: 'Cae en un trimestre de I.V.A. ya presentado: no sale.' })
    expect(m.envios.get(id(5))).toMatchObject({ estado: 'no_pudo', intentos: 1 })
    expect(m.envios.get(id(5))?.motivo).toContain('Error al guardar la factura (inventado)')
  })
  it('nada sale dos veces: otra pasada no escribe nada (lo apuntado y lo parado ya no están en la cola)', async () => {
    const m = mundo()
    await m.pasada()
    const antes = altas(m)
    m.pasan(1)
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
    expect(altas(m)).toBe(antes)
  })
  it('la que falla se reintenta sola a los 5 minutos, dos veces más; después se queda parada con su motivo', async () => {
    const m = mundo()
    await m.pasada()
    m.pasan(2)
    expect(await m.pasada()).toMatchObject({ cogidos: 0 }) // falló hace menos de 5 minutos
    m.pasan(4)
    expect(await m.pasada()).toMatchObject({ cogidos: 1, no_pudo: 1 })
    m.pasan(5)
    expect(await m.pasada()).toMatchObject({ cogidos: 1, no_pudo: 1 })
    expect(m.envios.get(id(5))).toMatchObject({ estado: 'no_pudo', intentos: 3 })
    m.pasan(60)
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
  })
  it('si se arregla en ERP10 antes del tercer intento, sale sola en el siguiente', async () => {
    const m = mundo()
    await m.pasada()
    delete m.empresa.fallaFactura
    m.pasan(5)
    expect(await m.pasada()).toMatchObject({ cogidos: 1, en_erp10: 1 })
    expect(m.envios.get(id(5))).toMatchObject({ estado: 'en_erp10', intentos: 2, como: 'sola' })
  })
  it('sin la prueba hecha (la primera de la empresa, igualada), no sale nada solo', async () => {
    const m = mundo({ prueba: false })
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
    expect(m.empresa.facturas ?? []).toEqual([])
  })
  it('apagar la salida para la cola en el acto, sin perder nada; al encenderla, sigue por donde iba', async () => {
    const m = mundo({ encendida: false })
    expect(await m.pasada()).toMatchObject({ cogidos: 0 })
    m.estado.encendida = true
    expect(await m.pasada()).toMatchObject({ cogidos: 5, en_erp10: 3 })
  })
})

describe('ESP2 · una pasada sube como mucho tantos PDF (la CPU de la función)', () => {
  it('con tope de 2 PDF: salen 2, apuntadas; la siguiente pasada saca lo que queda y nada sale dos veces', async () => {
    const m = mundo({ pdfs: 2 })
    expect(await m.pasada()).toMatchObject({ en_erp10: 2, para_la_siguiente: 2 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-3', 'X10F-1'])
    expect(m.lotes.flat().map((x) => x.entry_id)).toEqual([id(3), id(1)])
    m.pasan(1)
    await m.pasada()
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-3', 'X10F-1', 'X10F-2'])
  })
})

describe('ESP4 · lo que no cabe por la conexión y los PDF que faltan', () => {
  it('un abono se queda parado con su porqué a la primera, y la cola no lo vuelve a coger', async () => {
    const m = mundo({ abono: true })
    const r = await m.pasada()
    expect(r).toMatchObject({ cogidos: 5, en_erp10: 2, parados: 2, no_pudo: 1 }) // la 4 (su aviso) y la 1 (el abono); la 5, ERP10 no la deja
    expect(m.envios.get(id(1))).toMatchObject({ estado: 'no_pudo', como: 'excel', motivo: 'Es un abono (total negativo o cero), y por aquí no está medido. Sácalo con el Excel.' })
    m.pasan(60)
    expect(await m.pasada()).toMatchObject({ cogidos: 1 }) // solo la 5
  })
  it('una que está en ERP10 sin su PDF: lo repone con lo que sobra de la pasada, sin tocar la factura', async () => {
    const m = mundo()
    await m.pasada()
    m.pasan(40)
    const antes = altas(m)
    Object.assign(m.envios.get(id(5))!, { intentos: 3 })
    m.sinPdf.push({ envio_id: `e-${id(1)}`, account_id: CUENTA, company_id: EMPRESA, entry_date: '2026-10-01', ejercicio: '2026', serie: '1', documento: m.envios.get(id(1))!.erp10_documento!, numero: 'X10F/1', ruta: 'inventado/1.pdf' })
    expect(await m.pasada()).toMatchObject({ cogidos: 0, pdf_repuestos: 1 })
    expect(m.envios.get(id(1))).toMatchObject({ estado: 'en_erp10', pdf: 'subido' })
    expect(altas(m)).toBe(antes)
  })
  it('SOC6 · solo los PDF: con cosas por salir, sube uno y no manda ninguna factura ni asiento', async () => {
    const m = mundo({ pdfs: 1 })
    const antes = altas(m)
    for (const n of [1, 2]) m.sinPdf.push({ envio_id: `e-${n}`, account_id: CUENTA, company_id: EMPRESA, entry_date: '2026-10-01', ejercicio: '2026', serie: '1', documento: n, numero: `X10F/${n}`, ruta: 'inventado/x.pdf' })
    const r = await m.pasada(true)
    expect(r).toMatchObject({ cogidos: 0, en_erp10: 0, no_pudo: 0, parados: 0 })
    expect(m.sinPdf).toHaveLength(1)
    expect(altas(m)).toBe(antes)
    expect(m.envios.size).toBe(0)
  })
  it('si la pasada ya ha subido sus PDF, los que faltan esperan a la siguiente', async () => {
    const m = mundo({ pdfs: 2 })
    m.sinPdf.push({ envio_id: 'e-x', account_id: CUENTA, company_id: EMPRESA, entry_date: '2026-10-01', ejercicio: '2026', serie: '1', documento: 1, numero: 'X10F/X', ruta: 'inventado/x.pdf' })
    expect(await m.pasada()).toMatchObject({ en_erp10: 2, pdf_repuestos: 0 })
  })
})

describe('A28 y FRC1 · una recibida con retención: la primera la prueba la cola, sola, leyendo su asiento en ERP10', () => {
  // La subclase, como la mira subclaseProbada: lo que la propia cola ha ido dejando en los envíos.
  const viva = (m: { envios: Map<string, Envio> }): Probada => {
    const dentro = [6, 7].map((n) => m.envios.get(id(n))).filter((x) => x?.estado === 'en_erp10')
    return { primera: dentro.length ? '2026-12-26T10:00:00Z' : null, igualada: dentro.some((x) => x?.asiento_visto_en) && !dentro.some((x) => x?.por_mirar) }
  }
  it('sin ninguna fuera, sale UNA; su asiento es el suyo y queda visto; la otra espera sin cogerla y sale en la pasada siguiente', async () => {
    const m = mundo({ retencion: viva })
    expect(await m.pasada()).toMatchObject({ cogidos: 7, en_erp10: 4, parados: 1, para_la_siguiente: 1 })
    expect(m.envios.get(id(6))).toMatchObject({ estado: 'en_erp10', asiento_visto_en: expect.any(String) })
    expect(m.envios.get(id(6))?.por_mirar).toBeUndefined()
    expect(m.envios.has(id(7))).toBe(false)
    expect(m.empresa.apuntes.find((a) => a.Detalles.some((l) => l.Cuenta === '47510001'))?.Detalles).toEqual([
      { Cuenta: '62900001', Debe: 1600, Haber: 0 }, { Cuenta: '47200000', Debe: 336, Haber: 0 }, { Cuenta: '47510001', Debe: 0, Haber: 16 }, { Cuenta: '40000001', Debe: 0, Haber: 1920 }])
    expect(await m.pasada()).toMatchObject({ en_erp10: 1 })
    expect(m.envios.get(id(7))).toMatchObject({ estado: 'en_erp10', asiento_visto_en: expect.any(String) })
    // Las que no son de una subclase no leen su asiento.
    expect(m.sim.vistas.filter((v) => v.ruta.startsWith('/api/apuntes/asiento/'))).toHaveLength(2)
  })
  it('si ERP10 hace mal el asiento, queda por mirar con lo que lleva y lo que tenía que llevar, y la otra no sale', async () => {
    const m = mundo({ retencion: viva })
    m.empresa.sinRetencionEnElAsiento = true
    await m.pasada()
    expect(m.envios.get(id(6))).toMatchObject({ estado: 'en_erp10', lote_id: expect.any(String) })
    expect(m.envios.get(id(6))?.por_mirar).toContain('la 40000001 lleva 1936 al haber y tiene que llevar 1920 al haber; la 47510001 lleva nada y tiene que llevar 16 al haber')
    expect(m.envios.get(id(6))?.asiento_visto_en).toBeUndefined()
    await m.pasada()
    expect(m.envios.get(id(7))).toMatchObject({ estado: 'no_pudo', motivo: PARADA_SUBCLASE.recibida_retencion, intentos: 3 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).not.toContain('X10F-7')
  })
  it('si ERP10 no da el asiento, ni visto ni mal, y la otra no sale hasta el paso 3', async () => {
    const m = mundo({ retencion: viva })
    m.empresa.sinAsientoPorNumero = true
    await m.pasada()
    expect(m.envios.get(id(6))).toMatchObject({ estado: 'en_erp10', lote_id: expect.any(String) })
    expect([m.envios.get(id(6))?.asiento_visto_en, m.envios.get(id(6))?.por_mirar]).toEqual([undefined, undefined])
    await m.pasada()
    expect(m.envios.get(id(7))).toMatchObject({ estado: 'no_pudo', motivo: PARADA_SUBCLASE.recibida_retencion })
  })
  it('si se cortó con la primera ya en ERP10 y sin apuntar, se mira su asiento y se apunta, sin mandarla otra vez', async () => {
    const m = mundo({ retencion: viva })
    await m.pasada()
    const antes = altas(m)
    Object.assign(m.envios.get(id(6))!, { lote_id: null, asiento_visto_en: null })
    m.apuntadas.delete(id(6))
    m.pasan(3)
    await m.pasada()
    expect(m.envios.get(id(6))).toMatchObject({ estado: 'en_erp10', lote_id: expect.any(String), asiento_visto_en: expect.any(String) })
    expect(m.empresa.facturas!.filter((f) => f.NumeroFactura === 'X10F-6')).toHaveLength(1)
    expect(altas(m) - antes).toBeLessThanOrEqual(1) // como mucho, la 7
  })
  it('con la de prueba sin igualar, tampoco', async () => {
    const m = mundo({ retencion: { primera: '2026-12-05T10:00:00Z', igualada: false } })
    await m.pasada()
    expect(m.envios.get(id(6))).toMatchObject({ estado: 'no_pudo', motivo: PARADA_SUBCLASE.recibida_retencion })
  })
  it('probada, sale sola como las demás, con su retención (TipoRetencion 5 del 1 %)', async () => {
    const m = mundo({ retencion: { primera: '2026-12-05T10:00:00Z', igualada: true } })
    expect(await m.pasada()).toMatchObject({ cogidos: 6, en_erp10: 4 })
    expect(m.empresa.facturas!.find((f) => f.NumeroFactura === 'X10F-6')).toMatchObject({ TipoRetencion: 5, BaseRetencion: 1600, PorcentajeRetencion: 1, CuotaRetencion: 16, TotalFactura: 1920 })
  })
})

describe('regla 31 · la misma factura sale igual por el botón que sola', () => {
  it('la misma factura en ERP10 y la misma partida (clase y huella) en la salida de Sumied', async () => {
    // Por el botón: lo que pide el navegador (la 1), armado desde la base, «a mano».
    const boton = mundo()
    const b = await sacarYApuntar(await loQueSaleDesdeLaBase(base(new Set()), [id(1)]), boton.puerto('a_mano'))
    expect(b.resultados).toMatchObject([{ estado: 'en_erp10' }])
    // Sola: la cola, con la 1 la primera validada.
    const sola = mundo()
    await sola.pasada()
    const huellaBoton = boton.lotes[0][0]
    const huellaSola = sola.lotes.flat().find((x) => x.entry_id === id(1))!
    console.log(`regla 31 · X10f · huella por el botón: ${huellaBoton.huella} · sola: ${huellaSola.huella}`)
    expect(huellaSola).toEqual(huellaBoton)
    const sinDoc = (f: Record<string, unknown>) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'Documento'))
    expect(sinDoc(sola.empresa.facturas!.find((f) => f.NumeroFactura === 'X10F-1')!)).toEqual(sinDoc(boton.empresa.facturas![0]))
    expect([boton.envios.get(id(1))?.como, sola.envios.get(id(1))?.como]).toEqual(['a_mano', 'sola'])
  })
})

describe('ESP7 · los abonos de proveedor suben por la conexión', () => {
  it('como los metidos a mano en QBO (2026/2/97 y 102): la misma factura con todo en negativo, sin campos de rectificativa', async () => {
    const m = mundo({ abonosSolos: [1] })
    expect(await m.pasada()).toMatchObject({ en_erp10: 3, parados: 1 }) // la 4, su aviso
    const f = m.empresa.facturas!.find((x) => x.NumeroFactura === 'X10F-1')!
    expect(f).toMatchObject({ Serie: '2', TipoAsiento: 2, TipoFactura: 1, BaseImponible1: -100, PorcentajeIVA1: 21, CuotaIVA1: -21, TotalFactura: -121, TotalGastosIngresos: -100 })
    expect((f.Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe])).toEqual([['62900001', -100]])
    expect(Object.keys(f).filter((k) => /Rectificativa|Retencion/.test(k))).toEqual([])
    expect(m.envios.get(id(1))).toMatchObject({ estado: 'en_erp10', como: 'sola', motivo: null })
    expect(m.envios.get(id(1))!.por_mirar).toBeUndefined()
    expect(m.apuntadas.has(id(1))).toBe(true)
  })
  it('si ERP10 no lo guarda como se mandó, se dice, no sale otro abono y las facturas siguen', async () => {
    const m = mundo({ abonosSolos: [3, 1] })
    m.empresa.abonoEnPositivo = true
    expect(await m.pasada()).toMatchObject({ en_erp10: 2 }) // la 3 (abono) y la 2 (factura)
    expect(m.envios.get(id(3))!.por_mirar).toMatch(/^ERP10 no ha guardado bien el abono X10F-3 \(serie 2, asiento \d+\): CuotaIVA1 21 en vez de -21\. No sale ningún otro abono hasta que lo corrijas en ERP10/)
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-3', 'X10F-2'])
    await m.pasada()
    expect(m.envios.get(id(1))).toMatchObject({ estado: 'no_pudo', intentos: 3 })
    expect(m.envios.get(id(1))!.motivo).toContain('No ha salido: ERP10 no ha guardado bien el abono X10F-3')
  })
})

describe('EMC13 · las facturas del despacho en el Cegid de sus clientes: se lee el asiento de cada una que entra', () => {
  it('si es el suyo, queda visto en todas', async () => {
    const m = mundo({ comprobar: 'bien' })
    expect(await m.pasada()).toMatchObject({ en_erp10: 3 })
    for (const n of [1, 2, 3]) expect(m.envios.get(id(n))).toMatchObject({ estado: 'en_erp10', lote_id: expect.any(String), asiento_visto_en: expect.any(String) })
  })
  it('si no lo es, se apunta esa, queda por mirar y no sale ninguna más de la sociedad', async () => {
    const m = mundo({ comprobar: 'mal' })
    expect(await m.pasada()).toMatchObject({ en_erp10: 1 })
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-3'])
    expect(m.envios.get(id(3))).toMatchObject({ estado: 'en_erp10', lote_id: expect.any(String), por_mirar: expect.stringContaining('la 472 lleva nada y tiene que llevar 21 al debe') })
    expect([m.envios.has(id(1)), m.envios.has(id(2))]).toEqual([false, false])
  })
  it('si ERP10 no lo da, tampoco sale ninguna más', async () => {
    const m = mundo({ comprobar: 'bien' })
    m.empresa.sinAsientoPorNumero = true
    expect(await m.pasada()).toMatchObject({ en_erp10: 1 })
    expect(m.envios.get(id(3))?.por_mirar).toMatch(/^No se ha podido leer en ERP10 el asiento de la X10F-3/)
  })
  it('otra del mismo proveedor en ERP10, con otro número: si Sumied aún no la ha traído, puede ser la misma y no se manda; si ya la conoce, sí', async () => {
    const otra = { Ejercicio: '2026', Serie: '2', Documento: 900, NumeroFactura: '3', CuentaCliente: '40000001', TotalFactura: 121, Fecha: 20261003, FechaFactura: 20261003 }
    const m = mundo({ comprobar: 'bien' })
    m.empresa.facturas = [otra]
    await m.pasada()
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['3'])
    expect(m.envios.get(id(3))).toMatchObject({ estado: 'no_pudo', motivo: expect.stringMatching(/^En ERP10 hay otra de este proveedor que Sumied aún no ha traído \(«3», serie 2, asiento 900\)/) })
    const y = mundo({ comprobar: 'bien', conocidos: ['2026|2/900'] })
    y.empresa.facturas = [{ ...otra }]
    expect(await y.pasada()).toMatchObject({ en_erp10: 3 })
  })
  it('la que se pidió y se cortó: si no aparece en ERP10, no se pide otra vez; si está, se enlaza y se mira su asiento', async () => {
    const cortada = { id: 'e-3', entry_id: id(3), estado: 'no_pudo' as const, erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: 1, lote_id: null, alta_pedida_en: '2026-11-20T10:00:00Z', cambiado: -99 }
    const m = mundo({ comprobar: 'bien' })
    m.envios.set(id(3), { ...cortada })
    await m.pasada()
    expect(m.empresa.facturas!.map((f) => f.NumeroFactura)).toEqual(['X10F-1', 'X10F-2'])
    expect(m.envios.get(id(3))).toMatchObject({ estado: 'no_pudo', motivo: expect.stringMatching(/^Se pidió a ERP10 y se cortó/) })
    const y = mundo({ comprobar: 'bien' })
    y.envios.set(id(3), { ...cortada })
    y.empresa.facturas = [{ Ejercicio: '2026', Serie: '2', Documento: 77, NumeroFactura: 'X10F-3', CuentaCliente: '40000001', TotalFactura: 121, Fecha: 20261003, FechaFactura: 20261003 }]
    await y.pasada()
    expect(y.empresa.facturas!.filter((f) => f.NumeroFactura === 'X10F-3')).toHaveLength(1)
    expect(y.envios.get(id(3))).toMatchObject({ estado: 'en_erp10', erp10_documento: 77, enlazada: true, por_mirar: expect.stringMatching(/^No se ha podido leer/) })
  })
  it('si en ERP10 esa subcuenta es de otro proveedor, no se manda', async () => {
    const m = mundo({ comprobar: 'bien' })
    Object.assign(m.empresa.fichas!.find((f) => f.Codigo === '40000001')!, { NIF: 'B00000109', Descripcion: 'Otro, S.L.' })
    await m.pasada()
    expect(m.empresa.facturas ?? []).toEqual([])
    expect(m.envios.get(id(3))?.motivo).toBe('La subcuenta 40000001 es en ERP10 de otro («Otro, S.L.»): no se manda. Cambia en Sumied la subcuenta del proveedor.')
  })
})
