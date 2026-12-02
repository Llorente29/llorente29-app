// src/modules/conta/services/recobroService.ts
//
// R24 · paso 3 · Lo que lee y escribe la pantalla de los impagados (el recobro) y su bloque de Ajustes › Cobros. La base
// lo comprueba todo otra vez (el interruptor, el TPV, el Gmail de la empresa, lo pagado por otra vía, el correo de la ficha,
// cuántos avisos van): aquí solo se lee y se pide. El envío de cada aviso lo hace el servidor (conta-recobro-avisar), uno a uno y con la sesión de quien confirma.

import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'
import type { Parada } from '../../../../supabase/functions/_shared/cobros/recobro'

type Fila = Record<string, unknown>

export type EstadoRecibo = 'devuelto' | 'reclamado' | 'pagado' | 'incobrable'

export interface AvisoHecho { n: number; de: number; estado: 'enviando' | 'enviado' | 'fallo'; el: string; at: string; quien: string | null; para: string; motivo: string | null; aMano: boolean }

export interface ReciboImpagado {
  id: string
  partyId: string
  cliente: string
  mes: string
  estado: EstadoRecibo
  devueltoCent: number
  /** Lo ya pagado por otra vía (transferencia, traspaso o tarjeta, casados en el recibo): no es deuda. */
  otraViaCent: number
  /** Por dónde («transferencia», «traspaso»…) y el último día, si lo hay. */
  otraVia: string | null
  otraViaEl: string | null
  sinCargo: boolean
  devueltoEl: string | null
  motivo: string | null
  correo: string | null
  correoVale: boolean
  parada: Exclude<Parada, 'pagado' | null> | null
  paradaPor: string | null
  avisos: AvisoHecho[]
  enlace: { estado: 'abierto' | 'banco_dice_pagado' | 'pagado'; totalCent: number; bancoDiceAt: string | null; pagadoAt: string | null; pagadoRef: string | null } | null
}

export interface AjustesRecobroBase {
  cadaDias: number
  avisos: number
  reclamarSolo: boolean
  reclamarSoloAt: string | null
  reclamarSoloPor: string | null
  asunto: string | null
  cuerpo: string | null
  cambiadoAt: string | null
  cambiadoPor: string | null
}

export interface DatosRecobro {
  hoy: string
  empresa: string
  empresaCorreo: string | null
  esAdmin: boolean
  ajustes: AjustesRecobroBase
  /** null: hay TPV. Si no, la frase para la pantalla. */
  faltaTpv: string | null
  /** null: el Gmail de la empresa (el de las facturas) está conectado y comprobado. Si no, la frase para la pantalla. */
  faltaGmail: string | null
  /** La dirección desde la que salen los avisos: la misma de las facturas. */
  gmailDesde: string | null
  recibos: ReciboImpagado[]
}

const s = (x: unknown) => (x === null || x === undefined ? null : String(x))

