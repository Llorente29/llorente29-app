// supabase/functions/_shared/conector/facturas.ts
//
// IAN5 (Julio, 02/01) · Las facturas de compra y de venta de un cliente, para la IA de quien pregunta. SOLO LEE, con la sesión de la persona:
// su RLS, la puerta de la API y sus empresas (la fila de conta_despacho_empresa solo sale si puede con esa empresa; por eso va primero).
//   · Venta: las facturas de Sumied emitidas (customer_invoice) y lo del libro de expedidas que no es suyo (ERP10, cierres del día).
//   · Compra: las recibidas (supplier_invoice), contabilizadas o no, y lo del libro de recibidas que no es suyo.
// Lo de las personas sale tapado (tapar.ts): un particular o un autónomo es un código, y del concepto solo salen palabras de una lista.
import { euros } from '../cobros/desgloseCarta.ts'
import { huellaDe } from './oauth.ts'
import { fecha, limpio } from './respuestas.ts'
import { conceptoTapado, esEmpresa, esGenerico, numeroTapado, sinElNombre } from './tapar.ts'

export type TipoFactura = 'compra' | 'venta'
export interface PedidoFacturas { tipo: TipoFactura; desde: string; hasta: string; buscar: string }
export interface Factura {
  fecha: string; numero: string; quien: string; concepto: string; base: number; iva: number; retencion: number; total: number
  estado: string; suma: boolean
}

type Fila = Record<string, unknown>
type Leido = { data: unknown; error: { code?: string; message: string } | null }
interface Lectura extends PromiseLike<Leido> {
  select(c: string): Lectura; eq(c: string, v: unknown): Lectura; in(c: string, v: readonly string[]): Lectura; is(c: string, v: null): Lectura
  gte(c: string, v: string): Lectura; lte(c: string, v: string): Lectura; order(c: string, o?: { ascending: boolean }): Lectura; range(a: number, b: number): Lectura
}
export interface BdTablas { from(t: string): Lectura }

const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const txt = (x: unknown) => (x == null || x === '' ? null : String(x))
const TOPE = 150
const PAGINA = 1000

// ── El pedido ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const esDia = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x
const unAnoAntes = (x: string) => { const d = new Date(x); d.setUTCFullYear(d.getUTCFullYear() - 1); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

/** El pedido de la IA, comprobado. Sin fechas, los últimos doce meses. Una frase si no vale. */
export function pedidoDe(args: Record<string, unknown>, hoy: string): PedidoFacturas | string {
  const t = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim() : '')
  const tipo = t('tipo')
  if (tipo !== 'compra' && tipo !== 'venta') return 'Falta «tipo»: «compra» o «venta».'
  for (const k of ['desde', 'hasta']) if (t(k) && !esDia(t(k))) return `«${k}» no es una fecha AAAA-MM-DD.`
  const hasta = t('hasta') || (t('desde') ? [hoy, new Date(Date.parse(t('desde')) + 364 * 864e5).toISOString().slice(0, 10)].sort()[0] : hoy)
  const desde = t('desde') || unAnoAntes(hasta)
  if (desde > hasta) return '«desde» es posterior a «hasta».'
  if (Date.parse(hasta) - Date.parse(desde) > 366 * 864e5) return 'Como mucho, un año en cada consulta. Pide un periodo más corto.'
  return { tipo, desde, hasta, buscar: t('buscar').slice(0, 100) }
}

