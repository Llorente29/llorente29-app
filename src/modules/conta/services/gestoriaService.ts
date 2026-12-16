// src/modules/conta/services/gestoriaService.ts
//
// G01 · Tarea 4 · Lo que leen y hacen las pantallas de Clientes y cuotas, las
// Tarifas y Ajustes › Cobros (GoCardless y Bitrix24). Lee las tablas de la
// 1530 (con su RLS: solo lo de la cuenta) y la vista conta_consulta_clientes;
// guarda por las funciones de la base (conta_gestoria_tarifa_guardar y
// conta_gocardless_reintentos, de la 1932) y conecta o lee por las funciones
// conta-gocardless-leer y conta-bitrix-leer. Cada cosa vuelve con su frase.

import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { Linea, SuscripcionActiva, Tarifa } from '../../../../supabase/functions/conta-gocardless-leer/comparacion'
import type { ClienteGestoria, Cobro, Diferencia, TipoDiferencia } from '@/modules/conta/gestoria/vista'
import type { CampoMedido, MapaBitrix } from '../../../../supabase/functions/conta-bitrix-leer/mapa'
import type { DatosEnsayo } from '@/modules/conta/gestoria/pdfUnion'
import type { MapaContactos } from '../../../../supabase/functions/conta-bitrix-leer/contactosClientes'
import type { ContactosLeidos, ResumenContactos } from '@/modules/conta/gestoria/queEsCadaCampo'
import { nombreDelCrm } from '../../../../supabase/functions/_shared/crm/ficha'

type Fila = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const cent = (v: unknown): number => Math.round(Number(v ?? 0) * 100)
const mes = (d: unknown): string => String(d ?? '').slice(0, 7)

export interface Servicio { id: string; emisorId: string; clave: string; nombre: string; forma: string }

export interface DatosGestoria {
  filas: ClienteGestoria[]
  lineas: Linea[]
  tarifas: Tarifa[]
  suscripciones: (SuscripcionActiva & { clienteId: string | null; gcClienteId: string | null })[]
  servicios: Servicio[]
}

async function leer(nombre: string, select: string, filtro: (q: ReturnType<typeof tabla>) => unknown): Promise<Fila[]> {
  const q = filtro(tabla(nombre).select(select)) as PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>
  const { data, error } = await q
  if (error) throw new Error(mensaje(`No se ha podido leer ${nombre.replace(/^conta_/, '').replace(/_/g, ' ')}`, error))
  return (data ?? []) as Fila[]
}

/** G01b · La situación en el CRM, la dirección (y de qué campo sale) y las otras, de la ficha guardada. G01c · Y si es una empresa o un contacto. */
type ExtraDeFicha = Pick<NonNullable<ClienteGestoria['bitrix']>, 'situacionTexto' | 'direccion' | 'direccionDe' | 'otrasDirecciones' | 'otrasFichas' | 'tipoFicha' | 'tipoCliente'>
function extraDeFicha(f: Fila | undefined): ExtraDeFicha {
  if (!f) return {}
  const otras = Array.isArray(f.otras) ? (f.otras as Fila[]).filter((o) => str(o?.texto)).map((o) => ({ etiqueta: String(o.etiqueta ?? ''), texto: String(o.texto) })) : []
  const direccion = [str(f.calle), str(f.cp) && !String(f.calle ?? '').includes(String(f.cp)) ? str(f.cp) : null, str(f.poblacion), str(f.provincia)].filter(Boolean).join(', ')
  const otrasFichas = Array.isArray(f.otras_fichas) ? (f.otras_fichas as Fila[]).filter((o) => str(o?.idExterno)).map((o) => ({
    idExterno: String(o.idExterno), tipoFicha: o.tipoFicha === 'contacto' ? 'contacto' as const : 'empresa' as const,
    nombre: String(o.nombre ?? ''), situacion: str(o.situacion), situacionTexto: str(o.situacionTexto) })) : []
  return { situacionTexto: str(f.situacion_texto), direccion: direccion || null, direccionDe: str(f.direccion_de), otrasDirecciones: otras, otrasFichas,
    tipoFicha: f.tipo_ficha === 'contacto' ? 'contacto' : 'empresa', tipoCliente: str(f.tipo_cliente) }
}

/**
 * G01c · Las personas de contacto de cada cliente (las fichas de los contactos
 * con empresa, colgando del cliente de su empresa). Mientras la base de un
 * entorno no tenga aún la clave neutra (la 1925), no hay ninguna.
 */
