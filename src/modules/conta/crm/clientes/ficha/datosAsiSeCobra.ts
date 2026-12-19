// src/modules/conta/crm/clientes/ficha/datosAsiSeCobra.ts
//
// CB1 · La lectura de «Así se le cobra»: conta_cobro_comprobar_ficha, UNA vez por empresa que le factura (solo lectura; la función
// comprueba que quien llama es de la cuenta). Regla 31: es la misma función que usará «Revisar el cobro» (CB2).
import { useQuery } from '@tanstack/react-query'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { rpc } from '@/modules/conta/services/bd'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

export function useAsiSeCobra(cuenta: string | null, partyId: string, mes: string) {
  const { empresas } = useEmpresas()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha360-asi-se-cobra', partyId, mes, empresas.map((e) => e.id).join(',')],
    enabled: !!cuenta && !!partyId && empresas.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<FichaCobro[]> => {
      const filas = await Promise.all(empresas.map(async (e): Promise<FichaCobro | null> => {
        const f = await rpc<FichaCobro | null>('conta_cobro_comprobar_ficha', { p_company: e.id, p_mes: mes, p_party: partyId })
        return f ? { ...f, empresa_id: e.id } : null
      }))
      return filas.filter((x): x is FichaCobro => !!x)
    },
  })
}
