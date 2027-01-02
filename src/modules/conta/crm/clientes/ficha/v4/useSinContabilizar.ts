// src/modules/conta/crm/clientes/ficha/v4/useSinContabilizar.ts
//
// La cifra «Sin contabilizar» de la cabecera: lo que espera en la contabilidad del cliente (facturas, asientos y movimientos
// del banco), con la misma cuenta que el menú (conta_pendientes). Se lee aparte y cuando la ficha ya está pintada: no la retrasa.
import { useQuery } from '@tanstack/react-query'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { sumaEntera } from '@/modules/conta/lib/cifrasLibro'
import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { filaDelCliente } from '@/modules/conta/services/fichaClienteService'
import { contabilidadDe } from '@/modules/conta/fichaCliente/contabilidadCliente'

/** `n` null: tiene contabilidad, pero no se ha podido contar. */
export type SinContabilizar = { lleva: true; n: number | null } | { lleva: false; otraCuenta?: boolean }

export function useSinContabilizar(cuenta: string | null, partyId: string, listo: boolean) {
  const { empresas, inactivas, cargando } = useEmpresas()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha-sin-contabilizar', partyId, empresas.length], enabled: !!cuenta && listo && !cargando, staleTime: 60_000, retry: false,
    queryFn: async (): Promise<SinContabilizar> => {
      const de = contabilidadDe(await filaDelCliente(cuenta!, partyId), [...empresas, ...(inactivas ?? [])])
      if (de.que !== 'empresa') return { lleva: false, otraCuenta: de.que === 'otra_cuenta' }
      const p = await leerPendientes(de.empresa.id)
      // Las compras por decidir son de toda la cuenta, no de este cliente: no se cuentan aquí.
      return { lleva: true, n: p ? sumaEntera([p.facturasParaMirar, p.facturasPorAclarar, p.asientosPorValidar, p.bancosConfirmar, p.bancosAclarar]) : null }
    },
  })
}
