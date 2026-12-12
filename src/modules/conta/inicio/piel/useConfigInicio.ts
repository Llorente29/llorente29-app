// src/modules/conta/inicio/piel/useConfigInicio.ts
//
// D4b · El Inicio de Contabilidad de cada persona: en su perfil (user_metadata, `sumied_inicio_conta`). D5 · Lo hace el
// mismo almacén que el de los demás módulos (marco/useConfigInicio.ts), con su clave de siempre.

import { useConfigInicio as useConfigDelModulo, clavePerfil } from '../marco/useConfigInicio'
import { CATALOGO, type ConfigInicio } from './inicioPiel'

export const CLAVE_PERFIL_INICIO = clavePerfil('conta')

/** El Inicio de esta persona y cómo guardarlo. `guardar(null)` vuelve a lo de serie (y lo borra del perfil). */
export function useConfigInicio(): { config: ConfigInicio; guardar: (c: ConfigInicio | null) => Promise<'perfil' | 'navegador'> } {
  return useConfigDelModulo('conta', CATALOGO)
}
