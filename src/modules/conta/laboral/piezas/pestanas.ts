// src/modules/conta/laboral/piezas/pestanas.ts
//
// Las pestañas de Laboral: solo pantallas que existen.
// «Todas las empresas» solo en un despacho (lo mismo que hace el menú).

import { CONTA, rutaConta } from '@/config/navegacion'
import type { Pestana } from './Piezas'

const pagina = (p: string) => rutaConta(CONTA.rutas.laboralPagina, { pagina: p })

export function pestanasLaboral(asesoria: boolean): Pestana[] {
  return [
    { id: 'equipo', texto: 'Equipo', a: rutaConta(CONTA.rutas.laboral) },
    ...(asesoria ? [{ id: 'empresas', texto: 'Todas las empresas', a: pagina('empresas') }] : []),
    { id: 'nominas', texto: 'Nóminas', a: pagina('nominas') },
    { id: 'vencimientos', texto: 'Vencimientos', a: pagina('vencimientos') },
    { id: 'alta', texto: 'Dar de alta', a: pagina('alta') },
    { id: 'importar-historial', texto: 'Traer de Cegid', a: pagina('importar-historial') },
  ]
}
