// src/modules/conta/services/comprasService.ts
//
// Compras (encargo «Contabilidad: las compras», §6): lo que leen y escriben
// las pantallas. Todo pasa por las funciones de la base (0120–0170), que
// deciden y comprueban permisos; aquí solo se llaman y se traducen.

import { supabase } from '@/lib/supabase'
import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { CON_SU_FICHA, esDeOtra, fichasDeEmpresa } from '@/modules/conta/services/clientesDeEmpresaService'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { ivaDelPapel } from '@/modules/conta/lib/compras'
import type {
  EsperandoFactura, FilaLiquidacion, FormaFacturar, Mirar, PapelLeido,
} from '@/modules/conta/lib/compras'

export async function cargarMirar(accountId: string): Promise<Mirar> {
  const m = await rpc<Mirar | null>('compras_mirar', { p_cuenta: accountId })
  return m ?? { recepciones: [], sin_camino: [], fichas: [] }
}

export async function cargarEsperando(accountId: string): Promise<EsperandoFactura[]> {
  const filas = await rpc<EsperandoFactura[] | null>('compras_esperando_factura', { p_cuenta: accountId })
  return (filas ?? []).map((f) => ({ ...f, base: Number(f.base ?? 0), receipts: Number(f.receipts), without_base: Number(f.without_base ?? 0) }))
}

export async function cargarLiquidaciones(accountId: string, mes: string): Promise<FilaLiquidacion[]> {
  const r = await rpc<{ mes: string; filas: FilaLiquidacion[] } | null>('compras_liquidaciones', { p_cuenta: accountId, p_mes: mes })
  return (r?.filas ?? []).map((f) => ({ ...f, base: Number(f.base ?? 0), saldo: f.saldo == null ? null : Number(f.saldo) }))
}

/**
 * Cuántas facturas de proveedor de ese mes están ya en el libro (asiento
 * validado), en la empresa activa.
 */
export async function contarContabilizadas(companyId: string, mes: string, hasta: string): Promise<number> {
  const { count, error } = await tabla('journal_entry')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId).eq('source_type', 'supplier_invoice').eq('status', 'validado')
    .gte('entry_date', mes).lt('entry_date', hasta)
  if (error) throw new Error(mensaje('No se pudieron contar las facturas contabilizadas', error))
  return count ?? 0
}

export function cerrarPregunta(recepcion: string, nota: string | null): Promise<{ recepcion: string; pregunta: string }> {
  return rpc('compras_cerrar_pregunta', { p_recepcion: recepcion, p_nota: nota })
}

export function rehacerCamino(recepcion: string): Promise<{ camino: string; frase: string } | null> {
  return rpc('compras_camino_rehacer', { p_recepcion: recepcion })
}

export function caminoDe(recepcion: string): Promise<{ camino: string; frase: string } | null> {
  return rpc('compras_camino_de', { p_recepcion: recepcion })
}

/** «Es de…»: a quién corresponde un nombre. Una de las tres. */
export function decidirDestinatario(accountId: string, nombre: string, a: { empresa?: string; proveedor?: string; otro?: boolean }):
  Promise<{ nombre: string; recepciones: number }> {
  return rpc('compras_destinatario_decide', {
    p_cuenta: accountId, p_nombre: nombre, p_empresa: a.empresa ?? null, p_proveedor: a.proveedor ?? null, p_otro: a.otro ?? false,
  })
}

export function cambiarFormaFacturar(proveedor: string, modo: FormaFacturar, porLocal: boolean | null, frecuencia: string | null):
  Promise<{ proveedor: string; modo: string; recepciones: number }> {
  return rpc('compras_forma_facturar', { p_proveedor: proveedor, p_modo: modo, p_por_local: porLocal, p_frecuencia: frecuencia })
}

/**
 * Sus últimos papeles leídos (N20): de qué tipo eran y si traían IVA, de lo
 * leído en cada uno (`ivaDelPapel`). La misma selección que
 * compras_ultimos_papeles (0170): sus recepciones no anuladas con papel leído
 * y tipo, de la más reciente hacia atrás. Se lee aquí, y no por esa función,
 * para sacar tipo e IVA del mismo documento.
 */
