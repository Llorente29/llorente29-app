// src/modules/conta/services/hoyDespachoService.ts
//
// Paso 2 de Sumied (20/12) · Lo que lee «Hoy» del despacho: lo de CADA empresa activa de la cuenta, con las mismas
// lecturas que el Inicio de siempre y el menú (regla 31, la misma vara): conta_pendientes (leerPendientes), lo hecho
// desde ayer (hechoDesdeAyer) y el perfil fiscal (perfilFiscal → avisosDeImpuestos).
//
// 26/12 · De una vez, por cuenta (hoyEmpresasService: conta_hoy_empresas). Si la función aún no está en esa base, empresa a
// empresa como antes, de cuatro en cuatro. Una parte que falla en una empresa queda en null y la pantalla lo dice; no tira
// el resto.

import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { leerHoyEmpresas } from '@/modules/conta/services/hoyEmpresasService'
import { ayerEnMadrid, hechoDesdeAyer, perfilesFiscales, perfilFiscal } from '@/modules/conta/services/inicioService'
import { avisosDeImpuestos } from '@/modules/conta/lib/plazosImpuestos'
import type { EmpresaHoy } from '@/modules/conta/hoy/hoyDespacho'
import { FRESCA_MS, guardar, leerGuardada } from '@/modules/conta/hoy/lecturaGuardada'

const A_LA_VEZ = 4
/** Dos semanas, como «Vence en las próximas dos semanas» del lienzo. */
export const DIAS_VENCIMIENTOS = 14

const aviso = (que: string) => (e: unknown) => { console.error(`[hoy] no se ha podido leer ${que}`, e); return null }

async function leerEmpresa(e: { id: string; nombre: string }, hoy: string, desde: string): Promise<EmpresaHoy> {
  const [pendientes, hecho, perfil] = await Promise.all([
    leerPendientes(e.id),   // ya devuelve null si no puede
    hechoDesdeAyer(e.id, desde).catch(aviso(`lo hecho en ${e.id}`)),
    // undefined: no se ha podido leer (null es «aún no tiene perfil fiscal»).
    perfilFiscal(e.id).catch((x: unknown) => { aviso(`el perfil fiscal de ${e.id}`)(x); return undefined }),
  ])
  return {
    id: e.id, nombre: e.nombre, pendientes, hecho,
    // Sin perfil fiscal todavía: no presenta nada que sepamos (como el Inicio de siempre). Sin poder leerlo: null.
    avisos: perfil === null ? [] : perfil === undefined ? null : avisosDeImpuestos(perfil, hoy, DIAS_VENCIMIENTOS),
  }
}

/** Lo de todas las empresas, en su orden. */
export async function leerHoyDespacho(cuenta: string | null, empresas: readonly { id: string; nombre: string }[], hoy: string, alAvanzar?: (leidas: number) => void): Promise<EmpresaHoy[]> {
  const desde = ayerEnMadrid(hoy)
  const ids = empresas.map((e) => e.id)
  const deUnaVez = cuenta && ids.length > 0 ? await leerHoyEmpresas(cuenta, ids, desde, true, alAvanzar).catch(aviso('lo de todas las empresas')) : null
  if (deUnaVez) {
    const perfiles = await perfilesFiscales(ids).catch(aviso('los perfiles fiscales'))
    return empresas.map((e) => {
      const suyo = deUnaVez.get(e.id)
      const perfil = perfiles?.get(e.id)
      return {
        id: e.id, nombre: e.nombre, pendientes: suyo?.pendientes ?? null, hecho: suyo?.hecho ?? null,
        avisos: !perfiles ? null : perfil ? avisosDeImpuestos(perfil, hoy, DIAS_VENCIMIENTOS) : [],
      }
    })
  }
  const fuera: EmpresaHoy[] = new Array(empresas.length)
  let siguiente = 0
  let hechas = 0
  const obrero = async () => {
    while (siguiente < empresas.length) {
      const i = siguiente++
      fuera[i] = await leerEmpresa(empresas[i], hoy, desde)
      hechas++; alAvanzar?.(hechas)
    }
  }
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, empresas.length) }, obrero))
  return fuera
}

/**
 * 30/12 · Lo mismo con la última lectura guardada en el navegador (de esta persona y esta cuenta, de hoy y de estas empresas):
 * la enseña al momento con su hora (`alTenerGuardada`) y solo lee de nuevo si tiene más de dos minutos, tras una espera al azar de
 * hasta 4 s para que varias pestañas recargadas a la vez no pidan juntas. `desdeCero`: «Volver a intentarlo», sin lo guardado.
 * Devuelve lo leído y la hora de lo guardado si es lo que se enseña (null: es de ahora).
 */
export async function leerHoyConGuardada(
  persona: string | null | undefined, cuenta: string | null, empresas: readonly { id: string; nombre: string }[], hoy: string,
  opciones: { alAvanzar?: (leidas: number) => void; alTenerGuardada?: (empresas: EmpresaHoy[], at: number) => void; desdeCero?: boolean; espera?: () => Promise<void> } = {},
): Promise<{ empresas: EmpresaHoy[]; deHora: number | null }> {
  const ids = empresas.map((e) => e.id).join(',')
  const g = opciones.desdeCero ? null : leerGuardada<EmpresaHoy[]>(persona, cuenta, hoy, ids)
  if (g) {
    opciones.alTenerGuardada?.(g.datos, g.at)
    if (Date.now() - g.at < FRESCA_MS) return { empresas: g.datos, deHora: g.at }
    await (opciones.espera ?? (() => new Promise<void>((ok) => setTimeout(ok, Math.random() * 4000))))()
  }
  const r = await leerHoyDespacho(cuenta, empresas, hoy, opciones.alAvanzar)
  // Solo se guarda lo que se ha podido contar de alguna empresa: un fallo entero no pisa la última lectura buena.
  if (r.some((e) => e.pendientes !== null)) guardar(persona, cuenta, hoy, ids, r)
  return { empresas: r, deHora: null }
}
