// src/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota.ts
//
// NC1 · Lo que lee la nota de cargo de la ficha. SOLO LECTURA: `select` con RLS y SIEMPRE con account_id (regla 9), y
// conta_pantalla_clientes / conta_fiscal_del_cobro, las mismas que lee la pantalla de Clientes (G04) y el servidor
// (`conta-cobro` · preparar). Nada se guarda: la vista previa se calcula en el navegador con el núcleo del servidor.
//
// Tablas y columnas, comprobadas contra supabase/migrations (regla 40; la lista está pegada en el PR):
//   conta_recibo            (account_id, company_id, party_id, mes, numero, estado, lineas, total_cent, cobrar_cent,
//                            anterior_cent, anterior_de_gocardless, factura, cambios, pide_clic, parado, cargo_el,
//                            motivo_devolucion, invoice_id, gc_cobro_id, preparado_at, emitida_at, decision)  g05_cobro_base · g05_motivo_devuelto · c1_nota_de_cargo
//   conta_gestoria_ajustes  (account_id, company_id, precios_con_iva, iva_pct, retencion_pct, dia_aviso, dia_cargo)  g04_tarifa_y_clientes · g05_cobro_base
//   conta_cobro_dia_cargo   (account_id, company_id, party_id, dia)                          c3_cobro_real
//   conta_cobro_mes         (account_id, company_id, mes, aviso_el, cargo_el)                g05_cobro_base
//   conta_gc_suscripcion    (account_id, company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado,
//                            inicio, proximo_cobro_fecha, proximo_cobro_importe, fin)                                    g01_clientes_cuotas
//   conta_cobro_cliente     (account_id, company_id, party_id, gc_cliente_id)                g01_clientes_cuotas
//   conta_gc_cobro_otra_via (account_id, company_id, gc_id)                             g04_tarifa_y_clientes
//   conta_gc_cliente        (account_id, company_id, gc_id, party_id)                        g01_clientes_cuotas
//   conta_gc_mandato        (account_id, company_id, gc_id, gc_cliente_id)                   g01_clientes_cuotas
//   conta_gc_cobro          (account_id, company_id, gc_id, mandato_gc_id, suscripcion_gc_id, fecha, importe, descripcion, estado)
//   conta_cobro_gocardless  (account_id, company_id, cobro_real)                             c3_cobro_real
//   conta_cobro_fuera_mes   (account_id, company_id, party_id, mes, motivo, vuelto_at)       cb2 (dejar fuera del mes)
//   conta_linea             (account_id, party_id, id, tipo)                                 (ya leída así en datosCobrosFicha.ts)
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { leerClientes, type DatosClientes } from '@/modules/conta/gestoria/g04/datos'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { leerFilasNota } from '../../../../../../../supabase/functions/_shared/cobro/filasNota'
import { montarNota, type DatosNota, type NotaDeEmpresa } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/montarNota'

/** La pantalla de Clientes (G04), compartida con «Lo que paga» para no leerla dos veces al abrir la ficha. */
export const clavePantallaClientes = (cuenta: string) => ['crm', cuenta, 'g04-pantalla-clientes'] as const
export const leerPantallaCompartida = (qc: QueryClient, cuenta: string): Promise<DatosClientes> =>
  qc.fetchQuery({ queryKey: clavePantallaClientes(cuenta), queryFn: () => leerClientes(cuenta), staleTime: 60_000 })

export type { DatosNota, NotaDeEmpresa }

export async function leerNotaDeCargo(qc: QueryClient, cuenta: string, partyId: string, hoy: string, nombres: Map<string, string>): Promise<DatosNota> {
  const pantalla = await leerPantallaCompartida(qc, cuenta)
  const filas = await leerFilasNota(tabla, (que, error) => new Error(mensaje(que, error as never)), {
    cuenta, partyId, hoy, deLaPantalla: pantalla.clientes.filter((c) => String(c.cliente_id) === partyId && c.empresa_id),
  })
  return montarNota(pantalla, filas, partyId, hoy, nombres)
}

export function useNotaDeCargo(cuenta: string | null, partyId: string, hoy: string) {
  const qc = useQueryClient()
  const { empresas } = useEmpresas()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha360-nota-de-cargo', partyId, hoy, empresas.map((e) => e.id).join(',')],
    enabled: !!cuenta && !!partyId,
    staleTime: 60_000,
    retry: false,
    queryFn: () => leerNotaDeCargo(qc, cuenta!, partyId, hoy, new Map(empresas.map((e) => [e.id, e.nombre]))),
  })
}