export async function ultimosPapeles(proveedor: string, cuantos = 5): Promise<PapelLeido[]> {
  const { data, error } = await tabla('goods_receipt').select('ai_session_id, receipt_date, created_at')
    .eq('supplier_id', proveedor).neq('status', 'anulado').not('ai_session_id', 'is', null)
    .order('receipt_date', { ascending: false }).order('created_at', { ascending: false }).limit(cuantos * 3)
  if (error) throw new Error(`No se pudieron leer sus últimos albaranes y facturas: ${error.message}`)
  const ids = ((data ?? []) as { ai_session_id: string }[]).map((r) => r.ai_session_id)
  if (!ids.length) return []
  const { data: ses, error: e2 } = await tabla('goods_receipt_ai_session').select('id, parsed_result').in('id', ids)
  if (e2) throw new Error(`No se pudieron leer sus últimos albaranes y facturas: ${e2.message}`)
  const porId = new Map(((ses ?? []) as { id: string; parsed_result: { document?: Record<string, unknown> } | null }[])
    .map((x) => [x.id, x.parsed_result?.document ?? null]))
  return ids.map((id) => porId.get(id) ?? null)
    .filter((d): d is Record<string, unknown> => !!d && typeof d.doc_type === 'string')
    .slice(0, cuantos)
    .map((d) => ({ tipo: d.doc_type as string, iva: ivaDelPapel(d) }))
}

export interface ResultadoFactura { factura: string | null; creada: boolean; repetida?: boolean; sin_importes?: boolean; motivo: string }

export function facturaDesdePapel(sesion: string, proveedor: string, local: string | null, empresa: string | null): Promise<ResultadoFactura> {
  return rpc('compras_factura_desde_papel', { p_sesion: sesion, p_proveedor: proveedor, p_local: local, p_empresa: empresa })
}

export interface Candidata { goods_receipt_id: string; code: string | null; receipt_date: string; location_id: string | null; base: number | null; proposed: boolean }

export async function candidatasDeFactura(factura: string): Promise<Candidata[]> {
  const f = await rpc<Candidata[] | null>('compras_casar_candidatos', { p_factura: factura })
  return (f ?? []).map((c) => ({ ...c, base: c.base == null ? null : Number(c.base) }))
}

export function casarFactura(factura: string, recepciones: string[]): Promise<{ casadas: number; diferencia: number; frase: string }> {
  return rpc('compras_casar', { p_factura: factura, p_recepciones: recepciones })
}

/** Unir dos fichas de proveedor: queda la primera (0100). */
export function unirFichas(queda: string, seVa: string): Promise<{ fusion: string; resumen: string }> {
  return rpc('supplier_merge_do', { p_queda: queda, p_se_va: seVa })
}

/** Deshacer una unión de fichas (0100): todo vuelve a la ficha de antes. */
export function deshacerUnion(fusion: string): Promise<{ fusion: string; deshecha: boolean }> {
  return rpc('supplier_merge_undo', { p_merge: fusion })
}

/** «Apuntarla sin descontar el IVA» (0190): registra la factura de su papel con el IVA como más gasto. */
export function sinIva(recepcion: string, empresa: string): Promise<{ factura: string; repetida: boolean; frase: string }> {
  return rpc('compras_sin_iva', { p_recepcion: recepcion, p_empresa: empresa })
}

export interface AlbaranLiquidacion { recepcion: string; codigo: string | null; fecha: string; base: number | null }

/** Los albaranes que cuenta el contraste de compras de una liquidación (0190). */
export async function albaranesDeLiquidacion(liq: string): Promise<AlbaranLiquidacion[]> {
  const v = await rpc<AlbaranLiquidacion[] | null>('compras_liquidacion_recepciones', { p_liq: liq })
  return (v ?? []).map((x) => ({ ...x, base: x.base == null ? null : Number(x.base) }))
}

// ── S01c · Las facturas entran solas ────────────────────────────────────────

/** Cuándo llegan las facturas de un proveedor (null = al momento). */
export type LlegadaFacturas = 'al_momento' | 'inicio_mes_siguiente'

/** S01c · Guarda «cuándo llegan sus facturas» y devuelve la frase de lo guardado. */
export async function cambiarCuandoLlegan(proveedor: string, valor: LlegadaFacturas | null): Promise<string> {
  const r = await rpc<{ mensaje: string }>('compras_cuando_llegan_poner', { p_proveedor: proveedor, p_valor: valor })
  return r.mensaje
}