// ── La lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function una(q: Lectura): Promise<Fila[]> {
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as Fila[]
}
/** La base corta en 1.000 filas sin avisar: se lee por páginas. */
async function todas(q: () => Lectura): Promise<Fila[]> {
  const out: Fila[] = []
  for (let a = 0; ; a += PAGINA) {
    const p = await una(q().order('id').range(a, a + PAGINA - 1))
    out.push(...p)
    if (p.length < PAGINA) return out
  }
}
async function porTrozos(ids: (string | null)[], q: (trozo: string[]) => Lectura): Promise<Fila[]> {
  const xs = [...new Set(ids.filter((x): x is string => !!x))], out: Fila[] = []
  for (let i = 0; i < xs.length; i += 100) out.push(...await todas(() => q(xs.slice(i, i + 100))))
  return out
}
/** El detalle no es la cifra: si no se deja leer, la factura sale sin concepto. */
async function sinParar(p: Promise<Fila[]>): Promise<Fila[]> {
  try { return await p } catch (e) { console.warn('[facturas] sin detalle:', (e as { message?: string })?.message ?? String(e)); return [] }
}

interface Cruda { id: string; asiento: string | null; fecha: string; numero: unknown; nombre: string | null; otros?: (string | null)[]; nif: string | null; clave: string | null; concepto: string | null; base: number; iva: number; retencion: number; total: number; estado: string; suma: boolean }

/** Las filas del libro (una por tipo de IVA) juntas en su factura. */
function delLibro(filas: Fila[]): Cruda[] {
  const out = new Map<string, Cruda>()
  for (const f of filas) {
    const k = [f.entry_id, f.number, f.number_to, f.invoice_type, f.party_id, f.counterpart_tax_id].join('|')
    const base = cent(f.tax_base), iva = cent(f.tax_amount) + cent(f.surcharge_amount), ya = out.get(k)
    if (ya) { ya.base += base; ya.iva += iva; ya.total += base + iva; ya.retencion += cent(f.withholding_amount); continue }
    const n = Number(f.documents_count ?? 1)
    out.set(k, {
      id: String(f.id), asiento: txt(f.entry_id), fecha: String(f.issue_date), numero: txt(f.number_to) ? `${f.number ?? ''} a ${f.number_to}` : f.number,
      nombre: n > 1 ? null : txt(f.counterpart_name), nif: n > 1 ? null : txt(f.counterpart_tax_id), clave: txt(f.party_id),
      concepto: null, base, iva, retencion: cent(f.withholding_amount), total: base + iva, estado: n > 1 ? `contabilizada, resumen de ${n}` : 'contabilizada', suma: true,
    })
  }
  return [...out.values()]
}

