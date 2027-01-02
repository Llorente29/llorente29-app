// src/modules/conta/fichaCliente/otraCuenta.ts
//
// Sumied (2/01/2027) · Un cliente puede llevar su contabilidad en su propia cuenta de Sumied (Frango, en «Piri Piri»). Eso
// SÍ es llevársela: quien tiene esa cuenta entra desde su ficha. Se abre la otra cuenta entera (como el selector de
// empresas): no se mezcla nada entre ellas.

import { cuentaDeLaEmpresa } from '@/modules/conta/fichaCliente/contabilidadCliente'
import { useLeer } from '@/modules/conta/libros/contexto'
import { abrirEmpresa, misEmpresas } from '@/modules/multitenancy/services/empresasService'

/** `listo` false: aún no se sabe. `cuenta` null: la empresa no está en ninguna de tus cuentas. */
export function useOtraCuenta(companyId: string | null) {
  const leido = useLeer(companyId ? () => misEmpresas().then((c) => ({ c })) : null, `otra-cuenta|${companyId ?? ''}`)
  const cuenta = companyId && leido.datos ? cuentaDeLaEmpresa(leido.datos.c, companyId) : null
  return {
    listo: !!leido.datos,
    cuenta,
    /** Abre la otra cuenta con esa empresa elegida y recarga en `destino`. */
    entrar: (destino: string) => (cuenta && companyId ? abrirEmpresa(cuenta.account_id, companyId, destino) : Promise.resolve()),
  }
}
