// FD15 · Lo que la sección «Renta» de la ficha lee: UNA función del módulo Renta (solo lectura, security invoker, con la
// cuenta delante: regla 9). Nombre comprobado contra supabase/migrations/20261218T2000_fd15_renta_ficha.sql (regla 40).
import { rpc } from '@/modules/conta/services/bd'
import type { FilaRentaFicha } from '@/modules/conta/renta/ficha/modeloFicha'

export const leerRentaDelCliente = (cuenta: string, partyId: string) =>
  rpc<FilaRentaFicha[] | null>('conta_renta_ficha_cliente', { p_cuenta: cuenta, p_party: partyId }).then((x) => x ?? [])
