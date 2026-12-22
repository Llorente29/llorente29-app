// src/modules/conta/crm/agentes/parteClientesDatos.ts
//
// ALM1 · Lo que lee y hace el parte de Alma, con la sesión de la persona y por las funciones de siempre: aceptar quién lleva a un cliente,
// escribirle por la bandeja del despacho (queda en su ficha) y crear la tarea colgada del cliente.
import { rpc } from '@/modules/conta/services/bd'
import { aceptarPropuestaResponsable, crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { proximoLunes } from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import type { Hecho } from '@/modules/conta/crm/agentes/Lote'
import { siguienteLaborable } from '@/modules/conta/crm/agentes/parteCobros'
import { correoDatos, parteClientes, tareaDeCallado, tareaDeFicha, type BaseClientes, type Callado, type Incompleta, type ParteClientes, type Propuesta } from '@/modules/conta/crm/agentes/parteClientes'
import { tareaPara } from '@/modules/conta/crm/agentes/trabajos'

export const leerParteClientes = async (cuenta: string): Promise<ParteClientes> => parteClientes(await rpc<BaseClientes>('conta_crm_agente_clientes_base', { p_cuenta: cuenta }))

const mensaje = (e: unknown) => (e instanceof Error ? e.message.replace(/^conta_\w+: /, '') : String(e))
const probar = async (f: () => Promise<string>): Promise<Hecho> => {
  try { return { bien: true, texto: await f(), seguir: true } } catch (e) { return { bien: false, texto: mensaje(e), seguir: true } }
}
const tarea = async (cuenta: string, yo: string | null, x: { party_id: string; para: string | null; para_nombre: string | null }, t: { titulo: string; detalle: string }, vence: string) => {
  await crearTareaDelCliente(cuenta, x.party_id, { ...t, responsable_id: x.para ?? yo ?? undefined, vence_at: deCampoFecha(vence) ?? undefined })
  return tareaPara(x.para, x.para_nombre, yo)
}

export const aceptar = (cuenta: string, x: Propuesta) => probar(async () => {
  const r = await aceptarPropuestaResponsable(cuenta, x.party_id, x.area)
  return r.igual ? 'Ya lo llevaba.' : `Ahora lo lleva ${x.para_nombre ?? 'esa persona'}.`
})
export const llamarPorDatos = (cuenta: string, yo: string | null, x: Incompleta, hoy: string) => probar(() => tarea(cuenta, yo, x, tareaDeFicha(x, null), siguienteLaborable(hoy)))
export const hablar = (cuenta: string, yo: string | null, x: Callado, hoy: string) => probar(() => tarea(cuenta, yo, x, tareaDeCallado(x), siguienteLaborable(hoy)))

/** El correo y la tarea que espera la respuesta. Si el correo sale y la tarea no, se dice: el correo no se repite por eso. */
export const pedirDatos = (cuenta: string, yo: string | null, x: Incompleta, hoy: string) => probar(async () => {
  const c = correoDatos(x.cliente, x.faltan)
  await rpc<string>('conta_crm_mandar_mensaje', { p_registro: x.registro_id, p_canal: 'correo', p_plantilla: { asunto: c.asunto }, p_texto: c.texto })
  try { await tarea(cuenta, yo, x, tareaDeFicha(x, x.correo), proximoLunes(hoy)) } catch (e) { return `Correo enviado a ${x.correo}, pero no se ha creado la tarea que espera la respuesta: ${mensaje(e)}` }
  return `Correo enviado a ${x.correo}. Se revisa el ${proximoLunes(hoy).split('-').reverse().slice(0, 2).join('/')}.`
})