async function crudas(bd: BdTablas, cuenta: string, empresa: string, p: PedidoFacturas): Promise<{ filas: Cruda[]; sinFecha: number }> {
  const de = (t: string, c: string) => bd.from(t).select(c).eq('account_id', cuenta).eq('company_id', empresa)
  const compra = p.tipo === 'compra'
  const libro = todas(() => de('vat_book_entry', 'id, entry_id, book, invoice_type, number, number_to, documents_count, issue_date, party_id, counterpart_tax_id, counterpart_name, tax_base, tax_amount, surcharge_amount, withholding_amount, source_type, source_id')
    .in('book', compra ? ['received', 'investment'] : ['issued', 'not_subject']).is('voided_at', null).gte('issue_date', p.desde).lte('issue_date', p.hasta))
  if (!compra) {
    const [ventas, enLibro] = await Promise.all([
      todas(() => de('customer_invoice', 'id, entry_id, status, doc_type, number_text, issue_date, party_id, customer, base, tax, surcharge_amount, withholding_amount, total, suplidos, import_repeated')
        .in('status', ['emitida', 'anulada']).gte('issue_date', p.desde).lte('issue_date', p.hasta)), libro])
    const suyos = new Set(ventas.map((v) => txt(v.entry_id)))
    return { sinFecha: 0, filas: [...ventas.map((v): Cruda => {
      const c = (v.customer ?? {}) as Fila, anulada = v.status === 'anulada', repetida = v.import_repeated === true
      return {
        id: String(v.id), asiento: txt(v.entry_id), fecha: String(v.issue_date), numero: v.number_text, nombre: txt(c.nombre), nif: txt(c.nif), clave: txt(v.party_id), concepto: null,
        base: cent(v.base), iva: cent(v.tax) + cent(v.surcharge_amount), retencion: cent(v.withholding_amount), total: cent(v.total),
        estado: [anulada ? 'anulada, no suma' : repetida ? 'repetida, no suma' : 'emitida', v.doc_type === 'rectificativa' ? 'rectificativa' : '', cent(v.suplidos) ? `con ${euros(cent(v.suplidos))} de suplidos` : ''].filter(Boolean).join(', '),
        suma: !anulada && !repetida,
      }
    }), ...delLibro(enLibro.filter((f) => !suyos.has(txt(f.entry_id)) && f.source_type !== 'customer_invoice'))] }
  }
  const COLS = 'id, journal_entry_id, doc_kind, status, invoice_number, invoice_date, supplier_id, issuer_name, issuer_tax_id, entry_concept, tax_base_total, tax_total, surcharge_total, withholding_amount, grand_total'
  const [recibidas, enLibro, sinFecha] = await Promise.all([
    todas(() => de('supplier_invoice', COLS).gte('invoice_date', p.desde).lte('invoice_date', p.hasta)), libro,
    todas(() => de('supplier_invoice', 'id, status').is('invoice_date', null))])
  const viva = (f: Fila) => f.status !== 'anulada' && f.status !== 'descartada'
  const buenas = recibidas.filter(viva)
  const prov = new Map((await porTrozos(buenas.map((f) => txt(f.supplier_id)), (x) => bd.from('supplier').select('id, name, legal_name, tax_id').eq('account_id', cuenta).in('id', x))).map((s) => [String(s.id), s]))
  const ids = new Set(buenas.map((f) => String(f.id))), asientos = new Set(buenas.map((f) => txt(f.journal_entry_id)).filter(Boolean))
  return { sinFecha: sinFecha.filter(viva).length, filas: [...buenas.map((f): Cruda => {
    const s = prov.get(String(f.supplier_id)), abono = f.doc_kind === 'credit_note'
    // Un abono traído de ERP10 llega en positivo y con su clase: resta (como signoRecibida, ABO2).
    const signo = abono && cent(f.grand_total ?? f.tax_base_total) > 0 ? -1 : 1
    const c = (x: unknown) => signo * cent(x) || 0
    return {
      id: String(f.id), asiento: txt(f.journal_entry_id), fecha: String(f.invoice_date), numero: f.invoice_number,
      nombre: txt(s?.legal_name) ?? txt(s?.name) ?? txt(f.issuer_name), otros: [txt(s?.name), txt(f.issuer_name)], nif: txt(s?.tax_id) ?? txt(f.issuer_tax_id), clave: txt(f.supplier_id), concepto: txt(f.entry_concept),
      base: c(f.tax_base_total), iva: c(f.tax_total) + c(f.surcharge_total), retencion: c(f.withholding_amount), total: f.grand_total == null ? c(f.tax_base_total) + c(f.tax_total) + c(f.surcharge_total) : c(f.grand_total),
      estado: [f.journal_entry_id ? 'contabilizada' : 'sin contabilizar', abono ? 'abono' : ''].filter(Boolean).join(', '), suma: true,
    }
  }), ...delLibro(enLibro.filter((f) => !ids.has(String(f.source_id)) && !asientos.has(txt(f.entry_id))))] }
}

/** El nombre que se puede enseñar: el primero que diga que es una empresa. Null si es una persona o no está claro. */
const nombreDeEmpresa = (f: Cruda) => [f.nombre, ...(f.otros ?? [])].find((n) => n && esEmpresa(n, f.nif)) ?? null
/** El concepto, sin repetir ni el número ni el nombre que ya salen en sus columnas. El de una persona no se quita: se tapa. */
function conceptoDe(f: Cruda, x: unknown): string {
  const nombres = nombreDeEmpresa(f) || esGenerico(f.nombre) ? [f.nombre, ...(f.otros ?? [])].filter((n): n is string => !!n) : []
  const t = nombres.length ? sinElNombre(x, nombres) : String(x ?? '')
  return t === String(f.numero ?? '').trim() ? '' : conceptoTapado(t)
}

