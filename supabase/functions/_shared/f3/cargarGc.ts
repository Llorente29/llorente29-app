// supabase/functions/_shared/f3/cargarGc.ts
//
// F3b-1 (12/12) · Lo cobrado por GoCardless de un mes, como lo necesita planMandar (_shared/cegidMandar.ts), leído en el servidor
// (conta-f3-apuntar). Solo lee. Las mismas lecturas que la pantalla (gestoria/q10/datos.ts) y que «mandar» de conta-cegid-mandar:
//   · los cobros del mes y los de antes que GoCardless paga en una remesa del mes sin factura (conta_gc_cobros_de_antes, A05);
//   · la ficha de cada cobro: su cliente de GoCardless (de la suscripción o, en un cobro suelto, del mandato), atado en «Clientes y
//     cuotas» (conta_cobro_cliente.gc_cliente_id; si son varias, la del enlace atado) o, si no, por el enlace atado
//     (conta_gc_enlace) — la regla de facturasDelMes;
//   · el número de la ficha (conta_cobro_cliente.codigo_cliente): desde diciembre, el número de cliente (F3b-1);
//   · el concepto elegido a mano y su «Texto en la factura» (conta_cegid_concepto_elegido);
//   · con retención (la autónoma), sus líneas de 2026 (conta_cegid_factura, la copia de Cegid) y lo aceptado
//     (conta_cegid_retencion_aceptada).
// NC5a (17/12) · Sin los cargos de una nota de cargo (conta_recibo.numero, C1–C5): esos los factura su nota, sola, un día
// hábil después de cobrarse (_conta_cobro_facturar). Si entraran en el lote, «Emitir» chocaría con el disparador de C5 y se
// pararía entero. Lo demás, igual que antes.
// Nombres de tablas y columnas comprobados contra producción el 12/12 (regla 40).

import { retencionesDe2026, type Aceptadas, type CobroParaMandar, type Retenciones2026 } from '../cegidMandar.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any
type Fila = Record<string, unknown>
const txt = (v: unknown) => (v == null ? null : String(v).trim() || null)

async function todas(que: string, q: (a: number, b: number) => Srv): Promise<Fila[]> {
  const r: Fila[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999)
    if (error) throw new Error(`no se han podido leer ${que}: ${error.message}`)
    r.push(...((data ?? []) as Fila[]))
    if ((data ?? []).length < 1000) return r
  }
}
async function porTrozos(que: string, ids: readonly string[], q: (trozo: string[]) => Srv): Promise<Fila[]> {
  const r: Fila[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await q(ids.slice(i, i + 200))
    if (error) throw new Error(`no se han podido leer ${que}: ${error.message}`)
    r.push(...((data ?? []) as Fila[]))
  }
  return r
}
const finDeMes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) }

export interface DatosGc {
  cobros: CobroParaMandar[]
  /** R21t · El «Texto en la factura» de los cobros con concepto elegido a mano. */
  textoFactura: Map<string, string>
  retencionAntes: Retenciones2026
  aceptadas: Aceptadas
  /** NC5a · Los cargos del mes que son de una nota de cargo (gc_id → número de la nota): fuera de los cobros. */
  deNota: Map<string, string>
}

/**
 * `previstas` (QF1, solo el control «listo para facturar», que solo lee): cobros que aún no existen en GoCardless, con la forma de una
 * fila de conta_gc_cobro (gc_id «prev:…»), para pasarlos por la misma regla. Vacío en la emisión: nada cambia.
 */
