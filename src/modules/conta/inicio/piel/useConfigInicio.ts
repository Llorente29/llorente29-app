// src/modules/conta/inicio/piel/useConfigInicio.ts
//
// D4b · Dónde se guarda el Inicio de cada persona: en su perfil (user_metadata, `sumied_inicio_conta`), como el
// interruptor del aspecto nuevo (piel/useAspecto.ts), copiado en este navegador para que no salte al entrar. Sin tabla
// nueva ni cambio en la base: es de la persona, no de la empresa. Sin sesión o sin red, queda en este navegador.

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { ESTANDAR, escribirConfig, leerConfig, type ConfigInicio } from './inicioPiel'

export const CLAVE_PERFIL_INICIO = 'sumied_inicio_conta'
const CLAVE_NAVEGADOR = 'sumied.inicio.conta'

const leerLocal = (): string | null => { try { return window.localStorage.getItem(CLAVE_NAVEGADOR) } catch { return null } }
const escribirLocal = (v: string | null) => { try { if (v === null) window.localStorage.removeItem(CLAVE_NAVEGADOR); else window.localStorage.setItem(CLAVE_NAVEGADOR, v) } catch { /* sin almacén */ } }

/** El Inicio de esta persona y cómo guardarlo. `guardar(null)` vuelve a lo de serie (y lo borra del perfil). */
export function useConfigInicio(): { config: ConfigInicio; guardar: (c: ConfigInicio | null) => Promise<'perfil' | 'navegador'> } {
  const [config, setConfig] = useState<ConfigInicio>(() => { const l = leerLocal(); return l ? leerConfig(l) : ESTANDAR })
  useEffect(() => {
    if (!supabase) return
    let vivo = true
    void supabase.auth.getSession().then(({ data }) => {
      const v = data.session?.user?.user_metadata?.[CLAVE_PERFIL_INICIO] as unknown
      if (!vivo || v === undefined) return
      const c = v === null || v === '' ? ESTANDAR : leerConfig(v)
      escribirLocal(v === null || v === '' ? null : escribirConfig(c))
      setConfig(c)
    }).catch(() => { /* sin sesión: lo del navegador */ })
    return () => { vivo = false }
  }, [])
  async function guardar(c: ConfigInicio | null): Promise<'perfil' | 'navegador'> {
    const texto = c ? escribirConfig(c) : null
    setConfig(c ?? ESTANDAR)
    escribirLocal(texto)
    try {
      if (!supabase) return 'navegador'
      const { data } = await supabase.auth.getSession()
      if (!data.session) return 'navegador'
      const { error } = await supabase.auth.updateUser({ data: { [CLAVE_PERFIL_INICIO]: texto ?? '' } })
      return error ? 'navegador' : 'perfil'
    } catch { return 'navegador' }
  }
  return { config, guardar }
}