async function personasDeContacto(accountId: string): Promise<Map<string, { nombre: string; correos: string[]; telefonos: string[] }[]>> {
  const out = new Map<string, { nombre: string; correos: string[]; telefonos: string[] }[]>()
  const { data, error } = await (tabla('conta_gestoria_ficha').select('party_id, id_externo, ficha') as unknown as {
    eq: (c: string, v: string) => { eq: (c: string, v: string) => { neq: (c: string, v: string) => PromiseLike<{ data: Fila[] | null; error: { code?: string; message: string } | null }> } }
  }).eq('account_id', accountId).eq('tipo_ficha', 'contacto').neq('de_empresa', '')
  if (error) {
    if (error.code === '42703' || /column .* does not exist/i.test(error.message)) return out
    throw new Error(mensaje('No se han podido leer las personas de contacto', error))
  }
  for (const f of data ?? []) {
    const fi = (f.ficha ?? {}) as Fila
    const p = { nombre: String(fi.nombre ?? `Contacto ${f.id_externo}`), correos: Array.isArray(fi.correos) ? fi.correos.map(String) : [], telefonos: Array.isArray(fi.telefonos) ? fi.telefonos.map(String) : [] }
    const k = String(f.party_id)
    if (!(out.get(k) ?? []).some((x) => x.nombre === p.nombre)) out.set(k, [...(out.get(k) ?? []), p])
  }
  return out
}

