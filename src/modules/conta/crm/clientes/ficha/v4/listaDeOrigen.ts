// src/modules/conta/crm/clientes/ficha/v4/listaDeOrigen.ts
//
// Ficha v4 · J/K y «↑ ↓ 12 de 244»: la lista de la que se viene (Clientes, con su filtro, su búsqueda y su orden) se guarda
// al abrir una ficha desde ella, en esta pestaña del navegador (sessionStorage). Sin lista guardada (la ficha se abrió por
// un enlace), la ficha usa la de Clientes · Activos por nombre, ya leída por React Query.
//
// Requisito de la obra 2: J y K pintan al vecino en menos de 100 ms. Para eso se precargan los dos vecinos (las mismas
// lecturas y claves que FichaPage) mientras se mira el actual, y la lista precarga la ficha al pasar el ratón por un nombre.
import type { QueryClient } from '@tanstack/react-query'
import { DIAS_FICHA, leerCobrosCliente, leerFichaBase, leerFichaResto, leerFiscalCliente, type BaseFicha360 } from '@/modules/conta/crm/clientes/ficha/api'
import { leerVencimientos } from '@/modules/conta/crm/clientes/ficha/apiObligaciones'
import { claveAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import type { RespuestaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { listaGuardada, type ListaDeOrigen } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export const CLAVE_LISTA = 'sumied.crm.fichaLista'

export function guardarListaDeOrigen(lista: ListaDeOrigen): void {
  try { window.sessionStorage.setItem(CLAVE_LISTA, JSON.stringify(lista)) } catch { /* sin almacén: J/K usan la lista de Activos */ }
}

export function leerListaDeOrigen(): ListaDeOrigen | null {
  try { return listaGuardada(window.sessionStorage.getItem(CLAVE_LISTA)) } catch { return null }
}

/** Las claves de React Query de la primera pantalla de la ficha (las mismas que FichaPage). */
export const claveFicha360 = (cuenta: string, id: string) => ['crm', cuenta, 'ficha360', id] as const
export const claveFichaResto = (cuenta: string, id: string) => ['crm', cuenta, 'ficha360', id, 'resto'] as const
export const claveFichaCobros = (cuenta: string, id: string) => ['crm', cuenta, 'ficha-cobros', id] as const
export const claveFichaFiscal = (cuenta: string, id: string) => ['crm', cuenta, 'ficha-fiscal', id] as const
/** «Plazo» de la cabecera: el próximo plazo del calendario de Obligaciones (conta_crm_obligaciones_cliente), nunca a mano. */
export const DIAS_PLAZO = DIAS_FICHA
export const claveVencimientos = (cuenta: string, id: string) => ['crm', cuenta, 'ficha-vence', id, DIAS_PLAZO] as const

/** Precarga lo que pinta la primera pantalla de una ficha. No hace nada si ya está fresco (staleTime de 60 s). */
export function precargarFicha(qc: QueryClient, cuenta: string | null | undefined, id: string | null | undefined): void {
  if (!cuenta || !id) return
  void qc.prefetchQuery({ queryKey: claveFicha360(cuenta, id), staleTime: 60_000, queryFn: () => leerFichaBaseSembrada(qc, cuenta, id) }).then(() => {
    const b = qc.getQueryData<BaseFicha360>(claveFicha360(cuenta, id))
    if (b?.party) void qc.prefetchQuery({ queryKey: claveFichaResto(cuenta, id), staleTime: 60_000, queryFn: () => leerFichaResto(cuenta, id, b) })
    // Sin conta_crm_ficha_primera (la tanda aún no aplicada), los vencimientos y los avisos, aparte, como en el PR 1.
    if (b?.party && !b.extra) {
      void qc.prefetchQuery({ queryKey: claveVencimientos(cuenta, id), staleTime: 60_000, queryFn: () => leerVencimientos(cuenta, id, DIAS_PLAZO) })
      void qc.prefetchQuery({ queryKey: claveAvisos(cuenta, id), staleTime: 60_000, queryFn: () => rpc<RespuestaAvisos>('conta_crm_ficha_avisos', { p_cuenta: cuenta, p_party: id }) })
    }
  })
  void qc.prefetchQuery({ queryKey: claveFichaFiscal(cuenta, id), staleTime: 60_000, queryFn: () => leerFiscalCliente(cuenta, id) })
  void qc.prefetchQuery({ queryKey: claveFichaCobros(cuenta, id), staleTime: 60_000, queryFn: () => leerCobrosCliente(cuenta, id) })
  // La primera pantalla de Actividad es una sección perezosa: su código, también por adelantado.
  void import('@/modules/conta/crm/clientes/ficha/secciones/SeccionActividad')
}

/**
 * Ficha v4 · PR 2 · La primera pantalla en un viaje (conta_crm_ficha_primera) y, con lo que trae, las cachés de los avisos
 * (useAvisosFicha), los vencimientos («Plazo» y la regla (a)) y lo pospuesto: así ninguna de las tres vuelve a la base.
 */
export async function leerFichaBaseSembrada(qc: QueryClient, cuenta: string, id: string): Promise<BaseFicha360> {
  const b = await leerFichaBase(cuenta, id)
  if (b.extra) {
    const ahora = Date.now()
    qc.setQueryData(claveAvisos(cuenta, id), b.extra.avisos, { updatedAt: ahora })
    qc.setQueryData(claveVencimientos(cuenta, id), b.extra.vencimientos, { updatedAt: ahora })
  }
  return b
}

/**
 * La conversación de WhatsApp de un cliente: la más reciente de las de sus fichas de embudo (conta_crm_canal_conversacion,
 * la misma tabla que lee la Bandeja en crm/canal.ts), o null si no tiene. Solo lee; filtra por la cuenta (regla 9).
 */
export async function conversacionWhatsApp(cuenta: string, registros: string[]): Promise<string | null> {
  if (!registros.length) return null
  const r = await tabla('conta_crm_canal_conversacion').select('id').eq('account_id', cuenta).eq('canal', 'whatsapp')
    .in('registro_id', registros.slice(0, 200)).order('ultima_entrada_at', { ascending: false, nullsFirst: false }).limit(1)
  if (r.error) throw new Error(r.error.message)
  return ((r.data as { id: string }[] | null) ?? [])[0]?.id ?? null
}