/** Con quién es: el nombre si es una empresa; si es una persona, un código que se repite en sus facturas y no dice quién es. */
async function quienDe(f: Cruda, empresa: string, tipo: TipoFactura): Promise<string> {
  if (!f.nombre && !f.nif) return tipo === 'venta' ? 'Sin destinatario' : 'Sin identificar'
  if (esGenerico(f.nombre)) return tipo === 'venta' ? 'Clientes varios' : 'Varios'
  const e = nombreDeEmpresa(f)
  if (e) return limpio(e)
  return `Particular o autónomo ${(await huellaDe(`${empresa}|${f.clave ?? f.nif ?? f.nombre}`)).slice(0, 8)}`
}

const llano = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Lee las facturas del cliente. Un texto si no hay dónde mirar. Los errores de la base salen como vienen (con su code). */
export async function leerFacturas(bd: BdTablas, cuenta: string, party: string, p: PedidoFacturas): Promise<{ cliente: string; facturas: Factura[]; sinFecha: number } | string> {
  const [cli] = await una(bd.from('party').select('name').eq('account_id', cuenta).eq('id', party))
  if (!cli) return 'No encuentro a ese cliente en el despacho que tienes abierto en Sumied. Búscalo con buscar_cliente o abre su despacho.'
  const cliente = limpio(cli.name)
  const [enlace] = await una(bd.from('conta_despacho_empresa').select('company_id').eq('account_id', cuenta).eq('party_id', party))
  const empresa = txt(enlace?.company_id)
  if (!empresa) return `${cliente} no tiene su contabilidad en Sumied, o tu usuario no puede verla. No sé si tiene facturas.`
  const [suya] = await una(bd.from('company').select('id').eq('account_id', cuenta).eq('id', empresa))
  if (!suya) return `La contabilidad de ${cliente} está en otra cuenta de Sumied y desde aquí no se puede consultar. No sé si tiene facturas.`

  const { filas, sinFecha } = await crudas(bd, cuenta, empresa, p)
  filas.sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.numero ?? '').localeCompare(String(a.numero ?? '')) || a.id.localeCompare(b.id))
  // Los conceptos, solo de las que se van a enseñar; si se busca, de todas, porque también se busca en ellos.
  const conDetalle = p.buscar ? filas : filas.slice(0, TOPE)
  const ids = conDetalle.map((f) => f.id)
  const lineas = await sinParar(p.tipo === 'venta'
    ? porTrozos(ids, (x) => bd.from('customer_invoice_line').select('id, invoice_id, position, concept').eq('account_id', cuenta).in('invoice_id', x))
    : porTrozos(ids, (x) => bd.from('supplier_invoice_line').select('id, supplier_invoice_id, position, raw_text').in('supplier_invoice_id', x)))
  const conceptos = new Map<string, string[]>(), porId = new Map(conDetalle.map((f) => [f.id, f]))
  for (const l of lineas.sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))) {
    const de = String(l.invoice_id ?? l.supplier_invoice_id), f = porId.get(de), t = f ? conceptoDe(f, l.concept ?? l.raw_text) : ''
    if (t) conceptos.set(de, [...(conceptos.get(de) ?? []), t])
  }
  const sin = conDetalle.filter((f) => !conceptos.has(f.id) && !f.concepto)
  const deAsiento = new Map((await sinParar(porTrozos(sin.map((f) => f.asiento), (x) => bd.from('journal_entry').select('id, concept').eq('account_id', cuenta).in('id', x)))).map((e) => [String(e.id), e.concept]))

  const facturas = await Promise.all(filas.map(async (f): Promise<Factura> => {
    const ls = [...new Set(conceptos.get(f.id) ?? [])]
    return {
      fecha: f.fecha, numero: numeroTapado(f.numero), quien: await quienDe(f, empresa, p.tipo),
      concepto: ls.length ? ls.slice(0, 4).join('; ') + (ls.length > 4 ? `; y ${ls.length - 4} líneas más` : '') : conceptoDe(f, f.concepto ?? deAsiento.get(f.asiento ?? '')),
      base: f.base, iva: f.iva, retencion: f.retencion, total: f.total, estado: f.estado, suma: f.suma,
    }
  }))
  // Se busca en lo que se ve, ya tapado: preguntar por el nombre de un viajero no dice si está.
  const b = llano(p.buscar)
  return { cliente, sinFecha, facturas: b ? facturas.filter((f) => llano(`${f.numero} ${f.quien} ${f.concepto}`).includes(b)) : facturas }
}