export async function leerGestoria(accountId: string): Promise<DatosGestoria> {
  const cuenta = (q: ReturnType<typeof tabla>) => (q as unknown as { eq: (c: string, v: string) => unknown }).eq('account_id', accountId)
  const [clientes, lineas, servicios, tarifas, susc, gcClientes, mandatos, cobros, difs, decisiones, fichas] = await Promise.all([
    leer('conta_consulta_clientes', 'cliente_id, cliente, nif, situacion, servicios, forma_de_pago_en_el_crm, emisor_id, emisor, forma_de_cobro, cliente_en_gocardless, mandato',
      (q) => (q as unknown as { eq: (c: string, v: string) => unknown }).eq('cuenta_id', accountId)),
    leer('conta_linea', 'id, party_id, company_id, servicio_id, tipo, detalle, empleado_nombre, importe_propio, periodo, desde, hasta, suscripcion_gc_id', cuenta),
    leer('conta_servicio', 'id, company_id, clave, nombre, forma', cuenta),
    leer('conta_tarifa', 'company_id, servicio_id, party_id, importe, periodo, desde, hasta', cuenta),
    leer('conta_gc_suscripcion', 'company_id, gc_id, gc_cliente_id, nombre, al_mes, estado, inicio', cuenta),
    leer('conta_gc_cliente', 'company_id, gc_id, nombre, nif, party_id', cuenta),
    leer('conta_gc_mandato', 'company_id, gc_id, gc_cliente_id, estado', cuenta),
    leer('conta_gc_cobro', 'company_id, mandato_gc_id, estado, fecha, importe, motivo', cuenta),
    leer('conta_gestoria_diferencia', 'id, company_id, party_id, gc_cliente_id, tipo, porque, vigente, datos', cuenta),
    leer('conta_gestoria_decision', 'company_id, tipo, suscripcion_gc_id', cuenta),
    // G01b · De la ficha guardada (conta-bitrix-leer/mapa.ts · FichaBitrix): lo que se enseña en «Lo que dice Bitrix24».
    leer('conta_gestoria_cliente', 'party_id, situacion_texto:ficha->>situacionTexto, direccion_de:ficha->>direccionDe, calle:ficha->>calle, cp:ficha->>cp, poblacion:ficha->>poblacion, provincia:ficha->>provincia, otras:ficha->otrasDirecciones, otras_fichas:ficha->otrasFichas, tipo_ficha:ficha->>tipoFicha, tipo_cliente:ficha->>tipoCliente', cuenta),
  ])
  const fichaDe = new Map(fichas.map((f) => [String(f.party_id), f]))
  const personasDe = await personasDeContacto(accountId)
  // Lo que una persona dijo que no se cuente (una baja que GoCardless sigue cobrando) no suma al comparar.
  const noContar = new Set(decisiones.filter((d) => d.tipo === 'no_contar').map((d) => `${d.company_id}|${d.suscripcion_gc_id}`))
  const serv = new Map(servicios.map((s) => [String(s.id), { id: String(s.id), emisorId: String(s.company_id), clave: String(s.clave), nombre: String(s.nombre), forma: String(s.forma) }]))
  const delGc = new Map(gcClientes.map((g) => [`${g.company_id}|${g.gc_id}`, g]))
  const ls: Linea[] = lineas.filter((l) => l.tipo === 'cuota' && serv.has(String(l.servicio_id))).map((l) => {
    const s = serv.get(String(l.servicio_id))!
    return {
      id: String(l.id), emisor: String(l.company_id), servicio: s.clave, nombreServicio: s.nombre, detalle: str(l.detalle), empleado: str(l.empleado_nombre),
      importePropioCent: l.importe_propio == null ? null : cent(l.importe_propio), periodo: l.periodo === 'anio' ? 'anio' : 'mes',
      desde: mes(l.desde), hasta: l.hasta ? mes(l.hasta) : null, suscripcionId: str(l.suscripcion_gc_id), clienteId: String(l.party_id),
    } as Linea & { clienteId: string }
  })
  const ts: Tarifa[] = tarifas.filter((t) => serv.has(String(t.servicio_id)) && t.periodo !== 'unidad').map((t) => ({
    emisor: String(t.company_id), servicio: serv.get(String(t.servicio_id))!.clave, clienteId: str(t.party_id), importeCent: cent(t.importe),
    periodo: t.periodo === 'anio' ? 'anio' : 'mes', desde: mes(t.desde), hasta: t.hasta ? mes(t.hasta) : null,
  }))
  const esteMes = new Date().toISOString().slice(0, 7)
  const ss = susc.filter((s) => s.estado === 'active' && mes(s.inicio) <= esteMes && !noContar.has(`${s.company_id}|${s.gc_id}`)).map((s) => ({
    id: String(s.gc_id), emisor: String(s.company_id), nombre: String(s.nombre ?? ''), alMesCent: cent(s.al_mes),
    clienteId: str(delGc.get(`${s.company_id}|${s.gc_cliente_id}`)?.party_id),
    gcClienteId: str(s.gc_cliente_id),
  }))
  const mandatoDe = new Map(mandatos.map((m) => [`${m.company_id}|${m.gc_id}`, String(m.gc_cliente_id ?? '')]))
  const cobrosDe = (emisor: string, gc: string | null): Cobro[] => !gc ? [] : cobros
    .filter((c) => String(c.company_id) === emisor && mandatoDe.get(`${emisor}|${c.mandato_gc_id}`) === gc)
    .map((c) => ({ fecha: String(c.fecha ?? ''), importeCent: cent(c.importe), estado: String(c.estado ?? ''), motivo: str(c.motivo) }))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, 6)
  const ds: Diferencia[] = difs.filter((d) => d.vigente !== false).map((d) => ({
    id: String(d.id), tipo: d.tipo as TipoDiferencia, porque: String(d.porque ?? ''), clienteId: str(d.party_id), emisorId: str(d.company_id), gcClienteId: str(d.gc_cliente_id),
  }))

  const filas: ClienteGestoria[] = clientes.filter((c) => c.emisor_id).map((c) => {
    const emisor = String(c.emisor_id)
    const id = String(c.cliente_id)
    const gc = str(c.cliente_en_gocardless)
    return {
      id: `${id}|${emisor}`, clienteId: id, nombre: String(c.cliente ?? ''), nif: str(c.nif), emisorId: emisor, emisor: String(c.emisor ?? ''),
      bitrix: { situacion: str(c.situacion), formaPago: str(c.forma_de_pago_en_el_crm), servicios: Array.isArray(c.servicios) ? (c.servicios as unknown[]).map(String) : [], ...extraDeFicha(fichaDe.get(id)),
        personas: personasDe.get(id) ?? [] },
      formaCobro: (str(c.forma_de_cobro) as ClienteGestoria['formaCobro']) ?? null, mandato: str(c.mandato), cobros: cobrosDe(emisor, gc),
      diferencias: ds.filter((d) => d.clienteId === id && (d.emisorId === null || d.emisorId === emisor)),
    }
  })
  // Quien solo está en GoCardless (sin ficha en Bitrix24): también es una fila, para verlo y casarlo.
  for (const d of ds.filter((x) => x.tipo === 'gocardless_sin_ficha' && x.gcClienteId && x.emisorId)) {
    const g = delGc.get(`${d.emisorId}|${d.gcClienteId}`)
    const emisor = d.emisorId!
    filas.push({
      id: `gc|${emisor}|${d.gcClienteId}`, clienteId: null, nombre: String(g?.nombre ?? d.gcClienteId), nif: str(g?.nif), emisorId: emisor,
      emisor: filas.find((f) => f.emisorId === emisor)?.emisor ?? '', bitrix: null, formaCobro: 'gocardless',
      mandato: mandatos.find((m) => String(m.company_id) === emisor && m.gc_cliente_id === d.gcClienteId)?.estado as string ?? null,
      cobros: cobrosDe(emisor, d.gcClienteId), diferencias: [d],
    })
  }
  // G01b · Una ficha de Bitrix24 que no se ha podido guardar no tiene cliente: también es una fila, para verla (regla 7).
  const primerEmisor = filas[0]?.emisorId ?? null
  for (const d of difs.filter((x) => x.vigente !== false && x.tipo === 'ficha_no_guardada')) {
    const datos = (d.datos ?? {}) as Fila
    const emisor = str(datos.emisor) && filas.some((f) => f.emisorId === datos.emisor) ? String(datos.emisor) : primerEmisor
    if (!emisor) continue
    const ids = Array.isArray(datos.idsExternos) ? (datos.idsExternos as unknown[]).map(String) : []
    filas.push({
      id: `bx|${emisor}|${ids[0] ?? d.id}`, clienteId: null, nombre: str(datos.nombre) ?? `Ficha ${ids.join(', ')} de Bitrix24`, nif: null, emisorId: emisor,
      emisor: filas.find((f) => f.emisorId === emisor)?.emisor ?? '', bitrix: null, formaCobro: null, mandato: null, cobros: [],
      diferencias: [{ id: String(d.id), tipo: 'ficha_no_guardada', porque: String(d.porque ?? ''), clienteId: null, emisorId: emisor, gcClienteId: null }],
    })
  }
  filas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  return { filas, lineas: ls, tarifas: ts, suscripciones: ss, servicios: [...serv.values()] }
}

