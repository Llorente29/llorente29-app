// tests/unit/modules/conta/qf2c/vuelta.test.ts
//
// QF2c · La vuelta que emite sola (_shared/factura/solo/vuelta.ts) y el remate de PDF y envíos (rematar.ts), con piezas simuladas.
// Datos inventados (T11).
import { describe, expect, it, vi } from 'vitest'
import { jsPDF } from 'jspdf'
import { emitirSola, parteEmitido, separar, type PiezasVuelta } from '../../../../../supabase/functions/_shared/factura/solo/vuelta'
import { leerTandaQbo, LLAMADAS_POR_TANDA, rematar, sumarTanda, type PiezasRemate, type TandaQbo } from '../../../../../supabase/functions/_shared/factura/solo/rematar'
import type { LoteDelMes } from '../../../../../supabase/functions/_shared/factura/loteQbo'
import { datosDeEmitida, type FacturaParaPedir, type EmitidaGuardada } from '../../../../../supabase/functions/_shared/factura/loteQbo/lote'
import type { ItemListo } from '../../../../../supabase/functions/_shared/f3/listoFacturar'
import { emisorQbo as emisorShared } from '../../../../../supabase/functions/_shared/factura/emisorQbo'
import { emisorQbo as emisorPantalla } from '@/modules/conta/gestoria/r22/pdf'
import { facturaQboPdf } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const fac = (cliente: number, cobros: string[], cent = 6050, suplidos = 0): FacturaParaPedir => ({ cliente, nombre: `Cliente Prueba ${cliente}`, total_cent: cent, cobros, lineas: [],
  suplidos: suplidos ? [{ frase: 'Tasa inventada', cent: suplidos, cuenta_id: null }] : [], pdf: { filas: [], pago: null, pagado: null, mes_servicio: null } as unknown as FacturaParaPedir['pdf'] })
const lote = (facturas: FacturaParaPedir[]) => ({ paraPedir: facturas, lote: { facturas: [], fuera: [], totalCent: 0 } }) as unknown as LoteDelMes
const item = (clave: string, entra: boolean, origen: 'cobro' | 'prevista' = 'cobro'): ItemListo => ({ clave, partyId: null, nombre: 'X', concepto: null, totalCent: 6050, origen, entra, categoria: null, motivo: entra ? null : 'Falta la dirección', arreglo: null })

function piezas(o: Partial<PiezasVuelta> & { facturas?: FacturaParaPedir[] } = {}) {
  const llamadas: { que: string; args: Record<string, unknown> }[] = []
  const p: PiezasVuelta = {
    trabajoEnMarcha: async () => false,
    apuntarMes: async () => '3 cobros entran',
    armar: async () => ({ lote: lote(o.facturas ?? [fac(1, ['PM1']), fac(2, ['PM2']), fac(3, ['PM3'])]), apartado: { esperan: [], devueltos: { n: 0, cent: 0 } } }),
    controlQf1: async () => [],
    como: async (que, args) => {
      llamadas.push({ que, args })
      if (que === 'comprobar') return { ok: true, fallos: [] }
      return { pedido: true, trabajo: 'T1', quitadas: [] }
    },
    erp10PorDelante: async () => null,
    ...o,
  }
  return { p, llamadas }
}

describe('QF2c · separar', () => {
  it('lo bloqueado por QF1 y lo que lleva suplidos queda fuera con su porqué; lo previsto no cuenta', () => {
    const s = separar([fac(1, ['PM1']), fac(2, ['PM2']), fac(3, ['PM3'], 6050, 1000), fac(4, ['PM4'])], [item('PM2', false), item('PM4', false, 'prevista'), item('PM1', true)])
    expect(s.salen.map((f) => f.cliente)).toEqual([1, 4])
    expect(s.fuera.map((f) => f.cliente)).toEqual([2, 3])
    expect(s.fuera[0].porque).toContain('Falta la dirección')
    expect(s.fuera[1].porque).toContain('521')
  })
})

