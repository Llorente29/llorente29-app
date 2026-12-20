// src/modules/conta/services/hoyDespachoService.ts
//
// Paso 2 de Sumied (20/12) · Lo que lee «Hoy» del despacho: lo de CADA empresa activa de la cuenta, con las mismas
// lecturas que el Inicio de siempre y el menú (regla 31, la misma vara): conta_pendientes (leerPendientes), lo hecho
// desde ayer (hechoDesdeAyer) y el perfil fiscal (perfilFiscal → avisosDeImpuestos). Nada nuevo en la base.
//
// Empresa a empresa, de cuatro en cuatro para no ahogar la base. Una parte que falla en una empresa queda en null y la
// pantalla lo dice; no tira el resto. Si un despacho crece hasta que esto se note, el siguiente paso es una función de
// la base que lo sume por cuenta (con su tanda): la forma de lo devuelto (EmpresaHoy) no cambia.

import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { ayerEnMadrid, hechoDesdeAyer, perfilFiscal } from '@/modules/conta/services/inicioService'
import { avisosDeImpuestos } from '@/modules/conta/lib/plazosImpuestos'
import type { EmpresaHoy } from '@/modules/conta/hoy/hoyDespacho'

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
export async function leerHoyDespacho(empresas: readonly { id: string; nombre: string }[], hoy: string): Promise<EmpresaHoy[]> {
  const desde = ayerEnMadrid(hoy)
  const fuera: EmpresaHoy[] = new Array(empresas.length)
  let siguiente = 0
  const obrero = async () => {
    while (siguiente < empresas.length) {
      const i = siguiente++
      fuera[i] = await leerEmpresa(empresas[i], hoy, desde)
    }
  }
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, empresas.length) }, obrero))
  return fuera
}
