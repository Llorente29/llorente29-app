// src/modules/conta/menu/preferencias.ts
//
// Sumied (Julio, 26/12) · Lo que cada persona elige del menú: el color del programa y sus favoritas. Vive
// en su perfil (user_metadata), copiado en este navegador para que no parpadee al entrar: la sigue de un ordenador a otro y
// no toca a nadie más. El mismo patrón que el CRM (crm/useCrmEnElMenu.ts), sin SQL.
//
//   · 01/01/2027 · «Ordenar Sumied», paso 1: cada persona pasa al menú ordenado (ordenado/) y vuelve al de antes con un botón en
//     sus iniciales. De fábrica, MENU_DE_FABRICA: cambiarlo es ponerlo (o quitarlo) a quien no ha elegido. La clave de 2026,
//     `sumied_menu`, no se lee.
//   · Leído el perfil, manda él: quien entre después en el mismo ordenador no hereda lo de la persona anterior.
//   · Si no se puede guardar (sin red), queda en este navegador y se vuelve a intentar al siguiente cambio.

import { useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase'
import { CLAVE_COLOR, gamaGuardada, type Gama } from '@/modules/conta/cinta360/colores'
import { ALIAS_DE_PANTALLAS, FAVORITAS_DE_SERIE } from './datosMenu'

/** Las favoritas viajan en el perfil, que va en cada petición: con tope. */
export const TOPE_FAVORITAS = 24

const PERFIL = { color: 'sumied_color', favoritas: 'sumied_favoritas', menu: 'sumied_menu_2027', plegado: 'sumied_menu_plegado' } as const
const NAVEGADOR = { color: CLAVE_COLOR, favoritas: 'sumied.favoritas', menu: 'sumied.menu.2027', plegado: 'sumied.menu.plegado' } as const

/** El menú ordenado o el de antes. */
export type CualMenu = 'ordenado' | 'antes'
/** El que ve quien no ha elegido ninguno. */
export const MENU_DE_FABRICA: CualMenu = 'antes'
/** `menu` null: no ha elegido. `plegado`: el menú ordenado, solo con los iconos. */
export interface PreferenciasMenu { color: string | null; favoritas: readonly string[]; menu: CualMenu | null; plegado: boolean }

const leerMenu = (v: unknown): CualMenu | null => (v === 'ordenado' || v === 'antes' ? v : null)

/** Las favoritas guardadas («a,b,c»), o las de serie si nunca ha elegido. Vacío es una elección: ninguna. */
export const leerFavoritas = (v: unknown): readonly string[] =>
  typeof v === 'string' ? [...new Set(v.split(',').filter(Boolean).map((id) => ALIAS_DE_PANTALLAS[id] ?? id))].slice(0, TOPE_FAVORITAS) : FAVORITAS_DE_SERIE

/** Lo que vale al leer el perfil: el perfil manda; el color, si no dice nada, el de aquí. */
export function delPerfil(perfil: Record<string, unknown>, aqui: PreferenciasMenu): PreferenciasMenu {
  const color = perfil[PERFIL.color]
  return {
    color: typeof color === 'string' && gamaGuardada(color) ? color : aqui.color,
    favoritas: leerFavoritas(perfil[PERFIL.favoritas]),
    menu: leerMenu(perfil[PERFIL.menu]),
    plegado: perfil[PERFIL.plegado] === 'si',
  }
}

const leer = (k: string): string | null => { try { return window.localStorage.getItem(k) } catch { return null } }
const escribir = (k: string, v: string) => { try { window.localStorage.setItem(k, v) } catch { /* sin almacén: solo en memoria */ } }

function delNavegador(): PreferenciasMenu {
  return { color: leer(NAVEGADOR.color), favoritas: leerFavoritas(leer(NAVEGADOR.favoritas)), menu: leerMenu(leer(NAVEGADOR.menu)), plegado: leer(NAVEGADOR.plegado) === 'si' }
}

let estado = delNavegador()
let perfilLeido = false
/** Lo que se ha cambiado aquí en esta carga: un perfil que llega después, y viejo, no lo pisa. */
const tocado = new Set<keyof PreferenciasMenu>()
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
const guardarAqui = (p: PreferenciasMenu) => {
  if (p.color) escribir(NAVEGADOR.color, p.color)
  escribir(NAVEGADOR.favoritas, p.favoritas.join(','))
  escribir(NAVEGADOR.menu, p.menu ?? '')
  escribir(NAVEGADOR.plegado, p.plegado ? 'si' : 'no')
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
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session) return
    const perfil = data.session.user?.user_metadata ?? {}
    const leido = delPerfil(perfil, estado)
    estado = {
      color: tocado.has('color') ? estado.color : leido.color,
      favoritas: tocado.has('favoritas') ? estado.favoritas : leido.favoritas,
      menu: tocado.has('menu') ? estado.menu : leido.menu,
      plegado: tocado.has('plegado') ? estado.plegado : leido.plegado,
    }
    guardarAqui(estado)
    avisar()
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

export const cambiarColor = (gama: Gama) => cambiar('color', gama.id, gama.id)
/** Cambia de menú, para esta persona: no toca a nadie más. */
export const cambiarMenu = (menu: CualMenu) => cambiar('menu', menu, menu)
export const plegarMenu = (plegado: boolean) => cambiar('plegado', plegado, plegado ? 'si' : 'no')
/** Pone o quita una favorita. Devuelve false si ya está en el tope y no cabe. */
export function alternarFavorita(id: string): boolean {
  const esta = estado.favoritas.includes(id)
  if (!esta && estado.favoritas.length >= TOPE_FAVORITAS) return false
  const favoritas = esta ? estado.favoritas.filter((x) => x !== id) : [...estado.favoritas, id]
  cambiar('favoritas', favoritas, favoritas.join(','))
  return true
}

export const usePreferenciasMenu = (): PreferenciasMenu => useSyncExternalStore(suscribir, () => estado, () => estado)

/** El color del programa de esta persona, o null si no ha elegido (entonces, el de la marca). */
export const useGama = (): Gama | null => gamaGuardada(usePreferenciasMenu().color)

/** Solo para las pruebas: vuelve a leer como al cargar la página. */
export function _reiniciarParaPruebas() { estado = delNavegador(); perfilLeido = false; tocado.clear(); avisar() }
