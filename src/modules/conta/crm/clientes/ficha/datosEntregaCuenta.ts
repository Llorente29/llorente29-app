// IAN2 · Entregas a cuenta de un cliente: lo que ha adelantado y aún no está en una factura ni en un recibo. Lee con RLS y SIEMPRE por
// account_id (regla 9); escribe SOLO con las funciones de la 20261222T0330 (conta_cobro_entrega_cuenta_guardar / _cerrar). Regla 40:
// conta_cobro_entrega_cuenta(id, account_id, company_id, party_id, concepto, fecha, cent, via, cerrada_at) y company(id, account_id, trade_name, legal_name).
import { useQuery } from '@tanstack/react-query'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'

export type ViaEntrega = 'transferencia' | 'tarjeta' | 'bizum' | 'efectivo'
export const VIAS_ENTREGA: { id: ViaEntrega; texto: string }[] = [
  { id: 'transferencia', texto: 'Transferencia' }, { id: 'tarjeta', texto: 'Tarjeta' }, { id: 'bizum', texto: 'Bizum' }, { id: 'efectivo', texto: 'Efectivo' },
]
export interface EntregaCuenta { id: string; empresaId: string; concepto: string; fecha: string; cent: number; via: ViaEntrega; por: string | null }
export interface EmpresaQueCobra { id: string; nombre: string }
export interface DatosEntregas { abiertas: EntregaCuenta[]; empresas: EmpresaQueCobra[] }

type Fila = Record<string, unknown>

export async function leerEntregas(cuenta: string, partyId: string): Promise<DatosEntregas> {
  const [e, c] = await Promise.all([
    tabla('conta_cobro_entrega_cuenta').select('id, company_id, concepto, fecha, cent, via, creado_por_nombre').eq('account_id', cuenta).eq('party_id', partyId).is('cerrada_at', null).order('fecha').limit(500),
    tabla('company').select('id, trade_name, legal_name').eq('account_id', cuenta).eq('is_active', true).limit(200),
  ])
  for (const r of [e, c]) if (r.error) throw new Error(mensaje('No se han podido leer las entregas a cuenta', r.error as never))
  return {
    abiertas: ((e.data ?? []) as Fila[]).map((x) => ({
      id: String(x.id), empresaId: String(x.company_id), concepto: String(x.concepto), fecha: String(x.fecha), cent: Number(x.cent), via: x.via as ViaEntrega, por: (x.creado_por_nombre as string | null) ?? null,
    })),
    empresas: ((c.data ?? []) as Fila[]).map((x) => ({ id: String(x.id), nombre: String(x.trade_name || x.legal_name || 'Empresa sin nombre') })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
  }
}

export const useEntregas = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-entregas-cuenta', cuenta, partyId], queryFn: () => leerEntregas(cuenta, partyId), staleTime: 30_000 })

export interface EntregaNueva { empresa: string; partyId: string; concepto: string; fecha: string; cent: number; via: ViaEntrega; clave: string }

export const apuntarEntrega = (n: EntregaNueva) =>
  rpc<{ id: string; repetido: boolean; frase: string }>('conta_cobro_entrega_cuenta_guardar', {
    p_company: n.empresa, p_party: n.partyId, p_concepto: n.concepto, p_fecha: n.fecha, p_cent: n.cent, p_via: n.via, p_clave: n.clave,
  })

export const cerrarEntrega = (e: EntregaCuenta, como: 'descontada' | 'error') =>
  rpc<{ frase: string }>('conta_cobro_entrega_cuenta_cerrar', { p_company: e.empresaId, p_id: e.id, p_como: como })
