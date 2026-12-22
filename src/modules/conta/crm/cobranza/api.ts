// src/modules/conta/crm/cobranza/api.ts
//
// CBV1 · Lo que la cobranza viva pide a la base (20261218T0030). Lee si una tarea es de cobranza y su lista, y (CBV2, 20261218T1030) apunta y lee las gestiones de cada cliente.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { enlaceArchivo, subirArchivo } from '@/modules/conta/crm/tareas/api'
import type { GestionBase, ListaBase, TipoGestion } from '@/modules/conta/crm/cobranza/modelo'
import { enviarAviso, leerRecibos, type ResultadoAviso } from '@/modules/conta/facturacion/recibos/datos'
import { construirFilas, type FilaRecibo } from '@/modules/conta/facturacion/recibos/modelo'
import { motivoDelCliente } from '@/modules/conta/crm/cobranza/llamada'
import type { Camino } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { filaDelCliente, mesesAMirar, MESES_COMO_MUCHO, type Eleccion, type PedidoReclamo } from '@/modules/conta/crm/cobranza/reclamar'

export interface CobranzaMes { id: string; mes: string; responsable_id: string }

/** La fila de cobranza de una tarea, o null si la tarea no es de cobranza. */
export async function cobranzaDeTarea(tareaId: string): Promise<CobranzaMes | null> {
  const { data, error } = await tabla('conta_crm_cobranza_mes').select('id, mes, responsable_id').eq('tarea_id', tareaId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as CobranzaMes | null) ?? null
}

export const listaCobranza = (tareaId: string) => rpc<ListaBase>('conta_crm_cobranza_lista', { p_tarea: tareaId })

/** CBV2 · El historial de gestiones de la tarea (todos los clientes), la más reciente primero. */
export const gestionesCobranza = (tareaId: string) => rpc<GestionBase[]>('conta_crm_cobranza_gestiones', { p_tarea: tareaId })

export interface NuevaGestion {
  tareaId: string
  partyId: string
  tipo: TipoGestion
  /** AAAA-MM-DD: solo en la promesa. */
  fecha?: string
  /** CBV4 · Solo en la promesa: lo que promete pagar, en céntimos. Vacío: lo que debe. */
  importeCent?: number
  archivoId?: string
  nota?: string
}

/**
 * CBV2 · Apunta una gestión. Solo es una marca del CRM: no apunta ningún cobro ni toca Recibos y cobros.
 * CBV4 · Una promesa va por conta_crm_cobranza_promesa_guardar (con su importe en céntimos; vacío = lo que debe).
 */
export const apuntarGestion = (g: NuevaGestion) =>
  g.tipo === 'promesa'
    ? rpc<{ id: string; tipo: TipoGestion; cliente: string }>('conta_crm_cobranza_promesa_guardar', {
        p_tarea: g.tareaId, p_party: g.partyId, p_fecha: g.fecha ?? null, p_importe_cent: g.importeCent ?? null, p_nota: g.nota ?? null,
      })
    : rpc<{ id: string; tipo: TipoGestion; cliente: string }>('conta_crm_cobranza_gestion_guardar', {
        p_tarea: g.tareaId, p_party: g.partyId, p_tipo: g.tipo, p_fecha: g.fecha ?? null, p_archivo: g.archivoId ?? null, p_nota: g.nota ?? null,
      })

/** CBV2 · Sube el justificante (imagen o PDF) a la tarea y apunta la gestión «justificante» con ese archivo. */
export async function subirJustificante(cuenta: string, g: { tareaId: string; partyId: string; archivo: File; nota?: string }) {
  const archivoId = await subirArchivo(cuenta, 'tarea', g.tareaId, g.archivo)
  return apuntarGestion({ tareaId: g.tareaId, partyId: g.partyId, tipo: 'justificante', archivoId, nota: g.nota })
}

export const enlaceJustificante = enlaceArchivo