export async function cargarGc(srv: Srv, companyId: string, mes: string, retiene: boolean, previstas: readonly Fila[] = []): Promise<DatosGc> {
  const sel = 'gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, descripcion, devuelto_el'
  const cobros = await todas('los cobros de GoCardless', (a, b) => srv.from('conta_gc_cobro').select(sel).eq('company_id', companyId)
    .gte('fecha', `${mes}-01`).lte('fecha', finDeMes(mes)).order('gc_id').range(a, b))
  const { data: da, error: eda } = await srv.rpc('_conta_gc_cobros_de_antes', { p_company: companyId, p_mes: `${mes}-01` })
  if (eda) throw new Error(`no se han podido leer los cobros de antes pagados en ${mes}: ${eda.message}`)
  const deAntes = [...new Set(((da ?? []) as Fila[]).map((x) => String(x.gc_id)))].filter((id) => !cobros.some((c) => c.gc_id === id))
  for (const x of await porTrozos('los cobros de antes', deAntes, (t) => srv.from('conta_gc_cobro').select(sel).eq('company_id', companyId).in('gc_id', t))) {
    cobros.push({ ...x, mes_factura: mes })
  }
  // NC5a · Los cargos de una nota se quedan fuera: los factura la nota.
  const nr = await porTrozos('las notas de cargo de los cobros', cobros.map((c) => String(c.gc_id)), (t) => srv.from('conta_recibo').select('gc_cobro_id, numero')
    .eq('company_id', companyId).not('numero', 'is', null).in('gc_cobro_id', t))
  const deNota = new Map(nr.map((x) => [String(x.gc_cobro_id), String(x.numero)]))
  if (deNota.size) cobros.splice(0, cobros.length, ...cobros.filter((c) => !deNota.has(String(c.gc_id))))
  cobros.push(...previstas)
  const subs = [...new Set(cobros.map((c) => txt(c.suscripcion_gc_id)).filter((x): x is string => !!x))]
  const mands = [...new Set(cobros.map((c) => txt(c.mandato_gc_id)).filter((x): x is string => !!x))]
  const ss = await porTrozos('las suscripciones', subs, (t) => srv.from('conta_gc_suscripcion').select('gc_id, nombre, gc_cliente_id').eq('company_id', companyId).in('gc_id', t))
  const mm = await porTrozos('los mandatos', mands, (t) => srv.from('conta_gc_mandato').select('gc_id, gc_cliente_id').eq('company_id', companyId).in('gc_id', t))
  const sus = new Map(ss.map((x) => [String(x.gc_id), x]))
  const man = new Map(mm.map((x) => [String(x.gc_id), txt(x.gc_cliente_id)]))
  const gcCliente = (c: Fila) => { const s = sus.get(String(c.suscripcion_gc_id ?? '')); return txt(s?.gc_cliente_id) ?? (c.mandato_gc_id ? man.get(String(c.mandato_gc_id)) ?? null : null) }
  const gcIds = [...new Set(cobros.map(gcCliente).filter((x): x is string => !!x))]
  const cc = await porTrozos('las fichas de «Clientes y cuotas»', gcIds, (t) => srv.from('conta_cobro_cliente').select('party_id, gc_cliente_id').eq('company_id', companyId).in('gc_cliente_id', t))
  const en = await porTrozos('los enlaces de GoCardless', gcIds, (t) => srv.from('conta_gc_enlace').select('gc_cliente_id, party_id, estado').eq('company_id', companyId).in('gc_cliente_id', t))
  const enCobro = new Map<string, string[]>()
  for (const x of cc) { const k = String(x.gc_cliente_id); if (txt(x.party_id)) enCobro.set(k, [...new Set([...(enCobro.get(k) ?? []), String(x.party_id)])]) }
  const atado = new Map(en.filter((x) => x.estado === 'atado' && txt(x.party_id)).map((x) => [String(x.gc_cliente_id), String(x.party_id)]))
  const fichaDe = (g: string | null): string | null => {
    if (!g) return null
    const xs = enCobro.get(g) ?? [], a = atado.get(g) ?? null
    return xs.length === 1 ? xs[0] : xs.length > 1 ? (a && xs.includes(a) ? a : null) : a
  }
  const partes = [...new Set(cobros.map((c) => fichaDe(gcCliente(c))).filter((x): x is string => !!x))]
  const nn = await porTrozos('el número de las fichas', partes, (t) => srv.from('conta_cobro_cliente').select('party_id, codigo_cliente').eq('company_id', companyId).in('party_id', t))
  const numero = new Map(nn.filter((x) => x.codigo_cliente != null).map((x) => [String(x.party_id), Number(x.codigo_cliente)]))
  const pp = await porTrozos('las fichas', partes, (t) => srv.from('party').select('id, name').in('id', t))
  const nombre = new Map(pp.map((x) => [String(x.id), txt(x.name)]))
  const claves = [...cobros.map((c) => String(c.gc_id)), ...subs]
  const el = await porTrozos('el concepto elegido', claves, (t) => srv.from('conta_cegid_concepto_elegido').select('que, gc_id, concepto, texto_factura').eq('company_id', companyId).in('gc_id', t))
  const elegido = new Map(el.map((x) => [`${x.que}:${x.gc_id}`, x]))
  const textoFactura = new Map<string, string>()
  const lista: CobroParaMandar[] = cobros.map((c) => {
    const id = String(c.gc_id), sId = txt(c.suscripcion_gc_id), s = sId ? sus.get(sId) : undefined
    const e = sId ? elegido.get(`suscripcion:${sId}`) : elegido.get(`cobro:${id}`)
    if (e && txt(e.texto_factura)) textoFactura.set(id, txt(e.texto_factura)!)
    const partyId = fichaDe(gcCliente(c))
    return { gcId: id, estado: String(c.estado), fecha: String(c.fecha), importe: Number(c.importe), concepto: txt(s?.nombre), suscripcionId: sId,
      descripcion: txt(c.descripcion), elegido: e ? String(e.concepto) : null, partyId, nombre: partyId ? nombre.get(partyId) ?? null : null,
      codigoCegid: partyId ? numero.get(partyId) ?? null : null, ...(c.mes_factura ? { mesFactura: String(c.mes_factura) } : {}),
      ...(txt(c.devuelto_el) ? { devueltoEl: txt(c.devuelto_el) } : {}) }
  })
  let retencionAntes: Retenciones2026 = new Map()
  let aceptadas: Aceptadas = new Map()
  if (retiene) {
    const clientes = [...new Set(lista.map((c) => c.codigoCegid).filter((x): x is number => x != null))]
    if (mes.startsWith('2026-') && clientes.length) {
      const fs = await porTrozos('sus facturas de 2026', clientes.map(String), (t) => srv.from('conta_cegid_factura').select('ejercicio, serie, codigo, cliente, fecha_cegid, lineas')
        .eq('company_id', companyId).eq('ejercicio', 2026).in('cliente', t.map(Number)))
      retencionAntes = retencionesDe2026(fs.map((x) => ({ ejercicio: Number(x.ejercicio), serie: String(x.serie ?? ''), codigo: Number(x.codigo), cliente: Number(x.cliente),
        fecha_cegid: x.fecha_cegid == null ? null : Number(x.fecha_cegid), lineas: (x.lineas as Fila[] | null) ?? [] })))
    }
    const ac = await porTrozos('la retención aceptada', lista.map((c) => c.gcId), (t) => srv.from('conta_cegid_retencion_aceptada').select('gc_id, con_retencion, base_cent').eq('company_id', companyId).in('gc_id', t))
    aceptadas = new Map(ac.map((x) => [String(x.gc_id), { con: x.con_retencion === true, baseCent: Number(x.base_cent) }]))
  }
  return { cobros: lista, textoFactura, retencionAntes, aceptadas, deNota }
}