// ── La respuesta ────────────────────────────────────────────────────────────────────────────────────────────────────────
const celda = (x: string) => x.replace(/\|/g, '/') || '—'

export function textoFacturas(cliente: string, p: PedidoFacturas, facturas: Factura[], sinFecha: number, hoy: string): string {
  const que = p.tipo === 'compra' ? 'compra' : 'venta'
  const cab = `# ${cliente}\nFacturas de ${que} con fecha del ${fecha(p.desde)} al ${fecha(p.hasta)}${p.buscar ? `, con «${limpio(p.buscar)}» en lo que se ve` : ''}. Leído el ${fecha(hoy)}.`
  const pie = [
    'Los particulares y los autónomos salen con un código, el mismo en todas sus facturas de este cliente; también una empresa de la que Sumied no sepa el NIF ni la forma jurídica. Un concepto que solo repite el número y el nombre sale vacío. Del concepto solo salen palabras corrientes, números cortos y fechas: lo demás pone [tapado], y puede ser un nombre o solo una palabra que Sumied no conoce.',
    sinFecha ? `Además hay ${sinFecha} ${sinFecha === 1 ? 'factura recibida sin fecha, que no sale' : 'facturas recibidas sin fecha, que no salen'} aquí.` : '',
    p.tipo === 'compra' ? 'Las que están sin contabilizar también suman. Lo que ha llegado y aún no se ha leído como factura no sale.' : 'Los borradores no salen.',
  ].filter(Boolean).join(' ')
  if (!facturas.length) return `${cab}\n\nNo hay ninguna en Sumied.\n\n${pie}`
  const suman = facturas.filter((f) => f.suma), s = (k: 'base' | 'iva' | 'retencion' | 'total') => suman.reduce((n, f) => n + f[k], 0)
  const conRet = facturas.some((f) => f.retencion !== 0)
  const filas = facturas.slice(0, TOPE).map((f) => `| ${[fecha(f.fecha), celda(f.numero), celda(f.quien), celda(f.concepto), euros(f.base), euros(f.iva), ...(conRet ? [euros(f.retencion)] : []), euros(f.total), f.estado].join(' | ')} |`)
  const mas = facturas.length > TOPE ? `\n\nAquí van las ${TOPE} más recientes, de ${facturas.length}. El total las cuenta a todas; para ver las demás, pide un periodo más corto.` : ''
  return `${cab}\n${suman.length} ${suman.length === 1 ? 'factura' : 'facturas'}: base ${euros(s('base'))}, IVA ${euros(s('iva'))}${conRet ? `, retención ${euros(s('retencion'))}` : ''}, total ${euros(s('total'))}.\n\n`
    + `| Fecha | Número | ${que === 'compra' ? 'Proveedor' : 'Cliente'} | Concepto | Base | IVA |${conRet ? ' Retención |' : ''} Total | Estado |\n| --- | --- | --- | --- | ---: | ---: |${conRet ? ' ---: |' : ''} ---: | --- |\n${filas.join('\n')}${mas}\n\n${pie}`
}