describe('QF2c · emitirSola', () => {
  it('con una emisión en marcha no hace nada (ni apunta)', async () => {
    const apuntar = vi.fn(async () => 'x')
    const { p, llamadas } = piezas({ trabajoEnMarcha: async () => true, apuntarMes: apuntar })
    const r = await emitirSola(p)
    expect(r.estado).toBe('parado'); expect(apuntar).not.toHaveBeenCalled(); expect(llamadas).toHaveLength(0)
  })
  it('si la base manda esperar a lo del mes anterior no es un fallo; si lo para por otra cosa, sí', async () => {
    const con = (frena: Record<string, unknown>) => piezas({ anteriorParado: true, como: async (que, args) => { if (que === 'pedir') expect(args.anterior_parado).toBe(true); return que === 'comprobar' ? { ok: true } : { pedido: false, frena, quitadas: [] } } }).p
    const espera = await emitirSola(con({ espera: true, porque: 'Queda por facturar del mes anterior.' }))
    expect(espera).toMatchObject({ estado: 'espera', n: 0, trabajo: null })
    const p = parteEmitido({ empresa: 'Prueba', mes: '2027-02', vuelta: espera, rematado: null, fallos: [] })
    expect(p.mensaje).toContain('Hoy no se pide nada: Queda por facturar del mes anterior.'); expect(p.asunto).not.toContain('revisar')
    expect((await emitirSola(con({ espera: false, porque: 'GoCardless no se ha leído hoy.' }))).estado).toBe('parado')
  })
  it('apunta, comprueba, lee ERP10 y pide: lo pedido suma lo cobrado', async () => {
    const { p, llamadas } = piezas()
    const r = await emitirSola(p)
    expect(r.estado).toBe('pedido'); expect(r.n).toBe(3); expect(r.cent).toBe(18150); expect(r.trabajo).toBe('T1')
    expect(llamadas.map((l) => l.que)).toEqual(['comprobar', 'pedir'])
  })
  it('lo que falla en seco sale con su porqué y se vuelve a comprobar sin ello', async () => {
    let vez = 0
    const { p, llamadas } = piezas({ como: async (que, args) => {
      llamadas.push({ que, args })
      if (que === 'comprobar') return vez++ === 0 ? { ok: false, fallos: [{ cliente: 2, porque: 'Falta el NIF' }] } : { ok: true, fallos: [] }
      return { pedido: true, trabajo: 'T1', quitadas: [] }
    } })
    const r = await emitirSola(p)
    expect(r.estado).toBe('pedido'); expect(r.n).toBe(2)
    expect(r.fuera).toEqual([expect.objectContaining({ cliente: 2, porque: 'Comprobación en seco: Falta el NIF' })])
    const pedir = llamadas.find((l) => l.que === 'pedir')!
    expect((pedir.args.facturas as FacturaParaPedir[]).map((f) => f.cliente)).toEqual([1, 3])
  })
  it('F27 · si ERP10 va por delante de Sumied no pide nada', async () => {
    const { p, llamadas } = piezas({ erp10PorDelante: async () => 'ERP10 tiene la 2027/1/40 y Sumied llega a la 39' })
    const r = await emitirSola(p)
    expect(r.estado).toBe('parado'); expect(r.porque).toContain('2027/1/40')
    expect(llamadas.some((l) => l.que === 'pedir')).toBe(false)
  })
  it('F27 · si no se puede leer ERP10 tampoco pide nada', async () => {
    const { p, llamadas } = piezas({ erp10PorDelante: async () => { throw new Error('ERP10 contesta 400') } })
    const r = await emitirSola(p)
    expect(r.estado).toBe('parado'); expect(llamadas.some((l) => l.que === 'pedir')).toBe(false)
  })
  it('F15 y dos veces · lo que la base quita al pedir (cargo devuelto, ya facturado) queda fuera y no se cuenta como pedido', async () => {
    const { p } = piezas({ como: async (que) => que === 'comprobar' ? { ok: true, fallos: [] }
      : { pedido: true, trabajo: 'T1', quitadas: [{ cliente: 3, total_cent: 6050, porque: 'El cargo PM3 de GoCardless está «charged_back» hoy: no se factura' }] } })
    const r = await emitirSola(p)
    expect(r.n).toBe(2); expect(r.cent).toBe(12100)
    expect(r.fuera.map((f) => f.porque).join()).toContain('charged_back')
  })
  it('sin armar el lote (banco caído) no pide nada', async () => {
    const { p, llamadas } = piezas({ armar: async () => { throw new Error('No se ha podido leer el banco del mes') } })
    const r = await emitirSola(p)
    expect(r.estado).toBe('parado'); expect(llamadas).toHaveLength(0)
  })
  it('sin el control de QF1 no pide nada', async () => {
    const { p, llamadas } = piezas({ controlQf1: async () => { throw new Error('caído') } })
    expect((await emitirSola(p)).estado).toBe('parado'); expect(llamadas).toHaveLength(0)
  })
})

const emitida = (id: string, conPdf = false): EmitidaGuardada => ({ invoiceId: id, serie: '1', cliente: 7, numero: `2027/1/${id}`, fecha: '2027-01-04', conPdf,
  customer: { nombre: 'Cliente Inventado SL', nif: 'B00000000', calle: 'Calle Falsa 1', cp: '28000', ciudad: 'Madrid' }, baseCent: 5000, ivaCent: 1050, totalCent: 6050,
  retencionCent: 0, retencionPct: null, retencionTipos: 0, suplidos: [],
  datos: { filas: [{ tipo: 'linea', nombre: 'Gestoría mensual', mes: 'enero 2027', explicacion: null, cantidad: 1, precioCent: 5000, importeCent: 5000 }], pago: null, pagado: null, mes_servicio: null } })
