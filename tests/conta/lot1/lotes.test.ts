// tests/conta/lot1/lotes.test.ts · LOT1 · Lo de Drive, por lotes: nada se paga ni se apunta dos veces. Todo inventado.
import { describe, expect, it } from 'vitest'
import { leerConRepaso, type Leida } from '../../../supabase/functions/_shared/lecturaConRepaso'
import { costeDe } from '../../../supabase/functions/_shared/lecturaEscalado'
import { borrarLotes, EsperaLote, estadoNuevo, estadoValido, mandarLote, preguntas, recogerLote, recogido, type CuerpoIa, type EstadoLote } from '../../../supabase/functions/_shared/lecturaLote'
import type { ParsedDoc } from '../../../supabase/functions/_shared/ocrAlbaranNucleo'
import { DIAS_EN_LOTE, esDePaso, recogerPendientes, type Pendiente, type PuertoLotes, type Vuelta } from '../../../supabase/functions/conta-drive-gastos/lotes'
import { pasarCarpeta, repartir, type PuertoDrive } from '../../../supabase/functions/conta-drive-gastos/pasada'
import type { FicheroDrive } from '../../../supabase/functions/_shared/drive/lector'

const papel = (numero = 'F-1') => ({
  document: { supplier_name: 'Proveedor inventado', supplier_tax_id: 'B12345674', doc_number: numero, doc_date: '2026-11-30', doc_type: 'factura', handwritten: false, tax_base_total: 100, tax_total: 21, grand_total: 121 },
  lines: [{ raw_text: 'Tomate', line_amount: 100 }], confidence: 0.95, factura: { tax_breakdown: [{ vat_pct: 21, base: 100, vat_amount: 21 }] },
})
const mensaje = (o: unknown) => ({ stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 100, service_tier: 'batch' }, content: [{ type: 'text', text: JSON.stringify(o) }] })

/** Anthropic de mentira: cada lote contesta lo que diga `contesta`. */
function anthropic(contesta: (clave: string) => unknown | null, o: { aunNo?: number } = {}) {
  const lotes = new Map<string, string[]>()
  const borrados: string[] = []
  let miradas = 0
  const pedir = async (url: string, init: { method: string; body?: string }) => {
    const [, id, res] = /batches(?:\/([^/]+))?(\/results)?$/.exec(url)!
    if (init.method === 'POST') {
      const n = `lote${lotes.size + 1}`
      lotes.set(n, (JSON.parse(init.body!) as { requests: { custom_id: string }[] }).requests.map((r) => r.custom_id))
      return new Response(JSON.stringify({ id: n }))
    }
    if (init.method === 'DELETE') { borrados.push(id); return new Response('{}') }
    if (!lotes.has(id)) return new Response('no está', { status: 404 })
    if (!res) return new Response(JSON.stringify({ processing_status: miradas++ < (o.aunNo ?? 0) ? 'in_progress' : 'ended' }))
    // Al revés de como se pidieron: el orden no está garantizado.
    return new Response([...lotes.get(id)!].reverse().map((c) => { const m = contesta(c); return JSON.stringify({ custom_id: c, result: m ? { type: 'succeeded', message: m } : { type: 'expired' } }) }).join('\n'))
  }
  return { pedir, lotes, borrados }
}

/** Una vuelta como la de ocr-albaran: recoge, lee con lo que haya y, si falta algo, lo manda. */
async function vuelta(a: ReturnType<typeof anthropic>, estado: EstadoLote, enElActo: (c: CuerpoIa) => Promise<{ raw: unknown }> = async () => { throw new Error('no toca') }) {
  const e = await recogerLote(a.pedir, estado)
  if (!e) return { espera: estado }
  const p = preguntas(e, enElActo)
  try {
    const l = await leerConRepaso({
      primero: 'claude-haiku-5-5', repaso: 'claude-sonnet-5-5', hoy: '2026-12-23',
      leer: async (modelo, que): Promise<Leida> => {
        const r = await p.preguntar(que, { model: modelo, max_tokens: 1, messages: [] })
        return 'error' in r ? r : { raw: r.raw, parsed: JSON.parse((r.raw as { content: { text: string }[] }).content[0].text) as ParsedDoc }
      },
    })
    return { leida: l, estado: e }
  } catch (x) {
    if (!(x instanceof EsperaLote)) throw x
    const m = await mandarLote(a.pedir, e, p.faltan)
    if ('error' in m) throw new Error(m.error, { cause: x })
    return { espera: m.estado }
  }
}
const porBase = (x: EstadoLote): EstadoLote => estadoValido(JSON.parse(JSON.stringify(x)))!

