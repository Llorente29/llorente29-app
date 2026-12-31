// supabase/functions/_shared/cobro/ordenUnica.ts
//
// UB1 (31/12/2026) · COBRAR EL MES CON UN SOLO BOTÓN: seguir lo que se confirmó, tanda a tanda, hasta acabarlo.
// El «Sí» guarda lo confirmado de cada cliente (conta_cobro_orden_cliente). Aquí se decide, con lo que de verdad consta en la base:
//   · si un cliente sigue DENTRO o queda FUERA con su motivo (nunca frena a los demás);
//   · qué PASO le toca: nota → aviso → pausa (solo si tiene alguna) → cargo. El orden no cambia: se avisa y se pausa antes de cargar.
// Reanudar no repite: lo hecho consta, y un aviso apuntado como empezado del que no consta que saliera NO se vuelve a mandar: ese cliente queda fuera.
// Este fichero no manda nada: pide cada tanda a las funciones de siempre, y son ellas las que piden el permiso de cada envío (permisoOrden.ts).
// Puro (lo de fuera entra por `Piezas`); lo prueba tests/unit/modules/conta/gestoria/cuotas/ordenUnica.test.ts.

export const PASOS = ['nota', 'aviso', 'pausa', 'cargo'] as const
export type Paso = (typeof PASOS)[number]

/** Un cliente de la orden (conta_cobro_orden_estado). */
export interface ClienteDeOrden {
  party_id: string
  cliente: string
  total_cent: number
  /** Lo que avisa y carga Sumied; 0 si todo lo suyo ya está en GoCardless o va aparte. */
  nota_cent: number
  pausas: { gc_id: string; cent: number }[]
  hechos: Paso[]
  empezado: Paso | null
  fuera: string | null
  /** Un intento falló hace poco: le toca dentro de un rato. */
  espera: boolean
  recibo_id: string | null
  ahora_cent: number | null
  /** Por qué ya no se le puede cobrar lo confirmado. */
  parado: string | null
}
export interface EstadoDeOrden { id: string; company_id: string; mes: string; estado: 'en_marcha' | 'acabada' | 'parada'; dicho_por: string; dicho_por_name: string; clientes: ClienteDeOrden[] }

export type Decision =
  | { tipo: 'hecho' }
  | { tipo: 'fuera'; motivo: string; /** Hay que apuntarlo: acaba de quedar fuera. */ nuevo: boolean }
  | { tipo: 'espera'; paso: Paso }
  | { tipo: 'siguiente'; paso: Paso }

export const AVISO_DUDOSO = 'no se sabe si su aviso salió: míralo en «Enviados» del Gmail de la empresa antes de cobrarle'

/** Los pasos que le tocan a un cliente. */
export function pasosDe(c: Pick<ClienteDeOrden, 'nota_cent' | 'pausas'>): Paso[] {
  return c.nota_cent > 0 ? PASOS.filter((p) => p !== 'pausa' || c.pausas.length > 0) : []
}

/** Qué hacer ahora con un cliente confirmado. */
export function decidir(c: ClienteDeOrden): Decision {
  if (c.fuera) return { tipo: 'fuera', motivo: c.fuera, nuevo: false }
  // Una vez cargado, nada se discute.
  if (c.hechos.includes('cargo')) return { tipo: 'hecho' }
  const paso = pasosDe(c).find((p) => !c.hechos.includes(p))
  if (!paso) return { tipo: 'hecho' }
  if (c.parado) return { tipo: 'fuera', motivo: c.parado, nuevo: true }
  if (c.ahora_cent !== c.nota_cent) return { tipo: 'fuera', motivo: 'su importe ya no es el que se confirmó', nuevo: true }
  if (paso === 'aviso' && c.empezado === 'aviso') return { tipo: 'fuera', motivo: AVISO_DUDOSO, nuevo: true }
  return c.espera ? { tipo: 'espera', paso } : { tipo: 'siguiente', paso }
}

/** Cuántos clientes van en cada llamada: lo que cabe con holgura en una función del servidor. */
export const POR_TANDA: Record<Paso, number> = { nota: 1000, aviso: 10, pausa: 10, cargo: 15 }