// ── Ajustes › Cobros ────────────────────────────────────────────────────────

export interface ConexionGc {
  emisorId: string
  entorno: 'real' | 'pruebas'
  conectada: boolean
  conectadaAt: string | null
  conectadaPor: string | null
  ultimaLectura: string | null
  mandatosVivos: number | null
  lineasActivas: number | null
  alMesCent: number | null
  porDefecto: boolean
  reintentos: boolean
  abono: { coincide: boolean | null; porque: string | null }
}
export interface ConexionBitrix {
  /** G01c · Qué CRM es («bitrix24») y su nombre en pantalla («Bitrix24»). */
  crm: string; nombre: string
  entorno: 'real' | 'pruebas'; portal: string | null; conectada: boolean; conectadaAt: string | null; ultimaLectura: string | null; empresasLeidas: number | null
  /** G01b · El mapa guardado (con su «confirmado») y lo medido del portal, para «Qué es cada campo». */
  mapa: MapaBitrix | null
  medidos: Record<string, CampoMedido> | null
  /** G01c · Los contactos: su mapa, lo medido, cuántos hay de cada y cuáles se quedan fuera o van a «Pendiente de revisar». */
  contactos?: { mapa: MapaContactos | null; medidos: Record<string, CampoMedido> | null; resumen: ResumenContactos | null; leidos: ContactosLeidos | null } | null
}

/** G01c · La conexión con el CRM (conta_crm, una fila por cuenta y CRM; hoy, Bitrix24). */
const leerCrm = (cuenta: (q: ReturnType<typeof tabla>) => unknown) =>
  leer('conta_crm', 'crm, entorno, portal, url_ref, conectada_at, ultima_lectura_at, empresas_leidas, mapa, campos_medidos, mapa_contactos, campos_medidos_contactos, contactos_leidos', cuenta)