/** S01c · Un albarán esperando su factura (o su liquidación), con los días que lleva. */
export interface AlbaranEsperando {
  goods_receipt_id: string; code: string | null; doc_number: string | null; receipt_date: string
  supplier_id: string; supplier_name: string; location_name: string | null
  camino: 'pendiente_factura' | 'liquidacion'; forma: string | null; llegada: LlegadaFacturas | null
  base: number | null; total_papel: number | null; lineas_sin_leer: number | null; motivo_hueco: string | null
  espera_hasta: string; dias: number; retrasado: boolean
  /** S01p·20·2 · El nombre del que lo factura, si a su proveedor se lo factura otro. */
  lo_factura?: string | null
}

export async function cargarEsperandoDetalle(accountId: string): Promise<AlbaranEsperando[]> {
  const f = await rpc<AlbaranEsperando[] | null>('compras_esperando_detalle', { p_cuenta: accountId })
  const filas = (f ?? []).map((x) => ({ ...x, base: x.base == null ? null : Number(x.base), total_papel: x.total_papel == null ? null : Number(x.total_papel),
    lineas_sin_leer: x.lineas_sin_leer == null ? null : Number(x.lineas_sin_leer) }))
  const otros = await quienLesFactura(accountId, [...new Set(filas.map((x) => x.supplier_id))])
  return filas.map((x) => ({ ...x, lo_factura: otros.get(x.supplier_id) ?? null }))
}

/**
 * S01p·20·2 · De estos proveedores, a cuáles se lo factura otro y cómo se llama ese otro
 * (supplier.invoiced_by_supplier_id, de la 1910). Filtra por la cuenta (regla 9).
 */
export async function quienLesFactura(accountId: string, proveedores: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>()
  if (proveedores.length === 0) return m
  const { data, error } = await tabla('supplier').select('id, invoiced_by_supplier_id')
    .eq('account_id', accountId).in('id', proveedores).not('invoiced_by_supplier_id', 'is', null)
  if (error) throw new Error(`No se pudo leer quién les factura: ${error.message}`)
  const pares = (data ?? []) as { id: string; invoiced_by_supplier_id: string }[]
  if (pares.length === 0) return m
  const { data: ns, error: e2 } = await tabla('supplier').select('id, name')
    .eq('account_id', accountId).in('id', [...new Set(pares.map((p) => p.invoiced_by_supplier_id))])
  if (e2) throw new Error(`No se pudo leer quién les factura: ${e2.message}`)
  const nombre = new Map(((ns ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]))
  for (const p of pares) { const n = nombre.get(p.invoiced_by_supplier_id); if (n) m.set(p.id, n) }
  return m
}

/** S01p·20·2 · Los contactos de Compras que pueden facturar lo de otro: vivos, de la cuenta, y que no tengan a su vez quien les facture. */
export async function contactosQueFacturan(accountId: string, salvo: string, companyId?: string | null): Promise<{ id: string; nombre: string; deOtra: boolean }[]> {
  const suyas = companyId ? await fichasDeEmpresa(companyId) : null
  // Por páginas: QBO tiene 5.185 proveedores y la base corta en 1.000 sin avisar.
  const filas = await leerTodas<{ id: string; name: string; party_role?: unknown }>((a, z) => tabla('supplier').select(suyas ? `id, name, ${CON_SU_FICHA}` : 'id, name')
    .eq('account_id', accountId).is('archived_at', null).is('invoiced_by_supplier_id', null).neq('id', salvo).order('name').order('id').range(a, z), 'los contactos')
  return filas.map((x) => ({ id: x.id, nombre: x.name, deOtra: esDeOtra(x, suyas) }))
}

/** S01p·20·2 · «Me lo factura otro»: guarda quién lo factura y vuelve a mirar sus recepciones; devuelve lo que dice (regla 8). */
export function loFacturaOtro(proveedor: string, otro: string):
  Promise<{ proveedor: string; otro: string; otro_nombre: string; recepciones: number; mensaje: string }> {
  return rpc('compras_lo_factura_otro', { p_proveedor: proveedor, p_otro: otro })
}