const emisor = emisorShared({ legal_name: 'Empresa Inventada SL', tax_id: 'B11111111', fiscal_street: 'Calle Inventada', fiscal_postal_code: '28001', fiscal_city: 'Madrid' }, null)

function remate(o: Partial<PiezasRemate> = {}) {
  const guardados: string[] = [], enviados: string[] = []
  const p: PiezasRemate = {
    emitidas: async () => [emitida('1'), emitida('2', true), emitida('3'), emitida('9')],
    deLaVuelta: new Set(['1', '2', '3']),
    yaEnviadas: async () => new Set(['2']),
    emisor,
    pintar: (d) => facturaQboPdf(jsPDF, d),
    guardarPdf: async (id) => { guardados.push(id) },
    enviar: async (id) => { enviados.push(id); return { enviado: true, texto: 'Enviada' } },
    ...o,
  }
  return { p, guardados, enviados }
}

describe('QF2c · rematar', () => {
  it('hace el PDF solo de lo que emitió la vuelta y no lo tiene, y envía lo que aún no se envió', async () => {
    const { p, guardados, enviados } = remate()
    const r = await rematar(p, { estado: 'hecho', texto: null })
    expect(guardados).toEqual(['1', '3']); expect(enviados).toEqual(['1', '3'])
    expect(r.emitidas).toBe(3); expect(r.emitidasCent).toBe(18150); expect(r.pdfHechos).toBe(2); expect(r.enviadas).toBe(2)
  })
  it('con la llave de enviar apagada, PDF sí y envío no', async () => {
    const { p, enviados } = remate({ enviar: null })
    const r = await rematar(p, { estado: 'hecho', texto: null })
    expect(enviados).toEqual([]); expect(r.envioApagado).toBe(true); expect(r.pdfHechos).toBe(2)
  })
  it('mientras la base emite, no hace nada', async () => {
    const { p, guardados } = remate()
    const r = await rematar(p, { estado: 'pedido', texto: null })
    expect(r.trabajo).toBe('emitiendo'); expect(guardados).toEqual([])
  })
  it('sin PDF no se envía; un límite del correo para el resto', async () => {
    const { p, enviados } = remate({ guardarPdf: async (id) => { if (id === '1') throw new Error('no se ha podido subir') },
      enviar: async (id) => { enviados.push(id); return { enviado: false, texto: 'Gmail ha puesto un límite de envíos', parar: true } } })
    const r = await rematar(p, { estado: 'hecho', texto: null })
    expect(r.pdfFallos[0]).toContain('2027/1/1')
    expect(r.sinEnviar[0]).toContain('sin PDF')
    expect(enviados).toEqual(['3'])
    expect(r.corte).toContain('límite')
    expect([r.quedan, r.esperan]).toEqual([0, 1])
  })
  it('con tope, lo demás queda para la llamada siguiente', async () => {
    const { p, guardados, enviados } = remate({ tope: 1, yaEnviadas: async () => new Set() })
    const r = await rematar(p, { estado: 'hecho', texto: null })
    expect(guardados).toEqual(['1']); expect(enviados).toEqual(['1'])
    expect(r.quedan).toBe(2)
  })
  it('en llamadas seguidas acaba con todas, sin repetir ninguna, y las cifras son las de la tanda entera', async () => {
    const ids = Array.from({ length: 213 }, (_, i) => String(i + 1)), conPdf = new Set<string>(), enviadas = new Set<string>()
    const intentos: string[] = []
    let tanda: TandaQbo | null = null, llamadas = 0
    for (;;) {
      const { p } = remate({ emitidas: async () => ids.map((id) => ({ ...emitida(id), conPdf: conPdf.has(id) })), deLaVuelta: new Set(ids), yaEnviadas: async () => new Set(enviadas),
        guardarPdf: async (id) => { if (id === '7') throw new Error('no se ha podido subir'); conPdf.add(id) },
        enviar: async (id) => { intentos.push(id); if (id === '9') return { enviado: false, texto: 'el cliente no tiene correo' }; enviadas.add(id); return { enviado: true, texto: '' } },
        saltar: new Set(tanda?.apartadas ?? []) })
      const t = sumarTanda(tanda, await rematar(p, { estado: 'hecho', texto: null }))
      llamadas++
      tanda = leerTandaQbo(JSON.parse(JSON.stringify(t.tanda)))
      if (t.sigue) continue
      expect(t.rematado).toMatchObject({ emitidas: 213, pdfHechos: 212, enviadas: 211, quedan: 0, corte: null })
      expect(t.rematado.pdfFallos).toHaveLength(1); expect(t.rematado.sinEnviar).toHaveLength(2)
      break
    }
    expect(new Set(intentos).size).toBe(intentos.length)
    expect(llamadas).toBe(Math.ceil(213 / 3))
  })
  it('una tanda no pasa de su máximo de llamadas, y con un límite de Gmail sigue solo con los PDF', async () => {
    const r = { trabajo: 'hecho', trabajoTexto: null, emitidas: 9, emitidasCent: 0, pdfHechos: 0, pdfFallos: [], enviadas: 0, sinEnviar: [], envioApagado: false, quedan: 3, apartadas: [], corte: null, esperan: 0 }
    expect(sumarTanda(null, r).sigue).toBe(true)
    expect(sumarTanda(null, { ...r, corte: 'Gmail ha puesto un límite de envíos' })).toMatchObject({ sigue: true, tanda: { corte: 'Gmail ha puesto un límite de envíos' } })
    const { p, guardados, enviados } = remate({ corte: 'Gmail ha puesto un límite de envíos', yaEnviadas: async () => new Set() })
    expect(await rematar(p, { estado: 'hecho', texto: null })).toMatchObject({ pdfHechos: 2, enviadas: 0, sinEnviar: [], quedan: 0, esperan: 3 })
    expect([guardados, enviados]).toEqual([['1', '3'], []])
    expect(sumarTanda({ n: LLAMADAS_POR_TANDA - 1, apartadas: [], pdfHechos: 0, pdfFallos: [], enviadas: 0, sinEnviar: [], corte: null }, r).sigue).toBe(false)
    expect(leerTandaQbo(undefined)).toBeNull()
  })
  it('el PDF del servidor es, byte a byte, el que hace la pantalla con lo guardado (misma hora)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-04T09:00:00Z'))
    try {
      const emp = { legal_name: 'Empresa Inventada SL', tax_id: 'B11111111', fiscal_street: 'Calle Inventada', fiscal_postal_code: '28001', fiscal_city: 'Madrid', email: 'a@ejemplo.invalid' }
      const pantalla = facturaQboPdf(jsPDF, datosDeEmitida(emitida('1'), emisorPantalla(emp, null)))
      const { p } = remate({ emisor: emisorShared(emp, null) })
      const servidor = p.pintar(datosDeEmitida(emitida('1'), p.emisor))
      // jsPDF pone un identificador al azar en cada documento (/ID): se quita para comparar; todo lo demás, igual.
      const sinId = (b: Uint8Array) => Buffer.from(b).toString('latin1').replace(/\/ID \[ <[0-9A-F]+> <[0-9A-F]+> \]/g, '')
      expect(sinId(servidor)).toBe(sinId(pantalla))
      expect(sinId(servidor).length).toBeGreaterThan(1000)
    } finally { vi.useRealTimers() }
  })
  it('el PDF del servidor es el de la pantalla: mismo emisor y mismo modelo', () => {
    expect(emisorPantalla).toBe(emisorShared)
    const pdf = facturaQboPdf(jsPDF, datosDeEmitida(emitida('1'), emisor))
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-')
    expect(pdf).toBeInstanceOf(Uint8Array)
  })
})

