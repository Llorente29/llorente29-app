// src/modules/conta/crm/embudos/clientes/api.ts
//
// EMB2 · Lo que lee y escribe «Clientes nuevos». Todo con el núcleo del CRM que ya está en la base (RLS de quien llama): no
// hace falta base nueva. El embudo de Sumied es «Ventas», de los prospectos (plantilla «asesoria»); los de Bitrix24, sus
// prospectos y sus negociaciones copiados, que se leen y no se cambian: la copia volvería a pisarlos.
import type { ChatWeb } from './chatWeb'
import { supabase } from '@/lib/supabase'
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { Paso } from '@/modules/conta/crm/modelo'
import { normalizarCorreo, normalizarTelefono } from '@/modules/conta/crm/modelo'
import { crearPlantilla } from '@/modules/conta/crm/plantillas/api'
import { borradorVacio } from '@/modules/conta/crm/plantillas/modelo'
import { BUCKET } from '@/modules/conta/crm/tareas/api'
import type { ListaParaTarea } from './listaTarea'
import type { Campo, Fuente, Prospecto } from './modelo'
import { llaveDe, type Firma } from './firma'
import type { Agenda, Cita, MiCalendario } from './citas'
import type { AQuien, DetalleEnvio, Envio, Publico } from './envios'
import type { Formulario } from './formularios'
import { colorDeHoja, type ClienteDoc, type EmpresaDoc, type FirmaEmpresa, type Membrete, type Plantilla, type PresupuestoDoc } from './documento'
import type { LineaPresupuesto, TarifaEmpresa } from './lineas'
import { propiaPrimero, type EmpresaCobro, type Forma, type Metodo, type Preparado, type Presupuesto } from './presupuesto'

export const OBJETO = 'prospecto'
export const EMBUDO = 'ventas'
/** Los cerrados se leen de los últimos 90 días; el resto, al pedirlos (y la pantalla lo dice). */
export const DIAS_CERRADOS = 90

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(`${que}: ${error.message}`)
  return (data ?? []) as T[]
}
/** De mil en mil: la API no da más de una vez. */
async function enteras<T>(pide: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const r: T[] = []
  for (let desde = 0; ; desde += 1000) {
    const trozo = await filas<T>(pide(desde, desde + 999), que)
    r.push(...trozo)
    if (trozo.length < 1000) return r
  }
}

/** Los embudos que se pueden ver aquí: primero el de Sumied. */
export async function leerFuentes(cuenta: string): Promise<Fuente[]> {
  const objetos = (await filas<{ id: string; clave: string; externo_crm: string | null; externo_id: string | null }>(
    tabla('conta_crm_objeto').select('id, clave, externo_crm, externo_id').eq('account_id', cuenta).is('archivado_at', null), 'Los tipos de ficha'))
    .filter((o) => (o.externo_crm === 'bitrix24' ? o.externo_id === 'lead' || o.externo_id === 'deal' : o.clave === OBJETO))
  if (!objetos.length) return []
  const embudos = await filas<{ id: string; objeto_id: string; clave: string; nombre: string }>(tabla('conta_crm_embudo').select('id, objeto_id, clave, nombre')
    .eq('account_id', cuenta).in('objeto_id', objetos.map((o) => o.id)).is('archivado_at', null).order('orden'), 'Los embudos')
  const de = (bitrix: boolean) => objetos.filter((o) => (o.externo_crm === 'bitrix24') === bitrix)
    .flatMap((o) => embudos.filter((e) => e.objeto_id === o.id).map((e) => ({ id: e.id, objetoId: o.id, clave: e.clave, nombre: e.nombre, deBitrix: bitrix })))
  return [...de(false), ...de(true)]
}

export const leerPasos = (cuenta: string, embudo: string) =>
  filas<Paso>(tabla('conta_crm_paso').select('id, embudo_id, clave, nombre, orden, color, dias_max, cierre, exige')
    .eq('account_id', cuenta).eq('embudo_id', embudo).is('archivado_at', null).order('orden'), 'Los pasos')

