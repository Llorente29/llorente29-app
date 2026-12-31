// src/modules/conta/prevenir/api.ts
//
// SIM2 y SUB2 · Lo que el simulacro, las cartas parecidas y las subvenciones piden a la base. Nada de aquí escribe a un cliente ni avisa al
// equipo: las tareas se crean para quien pulsa el botón y solo en Sumied, sin pasar a Bitrix24.
import { rpc } from '@/modules/conta/services/bd'
import { yo } from '@/modules/conta/crm/canal'
import { crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { tandas, type Nota, type Simulacro } from './comprobaciones'
import type { ClienteDe, Decision, FilaDeCliente, Lista } from './subvenciones'

export const leerSimulacro = (cuenta: string) => rpc<Simulacro[]>('conta_cyn_simulacro_lista', { p_cuenta: cuenta, p_party: null })
export const decir = (cuenta: string, party: string, clave: string, que: Nota['que'] | null, motivo: string | null) =>
  rpc<string>('conta_cyn_simulacro_decir', { p_cuenta: cuenta, p_party: party, p_clave: clave, p_que: que, p_motivo: motivo })

/** Lo pasa de 25 en 25 y va diciendo por dónde va. Si una tanda falla, dice cuántos van hechos. */
export async function pasar(cuenta: string, partes: readonly string[], alAvanzar: (hechos: number) => void): Promise<number> {
  let hechos = 0
  for (const t of tandas(partes)) {
    try { hechos += await rpc<number>('conta_cyn_simulacro_pasar', { p_cuenta: cuenta, p_clientes: t }) } catch (e) {
      throw new Error(`${hechos ? `Pasado a ${hechos} de ${partes.length} clientes y se ha parado. ` : ''}${(e as Error).message}`, { cause: e })
    }
    alAvanzar(hechos)
  }
  return hechos
}

/** Una tarea para quien la pide, colgada de la ficha del cliente y solo en Sumied. */
export async function tareaPropia(cuenta: string, party: string, titulo: string, detalle: string, puntos: string[] = []): Promise<string> {
  const mia = await yo()
  if (!mia) throw new Error('No se ha podido saber quién eres. Vuelve a entrar en Sumied.')
  await crearTareaDelCliente(cuenta, party, { titulo, detalle, responsable_id: mia, solo_sumied: true, puntos })
  return `Creada la tarea «${titulo}», a tu nombre y solo en Sumied.`
}

export const leerSubvenciones = (cuenta: string) => rpc<Lista>('conta_cyn_subv_lista', { p_cuenta: cuenta })
export const leerDeCliente = (cuenta: string, party: string) => rpc<FilaDeCliente[]>('conta_cyn_subv_cliente', { p_cuenta: cuenta, p_party: party })
export const leerClientesDe = (cuenta: string, numero: string) => rpc<ClienteDe[]>('conta_cyn_subv_clientes', { p_cuenta: cuenta, p_numero: numero })
export const decidir = (cuenta: string, numero: string, party: string | null, que: Decision, nota: string | null = null) =>
  rpc<string>('conta_cyn_subv_decidir', { p_cuenta: cuenta, p_numero: numero, p_party: party, p_que: que, p_nota: nota })
