// src/modules/conta/inicio/marco/useConfigInicio.ts
//
// D4b, D5 · Dónde se guarda el Inicio de cada persona, módulo a módulo: en su perfil (user_metadata, `sumied_inicio_<módulo>`;
// el de Contabilidad, `sumied_inicio_conta` desde el D4b), como el interruptor del aspecto nuevo (piel/useAspecto.ts),
// copiado en este navegador para que no salte al entrar. Sin tabla nueva ni cambio en la base: es de la persona, no de la
// empresa. Sin sesión o sin red, queda en este navegador.

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { escribirConfig, leerConfig, type Catalogo, type ConfigInicio } from './configInicio'

/** El nombre de cada Inicio en el perfil: `sumied_inicio_<clave>`; en el navegador, `sumied.inicio.<clave>`. */
export type ClaveInicio = 'conta' | 'despacho' | 'obligaciones' | 'facturacion' | 'laboral' | 'administracion'
export const clavePerfil = (c: ClaveInicio) => `sumied_inicio_${c}`
const claveNavegador = (c: ClaveInicio) => `sumied.inicio.${c}`

const leerLocal = (c: ClaveInicio): string | null => { try { return window.localStorage.getItem(claveNavegador(c)) } catch { return null } }
const escribirLocal = (c: ClaveInicio, v: string | null) => {
  try { if (v === null) window.localStorage.removeItem(claveNavegador(c)); else window.localStorage.setItem(claveNavegador(c), v) } catch { /* sin almacén */ }
}

/**
 * El Inicio de esta persona en este módulo y cómo guardarlo. `guardar(null)` vuelve a lo de serie (y lo borra del perfil).
 * `config` sale entendida con el catálogo que se pasa (el de la empresa: sin las tarjetas que no son para ella).
 */
export function useConfigInicio<I extends string>(clave: ClaveInicio, catalogo: Catalogo<I>): { config: ConfigInicio<I>; guardar: (c: ConfigInicio<I> | null) => Promise<'perfil' | 'navegador'> } {
  // Lo guardado, en crudo (texto o null: lo de serie); se entiende con el catálogo al pintar.
  const [crudo, setCrudo] = useState<string | null>(() => leerLocal(clave))
  useEffect(() => {
    if (!supabase) return
    let vivo = true
    void supabase.auth.getSession().then(({ data }) => {
      const v = data.session?.user?.user_metadata?.[clavePerfil(clave)] as unknown
      if (!vivo || v === undefined) return
      const texto = v === null || v === '' ? null : typeof v === 'string' ? v : JSON.stringify(v)
      escribirLocal(clave, texto)
      setCrudo(texto)
    }).catch(() => { /* sin sesión: lo del navegador */ })
    return () => { vivo = false }
  }, [clave])
  async function guardar(c: ConfigInicio<I> | null): Promise<'perfil' | 'navegador'> {
    const texto = c ? escribirConfig(c) : null
    setCrudo(texto)
    escribirLocal(clave, texto)
    try {
      if (!supabase) return 'navegador'
      const { data } = await supabase.auth.getSession()
      if (!data.session) return 'navegador'
      const { error } = await supabase.auth.updateUser({ data: { [clavePerfil(clave)]: texto ?? '' } })
      return error ? 'navegador' : 'perfil'
    } catch { return 'navegador' }
  }
  return { config: crudo === null ? catalogo.estandar : leerConfig(catalogo, crudo), guardar }
}
