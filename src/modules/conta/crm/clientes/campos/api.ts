// src/modules/conta/crm/clientes/campos/api.ts
//
// CRM26 · Lecturas y escrituras de los campos del cliente y de la importación. Todo con las funciones de la 1400 y
// SIEMPRE con la cuenta (regla 9): los valores no se leen a mano (los sensibles salen tapados). Nada va a Bitrix24.
import { rpc } from '@/modules/conta/services/bd'
import type { ConfigCampos, DatosCliente, FilaImportar, ResultadoImportar, TipoCampo } from '@/modules/conta/crm/clientes/campos/modelo'

export const leerCampos = (cuenta: string) => rpc<ConfigCampos>('conta_crm_cliente_campos', { p_cuenta: cuenta })
export const leerDatos = (cuenta: string, party: string) => rpc<DatosCliente>('conta_crm_cliente_datos', { p_cuenta: cuenta, p_party: party })
export const guardarDato = (cuenta: string, party: string, clave: string, valor: unknown) =>
  rpc<unknown>('conta_crm_cliente_dato_guardar', { p_cuenta: cuenta, p_party: party, p_clave: clave, p_valor: valor })

export const aplicarSector = (cuenta: string, sector: string) => rpc<number>('conta_crm_cliente_sector', { p_cuenta: cuenta, p_sector: sector })
export async function guardarCampo(cuenta: string, c: { id: string | null; nombre: string; tipo: TipoCampo; opciones: string[]; sensible: boolean; seccion: string }): Promise<string> {
  const id = await rpc<string>('conta_crm_cliente_campo_guardar', {
    p_cuenta: cuenta, p_id: c.id, p_nombre: c.nombre, p_tipo: c.tipo, p_opciones: c.opciones, p_sensible: c.sensible,
  })
  // CRM28: un campo siempre sale en una sección elegida (una función aparte para no cambiar la firma de la anterior).
  await rpc<void>('conta_crm_cliente_campo_seccion', { p_cuenta: cuenta, p_id: id, p_seccion: c.seccion })
  return id
}
/** CRM28 · «Ver» un dato delicado: la base lo enseña a quien tiene permiso y apunta quién y cuándo. */
export const verDatoDelicado = (cuenta: string, party: string, clave: string) =>
  rpc<unknown>('conta_crm_dato_ver', { p_cuenta: cuenta, p_party: party, p_clave: clave })
export const ocultarCampo = (cuenta: string, id: string, oculto: boolean) =>
  rpc<void>('conta_crm_cliente_campo_ocultar', { p_cuenta: cuenta, p_id: id, p_oculto: oculto })
export const ordenarCampos = (cuenta: string, ids: string[]) => rpc<void>('conta_crm_cliente_campo_ordenar', { p_cuenta: cuenta, p_ids: ids })

export const importar = (cuenta: string, filas: FilaImportar[], fichero: string, probar: boolean) =>
  rpc<ResultadoImportar>('conta_crm_clientes_importar', { p_cuenta: cuenta, p_filas: filas, p_fichero: fichero, p_probar: probar })