export async function leerConexiones(accountId: string): Promise<{ gocardless: ConexionGc[]; bitrix: ConexionBitrix | null }> {
  const cuenta = (q: ReturnType<typeof tabla>) => (q as unknown as { eq: (c: string, v: string) => unknown }).eq('account_id', accountId)
  const [gc, bx] = await Promise.all([
    leer('conta_cobro_gocardless', 'company_id, entorno, token_ref, conectada_at, conectada_por_name, ultima_lectura_at, mandatos_vivos, lineas_activas, al_mes, por_defecto, reintentos_inteligentes, abono_coincide, abono_porque', cuenta),
    leerCrm(cuenta),
  ])
  return {
    gocardless: gc.map((g) => ({
      emisorId: String(g.company_id), entorno: g.entorno === 'pruebas' ? 'pruebas' : 'real', conectada: !!g.token_ref, conectadaAt: str(g.conectada_at),
      conectadaPor: str(g.conectada_por_name), ultimaLectura: str(g.ultima_lectura_at), mandatosVivos: g.mandatos_vivos == null ? null : Number(g.mandatos_vivos),
      lineasActivas: g.lineas_activas == null ? null : Number(g.lineas_activas), alMesCent: g.al_mes == null ? null : cent(g.al_mes),
      porDefecto: g.por_defecto !== false, reintentos: g.reintentos_inteligentes === true,
      abono: { coincide: typeof g.abono_coincide === 'boolean' ? g.abono_coincide : null, porque: str(g.abono_porque) },
    })),
    bitrix: bx[0] ? {
      crm: String(bx[0].crm ?? 'bitrix24'), nombre: nombreDelCrm(String(bx[0].crm ?? 'bitrix24')),
      contactos: { mapa: (bx[0].mapa_contactos as MapaContactos | null) ?? null, medidos: (bx[0].campos_medidos_contactos as Record<string, CampoMedido> | null) ?? null,
        resumen: (bx[0].contactos_leidos as ContactosLeidos | null)?.resumen ?? null, leidos: (bx[0].contactos_leidos as ContactosLeidos | null) ?? null },
      entorno: bx[0].entorno === 'pruebas' ? 'pruebas' : 'real', portal: str(bx[0].portal), conectada: !!bx[0].url_ref, conectadaAt: str(bx[0].conectada_at),
      ultimaLectura: str(bx[0].ultima_lectura_at), empresasLeidas: bx[0].empresas_leidas == null ? null : Number(bx[0].empresas_leidas),
      mapa: (bx[0].mapa as MapaBitrix | null) ?? null, medidos: (bx[0].campos_medidos as Record<string, CampoMedido> | null) ?? null,
    } : null,
  }
}

/** Llama a una de las dos funciones de lectura y devuelve su frase (o el porqué que da, si falla). */
async function funcion(nombre: 'conta-gocardless-leer' | 'conta-bitrix-leer', body: Record<string, unknown>, que: string): Promise<string> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke(nombre, { body })
  if (!error) return String((data as Fila | null)?.frase ?? `${que}: hecho.`)
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? `${que}: ${ctx?.status === 404 ? 'la lectura aún no está publicada en este entorno' : error.message}`)
}

export const conectarGocardless = (empresa: string, entorno: 'real' | 'pruebas', token: string) =>
  funcion('conta-gocardless-leer', { accion: 'conectar', empresa, entorno, token: token.trim() }, 'No se ha conectado GoCardless')
export const leerGocardless = (empresa: string) => funcion('conta-gocardless-leer', { accion: 'leer', empresa }, 'No se ha leído GoCardless')
export const conectarBitrix = (cuenta: string, entorno: 'real' | 'pruebas', url: string) =>
  funcion('conta-bitrix-leer', { accion: 'conectar', cuenta, entorno, url: url.trim() }, 'No se ha conectado Bitrix24')
export const leerBitrix = (cuenta: string) => funcion('conta-bitrix-leer', { accion: 'leer', cuenta }, 'No se ha leído Bitrix24')

/**
 * G01b · El ensayo de la unión: lo que devuelve la función (acción
 * «ensayo_union»), para el PDF que se descarga en el navegador. No se guarda.
 */
export async function ensayoUnion(cuenta: string): Promise<DatosEnsayo> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-bitrix-leer', { body: { accion: 'ensayo_union', cuenta } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
    throw new Error(str(cuerpo?.error) ?? `No se ha podido hacer el ensayo: ${error.message}`, { cause: error })
  }
  return data as DatosEnsayo
}

/** G01b · Aplica la unión (conta_crm_aplicar_union) y lee de nuevo: las dos frases. */
export async function aplicarUnion(cuenta: string): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_crm_aplicar_union', { p_account: cuenta, p_crm: 'bitrix24' })
  try { return `${r.frase} ${await leerBitrix(cuenta)}` }
  catch (e) { throw new Error(`${r.frase} Pero la lectura no ha salido: ${e instanceof Error ? e.message : String(e)}`, { cause: e }) }
}

/** G01b · «Qué es cada campo › Empresas»: guarda el mapa confirmado (conta_crm_confirmar_mapa) y lee de nuevo. Las dos frases. */
export async function confirmarMapaBitrix(cuenta: string, mapa: MapaBitrix): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_crm_confirmar_mapa', { p_account: cuenta, p_crm: 'bitrix24', p_tipo_ficha: 'empresa', p_mapa: mapa })
  try { return `${r.frase} ${await leerBitrix(cuenta)}` }
  catch (e) { throw new Error(`${r.frase} Pero la lectura no ha salido: ${e instanceof Error ? e.message : String(e)}`, { cause: e }) }
}

