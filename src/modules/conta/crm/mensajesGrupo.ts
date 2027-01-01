// src/modules/conta/crm/mensajesGrupo.ts
//
// MSJ1 · QUÉ MENSAJES ESPERAN RESPUESTA. El único sitio que lo decide: «Mensajes», «Hoy» y el número del menú usan esto, para que los
// tres den la misma cifra (tests/unit/modules/conta/crm/mensajesGrupo.test.ts). Quién lee cada mensaje: supabase/functions/conta-crm-mensaje-grupo.
//   · leerGrupos(cuenta): las conversaciones que NO esperan respuesta. Lectura ligera: no mira mensajes.
//   · grupoDe(c, grupos): a qué grupo va una conversación. LA QUE NO SALE EN LA LECTURA, ESPERA. Si la lectura falla, esperan todas.
//   · repartir(lista, grupos): todos los grupos a la vez, sin perder ni repetir ninguna conversación.
//   · esperanA(lista, grupos, yo, quien): las que esperan respuesta de una persona (el número del menú).
import { rpc } from '@/modules/conta/services/bd'
import { seLlevaFuera } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'

/** Lo que dice el servidor de las que no esperan. */
type GrupoServidor = 'documentos' | 'gracias' | 'organismo' | 'aviso'
/** 'antiguos': sin contestar desde hace más de un año (solo la copia de WhatsApp de 2024). */
export type GrupoMensaje = 'espera' | GrupoServidor | 'antiguos'
export type Grupos = ReadonlyMap<string, GrupoServidor>

export const NOMBRE_GRUPO: Record<GrupoMensaje, string> = {
  espera: 'Esperan respuesta',
  documentos: 'Han mandado documentación',
  gracias: 'Gracias y confirmaciones',
  organismo: 'De organismos, mutuas y bancos',
  aviso: 'Avisos y publicidad',
  antiguos: 'Antiguos',
}

const DEL_SERVIDOR: readonly string[] = ['documentos', 'gracias', 'organismo', 'aviso']
const UN_ANO = 365 * 86_400_000

/** Un grupo que no se conozca no esconde a nadie: se deja fuera y la conversación espera. */
export const aGrupos = (filas: readonly { id: string; grupo: string }[] | null): Grupos =>
  new Map((filas ?? []).filter((f) => DEL_SERVIDOR.includes(f.grupo)).map((f) => [f.id, f.grupo as GrupoServidor]))

export async function leerGrupos(cuenta: string): Promise<Grupos> {
  return aGrupos(await rpc<{ id: string; grupo: string }[] | null>('conta_crm_mensajes_grupos', { p_cuenta: cuenta }))
}

type Conv = Pick<FilaBandeja, 'id' | 'estado' | 'ultima_entrada_at' | 'externo_crm' | 'externo_hasta'>

/** El grupo de una conversación, o null si no está pendiente (contestada, cerrada o se lleva en otro CRM). Sin `grupos`, todas esperan. */
export function grupoDe(c: Conv, grupos: Grupos | null | undefined, ahora: Date = new Date()): GrupoMensaje | null {
  if (c.estado !== 'sin_contestar' || seLlevaFuera(c)) return null
  if (c.ultima_entrada_at && ahora.getTime() - Date.parse(c.ultima_entrada_at) > UN_ANO) return 'antiguos'
  return grupos?.get(c.id) ?? 'espera'
}

/** Las pendientes, cada una en su grupo y solo en uno: la suma de todos es lo que hay sin contestar. La que más espera, primero. */
export function repartir<T extends Conv>(lista: readonly T[], grupos: Grupos | null | undefined, ahora: Date = new Date()): Record<GrupoMensaje, T[]> {
  const r: Record<GrupoMensaje, T[]> = { espera: [], documentos: [], gracias: [], organismo: [], aviso: [], antiguos: [] }
  for (const c of lista) {
    const g = grupoDe(c, grupos, ahora)
    if (g) r[g].push(c)
  }
  const desde = (c: T) => (c.ultima_entrada_at ? Date.parse(c.ultima_entrada_at) : 0)
  for (const g of Object.values(r)) g.sort((a, b) => desde(a) - desde(b))
  return r
}

/** Las que esperan respuesta de `yo`. `quien`: quién lleva cada conversación, con el mismo criterio que «Para mí». */
export function esperanA<T extends Conv>(lista: readonly T[], grupos: Grupos | null | undefined, yo: string | null, quien: (c: T) => string | null, ahora: Date = new Date()): T[] {
  return yo ? repartir(lista, grupos, ahora).espera.filter((c) => quien(c) === yo) : []
}
