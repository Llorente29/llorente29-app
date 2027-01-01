// src/modules/conta/crm/contrato/contrato.ts
//
// Qué se ve al entrar en una pantalla según lo que la cuenta tiene contratado. Núcleo puro (SegunContrato.tsx lo pinta).

import { CONTA, rutaConta } from '@/config/navegacion'
import type { CuentaDelCrm } from '@/modules/conta/crm/useCrmEnElMenu'

export type LoQueSeVe = 'pantalla' | 'hoy' | 'sin-crm' | 'sin-conta'

const dentroDe = (camino: string, ruta: string) => camino === ruta || camino.startsWith(`${ruta}/`)

export function loQueSeVe(de: 'crm' | 'conta', camino: string, cuenta: Pick<CuentaDelCrm, 'contratado' | 'soloCrm'> | null): LoQueSeVe {
  if (!cuenta) return 'pantalla'
  if (de === 'crm') return cuenta.contratado ? 'pantalla' : 'sin-crm'
  if (!cuenta.soloCrm) return 'pantalla'
  const c = camino.replace(/\/+$/, '')
  // Entrar en Sumied lleva al Inicio, que es de la contabilidad: con solo el CRM, su entrada es Hoy.
  if (c === rutaConta(CONTA.rutas.inicio)) return 'hoy'
  return dentroDe(c, rutaConta('ajustes')) ? 'pantalla' : 'sin-conta'
}
