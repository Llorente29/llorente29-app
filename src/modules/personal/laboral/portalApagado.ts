// POR1a (27/12/2026). En una cuenta con marca (Sumied, todas las empresas
// cliente en la misma cuenta) el portal del trabajador está apagado: la base
// deja su perfil inactivo (trg_por1a_cerrojo) hasta que exista el muro. Las
// pantallas no enseñan usuario, contraseña ni enlace como si ya valieran.
// En Folvy (cuenta sin marca) no cambia nada.

import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { useProductoLaboral } from './productoLaboral'

export const PORTAL_APAGADO = 'El portal de esta empresa está apagado'
export const ALTA_SIN_PORTAL = 'Dado de alta. Podrá entrar cuando se encienda el portal de su empresa.'

/** `account` sin leer todavía (null) cuenta como apagado: mejor no enseñar un acceso que aún no vale. */
export function portalApagado(sumied: boolean, account: { product_brand?: string | null } | null | undefined): boolean {
  return sumied && (!account || !!account.product_brand)
}

export function usePortalApagado(): boolean {
  const { sumied } = useProductoLaboral()
  const { account } = useFeatureGate()
  return portalApagado(sumied, account)
}
