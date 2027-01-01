// src/modules/conta/crm/useCrmEnElMenu.ts
//
// CRM07 · Dónde vive el interruptor «el CRM en el menú» (menu.ts dice qué vale): en el perfil de la persona
// (user_metadata, `sumied_crm`), copiado en este navegador para que el menú no parpadee al entrar. Y si la cuenta lo tiene
// contratado, que lo dice el esqueleto en cuanto lo lee.
//
// Lo de este navegador solo vale mientras se lee el perfil: leído, manda el perfil (y si no dice nada, sale si está contratado). Así
// otra persona que entre después en el mismo ordenador no hereda el menú de la anterior.
//
// Si el perfil no se puede guardar (sin red), queda en este navegador y se vuelve a intentar al siguiente cambio: nunca
// falla la pantalla por esto.

import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { CLAVE_NAVEGADOR_CRM, CLAVE_PERFIL_CRM, crmDeLaDireccion, crmQueVale, crmSale, type EstadoCrm } from './menu'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
const leerLocal = (k: string): string | null => { try { return almacen()?.getItem(k) ?? null } catch { return null } }
const escribirLocal = (k: string, v: string | null) => { try { if (v === null) almacen()?.removeItem(k); else almacen()?.setItem(k, v) } catch { /* sin almacén */ } }

/** Lo que ha dicho la persona; null si no ha dicho nada. */
let estado: EstadoCrm | null = crmQueVale({
  direccion: typeof window === 'undefined' ? null : crmDeLaDireccion(window.location.search),
  perfil: null,
  navegador: leerLocal(CLAVE_NAVEGADOR_CRM),
})
/** Lo de la cuenta en la que está; null hasta que el esqueleto lo sabe (useContextoEsqueleto). */
export interface CuentaDelCrm { despacho: boolean; contratado: boolean; soloCrm: boolean }
let cuenta: CuentaDelCrm | null = null
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
let perfilLeido = false
/** La persona ya lo ha cambiado en esta carga (por la dirección): lo del perfil, que puede llegar después y viejo, no lo pisa. */
let cambiadoAqui = false

async function guardarEnPerfil(valor: EstadoCrm) {
  try {
    if (!supabase) return
    const { data } = await supabase.auth.getSession()
    if (data.session) await supabase.auth.updateUser({ data: { [CLAVE_PERFIL_CRM]: valor } })
  } catch { /* sin red: queda en este navegador */ }
}

/** Lo del perfil, una vez por carga: manda sobre lo del navegador (salvo que la dirección diga otra cosa, que se guarda). */
function leerPerfil() {
  if (perfilLeido || !supabase) return
  perfilLeido = true
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session || cambiadoAqui) return
    const perfil = data.session.user?.user_metadata?.[CLAVE_PERFIL_CRM]
    const direccion = typeof window === 'undefined' ? null : crmDeLaDireccion(window.location.search)
    const vale = crmQueVale({ direccion, perfil, navegador: null })
    escribirLocal(CLAVE_NAVEGADOR_CRM, vale)
    if (vale !== estado) { estado = vale; avisar() }
    if (direccion && perfil !== direccion) void guardarEnPerfil(direccion)
  }).catch(() => { /* sin sesión: lo del navegador */ })
}

function suscribir(f: () => void) {
  oyentes.add(f)
  leerPerfil()
  return () => { oyentes.delete(f) }
}

/** Lo que se sabe de la cuenta: si es un despacho, si tiene el CRM contratado y si es lo único que tiene. */
export function ponerCuentaDelCrm(c: CuentaDelCrm) {
  if (cuenta && c.despacho === cuenta.despacho && c.contratado === cuenta.contratado && c.soloCrm === cuenta.soloCrm) return
  cuenta = c
  avisar()
}

const queVale = (): EstadoCrm | null => estado
const laCuenta = () => cuenta

/** Enciende o apaga el CRM en el menú de esta persona: al momento aquí, y en su perfil detrás. */
export function cambiarCrmEnElMenu(valor: EstadoCrm) {
  cambiadoAqui = true
  if (valor === estado) { void guardarEnPerfil(valor); return }
  estado = valor
  escribirLocal(CLAVE_NAVEGADOR_CRM, valor)
  avisar()
  void guardarEnPerfil(valor)
}

/** Lo de la cuenta en la que está, o null mientras no se sabe. */
export const useCuentaDelCrm = (): CuentaDelCrm | null => useSyncExternalStore(suscribir, laCuenta, laCuenta)

/** ¿Sale el CRM en el menú de esta persona? Si la dirección trae `?crm=…`, lo aplica y lo guarda. */
export function useCrmEnElMenu(): boolean {
  const valor = useSyncExternalStore(suscribir, queVale, queVale)
  const c = useCuentaDelCrm()
  const { search } = useLocation()
  const pedido = crmDeLaDireccion(search)
  useEffect(() => { if (pedido) cambiarCrmEnElMenu(pedido) }, [pedido])
  return c !== null && crmSale({ contratado: c.contratado, persona: pedido ?? valor, soloCrm: c.soloCrm })
}

/** ¿Se le puede pedir algo a un cliente por Nexo? En un despacho que tiene Nexo en su menú. */
export function usePideAlCliente(): boolean {
  const c = useCuentaDelCrm()
  return useCrmEnElMenu() && c?.despacho === true
}