// ── EMB3 · Los embudos propios ──
/** Lo justo para las pestañas y el menú de «Pasar a…»: los pasos de todos los embudos de Sumied y las fichas sin cerrar de cada uno. */
export interface Resumen { pasos: Paso[]; fichas: { embudo_id: string; paso_id: string | null; paso_desde: string }[] }
export async function leerResumen(cuenta: string, embudos: readonly string[]): Promise<Resumen> {
  const pasos = await filas<Paso>(tabla('conta_crm_paso').select('id, embudo_id, clave, nombre, orden, color, dias_max, cierre, exige')
    .eq('account_id', cuenta).in('embudo_id', [...embudos]).is('archivado_at', null).order('orden'), 'Los pasos')
  const abiertos = pasos.filter((p) => !p.cierre).map((p) => p.id)
  const fichas = abiertos.length ? await enteras<Resumen['fichas'][number]>((a, b) => tabla('conta_crm_registro').select('embudo_id, paso_id, paso_desde')
    .eq('account_id', cuenta).in('paso_id', abiertos).is('archivado_at', null).order('id').range(a, b), 'Las fichas abiertas') : []
  return { pasos, fichas }
}
export const guardarEmbudo = (cuenta: string, embudo: Record<string, unknown>) => rpc<string>('conta_crm_guardar_embudo', { p_cuenta: cuenta, p_embudo: embudo })

/** EMB4 · Las plantillas de tarea del despacho, también las archivadas: una automatización puede tener puesta una que ya no está. */
export async function leerListas(cuenta: string): Promise<ListaParaTarea[]> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').select('id, nombre, dias_vence, pide_aprobacion, listas, subtareas, archivado_at').eq('account_id', cuenta).order('nombre')
  if (error) throw new Error('No se han podido leer las listas de puntos. Vuelve a intentarlo.')
  return (data ?? []) as unknown as ListaParaTarea[]
}
/** Guarda una lista nueva como plantilla de tarea (CRM › Plantillas) y devuelve su id. */
export const crearLista = (cuenta: string, nombre: string, puntos: string[], vistoBueno: boolean) => crearPlantilla(cuenta, {
  nombre, titulo: nombre, detalle: null, prioridad: borradorVacio().prioridad, dias_vence: null, estimado_min: null, pide_aprobacion: vistoBueno, etiquetas: [], listas: [{ nombre, puntos }], subtareas: [],
})
export const quitarEmbudo = (cuenta: string, embudo: string) => rpc<void>('conta_crm_quitar_embudo', { p_cuenta: cuenta, p_embudo: embudo })

export const leerCampos = (cuenta: string, objeto: string) =>
  filas<Campo>(tabla('conta_crm_atributo').select('clave, nombre, tipo, opciones').eq('account_id', cuenta).eq('objeto_id', objeto).is('archivado_at', null).order('orden'), 'Los campos')

const CAMPOS = 'id, titulo, paso_id, paso_desde, creado_at, actualizado_at, responsable_id, party_id, telefono, correo, nif, importe, origen, datos, externo_crm, externo_url'
const base = (cuenta: string, embudo: string) => tabla('conta_crm_registro').select(CAMPOS).eq('account_id', cuenta).eq('embudo_id', embudo).is('archivado_at', null)

/** Todo lo vivo y lo que ha cerrado hace poco (o todo, si se pide). */
export async function leerProspectos(cuenta: string, embudo: string, pasos: readonly Paso[], todos: boolean): Promise<Prospecto[]> {
  if (todos) return enteras<Prospecto>((a, b) => base(cuenta, embudo).order('id').range(a, b), 'Los clientes nuevos')
  const vivos = pasos.filter((p) => !p.cierre).map((p) => p.id), cerrados = pasos.filter((p) => p.cierre).map((p) => p.id)
  const corte = new Date(Date.now() - DIAS_CERRADOS * 86_400_000).toISOString()
  const [a, b, c] = await Promise.all([
    vivos.length ? enteras<Prospecto>((x, y) => base(cuenta, embudo).in('paso_id', vivos).order('id').range(x, y), 'Los clientes nuevos') : [],
    cerrados.length ? enteras<Prospecto>((x, y) => base(cuenta, embudo).in('paso_id', cerrados).gte('paso_desde', corte).order('id').range(x, y), 'Los que ya cerraron') : [],
    enteras<Prospecto>((x, y) => base(cuenta, embudo).is('paso_id', null).order('id').range(x, y), 'Los que no tienen paso'),
  ])
  return [...a, ...b, ...c]
}
/** Una sola, para abrirla por su dirección aunque cerrara hace mucho. */
export const leerProspecto = async (cuenta: string, embudo: string, id: string): Promise<Prospecto | null> =>
  (await filas<Prospecto>(base(cuenta, embudo).eq('id', id).limit(1), 'La ficha'))[0] ?? null