/** G01c · «Qué es cada campo › Contactos»: guarda el mapa de los contactos (conta_crm_confirmar_mapa) y lee de nuevo. Las dos frases. */
export async function confirmarMapaContactos(cuenta: string, mapa: MapaContactos): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_crm_confirmar_mapa', { p_account: cuenta, p_crm: 'bitrix24', p_tipo_ficha: 'contacto', p_mapa: mapa })
  try { return `${r.frase} ${await leerBitrix(cuenta)}` }
  catch (e) { throw new Error(`${r.frase} Pero la lectura no ha salido: ${e instanceof Error ? e.message : String(e)}`, { cause: e }) }
}

export async function cambiarReintentos(empresa: string, encendido: boolean): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_gocardless_reintentos', { p_company: empresa, p_encendido: encendido })
  return r.frase
}

export async function guardarTarifa(a: { empresa: string; servicio: string; cliente: string | null; importe: number; periodo: 'mes' | 'anio'; desde: string; motivo: string | null }): Promise<{ frase: string; afecta: number }> {
  return rpc<{ frase: string; afecta: number }>('conta_gestoria_tarifa_guardar', {
    p_company: a.empresa, p_servicio: a.servicio, p_party: a.cliente, p_importe: a.importe, p_periodo: a.periodo, p_desde: a.desde, p_motivo: a.motivo,
  })
}

// ── Lo que se hace desde la ficha (la 2000): cada una devuelve su frase ──────
const frase = async (nombre: string, args: Record<string, unknown>) => (await rpc<{ frase: string }>(nombre, args)).frase
export const altaEmpleado = (empresa: string, cliente: string, servicio: string, empleado: string, desde: string) =>
  frase('conta_gestoria_alta_empleado', { p_company: empresa, p_party: cliente, p_servicio: servicio, p_empleado: empleado, p_desde: desde })
export const bajaLinea = (linea: string, mes: string) => frase('conta_gestoria_baja_linea', { p_linea: linea, p_mes: mes })
export const lineaDesdeGc = (empresa: string, suscripcion: string, servicio: string, empleado: string | null) =>
  frase('conta_gestoria_linea_desde_gc', { p_company: empresa, p_suscripcion: suscripcion, p_servicio: servicio, p_empleado: empleado })
export const noContar = (empresa: string, suscripcion: string, motivo: string | null) =>
  frase('conta_gestoria_no_contar', { p_company: empresa, p_suscripcion: suscripcion, p_motivo: motivo })
export const enlazar = (empresa: string, gcCliente: string, cliente: string) =>
  frase('conta_gestoria_enlazar', { p_company: empresa, p_gc_cliente: gcCliente, p_party: cliente })
export const revisada = (diferencia: string, motivo: string) => frase('conta_gestoria_revisada', { p_diferencia: diferencia, p_motivo: motivo })

// ── R18 · «Actualizar Bitrix24»: el interruptor y la clave para escribir ──────────

/** Lo que ve Ajustes del interruptor (conta_crm_actualizar_estado). Nunca trae la clave. */
export interface EstadoActualizar {
  actualizar: boolean; quien: string | null; cuando: string | null
  clave: boolean; claveQuien: string | null; claveCuando: string | null; puedeEncender: boolean
}

export async function leerActualizarBitrix(cuenta: string): Promise<EstadoActualizar | null> {
  const r = await rpc<Record<string, unknown> | null>('conta_crm_actualizar_estado', { p_account: cuenta, p_crm: 'bitrix24' })
  if (!r) return null
  const t = (x: unknown) => (typeof x === 'string' && x.trim() ? x : null)
  return {
    actualizar: r.actualizar === true, quien: t(r.quien), cuando: t(r.cuando),
    clave: r.clave === true, claveQuien: t(r.clave_quien), claveCuando: t(r.clave_cuando), puedeEncender: r.puede_encender === true,
  }
}

/** Enciende (solo un administrador de la plataforma) o apaga «Actualizar Bitrix24». Devuelve la frase de lo hecho. */
export async function ponerActualizarBitrix(cuenta: string, on: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_crm_actualizar_poner', { p_account: cuenta, p_crm: 'bitrix24', p_on: on, p_quien: quien })
  return r.frase
}

