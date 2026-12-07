// src/modules/conta/piel/useAspecto.ts
//
// D1 · Dónde vive el interruptor «aspecto nuevo» (aspecto.ts dice qué vale): en el perfil de la persona
// (user_metadata, `sumied_aspecto`), copiado en este navegador para que no parpadee al entrar. Un solo almacén para
// todo Sumied: el marco, la cinta, el menú de la persona y el panel del PDF leen lo mismo y cambian a la vez.
//
// Sin sesión (supabase apagado, las capturas en local), solo el navegador. Si el perfil no se puede guardar (sin
// red), queda en este navegador y se vuelve a intentar al siguiente cambio: nunca falla la pantalla por esto.

import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import {
  CLAVE_CINTA, CLAVE_NAVEGADOR, CLAVE_PERFIL, aspectoDeLaDireccion, aspectoQueVale, modoAGuardar, modoAlEntrar,
  type Aspecto, type ModoCinta,
} from './aspecto'

const CLAVE_CINTA_NAVEGADOR = 'sumied.cinta'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
const leerLocal = (k: string): string | null => { try { return almacen()?.getItem(k) ?? null } catch { return null } }
const escribirLocal = (k: string, v: string) => { try { almacen()?.setItem(k, v) } catch { /* sin almacén */ } }

interface Estado { aspecto: Aspecto; cinta: 'fija' | 'plegada' }

let estado: Estado = {
  aspecto: aspectoQueVale({ direccion: typeof window === 'undefined' ? null : aspectoDeLaDireccion(window.location.search), perfil: null, navegador: leerLocal(CLAVE_NAVEGADOR) }),
  cinta: modoAGuardar(modoAlEntrar(leerLocal(CLAVE_CINTA_NAVEGADOR))),
}
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
let perfilLeido = false

/** Lo del perfil, una vez por carga: si dice algo, manda sobre lo del navegador (salvo que la dirección diga otra cosa). */
function leerPerfil() {
  if (perfilLeido || !supabase) return
  perfilLeido = true
  void supabase.auth.getSession().then(({ data }) => {
    const m = data.session?.user?.user_metadata ?? {}
    const direccion = typeof window === 'undefined' ? null : aspectoDeLaDireccion(window.location.search)
    const aspecto = aspectoQueVale({ direccion, perfil: m[CLAVE_PERFIL], navegador: estado.aspecto })
    const cinta = m[CLAVE_CINTA] === 'fija' || m[CLAVE_CINTA] === 'plegada' ? m[CLAVE_CINTA] as 'fija' | 'plegada' : estado.cinta
    if (aspecto !== estado.aspecto || cinta !== estado.cinta) {
      estado = { aspecto, cinta }
      escribirLocal(CLAVE_NAVEGADOR, aspecto)
      escribirLocal(CLAVE_CINTA_NAVEGADOR, cinta)
      avisar()
    }
    // La dirección pidió algo distinto de lo guardado: se guarda.
    if (direccion && m[CLAVE_PERFIL] !== direccion) void guardarEnPerfil({ [CLAVE_PERFIL]: direccion })
  }).catch(() => { /* sin sesión: lo del navegador */ })
}

async function guardarEnPerfil(datos: Record<string, string>) {
  try {
    if (!supabase) return
    const { data } = await supabase.auth.getSession()
    if (data.session) await supabase.auth.updateUser({ data: datos })
  } catch { /* sin red: queda en este navegador */ }
}

function suscribir(f: () => void) {
  oyentes.add(f)
  leerPerfil()
  return () => { oyentes.delete(f) }
}

/** Enciende (`nuevo`) o apaga (`hoy`) el aspecto nuevo para esta persona: al momento aquí, y en su perfil detrás. */
export function cambiarAspecto(aspecto: Aspecto) {
  if (aspecto === estado.aspecto) return
  estado = { ...estado, aspecto }
  escribirLocal(CLAVE_NAVEGADOR, aspecto)
  avisar()
  void guardarEnPerfil({ [CLAVE_PERFIL]: aspecto })
}

/** Deja la cinta fija o no, para esta persona (flotando no se guarda: es de un momento). */
export function guardarCinta(modo: ModoCinta) {
  const cinta = modoAGuardar(modo)
  if (cinta === estado.cinta) return
  estado = { ...estado, cinta }
  escribirLocal(CLAVE_CINTA_NAVEGADOR, cinta)
  avisar()
  void guardarEnPerfil({ [CLAVE_CINTA]: cinta })
}

/** El aspecto de esta persona. Si la dirección trae `?aspecto=…`, lo aplica y lo guarda. */
export function useAspecto(): Aspecto {
  const aspecto = useSyncExternalStore(suscribir, () => estado.aspecto, () => estado.aspecto)
  const { search } = useLocation()
  const pedido = aspectoDeLaDireccion(search)
  useEffect(() => { if (pedido) cambiarAspecto(pedido) }, [pedido])
  return pedido ?? aspecto
}

/** ¿Lleva esta persona el aspecto nuevo? (Lo que leen las piezas detrás del interruptor.) */
export const useAspectoNuevo = (): boolean => useAspecto() === 'nuevo'

/**
 * D3 · Lo mismo, leído solo del almacén (sin mirar la dirección): para las piezas del marco que no necesitan el router
 * (la barra de título de la ventana, la franja). La dirección ya la aplica el marco (ConPiel, con useAspecto).
 */
export const useAspectoDelMarco = (): boolean => useSyncExternalStore(suscribir, () => estado.aspecto, () => estado.aspecto) === 'nuevo'

/** Si la cinta está fija para esta persona (al entrar). */
export const useCintaGuardada = (): 'fija' | 'plegada' => useSyncExternalStore(suscribir, () => estado.cinta, () => estado.cinta)

/** Solo para las pruebas: vuelve a leer como al cargar la página. */
export function _reiniciarParaPruebas() {
  estado = {
    aspecto: aspectoQueVale({ direccion: aspectoDeLaDireccion(typeof window === 'undefined' ? '' : window.location.search), perfil: null, navegador: leerLocal(CLAVE_NAVEGADOR) }),
    cinta: modoAGuardar(modoAlEntrar(leerLocal(CLAVE_CINTA_NAVEGADOR))),
  }
  perfilLeido = false
  avisar()
}