/**
 * Regla 1 sin Cegid en directo (F3b-1): los meses en que un cliente ya tiene factura, de la copia de Cegid (conta_cegid_factura,
 * por la fecha de la factura) y de lo emitido en Sumied (conta_factura_sumied_emitida, por su mes). «cliente|AAAA-MM».
 */
export async function mesesFacturadosSinCegid(srv: Srv, companyId: string, clientes: readonly number[]): Promise<Set<string>> {
  const r = new Set<string>()
  const ids = [...new Set(clientes)].map(String)
  for (const x of await porTrozos('las facturas de Cegid copiadas', ids, (t) => srv.from('conta_cegid_factura').select('cliente, fecha_cegid').eq('company_id', companyId).in('cliente', t.map(Number)))) {
    const d = String(x.fecha_cegid ?? '')
    if (/^\d{8}$/.test(d)) r.add(`${Number(x.cliente)}|${d.slice(0, 4)}-${d.slice(4, 6)}`)
  }
  for (const x of await porTrozos('las facturas emitidas en Sumied', ids, (t) => srv.from('conta_factura_sumied_emitida').select('cliente, mes, prueba').eq('company_id', companyId).in('cliente', t.map(Number)))) {
    if (x.prueba !== true) r.add(`${Number(x.cliente)}|${String(x.mes)}`)
  }
  return r
}