/** Guarda la clave para escribir (el webhook entrante de QBO, del mismo portal). Devuelve la frase de lo hecho. */
export async function guardarClaveEscribir(cuenta: string, url: string, quien: string | null): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_crm_clave_escribir_guardar', { p_account: cuenta, p_crm: 'bitrix24', p_url: url.trim(), p_quien: quien })
  return r.frase
}

// ── C3 (16/12) · El cobro real de una empresa en GoCardless: su clave de cobro y su interruptor ─────────────────────────────
export interface EstadoCobroReal {
  entorno: 'real' | 'pruebas'; cobroReal: boolean; quien: string | null; cuando: string | null
  clave: boolean; claveQuien: string | null; claveCuando: string | null; puedeEncender: boolean; dias: number
}

export async function leerCobroReal(empresa: string): Promise<EstadoCobroReal | null> {
  const r = await rpc<Record<string, unknown> | null>('conta_cobro_real_estado', { p_company: empresa })
  if (!r) return null
  const t = (x: unknown) => (typeof x === 'string' && x.trim() ? x : null)
  return {
    entorno: r.entorno === 'pruebas' ? 'pruebas' : 'real', cobroReal: r.cobro_real === true, quien: t(r.quien), cuando: t(r.cuando),
    clave: r.clave === true, claveQuien: t(r.clave_quien), claveCuando: t(r.clave_cuando), puedeEncender: r.puede_encender === true, dias: Number(r.dias ?? 0),
  }
}

export async function ponerCobroReal(empresa: string, on: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_cobro_real_poner', { p_company: empresa, p_on: on, p_quien: quien })
  return r.frase
}

/** La clave se comprueba en GoCardless (misma cuenta y que escribe) en el servidor antes de guardarse. */
export async function guardarClaveCobro(empresa: string, token: string): Promise<string> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-cobro', { body: { accion: 'clave_cobro', empresa, token: token.trim() } })
  if (!error) return String((data as Fila | null)?.frase ?? 'Clave de cobro guardada.')
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? `No se ha guardado la clave de cobro: ${error.message}`)
}

export async function quitarClaveCobro(empresa: string, quien: string | null): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_gocardless_quitar_clave_cobro', { p_company: empresa, p_quien: quien })
  return r.frase
}

// ── C4 (16/12) · Pausar y reanudar por tandas las suscripciones de GoCardless, y el aviso del cambio ─────────────────────
export interface SuscripcionPausable {
  gcId: string; cliente: string; nombre: string | null; importeCent: number; estado: string; proximo: string | null
  ultimo: { accion: 'pausar' | 'reanudar'; estado: string; cuando: string | null; quien: string | null } | null
}
export interface FilaRegistroPausa {
  lote: string; accion: 'pausar' | 'reanudar'; estado: string; gcId: string; cliente: string | null; importeCent: number
  porque: string | null; quien: string | null; creadoAt: string; cargosYaCreados: number; entorno: string
}
export interface ListaPausa {
  entorno: 'real' | 'pruebas'; puedeReal: boolean; avisados: number; avisadosUltimo: string | null
  suscripciones: SuscripcionPausable[]; registro: FilaRegistroPausa[]
}
export interface PlanPausa {
  resumen: { n: number; cent: number; saltadas: number; frase: string }
  filas: { id: string; cliente: string; importeCent: number; estado: string | null; proximo: string | null; hacer: boolean; porque: string | null }[]
  frase: string
}

export async function leerPausas(empresa: string): Promise<ListaPausa | null> {
  const r = await rpc<Record<string, unknown> | null>('conta_cobro_pausa_lista', { p_company: empresa })
  if (!r) return null
  const filas = (x: unknown) => (Array.isArray(x) ? (x as Fila[]) : [])
  return {
    entorno: r.entorno === 'pruebas' ? 'pruebas' : 'real', puedeReal: r.puede_real === true, avisados: Number(r.avisados ?? 0), avisadosUltimo: str(r.avisados_ultimo),
    suscripciones: filas(r.suscripciones).map((x) => {
      const u = x.ultimo as Fila | null
      return { gcId: String(x.gc_id), cliente: str(x.cliente) ?? String(x.gc_id), nombre: str(x.nombre), importeCent: Number(x.importe_cent ?? 0),
        estado: String(x.estado ?? ''), proximo: str(x.proximo),
        ultimo: u ? { accion: u.accion === 'reanudar' ? 'reanudar' : 'pausar', estado: String(u.estado ?? ''), cuando: str(u.cuando), quien: str(u.quien) } : null }
    }),
    registro: filas(r.registro).map((x) => ({ lote: String(x.lote), accion: x.accion === 'reanudar' ? 'reanudar' : 'pausar', estado: String(x.estado),
      gcId: String(x.gc_suscripcion_id), cliente: str(x.cliente), importeCent: Number(x.importe_cent ?? 0), porque: str(x.porque), quien: str(x.quien),
      creadoAt: String(x.creado_at), cargosYaCreados: Array.isArray(x.cargos_ya_creados) ? x.cargos_ya_creados.length : 0, entorno: String(x.entorno ?? '') })),
  }
}