/** CBV3 · Lo que «Reclamar» sabe antes de enviar: la fila de Recibos y cobros del cliente y si se puede reclamar solo. */
export interface ParaReclamar { eleccion: Eleccion; reclamarSolo: boolean; mes: string; /** RS2 · El motivo y el camino más graves de todo lo que debe, haya uno o varios recibos por reclamar. */ motivo?: { camino: Camino | null; texto: string | null } }

/**
 * CBV3 · La fila de Recibos y cobros del cliente, leída y construida IGUAL que esa pantalla (leerRecibos + construirFilas
 * y el correo de GoCardless o Bitrix24 si su ficha no tiene), del mes de hoy hacia atrás hasta el de su deuda más antigua.
 * Solo lee.
 */
export async function leerParaReclamar(empresa: string, partyId: string, hoy: string, dias: number): Promise<ParaReclamar> {
  let reclamarSolo = false
  for (const mes of mesesAMirar(hoy, dias)) {
    const datos = await leerRecibos(empresa, mes)
    reclamarSolo = !!datos.impagados.ajustes.reclamar_solo
    const filas: FilaRecibo[] = construirFilas(datos.recibos, datos.impagados, datos.despacho, datos.sinFichaAntes).map((f) => {
      const o = !f.correo && f.partyId ? datos.correosOtros?.get(f.partyId) : undefined
      return o?.correo ? { ...f, correo: o.correo, correoDe: o.de } : f
    })
    const e = filaDelCliente(filas, partyId)
    if (e) return { eleccion: e, reclamarSolo, mes, motivo: motivoDelCliente(filas, partyId) }
  }
  return { eleccion: { fila: null, porque: `No sale en Recibos y cobros con nada que reclamar en los últimos ${MESES_COMO_MUCHO} meses: búscalo allí.` }, reclamarSolo, mes: hoy.slice(0, 7) }
}

/**
 * CBV3 · Manda el aviso con el sistema de Recibos y cobros (conta-recobro-enviar, con la sesión de quien pulsa), con lo
 * mismo que «Reclamar ahora». Si sale, apunta la gestión «carta» con el texto del envío. Nunca lanza por el envío: dice
 * qué ha pasado. Si el aviso sale y la gestión no se apunta, lo dice también.
 */
export async function reclamar(tareaId: string, partyId: string, p: PedidoReclamo): Promise<ResultadoAviso & { apuntada: boolean; fallo?: string }> {
  const r = await enviarAviso({ recibo: p.recibo, tipo: 'aviso', prueba: false, aMano: true, importeCent: p.importeCent, referencia: p.referencia, quien: null, situacion: false })
  if (!r.enviado) return { ...r, apuntada: false }
  try {
    await apuntarGestion({ tareaId, partyId, tipo: 'carta', nota: r.texto.slice(0, 2000) })
    return { ...r, apuntada: true }
  } catch (e) {
    return { ...r, apuntada: false, fallo: (e as Error).message }
  }
}

/** CBV3 · El ajuste de la cobranza de fin de mes de la cuenta y si quien mira puede cambiarlo (_conta_crm_admin_de). */
export interface AjusteCobranza { encendida: boolean; dias_vence: number; cambiado_at: string | null; puede_cambiar: boolean }
export const leerAjusteCobranza = (cuenta: string) => rpc<AjusteCobranza>('conta_crm_cobranza_ajuste_leer', { p_cuenta: cuenta })
export const guardarAjusteCobranza = (cuenta: string, encendida: boolean, dias: number) =>
  rpc<{ encendida: boolean; dias_vence: number }>('conta_crm_cobranza_ajuste_guardar', { p_cuenta: cuenta, p_encendida: encendida, p_dias: dias })

/** CBV3 · Lo que contesta generar la cobranza del mes (idempotente). */
export interface Generada {
  mes: string; responsables: number; creadas: number; ya_estaban: number; sin_deuda: number
  /** CRMCSR · Los clientes con deuda que no tienen responsable y van a la tarea «Sin responsable». */
  sin_responsable?: { clientes: number; tarea_id: string | null; creada: boolean }
}
export const generarCobranza = (cuenta: string) => rpc<Generada>('conta_crm_cobranza_generar', { p_cuenta: cuenta, p_mes: null })