/** Las fichas que tienen un mensaje del cliente sin contestar. */
export const leerSinContestar = async (cuenta: string): Promise<string[]> =>
  (await enteras<{ registro_id: string }>((a, b) => tabla('conta_crm_canal_conversacion').select('registro_id').eq('account_id', cuenta).eq('estado', 'sin_contestar')
    .not('registro_id', 'is', null).order('id').range(a, b), 'Los mensajes sin contestar')).map((c) => c.registro_id)

export interface ConversacionDeFicha { id: string; canal: 'whatsapp' | 'correo' | 'web'; contacto: string; ultima_entrada_at: string | null; ultima_salida_at: string | null; estado: string }
export const leerConversaciones = (cuenta: string, registro: string) =>
  filas<ConversacionDeFicha>(tabla('conta_crm_canal_conversacion').select('id, canal, contacto, ultima_entrada_at, ultima_salida_at, estado').eq('account_id', cuenta).eq('registro_id', registro), 'Sus conversaciones')

export interface NuevoCliente { titulo: string; telefono?: string | null; correo?: string | null; importe?: number | null; responsable_id: string | null; datos?: Record<string, unknown> }
export const crear = (cuenta: string, n: NuevoCliente, embudo: string = EMBUDO) =>
  rpc<string>('conta_crm_crear_registro', { p_cuenta: cuenta, p_objeto: OBJETO, p_ficha: { ...n, embudo, origen: 'pantalla' }, p_origen: 'pantalla' })

/** Quién tiene ya ese teléfono o ese correo, para no abrir dos veces al mismo. */
export async function parecidos(cuenta: string, telefono: string, correo: string): Promise<{ id: string; titulo: string }[]> {
  const t = normalizarTelefono(telefono), c = normalizarCorreo(correo)
  const de = (campo: 'telefono' | 'correo', v: string) => filas<{ id: string; titulo: string }>(tabla('conta_crm_registro').select('id, titulo').eq('account_id', cuenta).eq(campo, v).is('archivado_at', null).limit(3), 'Las fichas parecidas')
  const l = (await Promise.all([t ? de('telefono', t) : [], c ? de('correo', c) : []])).flat()
  return [...new Map(l.map((x) => [x.id, x])).values()].slice(0, 3)
}

export type Cambios = Partial<Pick<Prospecto, 'titulo' | 'telefono' | 'correo' | 'nif' | 'importe' | 'datos' | 'responsable_id'>>
/** Guarda sobre lo que se leyó: si otra persona la ha cambiado entretanto, no se pisa y se dice. */
export async function guardar(f: Pick<Prospecto, 'id' | 'actualizado_at'>, cambios: Cambios): Promise<void> {
  const l = await filas<{ id: string }>(tabla('conta_crm_registro').update(cambios as never).eq('id', f.id).eq('actualizado_at', f.actualizado_at).select('id'), 'No se ha guardado')
  if (!l.length) throw new Error('No se ha guardado: otra persona acaba de cambiarla, o no tienes permiso. Ya ves la versión de ahora; repite el cambio.')
}

export { archivarFicha as quitar } from '@/modules/conta/crm/api'

export const apuntarLlamada = (cuenta: string, registro: string, texto: string) =>
  rpc<string>('conta_crm_registrar_actividad', { p_cuenta: cuenta, p_registro: registro, p_tipo: 'llamada', p_datos: { texto }, p_origen: 'pantalla' })