/** La tanda siguiente: el paso más atrasado que se pueda dar, con los suyos. null si ahora no hay nada que hacer. */
export function tandaSiguiente(clientes: readonly ClienteDeOrden[]): { paso: Paso; clientes: ClienteDeOrden[] } | null {
  const de = new Map(PASOS.map((p) => [p, [] as ClienteDeOrden[]]))
  for (const c of clientes) { const d = decidir(c); if (d.tipo === 'siguiente') de.get(d.paso)!.push(c) }
  for (const paso of PASOS) { const x = de.get(paso)!; if (x.length) return { paso, clientes: x.slice(0, POR_TANDA[paso]) } }
  return null
}

const avance = (e: EstadoDeOrden) => e.clientes.reduce((n, c) => n + c.hechos.length + (c.fuera ? 1 : 0), 0)

/** Lo de fuera. Cada envío devuelve null si la función contestó, o el porqué si contestó que no puede; si no contesta, revienta. */
export interface Piezas {
  turno(): Promise<boolean>
  soltar(avanza: boolean, error: string | null): Promise<void>
  estado(): Promise<EstadoDeOrden>
  apuntar(c: ClienteDeOrden, paso: Paso, que: 'fuera' | 'reintentar', motivo: string): Promise<void>
  notas(cs: ClienteDeOrden[]): Promise<string | null>
  avisar(cs: ClienteDeOrden[]): Promise<string | null>
  pausar(cs: ClienteDeOrden[]): Promise<string | null>
  cargar(cs: ClienteDeOrden[]): Promise<string | null>
  acabar(): Promise<void>
}
export type Paradero = 'ocupada' | 'cerrada' | 'acabada' | 'sigue' | 'espera'

/**
 * Una tanda. «sigue»: hay más que hacer ya; «espera»: lo que queda es para dentro de un rato (lo despierta el cron).
 * Si una función no contesta, el turno NO se suelta: puede seguir trabajando. Caduca solo cuando ya no puede quedar ninguna, y entonces se mira qué consta.
 */
export async function seguirOrden(p: Piezas): Promise<Paradero> {
  if (!(await p.turno())) return 'ocupada'
  let antes = await p.estado()
  if (antes.estado !== 'en_marcha') { await p.soltar(true, null); return 'cerrada' }
  let nuevos = 0
  for (const c of antes.clientes) {
    const d = decidir(c)
    if (d.tipo === 'fuera' && d.nuevo) { await p.apuntar(c, pasosDe(c).find((x) => !c.hechos.includes(x))!, 'fuera', d.motivo); nuevos++ }
  }
  if (nuevos) antes = await p.estado()
  const tanda = tandaSiguiente(antes.clientes)
  if (!tanda) {
    const falta = antes.clientes.some((c) => decidir(c).tipo === 'espera')
    if (falta) { await p.soltar(nuevos > 0, null); return 'espera' }
    await p.acabar()
    return 'acabada'
  }
  const hacer = { nota: p.notas, aviso: p.avisar, pausa: p.pausar, cargo: p.cargar }[tanda.paso]
  const error = await hacer(tanda.clientes)
  const despues = await p.estado()
  const avanza = nuevos > 0 || avance(despues) > avance(antes)
  // Ha contestado bien y no ha pasado nada con ninguno (su nota ya no estaba en la lista, por ejemplo): cuenta como intento. Así, a la tercera, quedan
  // fuera ellos y el cobro de los demás acaba.
  const movidos = new Map(despues.clientes.map((c) => [c.party_id, c]))
  if (!error && !avanza && despues.estado === 'en_marcha' && tanda.clientes.every((c) => { const x = movidos.get(c.party_id); return !!x && !x.espera && !x.fuera })) {
    for (const c of tanda.clientes) await p.apuntar(c, tanda.paso, 'reintentar', 'no se ha podido hacer: su nota ya no está para eso')
  }
  await p.soltar(avanza, error)
  if (despues.estado !== 'en_marcha') return 'cerrada'
  // Sin avanzar no se encadena otra: se espera al cron, para no dar vueltas sobre el mismo fallo.
  return avanza && !error ? 'sigue' : 'espera'
}