/** S01c · Apunta por qué faltan líneas en un albarán que no cuadra; devuelve la frase de lo apuntado. */
export async function apuntarHueco(recepcion: string, motivo: string): Promise<string> {
  const r = await rpc<{ mensaje: string }>('compras_hueco_recepcion', { p_recepcion: recepcion, p_motivo: motivo })
  return r.mensaje
}

/** S01c · Un correo que llegó a la dirección de facturas y lo que se hizo con él. */
export interface LlegadaCorreo {
  fecha: string; de: string | null; asunto: string | null; resultado: string; llegada: string | null; motivo: string | null
  factura: { id: string; codigo: string | null; numero: string | null; total: number | null; proveedor: string | null; casada: boolean; espera_albaran?: boolean } | null
  dicho: string | null
  /** S01j·2 · Para «Volver a leer» y lo que salió del correo. */
  email_id?: string | null
  plataforma?: 'glovo' | 'justeat' | null
  excel?: 'leido' | 'sin_leer' | 'no_traia' | null
  liquidaciones?: LiquidacionDelCorreo[]
  factura_comision?: { id: string; codigo: string | null; numero: string | null; total: number | null; en_revision: boolean | null; nota: string | null } | null
}
/** S01j·2 · Una liquidación que salió de un correo (o que ya había entrado con otro). */
export interface LiquidacionDelCorreo {
  id: string; plataforma: string | null; tienda: string | null; local: string | null
  desde: string | null; hasta: string | null; neto: number | null; pago_el: string | null; otro_correo?: boolean
}
export interface CorreoFacturas {
  direccion: string | null; activa?: boolean; ultimo?: string | null
  confirmacion?: { fecha: string; codigo: string | null; enlace: string | null } | null
  llegadas?: LlegadaCorreo[]
}

export const leerCorreoFacturas = (companyId: string) => rpc<CorreoFacturas>('conta_correo_facturas', { p_company: companyId })

/** S01j·2 · Lo que dice el servidor al volver a leer: la frase y cada correo («leido», «ya_no_esta» o «error»). */
export interface Releidos { texto: string; correos: { emailId: string; estado: 'leido' | 'ya_no_esta' | 'error'; texto: string | null }[] }
/** S01j·2 · Vuelve a leer unos correos (o todo lo de Glovo o Just Eat): los pide otra vez a la entrada y no duplica nada. */
export async function releerCorreos(companyId: string, que: { emailIds: string[] } | { remitente: 'glovo' | 'justeat' }): Promise<Releidos> {
  const body = 'emailIds' in que ? { company_id: companyId, email_ids: que.emailIds } : { company_id: companyId, remitente: que.remitente }
  const { data, error } = await supabase!.functions.invoke('conta-facturas-entrada?releer=1', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    let texto = error.message
    try { const j = ctx ? await ctx.json() as { error?: string } : null; if (j?.error) texto = j.error } catch { /* el mensaje de antes */ }
    throw new Error(texto)
  }
  return data as Releidos
}

/** S01p·20 · 1b · Lo que dice el servidor al poner el PDF a las facturas de Just Eat: la frase y cada factura. */
export interface PdfsPuestos { texto: string; facturas: { emailId: string; facturaId: string; estado: 'puesto' | 'ya_tenia' | 'no_cuadra' | 'ya_no_esta' | 'error'; texto: string }[] }
/**
 * S01p·20 · 1b · «Poner el PDF a las facturas de Just Eat que no lo tienen»: el servidor pide cada correo
 * otra vez, hace su PDF tal como llega y lo deja como el papel de su factura. Solo las que entraron por
 * correo como liquidación y siguen sin papel (lo dice la base); nada más cambia.
 */