describe('QF2c · parteEmitido', () => {
  it('dice lo pedido, lo enviado y lo de fuera con su motivo; nada parado no es «revisar»', () => {
    const p = parteEmitido({ empresa: 'QBO de prueba', mes: '2027-01', fallos: [],
      vuelta: { estado: 'pedido', porque: null, apuntado: '3 cobros entran', n: 2, cent: 12100, fuera: [{ cliente: 3, total_cent: 6050, porque: 'cargo devuelto' }], trabajo: 'T1', apartado: { esperan: [{ saleEl: '2027-01-12', n: 1, cent: 6050 }], devueltos: { n: 0, cent: 0 } } },
      rematado: { trabajo: 'hecho', trabajoTexto: null, emitidas: 2, emitidasCent: 12100, pdfHechos: 2, pdfFallos: [], enviadas: 2, sinEnviar: [], envioApagado: false, quedan: 0, apartadas: [], corte: null, esperan: 0 } })
    expect(p.asunto).toContain('2 facturas, 121,00 €')
    expect(p.mensaje).toContain('cargo devuelto'); expect(p.mensaje).toContain('Enviadas: 2')
  })
  it('una vuelta parada pide revisar', () => {
    const p = parteEmitido({ empresa: 'QBO de prueba', mes: '2027-01', fallos: [], rematado: null,
      vuelta: { estado: 'parado', porque: 'ERP10 va por delante', apuntado: null, n: 0, cent: 0, fuera: [], trabajo: null, apartado: null } })
    expect(p.asunto).toContain('revisar'); expect(p.mensaje).toContain('NO SE HA PEDIDO NADA: ERP10 va por delante')
  })
})