async function llamarCobro<T>(cuerpo: Fila, que: string): Promise<T> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-cobro', { body: cuerpo })
  if (!error) return data as T
  const ctx = (error as { context?: Response }).context
  const c = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(c?.error) ?? `No se ha podido ${que}: ${error.message}`)
}

/** Lee en vivo en GoCardless qué pasaría con cada suscripción marcada. No toca nada. */
export async function comprobarPausa(empresa: string, accion: 'pausar' | 'reanudar', suscripciones: string[]): Promise<PlanPausa> {
  const r = await llamarCobro<Fila>({ accion, empresa, suscripciones, comprobar: true }, 'comprobar la tanda')
  const res = (r.resumen ?? {}) as Fila
  return {
    resumen: { n: Number(res.n ?? 0), cent: Number(res.cent ?? 0), saltadas: Number(res.saltadas ?? 0), frase: String(res.frase ?? '') },
    filas: (Array.isArray(r.filas) ? r.filas as Fila[] : []).map((x) => ({ id: String(x.id), cliente: String(x.cliente ?? ''), importeCent: Number(x.importe_cent ?? 0),
      estado: str(x.estado), proximo: str(x.proximo), hacer: x.hacer === true, porque: str(x.porque) })),
    frase: String(r.frase ?? ''),
  }
}

/** Pausa o reanuda la tanda con lo confirmado: el servidor no toca nada si ya no es lo mismo. */
export async function hacerPausa(empresa: string, accion: 'pausar' | 'reanudar', suscripciones: string[], confirmar: { n: number; cent: number }): Promise<string> {
  const r = await llamarCobro<Fila>({ accion, empresa, suscripciones, confirmar }, accion === 'pausar' ? 'pausar' : 'reanudar')
  return String(r.frase ?? 'Hecho.')
}

/** C4 · El aviso del cambio: «prueba» a quien pulsa; «enviar» a los clientes (lo manda Julio), con cuántos confirmó. */
export async function avisoDelCambio(empresa: string, que: 'prueba' | 'enviar', confirmar?: number): Promise<{ ok: boolean; texto: string; pendientes: number }> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-cobro-aviso', { body: { accion: que === 'prueba' ? 'cambio_prueba' : 'cambio_enviar', empresa, confirmar } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const c = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
    throw new Error(str(c?.error) ?? `No ha salido el aviso del cambio: ${error.message}`)
  }
  const d = (data ?? {}) as Fila
  return { ok: d.ok === true, texto: String(d.texto ?? ''), pendientes: Number(d.pendientes ?? 0) }
}

// ── ACT1 (14/12) · La actividad de un servicio del catálogo ──────────────────────────────────────────────────────────

/** La actividad de cada servicio de la empresa (conta_servicio.actividad_id). En una base sin la 2245, ninguna. */
export async function leerActividadesDeServicios(accountId: string, companyId: string): Promise<Record<string, string | null>> {
  const { data, error } = await tabla('conta_servicio').select('id, actividad_id').eq('account_id', accountId).eq('company_id', companyId)
  if (error) {
    if ((error as { code?: string }).code === '42703') return {}
    throw new Error(mensaje('No se ha podido leer la actividad de los servicios', error))
  }
  return Object.fromEntries(((data ?? []) as { id: string; actividad_id: string | null }[]).map((x) => [String(x.id), x.actividad_id ? String(x.actividad_id) : null]))
}

/** Pone (o quita, con null) la actividad de un servicio desde su ficha. Devuelve la frase de lo que ha quedado (regla 8). */
export async function ponerActividadAServicio(companyId: string, servicioId: string, actividadId: string | null): Promise<string> {
  const r = await rpc<{ frase: string }>('conta_tarifa_servicio_actividad', { p_company: companyId, p_servicio: servicioId, p_actividad: actividadId })
  return String(r.frase)
}
