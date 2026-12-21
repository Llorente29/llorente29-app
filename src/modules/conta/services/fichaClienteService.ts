// src/modules/conta/services/fichaClienteService.ts
//
// Sumied (21/12) · Lo que lee la ficha del cliente (fichaCliente/FichaClientePage.tsx): lo de UNA empresa, con las mismas
// lecturas que Hoy (conta_pendientes, lo hecho desde ayer, el perfil fiscal) y la Bandeja (leerBandeja). Nada nuevo en la
// base. Una parte que falla queda en null y la pantalla lo dice; no tira el resto.
//
// Las cifras de arriba (bancos, te deben y debes, IVA) las lee la pantalla con useLeer, como el Inicio de una empresa
// (inicio/piel/InicioPiel.tsx): leerSaldoBancos, leerSaldosTerceros e ivaDelTrimestre.

import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { ayerEnMadrid, hechoDesdeAyer, perfilFiscal } from '@/modules/conta/services/inicioService'
import { leerBandeja } from '@/modules/conta/services/bandejaService'
import { avisosDeImpuestos } from '@/modules/conta/lib/plazosImpuestos'
import { DIAS_IMPUESTOS, type LeidoCliente } from '@/modules/conta/fichaCliente/fichaCliente'

const aviso = (que: string) => (e: unknown) => { console.error(`[ficha del cliente] no se ha podido leer ${que}`, e); return null }

export async function leerFichaCliente(accountId: string, e: { id: string; nombre: string }, hoy: string): Promise<LeidoCliente> {
  const [pendientes, hecho, perfil, bandeja] = await Promise.all([
    leerPendientes(e.id),   // ya devuelve null si no puede
    hechoDesdeAyer(e.id, ayerEnMadrid(hoy)).catch(aviso(`lo hecho en ${e.id}`)),
    // undefined: no se ha podido leer (null es «aún no tiene perfil fiscal»).
    perfilFiscal(e.id).catch((x: unknown) => { aviso(`el perfil fiscal de ${e.id}`)(x); return undefined }),
    leerBandeja(accountId, [e], hoy).then((r) => r[0]),
  ])
  return {
    pendientes, hecho, bandeja,
    avisos: perfil === null ? [] : perfil === undefined ? null : avisosDeImpuestos(perfil, hoy, DIAS_IMPUESTOS),
  }
}