describe('una factura por lotes', () => {
  it('las dos lecturas baratas van en un lote; si coinciden, se acaba y no se llama a la cara', async () => {
    const a = anthropic(() => mensaje(papel()))
    const una = await vuelta(a, estadoNuevo())
    expect(a.lotes.get('lote1')).toEqual(['claude-haiku-5-5_entera_1', 'claude-haiku-5-5_cabecera_1'])
    const dos = await vuelta(a, porBase(una.espera!))
    expect(dos.leida).toMatchObject({ modelo: 'claude-haiku-5-5', motivos: [] })
    expect(a.lotes.size).toBe(1)
    await borrarLotes(a.pedir, dos.estado!)
    expect(a.borrados).toEqual(['lote1'])
  })
  it('mientras el lote no acaba, se espera sin mandar nada', async () => {
    const a = anthropic(() => mensaje(papel()), { aunNo: 2 })
    let e = (await vuelta(a, estadoNuevo())).espera!
    for (let i = 0; i < 2; i++) { const v = await vuelta(a, porBase(e)); expect(v.leida).toBeUndefined(); e = v.espera! }
    expect(a.lotes.size).toBe(1)
    expect((await vuelta(a, e)).leida).toBeDefined()
  })
  it('si no coinciden, solo se manda la del repaso: lo contestado no se vuelve a pagar', async () => {
    const a = anthropic((c) => mensaje(papel(c.includes('cabecera') ? 'F-7' : 'F-1')))
    let v = await vuelta(a, estadoNuevo())
    v = await vuelta(a, porBase(v.espera!))
    expect(a.lotes.get('lote2')).toEqual(['claude-sonnet-5-5_entera_1'])
    v = await vuelta(a, porBase(v.espera!))
    expect(v.leida).toMatchObject({ modelo: 'claude-sonnet-5-5', motivos: ['no_coincide'], distintos: [] })
    expect(v.estado!.lotes).toEqual(['lote1', 'lote2'])
  })
  it('lo que el lote no pudo hacer, o un lote que ya no está, se pide en el acto', async () => {
    const actos: string[] = []
    const enElActo = async (c: CuerpoIa) => { actos.push(c.model); return { raw: mensaje(papel()) } }
    const a = anthropic((c) => (c.includes('entera') ? null : mensaje(papel())))
    const v = await vuelta(a, porBase((await vuelta(a, estadoNuevo())).espera!), enElActo)
    expect(v.leida).toMatchObject({ motivos: [] })
    expect(actos).toEqual(['claude-haiku-5-5'])
    const w = await vuelta(anthropic(() => null), { lote: 'perdido', pedidas: ['claude-haiku-5-5_entera_1', 'claude-haiku-5-5_cabecera_1'], hechas: [], lotes: ['perdido'] }, enElActo)
    expect(w.leida).toMatchObject({ motivos: [] })
    expect(actos).toHaveLength(3)
  })
  it('una respuesta que no se pidió no entra, y un estado sin su forma no vale', () => {
    const e = recogido({ lote: 'x', pedidas: ['a'], hechas: [], lotes: ['x'] }, '{"custom_id":"b","result":{"type":"succeeded","message":{}}}\nbasura\n')
    expect(e).toEqual({ lote: null, pedidas: [], hechas: [{ clave: 'a' }], lotes: ['x'] })
    for (const malo of [null, {}, { lote: 1, pedidas: [], hechas: [], lotes: [] }, { lote: null, pedidas: [], hechas: [{}], lotes: [] }]) expect(estadoValido(malo)).toBeNull()
  })
  it('lo que vino en un lote cuesta la mitad', () => {
    const u = { input_tokens: 1e6, output_tokens: 1e6 }
    expect(costeDe('claude-haiku-5-5', { ...u, service_tier: 'batch' })).toBeCloseTo(0.3)
    expect(costeDe('claude-haiku-5-5', { ...u, service_tier: 'standard' })).toBeCloseTo(0.6)
  })
})