export const mandarWhatsApp = (registro: string, texto: string) => rpc<string>('conta_crm_mandar_mensaje', { p_registro: registro, p_canal: 'whatsapp', p_plantilla: null, p_texto: texto })
/** El asunto solo cuenta si no sigue un hilo: en un hilo manda el suyo. */
export const mandarCorreo = (registro: string, texto: string, asunto: string | null) =>
  rpc<string>('conta_crm_mandar_mensaje', { p_registro: registro, p_canal: 'correo', p_plantilla: asunto ? { asunto } : null, p_texto: texto })

// ── EMB5 · El presupuesto ──
/** La empresa del despacho, la de Despacho › Datos e imagen. Una cuenta con las empresas de sus clientes dentro no puede proponer una de ellas para escribir, cobrar o firmar. */
const leerPropia = async (cuenta: string) => (await filas<{ despacho_empresa_id: string | null }>(tabla('accounts').select('despacho_empresa_id').eq('id', cuenta), 'La empresa del despacho'))[0]?.despacho_empresa_id ?? null
export async function leerFormas(cuenta: string): Promise<EmpresaCobro[]> {
  const [l, propia] = await Promise.all([rpc<EmpresaCobro[]>('conta_crm_presupuesto_formas', { p_cuenta: cuenta }), leerPropia(cuenta)])
  return propiaPrimero(l, propia)
}
export const leerPresupuestos = (registro: string) => rpc<Presupuesto[]>('conta_crm_presupuestos', { p_registro: registro })
/** Deja el borrador con su referencia y su enlace. No manda nada. */
export const prepararPresupuesto = (registro: string, empresa: string, concepto: string, lineas: LineaPresupuesto[], forma: Forma) =>
  rpc<Preparado>('conta_crm_presupuesto_preparar_lineas', { p_registro: registro, p_empresa: empresa, p_concepto: concepto, p_lineas: lineas, p_forma: forma })
/** EMB9 · La tarifa del despacho, por empresa: servicios, niveles y paquetes con su precio general de este mes. */
export const leerTarifa = (cuenta: string) => rpc<TarifaEmpresa[]>('conta_crm_tarifa', { p_cuenta: cuenta })
/** Manda justo ese texto. `no_pasa`: ha salido, pero la ficha no ha podido cambiar de paso, y por qué. */
export const mandarPresupuesto = (id: string, canales: readonly ('correo' | 'whatsapp')[], asunto: string, texto: string, paso: string | null) =>
  rpc<{ referencia: string; no_pasa: string | null }>('conta_crm_presupuesto_mandar', { p_presupuesto: id, p_canales: [...canales], p_asunto: asunto, p_texto: texto, p_paso: paso })
export const presupuestoPagado = (id: string, metodo: Metodo) => rpc<void>('conta_crm_presupuesto_pagado', { p_presupuesto: id, p_metodo: metodo })
export const presupuestoSinEfecto = (id: string) => rpc<void>('conta_crm_presupuesto_sin_efecto', { p_presupuesto: id })

// ── EMB7 · Firmar un documento de la ficha ──
const DIAS_FIRMA = 60
export const leerFirmas = (registro: string) => rpc<Firma[]>('conta_crm_firmas', { p_registro: registro })
/** Lee el PDF tal y como está guardado, saca su huella y deja listo su enlace. No manda nada. */
export async function prepararFirma(archivo: { id: string; ruta: string }, empresa: string, titulo: string): Promise<{ id: string; token: string; caduca_at: string }> {
  const almacen = supabase!.storage.from(BUCKET)
  const [pdf, enlace] = await Promise.all([almacen.download(archivo.ruta), almacen.createSignedUrl(archivo.ruta, DIAS_FIRMA * 86_400)])
  if (pdf.error || !pdf.data || enlace.error || !enlace.data) throw new Error('No se ha podido leer el documento. Vuelve a intentarlo.')
  const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await pdf.data.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('')
  return rpc('conta_crm_firma_preparar', { p_archivo: archivo.id, p_empresa: empresa, p_titulo: titulo, p_huella: huella, p_descarga: llaveDe(enlace.data.signedUrl) })
}
export const mandarFirma = (id: string, canales: readonly ('correo' | 'whatsapp')[], asunto: string, texto: string, pasoAlFirmar: string | null) =>
  rpc<{ no_pasa: string | null }>('conta_crm_firma_mandar', { p_firma: id, p_canales: [...canales], p_asunto: asunto, p_texto: texto, p_paso: null, p_paso_al_firmar: pasoAlFirmar })