export function deLaBase(r: Fila): DatosRecobro {
  const a = (r.ajustes ?? {}) as Fila
  return {
    hoy: String(r.hoy ?? ''), empresa: String(r.empresa ?? ''), empresaCorreo: s(r.empresa_correo), esAdmin: r.es_admin === true, faltaTpv: s(r.falta_tpv),
    faltaGmail: s(r.falta_gmail), gmailDesde: s(r.gmail_desde),
    ajustes: {
      cadaDias: Number(a.cada_dias ?? 3), avisos: Number(a.avisos ?? 3), reclamarSolo: a.reclamar_solo === true, reclamarSoloAt: s(a.reclamar_solo_at),
      reclamarSoloPor: s(a.reclamar_solo_por), asunto: s(a.asunto), cuerpo: s(a.cuerpo), cambiadoAt: s(a.cambiado_at), cambiadoPor: s(a.cambiado_por),
    },
    recibos: ((r.recibos ?? []) as Fila[]).map((x) => {
      const e = x.enlace as Fila | null
      return {
        id: String(x.id), partyId: String(x.party_id), cliente: String(x.cliente ?? ''), mes: String(x.mes ?? ''), estado: String(x.estado) as EstadoRecibo,
        devueltoCent: Number(x.devuelto_cent ?? 0), otraViaCent: Number(x.otra_via_cent ?? 0), otraVia: s(x.otra_via), otraViaEl: s(x.otra_via_el), sinCargo: x.sin_cargo === true, devueltoEl: s(x.devuelto_el), motivo: s(x.motivo),
        correo: s(x.correo), correoVale: x.correo_vale === true,
        parada: (x.parada === 'dice_que_ha_pagado' || x.parada === 'pausado') ? x.parada : null, paradaPor: s(x.parada_por),
        avisos: ((x.avisos ?? []) as Fila[]).map((v) => ({
          n: Number(v.n), de: Number(v.de), estado: String(v.estado) as AvisoHecho['estado'], el: String(v.el ?? ''), at: String(v.at ?? ''), quien: s(v.quien),
          para: String(v.para ?? ''), motivo: s(v.motivo), aMano: v.a_mano === true,
        })),
        enlace: e ? { estado: String(e.estado) as 'abierto' | 'banco_dice_pagado' | 'pagado', totalCent: Number(e.total_cent ?? 0), bancoDiceAt: s(e.banco_dice_at), pagadoAt: s(e.pagado_at), pagadoRef: s(e.pagado_ref) } : null,
      }
    }),
  }
}

export async function leerRecobro(companyId: string): Promise<DatosRecobro> {
  return deLaBase(await rpc<Fila>('conta_recobro_leer', { p_company: companyId }))
}

export async function guardarAjustesRecobro(companyId: string, cadaDias: number, avisos: number, asunto: string, cuerpo: string, quien: string | null): Promise<{ frase: string }> {
  return rpc<{ frase: string }>('conta_recobro_ajustes_guardar', { p_company: companyId, p_cada_dias: cadaDias, p_avisos: avisos, p_asunto: asunto, p_cuerpo: cuerpo, p_quien_nombre: quien })
}

export async function cambiarReclamarSolo(companyId: string, encendido: boolean, quien: string | null): Promise<{ frase: string }> {
  return rpc<{ frase: string }>('conta_recobro_reclamar_solo', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
}

export async function pararRecobro(reciboId: string, parada: 'dice_que_ha_pagado' | 'pausado' | null, quien: string | null): Promise<{ frase: string }> {
  return rpc<{ frase: string }>('conta_recobro_parar', { p_recibo: reciboId, p_parada: parada, p_quien_nombre: quien })
}

export async function darIncobrable(reciboId: string, quien: string | null): Promise<{ frase: string }> {
  return rpc<{ frase: string }>('conta_recobro_incobrable', { p_recibo: reciboId, p_quien_nombre: quien })
}

/** Mandar UN aviso ya confirmado. Nunca lanza: dice qué ha pasado, en palabras. */
export interface AvisoEnviado { enviado: boolean; texto: string; limite?: boolean; reconectar?: boolean }

export async function enviarAviso(reciboId: string, aMano: boolean, quien: string | null): Promise<AvisoEnviado> {
  if (!supabase) return { enviado: false, texto: 'No se ha enviado: no hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-recobro-avisar', { body: { recibo: reciboId, a_mano: aMano, quien, origen: window.location.origin } })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as AvisoEnviado
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const b = await ctx.clone().json().catch(() => null) as Fila | null
    if (b?.texto) return { enviado: false, texto: String(b.texto) }
    if (b?.error) return { enviado: false, texto: `No se ha enviado: ${String(b.error)}` }
    if (ctx.status === 404) return { enviado: false, texto: 'No se ha enviado: el envío de avisos aún no está publicado en este entorno.' }
  }
  return { enviado: false, texto: `No se ha enviado: ${error?.message ?? 'el envío no ha contestado'}.` }
}
