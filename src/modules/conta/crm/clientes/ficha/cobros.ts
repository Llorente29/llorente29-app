// src/modules/conta/crm/clientes/ficha/cobros.ts
//
// CRM23 · La lectura de «Lo que paga» de la ficha 360: la ficha de cobros de «Migrar Cegid» (G04) tal cual, sin
// duplicar su cálculo, y de dónde sale el precio de cada servicio. Fuera del componente por la regla del lint
// (react-refresh: un fichero de componentes solo exporta componentes).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { leerFicha } from '@/modules/conta/gestoria/g04/datos'
import { leerCuotas, leerExtras } from '@/modules/conta/crm/clientes/api'
import { conLoQueDebe, devueltosDelCliente } from '@/modules/conta/crm/clientes/ficha/loQueDebe'
import { leerPantallaCompartida } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import { modeloFicha, type ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { rutaConta } from '@/config/navegacion'
import type { TonoChip } from '@/modules/conta/crm/piel/Piel'

/** La dirección de la ficha 360 de un cliente. */
export const rutaFichaCliente = (id: string) => rutaConta(`crm/clientes/${encodeURIComponent(id)}`)


/** De dónde sale el precio de un servicio (la primera parte del detalle de G04), como chip. */
export function origenDelPrecio(detalle: string): { texto: string; tono: TonoChip } | null {
  const primera = detalle.split(' · ')[0]
  if (primera === 'Precio de tarifa') return { texto: 'Tarifa', tono: 'azul' }
  if (primera === 'Precio de este cliente') return { texto: 'Precio propio', tono: 'violeta' }
  if (primera === 'Precio especial') return { texto: 'Precio especial', tono: 'ambar' }
  if (primera === 'Sin precio') return { texto: 'Sin precio', tono: 'rojo' }
  return null
}

export function useLoQuePaga(cuenta: string | null, partyId: string) {
  const { empresas } = useEmpresas()
  const qc = useQueryClient()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha360-cobros', partyId, empresas.map((e) => e.id).join(',')],
    enabled: !!cuenta && !!partyId,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<ModeloFicha | null> => {
      const [datos, extra] = await Promise.all([leerPantallaCompartida(qc, cuenta!), leerFicha(cuenta!, partyId)])
      const pendientes = extra.pendientes.map((x) => ({ id: String(x.id), tipo: String(x.tipo), porque: String(x.porque ?? '') }))
      const m = modeloFicha(datos, extra, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), partyId, null, hoyEnMadrid(), pendientes)
      if (!m) return null
      // CLI29 · Lo que debe, del motor de impagados y de las mismas empresas que la lista de Clientes.
      const { cobradoras } = await qc.fetchQuery({ queryKey: ['crm', cuenta, 'clientes-lista'], staleTime: 60_000, queryFn: () => leerExtras(cuenta!) })
      return conLoQueDebe(m, devueltosDelCliente(await leerCuotas(cobradoras), partyId))
    },
  })
}

