// src/modules/conta/inicio/modulos/obligaciones/datos.ts
//
// D5 · Lo que lee el Inicio de Obligaciones: SOLO LEE, lo mismo que sus pantallas.
//   · El calendario de Impuestos de la empresa activa (conta_impuesto_calendario).
//   · En una asesoría, «Clientes del despacho» del trimestre cuyo plazo viene (conta_despacho_trimestre).

import { leerCalendario } from '@/modules/conta/services/impuestosService'
import { leerTrimestre } from '@/modules/conta/services/despachoService'
import type { Calendario } from '@/modules/conta/impuestos/calendario'
import type { TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import { trimestreQueVence } from './vista'

export const leerObligaciones = (companyId: string): Promise<Calendario> => leerCalendario(companyId)

export function leerClientesObligaciones(accountId: string, hoy: string): Promise<TrimestreDespacho> {
  const t = trimestreQueVence(hoy)
  return leerTrimestre(accountId, t.ejercicio, t.periodo)
}
