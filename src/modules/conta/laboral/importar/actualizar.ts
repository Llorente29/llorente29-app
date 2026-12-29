// src/modules/conta/laboral/importar/actualizar.ts
//
// LAB3f · «Actualizar con Cegid»: lo que habla con la base (lab_cegid_*) y las cuentas de la pantalla. La vuelta la hace el servidor
// (conta-laboral-actualizar); aquí solo se pide, se mira cómo va y se dice sí o no a quien queda por revisar.

import { supabase } from '@/lib/supabase'
import type { CuentaEmpresa, PorRevisar } from '../../../../../supabase/functions/_shared/erp10LaboralLote.ts'
import { mensajeDeListado, type Deshecho } from './listadoService'

export interface EmpresaVuelta {
  id: string; codigo: string; nombre: string
  estado: 'pendiente' | 'hecha' | 'sin_nadie' | 'fallo' | 'deshecha'
  motivo: string | null
  /** De la última vez que se leyó bien. */
  cuenta: CuentaEmpresa | null
  hecha_en: string | null
  /** Sus lotes ya traídos, del más nuevo al más antiguo: así se deshacen. */
  traidos: string[]
}
export interface PersonaPorRevisar { empresa: string; codigo: number; que: PorRevisar['que']; motivo: string | null; nombre: string | null; alta: string | null; baja: string | null
  /** Ya se ha dicho si se trae o no, y falta que el servidor lo ponga. */
  dicho: boolean }
export interface EstadoCegid {
  conexion: boolean
  /** En la cuenta de un cliente: el despacho que lleva sus empresas y actualiza a sus trabajadores cada mañana. */
  lo_lleva?: string | null
  /** false de 23:55 a 7:00: a esas horas no se lee Cegid. */
  abre: boolean
  vuelta: { pedida_en: string; acabada_en: string | null; automatica: boolean; cada_dia: boolean; espera_hasta: string | null } | null
  empresas: EmpresaVuelta[]
  /** Quien espera un sí o un no, y ('no') a quien se ha dicho que no. */
  revisar: PersonaPorRevisar[]
}

async function llamar<T>(nombre: string, args: object = {}): Promise<T> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  // Las lab_cegid_* aún no están en database.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)(nombre, args)
  if (error) throw new Error(mensajeDeListado(error))
  return data as T
}

export const leerEstadoCegid = () => llamar<EstadoCegid>('lab_cegid_estado')
/** Pide la vuelta entera. false: ya había una en marcha. */
export const actualizarConCegid = () => llamar<boolean>('lab_cegid_actualizar')
export const ponerCadaDia = (si: boolean) => llamar<boolean>('lab_cegid_cada_dia', { p_si: si })
export const decidirPersona = (p: PersonaPorRevisar, traer: boolean) => llamar<null>('lab_cegid_decidir', { p_empresa: p.empresa, p_codigo: p.codigo, p_traer: traer })

/** Deshace una lectura ya traída. Vale también si la empresa tiene su propia cuenta y quien pulsa la administra. */
export const deshacerTraido = (lote: string) => llamar<Deshecho>('lab_cegid_deshacer', { p_lote: lote })

export interface ResumenVuelta {
  /** personas = enSumied + revisar + noTraer. */
  personas: number; enSumied: number; revisar: number; noTraer: number
  deAlta: number; deBaja: number
  /** Lo que ha entrado en esta vuelta. */
  nuevas: number; completadas: number; contratos: number
  otroContrato: number; situacion: number; sinCentro: number; conAviso: number; repetidas: number
  /** empresas = conGente + sinNadie + fallos + pendientes + deshechas. */
  empresas: number; conGente: number; sinNadie: number; fallos: number; pendientes: number; deshechas: number
  /** Qué trae Cegid vacío o a cero, y a cuántas personas. */
  vacios: Record<string, number>
  enMarcha: boolean
}

export function resumenDeVuelta(e: EstadoCegid): ResumenVuelta {
  const r: ResumenVuelta = {
    personas: 0, enSumied: 0, revisar: 0, noTraer: 0, deAlta: 0, deBaja: 0, nuevas: 0, completadas: 0, contratos: 0, otroContrato: 0, situacion: 0, sinCentro: 0, conAviso: 0, repetidas: 0,
    empresas: e.empresas.length, conGente: 0, sinNadie: 0, fallos: 0, pendientes: 0, deshechas: 0, vacios: {}, enMarcha: !!e.vuelta && !e.vuelta.acabada_en,
  }
  const desde = e.vuelta ? Date.parse(e.vuelta.pedida_en) : 0
  for (const x of e.empresas) {
    if (x.estado === 'hecha') r.conGente++
    else if (x.estado === 'sin_nadie') r.sinNadie++
    else if (x.estado === 'fallo') r.fallos++
    else if (x.estado === 'deshecha') r.deshechas++
    else r.pendientes++
    const c = x.cuenta
    // Una que falla o espera su turno conserva lo de la última vez; de una deshecha ya no hay nadie.
    if (!c || x.estado === 'deshecha') continue
    r.personas += c.personas; r.enSumied += c.crear + c.completar + c.igual; r.revisar += c.revisar; r.noTraer += c.noTraer
    r.deAlta += c.deAlta; r.deBaja += c.deBaja; r.otroContrato += c.otroContrato; r.situacion += c.situacion; r.sinCentro += c.sinCentro; r.conAviso += c.conAviso ?? 0; r.repetidas += c.repetidas ?? 0
    for (const [que, n] of Object.entries(c.vacios)) r.vacios[que] = (r.vacios[que] ?? 0) + n
    if (x.hecha_en && Date.parse(x.hecha_en) >= desde) {
      const n = c.entran ?? c
      r.nuevas += n.crear; r.completadas += n.completar; r.contratos += n.contratos
    }
  }
  return r
}