const F = (id: string): FicheroDrive => ({ id, nombre: `${id}.pdf`, tipo: 'application/pdf', md5: `md5-${id}`, bytes: 1000, creado: '2026-11-20T10:00:00Z', ruta: '' })
describe('mandar: la pasada por la carpeta', () => {
  it('lo mandado no se apunta ni se marca, no vuelve a salir, y una copia suya no se manda', async () => {
    const enLote = new Set<string>(), apuntes: string[] = [], marcados: string[] = []
    const p: PuertoDrive = {
      listar: async () => [F('a'), F('copia')], vistos: async () => [], bajar: async () => new Uint8Array([1]), sha256: async () => 'misma', subir: async () => {},
      llegada: async () => ({ id: 'llegada', yaEstaba: enLote.size > 0, estado: 'leyendo' }),
      enLote: async (id) => enLote.has(id),
      leer: async (_c, id) => { enLote.add(id); return { estado: 'enviado', texto: '' } },
      apuntar: async (_c, x) => { apuntes.push(`${x.driveId}:${x.estado}`) }, renombrar: async (id) => { marcados.push(id) }, ahora: () => 0,
    }
    const r = await pasarCarpeta({ id: 'c', accountId: 'x', folderId: 'f', desde: '2026-11-01' }, p, { limite: 9, hastaMs: 1 })
    expect(r).toMatchObject({ enviadas: 1, facturas: 0, repetidas: 1 })
    expect(r.texto).toContain('1 factura mandada a leer')
    expect(apuntes).toEqual(['copia:repetido'])
    expect(marcados).toEqual(['copia'])
    // Aunque antes fallara: mientras está en el lote no se reintenta.
    expect(repartir([F('a')], [{ clave: 'a:md5-a', estado: 'error', intentos: 1 }, { clave: 'a:md5-a', estado: 'enviado', intentos: 0 }], '2026-11-01').leer).toEqual([])
  })
})

describe('recoger', () => {
  const P = (id: string): Pendiente => ({ inboxId: id, carpetaId: 'c', fichero: { driveId: id, md5: null, nombre: id, ruta: '', creado: null }, estado: estadoNuevo() })
  function doble(vueltas: Record<string, Vuelta | 'factura' | Error>, facturaFalla = false) {
    const cola = Object.keys(vueltas).map(P), hecho: string[] = []
    const p: PuertoLotes = {
      tomar: async (n) => cola.splice(0, n), yaEsta: async (id) => (vueltas[id] === 'factura' ? 'factura' : null),
      avanzar: async (x) => { const v = vueltas[x.inboxId]; if (v instanceof Error) throw v; return v as Vuelta },
      guardar: async (id) => { hecho.push(`guardar ${id}`) }, quitar: async (id) => { hecho.push(`quitar ${id}`) },
      aFactura: async (x) => { if (facturaFalla) throw new Error('la base'); hecho.push(`factura ${x.inboxId}`); return { estado: 'factura', texto: '' } },
      fallo: async () => 'No se ha podido leer', apuntar: async (x, e) => { hecho.push(`${e} ${x.inboxId}`) }, ahora: () => 0,
    }
    return { p, hecho }
  }
  it('cada una acaba donde le toca, y lo que sigue esperando se queda', async () => {
    const { p, hecho } = doble({ a: { que: 'leida', sesion: 's' }, b: { que: 'espera', estado: estadoNuevo() }, c: { que: 'fallo', http: 422, cuerpo: {} }, d: 'factura', e: { que: 'otra_vez' }, f: new Error('red') })
    expect(await recogerPendientes(p, { limite: 50, aLaVez: 4, hastaMs: 1 })).toEqual({ mirados: 6, esperan: 3, leidos: 1, fallos: 1 })
    expect(hecho).toEqual(['factura a', 'factura a', 'quitar a', 'guardar b', 'error c', 'quitar c', 'factura d', 'quitar d'])
  })
  it('DRV3 · un documento que el modelo rechaza sale del lote; una caída espera', () => {
    expect(esDePaso(502, { clase: 'documento', causa: 'fichero' })).toBe(false)
    expect(esDePaso(422, {})).toBe(false)
    expect(esDePaso(502, { clase: 'caida', causa: 'proveedor' })).toBe(true)
    expect(esDePaso(null, {})).toBe(true)
  })
  it('DRV3 · lo que lleva más de dos días sin poder recogerse sale con su fallo, y vuelve a la regla de reintentos', async () => {
    const { p, hecho } = doble({ viejo: { que: 'otra_vez' }, nuevo: { que: 'otra_vez' } })
    const ahora = 10 * 86_400_000
    const tomar = p.tomar
    p.ahora = () => ahora
    p.tomar = async (n) => (await tomar(n)).map((x) => ({ ...x, fichero: { ...x.fichero, mandado: ahora - (x.inboxId === 'viejo' ? DIAS_EN_LOTE + 1 : 1) * 86_400_000 } }))
    expect(await recogerPendientes(p, { limite: 5, aLaVez: 5, hastaMs: ahora + 1 })).toEqual({ mirados: 2, esperan: 1, leidos: 0, fallos: 1 })
    expect(hecho).toEqual(['error viejo', 'quitar viejo'])
  })
  it('si la base falla al pasarla a factura, no sale de la lista', async () => {
    const { p, hecho } = doble({ a: { que: 'leida', sesion: 's' } }, true)
    expect((await recogerPendientes(p, { limite: 5, aLaVez: 5, hastaMs: 1 })).fallos).toBe(1)
    expect(hecho).toEqual([])
  })
})
