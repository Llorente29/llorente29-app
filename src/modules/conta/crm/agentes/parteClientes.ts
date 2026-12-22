// src/modules/conta/crm/agentes/parteClientes.ts
//
// ALM1 · El parte de clientes de Alma, sin navegador ni base: de lo que lee conta_crm_agente_clientes_base salen los lotes para aprobar y lo que
// necesita a una persona. No usa IA. Nadie se esconde (regla 7). Núcleo puro.
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'

interface Uno { party_id: string; cliente: string }
interface Quien extends Uno { para: string | null; para_nombre: string | null }
export type Dato = 'nif' | 'correo' | 'telefono' | 'direccion'
export interface Propuesta extends Quien { id: string; area: string }
export interface Incompleta extends Quien { faltan: Dato[]; registro_id: string | null; correo: string | null }
export interface Callado extends Quien { ultimo: string }
export interface Repetida { id: string; a: string; b: string; seguro: boolean }
export interface BaseClientes {
  activos: number; propuestas: Propuesta[]; sin_responsable: Uno[]; incompletas: Incompleta[]; callados: Callado[]
  sin_contactos: number; duplicados: Repetida[]; en_marcha: number; subiendo: string[]
}
export interface ParteClientes extends Omit<BaseClientes, 'incompletas' | 'subiendo'> {
  /** A quien se le puede escribir pidiéndole los datos, y a quien hay que llamar porque no hay correo. */
  pedir: Incompleta[]; llamar: Incompleta[]; apartados: Uno[]
}

/** Los que salen marcados: el lote entero de un golpe solo si alguien lo marca a propósito. */
export const DE_UNA_VEZ = 20
export const sinMarcar = (claves: readonly string[]): string[] => claves.slice(DE_UNA_VEZ)

export const NOMBRE_DATO: Record<Dato, string> = { nif: 'NIF', correo: 'correo', telefono: 'teléfono', direccion: 'dirección fiscal' }
export const datosQueFaltan = (faltan: readonly Dato[]): string => {
  const n = faltan.map((d) => NOMBRE_DATO[d])
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}

export function parteClientes({ incompletas, subiendo, ...b }: BaseClientes): ParteClientes {
  const suben = new Set(subiendo), esta = (x: Uno) => !suben.has(x.party_id), apartados = new Map<string, Uno>()
  for (const x of [...b.propuestas, ...b.sin_responsable, ...incompletas, ...b.callados]) if (!esta(x)) apartados.set(x.party_id, { party_id: x.party_id, cliente: x.cliente })
  const van = incompletas.filter(esta)
  return {
    ...b, propuestas: b.propuestas.filter(esta), sin_responsable: b.sin_responsable.filter(esta), callados: b.callados.filter(esta),
    pedir: van.filter((x) => x.registro_id && x.correo), llamar: van.filter((x) => !x.registro_id || !x.correo),
    apartados: [...apartados.values()].sort((x, y) => x.cliente.localeCompare(y.cliente, 'es')),
  }
}

export function correoDatos(cliente: string, faltan: readonly Dato[]): { asunto: string; texto: string } {
  const uno = faltan.length === 1, n = faltan.map((d) => NOMBRE_DATO[d])
  return {
    asunto: uno ? `Nos falta un dato tuyo: ${n[0]}` : `Nos faltan ${n.length} datos tuyos`,
    texto: `Hola, ${cliente}:\n\nEstamos poniendo al día tu ficha y nos ${uno ? 'falta' : 'faltan'}:\n\n${n.map((x) => `· ${x}`).join('\n')}\n\nPuedes contestar a este correo con ${uno ? 'ese dato' : 'esos datos'}.\n\nGracias.`,
  }
}

/** Los títulos empiezan por «Clientes · »: es como mañana se sabe que ya tienen su tarea (ver la 1800). */
export const tareaDeFicha = (x: Incompleta, pedidoA: string | null) => ({
  titulo: `Clientes · Completar la ficha: ${datosQueFaltan(x.faltan)}`.slice(0, 200),
  detalle: pedidoA ? `Se le ha escrito a ${pedidoA}. Cuando conteste, apúntalo en su ficha; si no, llámale.` : 'No tiene correo en su ficha del CRM: hay que llamarle.',
})
export const tareaDeCallado = (x: Callado) => ({ titulo: `Clientes · Hablar con ${x.cliente}`.slice(0, 200), detalle: `El último contacto apuntado es del ${ddmm(x.ultimo)}.` })
