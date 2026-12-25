// src/modules/conta/gestoria/g05/datos.ts
//
// G05 · Tarea 4 · Lo que lee y hace «Revisar el cobro».
//   · Leer: UNA llamada, ya agregada en la base (conta_pantalla_cobro, 1006):
//     el mes, los ajustes, la conexión y los recibos (regla de Julio: toda
//     pantalla abre en menos de 1 s, con una sola lectura).
//   · Preparar y enviar: la función conta-cobro (el servidor calcula los
//     recibos con los núcleos y manda a GoCardless, solo con una conexión de
//     pruebas). Lo que se cobra nunca sale del navegador.
//   · Decidir: «Aprobar» / «Este mes no» (conta_cobro_decidir) y «Aprobar los
//     N» iguales (conta_cobro_aprobar_iguales). Cada una devuelve su frase.

import { rpc, tabla } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import type { DatosCobro } from './modeloCobro'
import type { DatosFichaRecibo } from './modeloFicha'
import { extrasDeLasLineas, pausadasPorSumied, type ClienteGc, type EnlaceGc, type ReciboSumied, type SuscripcionGc } from './frenteAGocardless'
import type { DatosCuadre, MovC } from './cuadreCobro'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

type Fila = Record<string, unknown>

export async function leerCobro(cuenta: string, empresa: string, mes: string): Promise<DatosCobro> {
  const d = (await rpc<Fila | null>('conta_pantalla_cobro', { p_cuenta: cuenta, p_company: empresa, p_mes: mes })) ?? {}
  return {
    mes: (d.mes as DatosCobro['mes']) ?? null,
    ajustes: (d.ajustes as DatosCobro['ajustes']) ?? null,
    conexion: (d.conexion as DatosCobro['conexion']) ?? null,
    recibos: Array.isArray(d.recibos) ? (d.recibos as DatosCobro['recibos']) : [],
  }
}

/** Llama a conta-cobro y devuelve su frase; si falla, el porqué que da (regla 8). */
async function cobro(body: Record<string, unknown>, que: string): Promise<string> {
  if (!supabase) throw new Error(`${que}: no hay conexión con la base.`)
  const { data, error } = await supabase.functions.invoke('conta-cobro', { body })
  if (!error) return String((data as Fila | null)?.frase ?? `${que}: hecho.`)
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? ((await ctx.clone().json().catch(() => null)) as Fila | null) : null
  const porque = typeof cuerpo?.error === 'string' ? cuerpo.error : null
  throw new Error(porque ?? `${que}: ${ctx?.status === 404 ? 'el cobro aún no está publicado en este entorno' : error.message}`)
}

export const prepararCobro = (empresa: string, mes: string) => cobro({ accion: 'preparar', empresa, mes }, 'No se ha preparado el cobro')
/**
 * C2 · El aviso de cargo por correo (conta-cobro-aviso): «prueba» manda UN correo a quien pulsa; «enviar» (con su confirmación en
 * pantalla) lo manda a cada cliente con nota numerada, y solo si Julio ha abierto la empresa. Devuelve la frase del servidor.
 */
export async function avisarDelCargo(empresa: string, mes: string, prueba: boolean, ids?: string[]): Promise<string> {
  if (!supabase) throw new Error('No se han mandado los avisos de cargo: no hay conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-cobro-aviso', { body: prueba ? { accion: 'prueba', empresa, mes } : { accion: 'enviar', empresa, mes, confirmar: true, ...(ids ? { ids } : {}) } })
  if (error) throw new Error(`No se han mandado los avisos de cargo: ${error.message}`)
  const r = (data ?? {}) as { ok?: boolean; texto?: string; error?: string }
  if (r.error) throw new Error(r.error)
  if (!r.ok) throw new Error(r.texto ?? 'No se han mandado los avisos de cargo.')
  return r.texto ?? 'Hecho.'
}

