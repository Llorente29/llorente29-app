// FD1 · El contexto del aviso flotante y su gancho, aparte del componente.
import { createContext, useContext } from 'react'

export interface OpcionesAviso { mal?: boolean; deshacer?: () => Promise<string | void> | void }
export type Avisar = (texto: string, opciones?: OpcionesAviso) => void
export const ContextoAvisos = createContext<Avisar>(() => undefined)

/** Sin proveedor (una prueba, otra pantalla) avisar no hace nada en vez de romper. */
export const useAviso = (): Avisar => useContext(ContextoAvisos)
