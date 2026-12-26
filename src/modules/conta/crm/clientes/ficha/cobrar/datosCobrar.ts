// src/modules/conta/crm/clientes/ficha/cobrar/datosCobrar.ts
//
// Lo que lee la parte de cobrar de la ficha, sin repetir lecturas: la tarifa sale de la pantalla de Clientes que la ficha ya
// tiene (leerPantallaCompartida) y «fuera de este mes», de conta_cobro_fuera_mes (cuotas/datos.ts).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { catalogoYAsignaciones } from '@/modules/conta/gestoria/g04/modelo'
import { preciosDeMeses } from '../../../../../../../supabase/functions/_shared/cobro/datos'
import { leerPantallaCompartida } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import { leerFueraDelMes, type FueraDelMes } from '@/modules/conta/gestoria/cuotas/datos'

export function useCatalogoFicha(cuenta: string) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha-catalogo'], staleTime: 60_000, retry: false,
    queryFn: async () => {
      const d = await leerPantallaCompartida(qc, cuenta)
      return {
        precios: catalogoYAsignaciones(d).catalogo.precios,
        // Con precios «IVA incluido», lo que se escribe ya lo lleva dentro (conta_fiscal_del_cobro).
        conIva: new Set((Array.isArray(d.fiscal?.empresas) ? (d.fiscal.empresas as Record<string, unknown>[]) : []).filter((x) => x.precios_con_iva !== false).map((x) => String(x.company_id))),
        /** Los precios puestos por meses y la suscripción de GoCardless de cada cuota, por su id de línea. */
        deMeses: new Map(d.asignaciones.map((a) => [String(a.id).replace(/^linea:/, ''), preciosDeMeses(a)] as const).filter(([, x]) => x.length > 0)),
        suscripcionDe: new Map(d.asignaciones.filter((a) => a.suscripcion_gc_id).map((a) => [String(a.id).replace(/^linea:/, ''), String(a.suscripcion_gc_id)])),
        encendidas: new Set(d.ajustes.filter((a) => a.cambios_de_tarifa === true).map((a) => String(a.company_id))),
      }
    },
  })
}

/** Si este cliente está fuera del cobro de ese mes, por qué y quién lo dijo; null si no. */
export function useFueraDelMes(cuenta: string, empresa: string, mes: string, partyId: string) {
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha-fuera-mes', empresa, mes, partyId], staleTime: 60_000, retry: false,
    queryFn: async (): Promise<FueraDelMes | null> => (await leerFueraDelMes(cuenta, empresa, mes)).find((x) => x.partyId === partyId) ?? null,
  })
}

/** Después de cambiar algo de lo que se le cobra: se vuelve a leer todo lo del cobro de la ficha. */
export function useRefrescarCobro(cuenta: string) {
  const qc = useQueryClient()
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['crm', cuenta] }),
      ...['ficha-cargos-extra', 'ficha-notas-cargo', 'ficha-trabajos-extra', 'ficha-calendario-cobro'].map((k) => qc.invalidateQueries({ queryKey: [k, cuenta] })),
    ])
  }
}