/** C3 · Lo que la persona confirma antes de crear los cargos: cuántos y por cuánto (el servidor lo vuelve a comprobar). */
export interface Confirmacion { salen: number; cargos_cent: number }
/** CAN1 · Dejar por enviar una nota cuyo cargo se canceló en GoCardless (el servidor lo mira allí; no crea ningún cargo). */
export const volverACobrar = (empresa: string, recibo: string) => cobro({ accion: 'volver_a_cobrar', empresa, recibo }, 'No se ha podido volver a cobrar')
export const enviarCobro = (empresa: string, mes: string, confirmar?: Confirmacion, ids?: string[]) =>
  cobro({ accion: 'enviar', empresa, mes, ...(confirmar ? { confirmar } : {}), ...(ids ? { ids } : {}) }, 'No se ha enviado el cobro')

/** C3 · Cada nota frente a lo que GoCardless tiene de su cliente en el mes, leído en vivo (no crea nada). */
export interface NotaComprobada { id: string; numero: string; cliente: string; importeCent: number; cargoEl: string | null; veredicto: 'sale' | 'ya_esta' | 'se_une' | 'parado'; porque: string | null
  /** GC1 · Los cargos sueltos ya creados en GoCardless que se cobran aparte, en una frase; null si no hay. */
  aparte: string | null }
export interface Comprobacion { frase: string; entorno: 'real' | 'pruebas'; cobroReal: boolean; falta: string | null; salen: number; seUnen: number; parados: number; cargosCent: number; notas: NotaComprobada[] }

