// src/modules/conta/menu/preferencias.ts
//
// Sumied (Julio, 26/12) · Lo que cada persona elige del menú nuevo: si lo lleva, el color del programa y sus favoritas. Vive
// en su perfil (user_metadata), copiado en este navegador para que no parpadee al entrar: la sigue de un ordenador a otro y
// no toca a nadie más. El mismo patrón que el aspecto (piel/useAspecto.ts) y el CRM (crm/useCrmEnElMenu.ts), sin SQL.
//
//   · El menú nuevo es el de todos (Julio, 26/12: «ponlo visible para todo el mundo»). Quien quiera el de antes lo pide en
//     el menú de su nombre («Volver al menú de antes», o `?menu=antes`) y vuelve igual (VolverAlMenuNuevo, o `?menu=nuevo`).
//   · Leído el perfil, manda él: quien entre después en el mismo ordenador no hereda el menú de la persona anterior.
//   · Si no se puede guardar (sin red), queda en este navegador y se vuelve a intentar al siguiente cambio.

import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { CLAVE_COLOR, gamaGuardada, type Gama } from '@/modules/conta/cinta360/colores'
import { FAVORITAS_DE_SERIE } from './datosMenu'

export type CualMenu = 'nuevo' | 'antes'
/** El de quien no ha elegido. */
const DE_SERIE: CualMenu = 'nuevo'
export const PARAMETRO_MENU = 'menu'
/** Las favoritas viajan en el perfil, que va en cada petición: con tope. */
export const TOPE_FAVORITAS = 24

const PERFIL = { menu: 'sumied_menu', color: 'sumied_color', favoritas: 'sumied_favoritas' } as const
// `sumied.menu`, la clave de cuando estaba apagado, no se lee: guardaba «antes» también de quien nunca eligió.
const NAVEGADOR = { menu: 'sumied.menu.elegido', color: CLAVE_COLOR, favoritas: 'sumied.favoritas' } as const

export interface PreferenciasMenu { menu: CualMenu; color: string | null; favoritas: readonly string[] }

const esMenu = (v: unknown): v is CualMenu => v === 'nuevo' || v === 'antes'
export const menuDeLaDireccion = (search: string): CualMenu | null => {
  const v = new URLSearchParams(search).get(PARAMETRO_MENU)
  return esMenu(v) ? v : null
}
/** Las favoritas guardadas («a,b,c»), o las de serie si nunca ha elegido. Vacío es una elección: ninguna. */
export const leerFavoritas = (v: unknown): readonly string[] =>
  typeof v === 'string' ? v.split(',').filter(Boolean).slice(0, TOPE_FAVORITAS) : FAVORITAS_DE_SERIE

/** Lo que vale al leer el perfil: la dirección manda; luego el perfil; el color, si el perfil no dice nada, el de aquí. */
export function delPerfil(perfil: Record<string, unknown>, aqui: PreferenciasMenu, pedido: CualMenu | null): PreferenciasMenu {
  const color = perfil[PERFIL.color]
  return {
    menu: pedido ?? (esMenu(perfil[PERFIL.menu]) ? perfil[PERFIL.menu] as CualMenu : DE_SERIE),
    color: typeof color === 'string' && gamaGuardada(color) ? color : aqui.color,
    favoritas: leerFavoritas(perfil[PERFIL.favoritas]),
  }
}

const leer = (k: string): string | null => { try { return window.localStorage.getItem(k) } catch { return null } }
const escribir = (k: string, v: string) => { try { window.localStorage.setItem(k, v) } catch { /* sin almacén: solo en memoria */ } }
const pedidoAhora = () => (typeof window === 'undefined' ? null : menuDeLaDireccion(window.location.search))

function delNavegador(): PreferenciasMenu {
  const menu = leer(NAVEGADOR.menu)
  return { menu: pedidoAhora() ?? (esMenu(menu) ? menu : DE_SERIE), color: leer(NAVEGADOR.color), favoritas: leerFavoritas(leer(NAVEGADOR.favoritas)) }
}

let estado = delNavegador()
let perfilLeido = false
/** Lo que se ha cambiado aquí en esta carga: un perfil que llega después, y viejo, no lo pisa. */
const tocado = new Set<keyof PreferenciasMenu>()
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
const guardarAqui = (p: PreferenciasMenu) => {
  escribir(NAVEGADOR.menu, p.menu)
  if (p.color) escribir(NAVEGADOR.color, p.color)
  escribir(NAVEGADOR.favoritas, p.favoritas.join(','))
}

async function guardarEnPerfil(datos: Record<string, string>) {
  try {
    if (!supabase) return
    const { data } = await supabase.auth.getSession()
    if (data.session) await supabase.auth.updateUser({ data: datos })
  } catch { /* sin red: queda en este navegador */ }
}

function leerPerfil() {
  if (perfilLeido || !supabase) return
  perfilLeido = true
  const pedido = pedidoAhora()
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session) return
    const perfil = data.session.user?.user_metadata ?? {}
    const leido = delPerfil(perfil, estado, pedido)
    estado = {
      menu: tocado.has('menu') ? estado.menu : leido.menu,
      color: tocado.has('color') ? estado.color : leido.color,
      favoritas: tocado.has('favoritas') ? estado.favoritas : leido.favoritas,
    }
    guardarAqui(estado)
    avisar()
    if (pedido && perfil[PERFIL.menu] !== pedido) void guardarEnPerfil({ [PERFIL.menu]: pedido })
  }).catch(() => { /* sin sesión: lo del navegador */ })
}

function suscribir(f: () => void) {
  oyentes.add(f)
  leerPerfil()
  return () => { oyentes.delete(f) }
}

function cambiar<K extends keyof PreferenciasMenu>(que: K, valor: PreferenciasMenu[K], guardado: string) {
  if (estado[que] === valor) return
  tocado.add(que)
  estado = { ...estado, [que]: valor }
  guardarAqui(estado)
  avisar()
  void guardarEnPerfil({ [PERFIL[que]]: guardado })
}

export const cambiarMenu = (menu: CualMenu) => cambiar('menu', menu, menu)
export const cambiarColor = (gama: Gama) => cambiar('color', gama.id, gama.id)
/** Pone o quita una favorita. Devuelve false si ya está en el tope y no cabe. */
export function alternarFavorita(id: string): boolean {
  const esta = estado.favoritas.includes(id)
  if (!esta && estado.favoritas.length >= TOPE_FAVORITAS) return false
  const favoritas = esta ? estado.favoritas.filter((x) => x !== id) : [...estado.favoritas, id]
  cambiar('favoritas', favoritas, favoritas.join(','))
  return true
}

export const usePreferenciasMenu = (): PreferenciasMenu => useSyncExternalStore(suscribir, () => estado, () => estado)

/** ¿Lleva esta persona el menú nuevo? Si la dirección trae `?menu=…`, lo aplica y lo guarda. */
export function useMenuNuevo(): boolean {
  const { menu } = usePreferenciasMenu()
  const pedido = menuDeLaDireccion(useLocation().search)
  useEffect(() => { if (pedido) cambiarMenu(pedido) }, [pedido])
  return (pedido ?? menu) === 'nuevo'
}

/** El color del programa de esta persona, o null si no ha elegido (entonces, el de la marca). */
export const useGama = (): Gama | null => gamaGuardada(usePreferenciasMenu().color)

/** Solo para las pruebas: vuelve a leer como al cargar la página. */
export function _reiniciarParaPruebas() { estado = delNavegador(); perfilLeido = false; tocado.clear(); avisar() }
