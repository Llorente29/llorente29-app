// src/modules/conta/menu/usePorRevisar.ts
//
// Sumied (26/12) · El número de «Revisar» en el menú nuevo: lo que espera tu sí en TODOS los clientes, con la vara de la
// propia pantalla (regla 31: conta_pendientes, los tres tipos de bandeja/bandeja.ts).
//
// Se lee de una vez para todos (hoyEmpresasService), y otra a los quince minutos. Mientras tanto, Revisar deja aquí su total
// según se aprueba (BandejaPage). Si la función aún no está en esa base, cliente a cliente, y con más de SOLO_HASTA no se
// pregunta desde el menú: sale el que deja Revisar al abrirla.

import { useQuery } from '@tanstack/react-query'
import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { leerHoyEmpresas } from '@/modules/conta/services/hoyEmpresasService'
import { ayerEnMadrid } from '@/modules/conta/services/inicioService'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'

const A_LA_VEZ = 4
const SOLO_HASTA = 25

export const clavePorRevisar = (cuenta: string | null | undefined, empresas: readonly { id: string }[]): string[] =>
  ['conta', 'por-revisar', cuenta ?? '', empresas.map((e) => e.id).join(',')]

/** La suma de lo que se ha podido contar; null si no se ha podido contar nada. */
export function sumarPorRevisar(xs: readonly (Pendientes | null)[]): number | null {
  const partes = xs.flatMap((p) => (p ? [p.facturasParaMirar, p.asientosPorValidar, p.bancosConfirmar] : [])).filter((x): x is number => x !== null)
  return partes.length === 0 ? null : partes.reduce((s, x) => s + x, 0)
}

async function leerPorRevisar(cuenta: string, empresas: readonly { id: string }[]): Promise<number | null> {
  const deUnaVez = await leerHoyEmpresas(cuenta, empresas.map((e) => e.id), ayerEnMadrid(hoyEnMadrid()), false)
  if (deUnaVez) return sumarPorRevisar([...deUnaVez.values()].map((x) => x.pendientes))
  if (empresas.length > SOLO_HASTA) return null
  const leido: (Pendientes | null)[] = []
  for (let i = 0; i < empresas.length; i += A_LA_VEZ) leido.push(...await Promise.all(empresas.slice(i, i + A_LA_VEZ).map((e) => leerPendientes(e.id))))
  return sumarPorRevisar(leido)
}

export function usePorRevisar(cuenta: string | null | undefined, empresas: readonly { id: string }[]): number | null {
  const q = useQuery({
    queryKey: clavePorRevisar(cuenta, empresas), queryFn: () => leerPorRevisar(cuenta as string, empresas), enabled: !!cuenta && empresas.length > 0,
    staleTime: 900_000, refetchInterval: 900_000, refetchOnWindowFocus: false, retry: false,
  })
  return q.data ?? null
}