export async function ponerPdfsJustEat(companyId: string): Promise<PdfsPuestos> {
  const { data, error } = await supabase!.functions.invoke('conta-facturas-entrada?pdfs=1', { body: { company_id: companyId } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    let texto = error.message
    try { const j = ctx ? await ctx.json() as { error?: string } : null; if (j?.error) texto = j.error } catch { /* el mensaje de antes */ }
    throw new Error(texto)
  }
  return data as PdfsPuestos
}

/** S01c · Una línea de la factura contra la de su albarán (o lo que está en un solo lado). */
export interface LineaComparada {
  resultado: 'cuadra' | 'cantidad' | 'importe' | 'solo_factura' | 'solo_albaran'
  texto_factura?: string | null; texto_albaran?: string | null; albaran?: string | null
  cant_factura?: number | null; cant_albaran?: number | null; importe_factura?: number | null; importe_albaran?: number | null
}
export interface ComparacionLineas {
  lineas_factura: number; cuadran: number; difieren: number; solo_factura: number; solo_albaran: number; lineas: LineaComparada[]
}
const num = (x: unknown) => (x == null ? null : Number(x))
/** S01c · La factura contra sus albaranes, línea a línea (solo lee). */
export async function leerLineasFactura(facturaId: string): Promise<ComparacionLineas> {
  const r = await rpc<ComparacionLineas>('compras_factura_lineas', { p_factura: facturaId })
  return { ...r, lineas: (r.lineas ?? []).map((l) => ({ ...l, cant_factura: num(l.cant_factura), cant_albaran: num(l.cant_albaran),
    importe_factura: num(l.importe_factura), importe_albaran: num(l.importe_albaran) })) }
}

/** S01c · Crea la dirección de facturas de la empresa si aún no la tiene. */
export async function crearCorreoFacturas(companyId: string, quien: string | null): Promise<string> {
  const r = await rpc<{ direccion: string }>('conta_direccion_entrada', { p_company: companyId, p_tipo: 'facturas', p_quien_nombre: quien })
  return r.direccion
}

/** S01c · Añade en oficina la línea que no se leyó (entra al almacén como al recibir); devuelve la frase y lo que falta todavía. */
export async function anadirLineaRecepcion(recepcion: string, articulo: string, cantidad: number, importe: number, texto: string | null): Promise<{ mensaje: string; queda: number }> {
  const r = await rpc<{ mensaje: string; queda: number }>('compras_recepcion_linea_anadir', { p_recepcion: recepcion, p_articulo: articulo, p_cantidad: cantidad, p_importe: importe, p_texto: texto })
  return { mensaje: r.mensaje, queda: Number(r.queda) }
}

/** S01c · Los artículos de la cuenta cuyo nombre lleva lo escrito (para elegir el de la línea que falta). */
export async function buscarArticulos(accountId: string, q: string): Promise<{ id: string; nombre: string }[]> {
  const limpio = q.trim().replace(/[%_,()]/g, ' ')
  if (limpio.length < 2) return []
  const { data, error } = await tabla('recipe_item').select('id, name').eq('account_id', accountId).ilike('name', `%${limpio}%`).order('name').limit(12)
  if (error) throw new Error(`No se han podido buscar los artículos: ${error.message}`)
  return ((data ?? []) as { id: string; name: string }[]).map((x) => ({ id: x.id, nombre: x.name }))
}

/**
 * S01c · Lo que le falta a una recepción por leer: la base del albarán contra
 * lo que suman sus líneas leídas, menos lo añadido en oficina. null si cuadra
 * o si alguien ya dijo por qué.
 */
export async function huecoDeRecepcion(recepcion: string): Promise<{ falta: number | null; motivo: string | null }> {
  const { data: g, error } = await tabla('goods_receipt').select('ai_session_id, unread_gap_amount, unread_gap_reason').eq('id', recepcion).maybeSingle()
  if (error) throw new Error(`No se ha podido leer el albarán: ${error.message}`)
  const r = g as { ai_session_id: string | null; unread_gap_amount: number | null; unread_gap_reason: string | null } | null
  if (!r) return { falta: null, motivo: null }
  if (r.unread_gap_reason) return { falta: null, motivo: r.unread_gap_reason }
  if (r.unread_gap_amount != null) return { falta: Number(r.unread_gap_amount) >= 0.01 ? Number(r.unread_gap_amount) : null, motivo: null }
  if (!r.ai_session_id) return { falta: null, motivo: null }
  const { data: s, error: e2 } = await tabla('goods_receipt_ai_session').select('validation').eq('id', r.ai_session_id).maybeSingle()
  if (e2) throw new Error(`No se ha podido leer lo que se leyó del albarán: ${e2.message}`)
  const v = (s as { validation: { cuadra?: boolean; base_declared?: number; lines_sum?: number } | null } | null)?.validation
  if (!v || v.cuadra !== false) return { falta: null, motivo: null }
  const falta = Math.round(((Number(v.base_declared ?? 0)) - Number(v.lines_sum ?? 0)) * 100) / 100
  return { falta: falta >= 0.01 ? falta : null, motivo: null }
}