export const firmaSinEfecto = (id: string) => rpc<void>('conta_crm_firma_sin_efecto', { p_firma: id })

// ── EMB8 · Los formularios ──
export const leerFormularios = (cuenta: string) => rpc<Formulario[]>('conta_crm_formularios', { p_cuenta: cuenta })
export const guardarFormulario = (cuenta: string, f: Record<string, unknown>) => rpc<string>('conta_crm_formulario_guardar', { p_cuenta: cuenta, p: f })
/** El enlace de una ficha: lo que conteste va a ella. Devuelve la ruta, sin el origen. */
export const formularioPara = (formulario: string, registro: string) => rpc<string>('conta_crm_formulario_para', { p_formulario: formulario, p_registro: registro })

// ── EMB9 · Las plantillas de documento ──
export const leerPlantillasDoc = (cuenta: string) => filas<Plantilla>(tabla('conta_crm_documento_plantilla').select('id, nombre, cuerpo, cambiado_at')
  .eq('account_id', cuenta).is('archivado_at', null).order('nombre'), 'Las plantillas de documento')
export const guardarPlantillaDoc = (cuenta: string, x: Record<string, unknown>) => rpc<string>('conta_crm_documento_plantilla_guardar', { p_cuenta: cuenta, p: x })
export async function leerEmpresasDoc(cuenta: string): Promise<EmpresaDoc[]> {
  const pedir = () => tabla('company')
  .select('id, legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, phone, email, logo_path, color').eq('account_id', cuenta).eq('is_active', true)
  // La del despacho se pide aparte: con más de mil empresas, la lista llega cortada.
  const propia = await leerPropia(cuenta)
  const [l, suya] = await Promise.all([filas<EmpresaDoc>(pedir().order('legal_name'), 'Tus empresas'), propia ? filas<EmpresaDoc>(pedir().eq('id', propia), 'La empresa del despacho') : []])
  return [...suya, ...l.filter((x) => x.id !== propia)]
}
/** Quién firma por cada empresa, y su firma. */
export const leerFirmasEmpresa = (cuenta: string) => filas<FirmaEmpresa & { company_id: string }>(tabla('conta_crm_documento_firma').select('company_id, nombre, documento, cargo, imagen').eq('account_id', cuenta), 'La firma de tu empresa')
export const guardarFirmaEmpresa = (empresa: string, x: Record<string, unknown>) => rpc<void>('conta_crm_documento_firma_guardar', { p_empresa: empresa, p: x })
/** La hoja de la empresa: su logo, sus datos y su color, los de Ajustes. La que factura con el modelo de QBO, con su verde. */
export async function leerMembrete(cuenta: string, e: EmpresaDoc): Promise<Membrete> {
  const [{ logoParaPdf, modeloQboDeLaEmpresa }, { emisorQbo }] = await Promise.all([import('@/modules/conta/services/ventasService'), import('../../../../../../supabase/functions/_shared/factura/emisorQbo')])
  const [modelo, firmas] = await Promise.all([modeloQboDeLaEmpresa(cuenta, e.id), leerFirmasEmpresa(cuenta)])
  const m = modelo?.emisor ?? emisorQbo({ ...e }, e.logo_path ? await logoParaPdf(e.logo_path) : null)
  return { nombre: m.nombre, nif: m.nif, direccion: m.direccion, contacto: m.contacto, logo: m.logo, color: colorDeHoja(e.color, !!modelo), firma: firmas.find((f) => f.company_id === e.id) ?? null }
}
/** El recuadro del cliente: su dirección si ya es cliente; si no, cómo localizarlo. */
export async function leerClienteDoc(f: Pick<Prospecto, 'titulo' | 'nif' | 'correo' | 'telefono' | 'party_id'>): Promise<ClienteDoc> {
  const [c] = f.party_id ? await filas<{ legal_name: string | null; fiscal_street: string | null; fiscal_postal_code: string | null; fiscal_city: string | null }>(tabla('customer_fiscal').select('legal_name, fiscal_street, fiscal_postal_code, fiscal_city').eq('party_id', f.party_id).limit(1), 'Su dirección') : []
  const direccion = c ? [c.fiscal_street, [c.fiscal_postal_code, c.fiscal_city].filter(Boolean).join(' ')].filter((x): x is string => !!x) : []
  return { nombre: c?.legal_name || f.titulo, nif: f.nif, lineas: direccion.length ? direccion : [f.telefono, f.correo].filter((x): x is string => !!x) }
}
/** El último presupuesto mandado que sigue valiendo, con sus líneas; null si no hay. */
export async function leerPresupuestoDoc(registro: string): Promise<(PresupuestoDoc & { company_id: string }) | null> {
  const l = await filas<PresupuestoDoc & { company_id: string }>(tabla('conta_crm_presupuesto').select('company_id, concepto, importe_cent, lineas, enviado_at')
    .eq('registro_id', registro).in('estado', ['enviado', 'pagado']).order('enviado_at', { ascending: false }).limit(1), 'Su presupuesto')
  return l[0] ? { ...l[0], lineas: l[0].lineas ?? [] } : null
}

