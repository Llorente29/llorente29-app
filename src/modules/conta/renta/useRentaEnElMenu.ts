// src/modules/conta/renta/useRentaEnElMenu.ts
//
// Renta P1 · Dónde vive el interruptor «Renta» en el menú (menu.ts dice qué vale): en el perfil de la persona
// (user_metadata, `sumied_renta`), copiado en este navegador para que el menú no parpadee al entrar. El mismo patrón que
// el aspecto nuevo (piel/useAspecto.ts).
//
// Lo de este navegador solo vale mientras se lee el perfil: leído, manda el perfil (y si no dice nada, apagado). Así
// otra persona que entre después en el mismo ordenador no hereda el menú de la anterior.
//
// Si el perfil no se puede guardar (sin red), queda en este navegador y se vuelve a intentar al siguiente cambio: nunca
// falla la pantalla por esto.

import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { CLAVE_NAVEGADOR_RENTA, CLAVE_PERFIL_RENTA, rentaDeLaDireccion, rentaQueVale, type EstadoRenta } from './menu'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
const leerLocal = (k: string): string | null => { try { return almacen()?.getItem(k) ?? null } catch { return null } }
const escribirLocal = (k: string, v: string) => { try { almacen()?.setItem(k, v) } catch { /* sin almacén */ } }

let estado: EstadoRenta = rentaQueVale({
  direccion: typeof window === 'undefined' ? null : rentaDeLaDireccion(window.location.search),
  perfil: null,
  navegador: leerLocal(CLAVE_NAVEGADOR_RENTA),
})
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
let perfilLeido = false
/** La persona ya lo ha cambiado en esta carga (por la dirección): lo del perfil, que puede llegar después y viejo, no lo pisa. */
let cambiadoAqui = false

async function guardarEnPerfil(valor: EstadoRenta) {
  try {
    if (!supabase) return
    const { data } = await supabase.auth.getSession()
    if (data.session) await supabase.auth.updateUser({ data: { [CLAVE_PERFIL_RENTA]: valor } })
  } catch { /* sin red: queda en este navegador */ }
}

/** Lo del perfil, una vez por carga: manda sobre lo del navegador (salvo que la dirección diga otra cosa, que se guarda). */
function leerPerfil() {
  if (perfilLeido || !supabase) return
  perfilLeido = true
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session || cambiadoAqui) return
    const perfil = data.session.user?.user_metadata?.[CLAVE_PERFIL_RENTA]
    const direccion = typeof window === 'undefined' ? null : rentaDeLaDireccion(window.location.search)
    const vale = rentaQueVale({ direccion, perfil, navegador: null })
    escribirLocal(CLAVE_NAVEGADOR_RENTA, vale)
    if (vale !== estado) { estado = vale; avisar() }
    if (direccion && perfil !== direccion) void guardarEnPerfil(direccion)
  }).catch(() => { /* sin sesión: lo del navegador */ })
}

function suscribir(f: () => void) {
  oyentes.add(f)
  leerPerfil()
  return () => { oyentes.delete(f) }
}

/** Enciende o apaga «Renta» en el menú de esta persona: al momento aquí, y en su perfil detrás. */
export function cambiarRentaEnElMenu(valor: EstadoRenta) {
  cambiadoAqui = true
  if (valor === estado) { void guardarEnPerfil(valor); return }
  estado = valor
  escribirLocal(CLAVE_NAVEGADOR_RENTA, valor)
  avisar()
  void guardarEnPerfil(valor)
}

/** ¿Sale «Renta» en el menú de esta persona? Si la dirección trae `?renta=…`, lo aplica y lo guarda. */
export function useRentaEnElMenu(): boolean {
  const valor = useSyncExternalStore(suscribir, () => estado, () => estado)
  const { search } = useLocation()
  const pedido = rentaDeLaDireccion(search)
  useEffect(() => { if (pedido) cambiarRentaEnElMenu(pedido) }, [pedido])
  return (pedido ?? valor) === 'encendido'
}
