// src/modules/conta/crm/agentes/parteFiscalDatos.ts
//
// JUS1 · Lo que lee y hace el parte de Justo, con la sesión de la persona y por las funciones de siempre: crear la tarea colgada del cliente y
// marcar un modelo como presentado. Nada sale hacia el cliente ni hacia Hacienda.
import { rpc } from '@/modules/conta/services/bd'
import { crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { marcarObligacion } from '@/modules/conta/crm/clientes/ficha/apiObligaciones'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import type { Hecho } from '@/modules/conta/crm/agentes/Lote'
import { siguienteLaborable } from '@/modules/conta/crm/agentes/parteCobros'
import { parteFiscal, tareaDeNotificacion, type BaseFiscal, type Notificacion, type ParteFiscal, type PorMarcar, type TareaFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import { tareaPara } from '@/modules/conta/crm/agentes/trabajos'

export const leerParteFiscal = async (cuenta: string, hoy: string): Promise<ParteFiscal> => parteFiscal(await rpc<BaseFiscal>('conta_crm_agente_fiscal_base', { p_cuenta: cuenta }), hoy)

const probar = async (f: () => Promise<string>): Promise<Hecho> => {
  try { return { bien: true, texto: await f(), seguir: true } } catch (e) { return { bien: false, texto: e instanceof Error ? e.message.replace(/^conta_\w+: /, '') : String(e), seguir: true } }
}
const crear = (cuenta: string, yo: string | null, x: { party_id: string; para: string | null; para_nombre: string | null }, t: { titulo: string; detalle: string; vence: string }) => probar(async () => {
  await crearTareaDelCliente(cuenta, x.party_id, { titulo: t.titulo, detalle: t.detalle, responsable_id: x.para ?? yo ?? undefined, vence_at: deCampoFecha(t.vence) ?? undefined })
  return tareaPara(x.para, x.para_nombre, yo)
})

export const crearTareaFiscal = (cuenta: string, yo: string | null, x: TareaFiscal) => crear(cuenta, yo, x, x)
export const atenderNotificacion = (cuenta: string, yo: string | null, n: Notificacion, hoy: string) => crear(cuenta, yo, n, { ...tareaDeNotificacion(n), vence: siguienteLaborable(hoy) })

export const marcarPresentado = (cuenta: string, x: PorMarcar) => probar(async () => {
  await marcarObligacion({ cuenta, partyId: x.party_id, modelo: x.modelo.modelo, ejercicio: x.modelo.ejercicio, periodo: x.modelo.periodo, estado: 'presentada', motivo: null, presentadaEl: x.el })
  return 'Marcado como presentado.'
})
