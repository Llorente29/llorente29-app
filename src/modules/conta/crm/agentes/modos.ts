// src/modules/conta/crm/agentes/modos.ts
//
// CFG1 · Lo que cada lote sabe de su configuración: su modo y cómo pedir el turno de hoy cuando va solo.
import { createContext } from 'react'
import { modoDe, type IdTrabajo, type Modo } from '@/modules/conta/crm/agentes/trabajos'

export interface ConModos { modo: (t: IdTrabajo) => Modo; /** true si hoy le toca hacerlo a esta sesión. */ turno: (t: IdTrabajo, parte: string) => Promise<boolean> }
export const ModosAgentes = createContext<ConModos>({ modo: (t) => modoDe({}, t), turno: () => Promise.resolve(false) })
