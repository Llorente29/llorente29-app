// src/modules/conta/crm/documentosPedidos/modelo.ts
//
// RECL1 · Los documentos pedidos a los clientes y cómo se reclaman. Sin red ni pantalla (tests/unit/modules/conta/crm/papelesPedidos.test.ts). Qué falta, a
// quién le toca y por qué se para lo decide la base (_conta_crm_papeles_lista): aquí solo se cuenta.
import type { Ajuste } from '@/modules/conta/renta/recordatorios/modelo'

export type EstadoPeticion = 'esperando' | 'contestado' | 'parado' | 'fallido' | 'agotado'
export interface Falta { clave: string; nombre: string; suelto: boolean }
export interface PeticionAbierta {
  id: string; party_id: string; nombre: string; para: string; creada_at: string; van: number; veces: number; ultimo_at: string | null
  estado: EstadoPeticion; contesto_at: string | null; conversacion_id: string | null; toca_at: string | null; pedidos: number; faltan: Falta[]
}
export interface RecordatorioHecho { id: string; party_id: string; nombre: string; numero: number; para: string; at: string; estado: string; fallo: string | null }
/** Lo que da conta_crm_papeles_como. */
export interface ComoSeReclama extends Ajuste { encendido: boolean; cambiado_at: string | null; puedo_encender: boolean; hay_correo: boolean }
/** Lo que da conta_crm_papeles_pendientes. */
export interface Pendientes extends ComoSeReclama { peticiones: PeticionAbierta[]; hechos: RecordatorioHecho[]; texto: { asunto: string; texto: string } }

export const diaEs = (iso: string): string => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))

/** ¿Se está ocupando Sumied de esta? Si no, le toca a una persona. */
export const laLlevaSumied = (d: Pick<ComoSeReclama, 'encendido' | 'hay_correo'>, p: Pick<PeticionAbierta, 'estado'>): boolean => d.encendido && d.hay_correo && p.estado === 'esperando'

/** Primero lo que espera a una persona (lo que ha contestado, delante); después, lo que lleva Sumied. Se ven todas (regla 7). */
export function repartir(d: Pick<Pendientes, 'encendido' | 'hay_correo' | 'peticiones'>): { tuyas: PeticionAbierta[]; deSumied: PeticionAbierta[] } {
  const orden: Record<EstadoPeticion, number> = { contestado: 0, fallido: 1, agotado: 2, esperando: 3, parado: 4 }
  return {
    tuyas: d.peticiones.filter((p) => !laLlevaSumied(d, p)).sort((a, b) => orden[a.estado] - orden[b.estado] || a.creada_at.localeCompare(b.creada_at)),
    deSumied: d.peticiones.filter((p) => laLlevaSumied(d, p)).sort((a, b) => (a.toca_at ?? '9').localeCompare(b.toca_at ?? '9') || a.creada_at.localeCompare(b.creada_at)),
  }
}

const veces = (n: number) => (n === 1 ? 'una vez' : `${n} veces`)
/** Qué le pasa, en una frase. */
export function comoVa(d: Pick<ComoSeReclama, 'encendido' | 'hay_correo'>, p: PeticionAbierta, ahora: number): string {
  if (p.estado === 'contestado') return `Contestó el ${diaEs(p.contesto_at!)}. Mira si ha llegado lo que falta.`
  if (p.estado === 'fallido') return 'El último recordatorio no ha salido. Revisa su correo.'
  if (p.estado === 'agotado') return `Se le ha recordado ${veces(p.van)} y no contesta.`
  if (p.estado === 'parado') return 'Sin recordatorios.'
  if (!laLlevaSumied(d, p)) return 'Los recordatorios están apagados.'
  const lleva = p.van ? `Recordado ${veces(p.van)}. ` : ''
  if (!p.toca_at) return `${lleva}Era el último: se espera su respuesta.`
  return `${lleva}${p.van ? 'El siguiente' : 'El primer recordatorio'} sale ${Date.parse(p.toca_at) <= ahora ? 'en el próximo reparto' : `el ${diaEs(p.toca_at)}`}.`
}

/** «Falta 1 de 3»: lo que queda de lo que se pidió. */
export const cuantoFalta = (p: Pick<PeticionAbierta, 'faltan' | 'pedidos'>): string => `${p.faltan.length === 1 ? 'Falta 1' : `Faltan ${p.faltan.length}`} de ${p.pedidos}`

/** Lo que se dice al pedir, junto a la casilla. */
export const fraseReclamar = (c: Pick<ComoSeReclama, 'encendido' | 'hay_correo' | 'a_los_dias' | 'cada_dias' | 'veces'>): string =>
  !c.encendido || !c.hay_correo ? 'Los recordatorios al cliente están apagados.'
    : `Un correo a los ${c.a_los_dias} días y ${c.veces > 1 ? `otro cada ${c.cada_dias}, hasta ${c.veces}` : 'ninguno más'}. Paran cuando lo suba o conteste.`

/** Lo escrito a mano, una cosa por línea, sin repetir. */
export function leerSueltos(texto: string): string[] {
  const vistos = new Set<string>()
  return texto.split('\n').map((l) => l.replace(/^[\s·•*-]+/, '').trim().slice(0, 200)).filter((l) => l.length >= 2 && !vistos.has(l.toLowerCase()) && !!vistos.add(l.toLowerCase()))
}
