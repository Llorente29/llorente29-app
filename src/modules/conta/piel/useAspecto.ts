// src/modules/conta/piel/useAspecto.ts
//
// D1 · Dónde vive el interruptor «aspecto nuevo» (aspecto.ts dice qué vale): en el perfil de la persona
// (user_metadata, `sumied_aspecto`), copiado en este navegador para que no parpadee al entrar. Un solo almacén para
// todo Sumied: el marco, la cinta, el menú de la persona y el panel del PDF leen lo mismo y cambian a la vez.
//
// Sin sesión (supabase apagado, las capturas en local), solo el navegador. Si el perfil no se puede guardar (sin
// red), queda en este navegador y se vuelve a intentar al siguiente cambio: nunca falla la pantalla por esto.

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import {
  CLAVE_CINTA, CLAVE_NAVEGADOR, CLAVE_PERFIL, apagadoParaTodos, aspectoDeLaDireccion, aspectoQueVale, modoAGuardar, modoAlEntrar,
  type Aspecto, type ModoCinta,
} from './aspecto'

/**
 * D6 · El interruptor GENERAL: `VITE_SUMIED_ASPECTO_NUEVO=apagado` en las variables de Vercel (y volver a desplegar)
 * apaga el aspecto nuevo a todos. No borra lo que cada persona eligió: al quitar la variable, cada una vuelve a lo suyo.
 */
export const APAGADO_PARA_TODOS = apagadoParaTodos(import.meta.env.VITE_SUMIED_ASPECTO_NUEVO)

/**
 * D6 · Dentro del marco de siempre (sin el núcleo, o en el móvil) no hay piel nueva que pintar (piel.css solo pinta
 * debajo del marco del núcleo): ahí todo es el aspecto de siempre, lleve la persona el que lleve. Lo pone CuerpoCinta.
 * Sin esto, una pantalla que mira el aspecto (el libro diario, el asiento…) cambiaba de forma sin su estilo.
 */
export const FueraDeLaPiel = createContext(false)

/**
 * 21/12 (Julio, «todas las pantallas al diseño nuevo») · Dentro de la cinta verde, las pantallas del núcleo van siempre con
 * la piel nueva, elija lo que elija la persona para el marco del núcleo: es el diseño de esa plantilla. Lo pone NucleoEnCinta.
 */
export const ConLaPielSiempre = createContext(false)

const CLAVE_CINTA_NAVEGADOR = 'sumied.cinta'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
const leerLocal = (k: string): string | null => { try { return almacen()?.getItem(k) ?? null } catch { return null } }
const escribirLocal = (k: string, v: string) => { try { almacen()?.setItem(k, v) } catch { /* sin almacén */ } }

interface Estado { aspecto: Aspecto; cinta: 'fija' | 'plegada' }

let estado: Estado = {
  aspecto: aspectoQueVale({ direccion: typeof window === 'undefined' ? null : aspectoDeLaDireccion(window.location.search), perfil: null, navegador: leerLocal(CLAVE_NAVEGADOR), apagado: APAGADO_PARA_TODOS }),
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
    const aspecto = aspectoQueVale({ direccion, perfil: m[CLAVE_PERFIL], navegador: estado.aspecto, apagado: APAGADO_PARA_TODOS })
    const cinta = m[CLAVE_CINTA] === 'fija' || m[CLAVE_CINTA] === 'plegada' ? m[CLAVE_CINTA] as 'fija' | 'plegada' : estado.cinta
    if (aspecto !== estado.aspecto || cinta !== estado.cinta) {
      estado = { aspecto, cinta }
      // Con el interruptor general, lo del navegador no se pisa: al quitarlo, cada uno vuelve a lo suyo.
      if (!APAGADO_PARA_TODOS) escribirLocal(CLAVE_NAVEGADOR, aspecto)
      escribirLocal(CLAVE_CINTA_NAVEGADOR, cinta)
      avisar()
    }
    // La dirección pidió algo distinto de lo guardado: se guarda.
    if (!APAGADO_PARA_TODOS && direccion && m[CLAVE_PERFIL] !== direccion) void guardarEnPerfil({ [CLAVE_PERFIL]: direccion })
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
  if (APAGADO_PARA_TODOS || aspecto === estado.aspecto) return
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
  const fuera = useContext(FueraDeLaPiel)
  const { search } = useLocation()
  const pedido = aspectoDeLaDireccion(search)
  useEffect(() => { if (pedido) cambiarAspecto(pedido) }, [pedido])
  const siempre = useContext(ConLaPielSiempre)
  if (APAGADO_PARA_TODOS) return 'hoy'
  if (siempre) return 'nuevo'
  if (fuera) return 'hoy'
  return pedido ?? aspecto
}

/** ¿Lleva esta persona el aspecto nuevo? (Lo que leen las piezas detrás del interruptor.) */
export const useAspectoNuevo = (): boolean => useAspecto() === 'nuevo'

/**
 * D3 · Lo mismo, leído solo del almacén (sin mirar la dirección): para las piezas del marco que no necesitan el router
 * (la barra de título de la ventana, la franja). La dirección ya la aplica el marco (ConPiel, con useAspecto).
 */
export function useAspectoDelMarco(): boolean {
  const aspecto = useSyncExternalStore(suscribir, () => estado.aspecto, () => estado.aspecto)
  const siempre = useContext(ConLaPielSiempre)
  const fuera = useContext(FueraDeLaPiel)
  return !APAGADO_PARA_TODOS && (siempre || (!fuera && aspecto === 'nuevo'))
}

/** Si la cinta está fija para esta persona (al entrar). */
export const useCintaGuardada = (): 'fija' | 'plegada' => useSyncExternalStore(suscribir, () => estado.cinta, () => estado.cinta)

/**
 * Solo para las pruebas: vuelve a leer como al cargar la página. Con `elegido`, como si la persona lo hubiera elegido ya
 * (las pruebas del aspecto anterior lo eligen expresamente: D6, de fábrica es el nuevo).
 */
export function _reiniciarParaPruebas(elegido?: Aspecto) {
  estado = {
    aspecto: aspectoQueVale({ direccion: aspectoDeLaDireccion(typeof window === 'undefined' ? '' : window.location.search), perfil: elegido ?? null, navegador: leerLocal(CLAVE_NAVEGADOR), apagado: APAGADO_PARA_TODOS }),
    cinta: modoAGuardar(modoAlEntrar(leerLocal(CLAVE_CINTA_NAVEGADOR))),
  }
  perfilLeido = false
  avisar()
}