// ── EMB10 · El mismo correo a muchos clientes ──
export const aQuienVa = (cuenta: string, a: Publico) => rpc<AQuien[]>('conta_crm_envio_a_quien', { p_cuenta: cuenta, p: a })
export const mandarEnvio = (cuenta: string, x: Record<string, unknown>) => rpc<{ id: string; van: number; repetido: boolean }>('conta_crm_envio_mandar', { p_cuenta: cuenta, p: x })
export const accionEnvio = (id: string, que: 'parar' | 'seguir' | 'cancelar') => rpc<string>('conta_crm_envio_accion', { p_envio: id, p_que: que })
export const leerEnvios = (cuenta: string) => rpc<{ bajas: number; envios: Envio[] }>('conta_crm_envios', { p_cuenta: cuenta })
export const leerEnvio = (id: string) => rpc<DetalleEnvio>('conta_crm_envio_detalle', { p_envio: id })

// ── EMB11 · Las citas ──
/** CHW1 · El chat de la web. */
export const leerChatsWeb = (cuenta: string) => rpc<ChatWeb[]>('conta_crm_chats_web', { p_cuenta: cuenta })
export const guardarChatWeb = (cuenta: string, x: Record<string, unknown>) => rpc<string>('conta_crm_chat_web_guardar', { p_cuenta: cuenta, p: x })
export const leerAgendas = (cuenta: string) => rpc<Agenda[]>('conta_crm_agendas', { p_cuenta: cuenta })
export const guardarAgenda = (cuenta: string, x: Record<string, unknown>) => rpc<string>('conta_crm_agenda_guardar', { p_cuenta: cuenta, p: x })
export const leerCitas = (cuenta: string, desde: string, hasta: string) => rpc<Cita[]>('conta_crm_citas', { p_cuenta: cuenta, p_desde: desde, p_hasta: hasta })
/** Pone, cambia o anula una. Si esa persona está ocupada no la pone, y dice en qué. */
export const guardarCita = (cuenta: string, x: Record<string, unknown>) => rpc<{ id: string; correo: boolean } | { ocupada: string }>('conta_crm_cita_guardar', { p_cuenta: cuenta, p: x })
export const miCalendario = (cuenta: string, x: { url?: string; quitar?: boolean; enlace_nuevo?: boolean } = {}) => rpc<MiCalendario>('conta_crm_calendario_mio', { p_cuenta: cuenta, p: x })