export async function comprobarCobro(empresa: string, mes: string, ids?: string[]): Promise<Comprobacion> {
  if (!supabase) throw new Error('No se ha comprobado: no hay conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-cobro', { body: { accion: 'comprobar', empresa, mes, ...(ids ? { ids } : {}) } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const cuerpo = ctx && typeof ctx.json === 'function' ? ((await ctx.clone().json().catch(() => null)) as Fila | null) : null
    throw new Error(typeof cuerpo?.error === 'string' ? cuerpo.error : `No se ha comprobado: ${error.message}`)
  }
  const d = (data ?? {}) as Fila
  const r = (d.resumen ?? {}) as Fila
  return {
    frase: String(d.frase ?? ''), entorno: d.entorno === 'pruebas' ? 'pruebas' : 'real', cobroReal: d.cobro_real === true, falta: typeof d.falta === 'string' ? d.falta : null,
    salen: Number(r.salen ?? 0), seUnen: Number(r.seUnen ?? 0), parados: Number(r.parados ?? 0), cargosCent: Number(r.cargosCent ?? 0),
    notas: (Array.isArray(d.notas) ? (d.notas as Fila[]) : []).map((n) => ({ id: String(n.id), numero: String(n.numero ?? ''), cliente: String(n.cliente ?? ''),
      importeCent: Number(n.importe_cent ?? 0), cargoEl: typeof n.cargo_el === 'string' ? n.cargo_el : null,
      veredicto: (['sale', 'ya_esta', 'se_une', 'parado'].includes(String(n.veredicto)) ? n.veredicto : 'parado') as NotaComprobada['veredicto'],
      porque: typeof n.porque === 'string' ? n.porque : null, aparte: typeof n.aparte === 'string' ? n.aparte : null })),
  }
}

export async function decidir(recibo: string, decision: 'pendiente' | 'aprobado' | 'este_mes_no'): Promise<string> {
  const r = await rpc<Fila>('conta_cobro_decidir', { p_recibo: recibo, p_decision: decision })
  return String(r?.frase ?? 'Hecho.')
}

/** nº 46 · «Volver a cobrar»: la gestoría deshace lo que paró el cliente desde el portal (conta_recibo_reanudar). */
export async function reanudar(recibo: string): Promise<string> {
  const r = await rpc<Fila>('conta_recibo_reanudar', { p_recibo: recibo })
  return String(r?.frase ?? 'Hecho.')
}

/** C1 · «Emitir las notas»: número fijo NC-AAAA-nnnnn a las aprobadas y sin parar (conta_notas_emitir). */
export async function emitirNotas(empresa: string, mes: string, seleccion?: { ids: string[]; totalCent: number }): Promise<string> {
  // SEL2 · Con la lista y el total confirmados: si el servidor recuenta y no cuadra, no numera nada y lo dice (aquí falla en pantalla).
  const r = await rpc<Fila>('conta_notas_emitir', { p_company: empresa, p_mes: mes, ...(seleccion ? { p_ids: seleccion.ids, p_total_cent: seleccion.totalCent } : {}) })
  if (seleccion && r?.ok === false) throw new Error(String(r.frase ?? 'No se ha emitido ninguna nota.'))
  return String(r?.frase ?? 'Hecho.')
}

/** C1 · Anular una nota emitida que aún no se ha cargado; se queda con su número (conta_nota_anular). */
export async function anularNota(nota: string, motivo: string): Promise<string> {
  const r = await rpc<Fila>('conta_nota_anular', { p_nota: nota, p_motivo: motivo })
  return String(r?.frase ?? 'Hecho.')
}

/** CB2 · «Dejar fuera este mes» con su motivo (conta_cobro_dejar_fuera): la decisión de siempre, con el porqué en lo que le ha pasado al recibo. */
export async function dejarFuera(recibo: string, motivo: string): Promise<string> {
  const r = await rpc<Fila>('conta_cobro_dejar_fuera', { p_recibo: recibo, p_motivo: motivo })
  return String(r?.frase ?? 'Hecho.')
}

/** CB2 · La comprobación del cobro de todas las fichas del mes (conta_cobro_comprobar, solo lectura): la misma vara que la ficha. */
export async function leerComprobacion(empresa: string, mes: string): Promise<FichaCobro[]> {
  const d = await rpc<Fila | null>('conta_cobro_comprobar', { p_company: empresa, p_mes: mes })
  return Array.isArray(d?.filas) ? (d.filas as FichaCobro[]) : []
}

export async function aprobarIguales(empresa: string, mes: string): Promise<string> {
  const r = await rpc<Fila>('conta_cobro_aprobar_iguales', { p_company: empresa, p_mes: mes })
  return String(r?.frase ?? 'Hecho.')
}

/**
 * La ficha de una factura que sale de un recibo, en UNA lectura
 * (conta_pantalla_factura_recibo, 1403): su recibo, lo que le ha pasado, su
 * Verifactu y sus asientos con los apuntes. Null si no sale de un recibo.
 */
export async function leerFichaRecibo(cuenta: string, factura: string): Promise<DatosFichaRecibo | null> {
  const d = await rpc<DatosFichaRecibo | null>('conta_pantalla_factura_recibo', { p_cuenta: cuenta, p_factura: factura })
  return d && d.recibo ? { ...d, eventos: d.eventos ?? [], asientos: d.asientos ?? [] } : null
}

// ── Q08 · Paso 3 · Frente a GoCardless ──────────────────────────────────────
//
// Lo que cobraría Sumied (conta_recibo del mes) al lado de lo que va a cobrar
// GoCardless (conta_gc_suscripcion activas con su próximo cobro en el mes), con
// la ficha de cada cliente de GoCardless (conta_gc_cliente y conta_gc_enlace).
// Cuatro lecturas en paralelo, todas de la empresa y por su cuenta (regla 9);
// la comparación, en frenteAGocardless.ts. Solo lee.
// Nombres de la base entre comillas (regla 40), comprobados el 24/11.

const finDeMes = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`

async function todasLasFilas(consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const fuera: Fila[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await consulta(a, a + 999)
    if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
    const filas = (data ?? []) as Fila[]
    fuera.push(...filas)
    if (filas.length < 1000) return fuera
  }
}

export async function leerFrente(cuenta: string, empresa: string, mes: string): Promise<DatosFrente> {
  const [recibos, susc, clientes, enlaces, enPausa, pasos] = await Promise.all([
    todasLasFilas((a, b) => tabla('conta_recibo').select('id, party_id, total_cent, lineas, decision, party(name)').eq('account_id', cuenta).eq('company_id', empresa).eq('mes', mes).order('id').range(a, b), 'los recibos de Sumied'),
    todasLasFilas((a, b) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id, nombre, importe, proximo_cobro_importe, proximo_cobro_fecha, estado').eq('account_id', cuenta).eq('company_id', empresa)
      .gte('proximo_cobro_fecha', `${mes}-01`).lte('proximo_cobro_fecha', finDeMes(mes)).order('gc_id').range(a, b), 'los cobros de GoCardless'),
    todasLasFilas((a, b) => tabla('conta_gc_cliente').select('gc_id, nombre, party_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'los clientes de GoCardless'),
    todasLasFilas((a, b) => tabla('conta_gc_enlace').select('gc_cliente_id, party_id, estado').eq('account_id', cuenta).eq('company_id', empresa).order('gc_cliente_id').range(a, b), 'los enlaces con las fichas'),
    // CAN1 · Lo pausado por Sumied: en pausa no hay próximo cobro, así que va sin el mes, y con su registro.
    todasLasFilas((a, b) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id').eq('account_id', cuenta).eq('company_id', empresa).eq('estado', 'paused').order('gc_id').range(a, b), 'las suscripciones en pausa'),
    todasLasFilas((a, b) => tabla('conta_cobro_pausa').select('id, gc_suscripcion_id, accion, estado, creado_at').eq('account_id', cuenta).eq('company_id', empresa).order('id').range(a, b), 'el registro de pausas'),
  ])
  const deSumied = new Set(pausadasPorSumied(enPausa.map((s) => String(s.gc_id)), pasos.map((p) => ({ suscripcion: String(p.gc_suscripcion_id), accion: String(p.accion), estado: String(p.estado), cuando: String(p.creado_at) }))))
  return {
    pausados: enPausa.filter((s) => deSumied.has(String(s.gc_id))).map((s) => String(s.gc_cliente_id)),
    recibos: recibos.map((r) => ({ partyId: String(r.party_id), cliente: String((r.party as { name?: string } | null)?.name ?? ''), totalCent: Number(r.total_cent ?? 0), extrasCent: extrasDeLasLineas(r.lineas as unknown[] | null), decision: String(r.decision ?? '') })),
    // Al reanudar vuelve la fecha, pero no el importe del próximo cobro hasta la lectura siguiente: vale el de la suscripción.
    suscripciones: susc.map((s) => ({ gcClienteId: String(s.gc_cliente_id), nombre: String(s.nombre ?? ''),
      importe: Number(s.proximo_cobro_importe ?? s.importe ?? 0), fecha: (s.proximo_cobro_fecha as string | null) ?? null, estado: String(s.estado) })),
    clientes: clientes.map((c) => ({ gcId: String(c.gc_id), nombre: (c.nombre as string | null) ?? null, partyId: (c.party_id as string | null) ?? null })),
    enlaces: enlaces.map((e) => ({ gcClienteId: String(e.gc_cliente_id), partyId: (e.party_id as string | null) ?? null, estado: String(e.estado) })),
  }
}

export interface DatosFrente { recibos: ReciboSumied[]; suscripciones: SuscripcionGc[]; clientes: ClienteGc[]; enlaces: EnlaceGc[]; /** CAN1 · Los clientes de GoCardless con alguna suscripción pausada por Sumied. */ pausados: string[] }

// ── C5b · El cuadre del cobro ───────────────────────────────────────────────
//
// Todo en UNA lectura (conta_pantalla_cuadre_cobro, 0030): las notas del mes, sus cargos de GoCardless, los abonos con sus
// partidas y los movimientos del banco que pueden ser cada abono. Qué cuadra lo decide cuadreCobro.ts. Solo lee.

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
const textoONulo = (v: unknown) => (typeof v === 'string' && v ? v : null)
const movs = (xs: unknown): MovC[] => (Array.isArray(xs) ? (xs as Fila[]) : []).map((m) => ({ id: String(m.id), fecha: String(m.fecha), importeCent: cent(m.importe), concepto: String(m.concepto ?? '') }))

export async function leerCuadre(cuenta: string, empresa: string, mes: string): Promise<DatosCuadre> {
  const d = (await rpc<Fila | null>('conta_pantalla_cuadre_cobro', { p_cuenta: cuenta, p_company: empresa, p_mes: mes })) ?? {}
  const lista = (x: unknown) => (Array.isArray(x) ? (x as Fila[]) : [])
  return {
    mes, hoy: String(d.hoy ?? hoyEnMadrid()), banco: textoONulo(d.banco), bancoHasta: textoONulo(d.banco_hasta), cobroReal: d.cobro_real === true,
    notas: lista(d.notas).map((n) => ({ id: String(n.id), numero: textoONulo(n.numero), cliente: String(n.cliente ?? ''), clienteId: textoONulo(n.cliente_id),
      cobrarCent: Number(n.cobrar_cent ?? 0), estado: String(n.estado ?? ''), gcCobroId: textoONulo(n.gc_cobro_id), cargoEl: textoONulo(n.cargo_el),
      enviadoAt: textoONulo(n.enviado_at), anuladaMotivo: textoONulo(n.anulada_motivo), factura: textoONulo(n.factura) })),
    cargos: lista(d.cargos).map((c) => ({ id: String(c.id), fecha: String(c.fecha), importeCent: cent(c.importe), estado: String(c.estado ?? ''),
      suscripcion: textoONulo(c.suscripcion), payout: textoONulo(c.payout), devueltoEl: textoONulo(c.devuelto_el), motivo: textoONulo(c.motivo),
      cliente: textoONulo(c.cliente), clienteId: textoONulo(c.cliente_id), concepto: textoONulo(c.descripcion) })),
    payouts: lista(d.payouts).map((p) => ({ id: String(p.id), llegada: textoONulo(p.llegada), netoCent: cent(p.importe), comisionCent: p.comision == null ? null : cent(p.comision),
      estado: String(p.estado ?? ''), referencia: textoONulo(p.referencia),
      cobros: lista(p.cobros).map((c) => ({ id: String(c.id), fecha: String(c.fecha), importeCent: cent(c.importe), estado: String(c.estado ?? '') })),
      partidas: Array.isArray(p.partidas) ? (p.partidas as Fila[]).map((x) => ({ tipo: String(x.tipo), pago: textoONulo(x.pago), cent: Number(x.cent ?? 0) })) : null,
      casado: textoONulo(p.casado), revisado: textoONulo(p.revisado), movimientos: movs(p.movimientos) })),
    ingresosGc: movs(d.ingresos_gc),
  }
}

/** C6 · Lo que se puede hacer con el cargo devuelto de una nota (conta_recibo_devuelto_opciones) y, si no, por qué. */
export interface OpcionesDevuelto {
  nota: string | null; cliente: string; importeCent: number; motivo: string | null; cargadoEl: string | null; ocupados: string[]
  entorno: string; vecesPasado: number; puede: boolean; porque: string | null
}
export async function opcionesDevuelto(recibo: string): Promise<OpcionesDevuelto> {
  const o = await rpc<Fila>('conta_recibo_devuelto_opciones', { p_recibo: recibo })
  const pasar = (o?.pasar ?? {}) as Fila
  return {
    nota: typeof o?.nota === 'string' ? o.nota : null, cliente: String(o?.cliente ?? ''), importeCent: Number(o?.importe_cent ?? 0),
    motivo: typeof o?.motivo === 'string' ? o.motivo : null, cargadoEl: typeof o?.cargado_el === 'string' ? o.cargado_el : null,
    ocupados: Array.isArray(o?.ocupados) ? (o.ocupados as unknown[]).map(String) : [], entorno: String(o?.entorno ?? ''),
    vecesPasado: Number(o?.veces_pasado ?? 0), puede: pasar.puede === true, porque: typeof pasar.porque === 'string' ? pasar.porque : null,
  }
}

/** C6 · Volver a pasar el cargo devuelto de una nota, otro día; con la cuenta real, con lo que confirmó la persona. */
export const volverAPasar = (empresa: string, recibo: string, dia: string, confirmar: { nota: string; dia: string; cent: number }) =>
  cobro({ accion: 'pasar_de_nuevo', empresa, recibo, dia, confirmar }, 'No se ha vuelto a pasar')
