// supabase/functions/_shared/laboralEnvio/enviar.ts
//
// A1 · Mandar un envío laboral, o preguntar en qué quedó. El orden es lo que protege:
//   1. con la sesión de la persona: ¿puede? (lab_envio_puedo);
//   2. ¿hay cartero? Uno de verdad solo si existe para ese trámite: hoy, ninguno. Sin él, no se toca nada;
//   3. la base lo apunta como salido, en «no se sabe», ANTES de llamar (lab_envio_salir). Ahí está la puerta;
//   4. se llama UNA vez. Solo NoHaSalido permite repetir; cualquier otro error queda en «no se sabe»;
//   5. se apunta la respuesta (lab_envio_volver). Si eso falla, la base ya dice la verdad: no se sabe.

import { type Cartero, CARTEROS, type Envio, NoHaSalido, type Respuesta } from './cartero.ts'
import { CarteroDoble, type Escenario } from './doble.ts'

export interface ConRpc {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>
}
export interface Partes {
  /** La base con la sesión de quien lo pide, y con la del servidor. */
  persona: ConRpc
  servidor: ConRpc
  usuario: string
  /** ¿Puede esta cuenta mandar algo fuera? (_shared/puerta.ts: una demo, nunca). */
  puedeSalir: (cuenta: string) => Promise<boolean>
  carteros?: Readonly<Record<string, Cartero>>
}
export interface Salida { ok: boolean; estado?: string; mensaje: string; http: number }

interface Puedo { cuenta: string; tramite: string; pruebas: boolean; escenario: Escenario | null; estado: string; intento: number; referencia: string | null }

const CERRADO = 'Los envíos de verdad están cerrados. No ha salido nada.'
const SIN_SABER = 'Salió y no ha llegado la respuesta. Consúltalo antes de hacer nada: podría haber llegado.'
const FALLOS: Record<string, Salida> = {
  NO_AUTORIZADO: { ok: false, mensaje: 'No tienes permiso para este envío.', http: 403 },
  ENVIO_CAMBIADO: { ok: false, mensaje: 'Este envío ha cambiado mientras lo mirabas. No ha salido nada.', http: 409 },
  ENVIO_PUERTA_CERRADA: { ok: false, mensaje: CERRADO, http: 409 },
}
const falloDeLaBase = (m: string): Salida => Object.entries(FALLOS).find(([k]) => m.includes(k))?.[1]
  ?? { ok: false, mensaje: 'Sumied no ha podido apuntar el envío. No ha salido nada.', http: 500 }

async function preparar(p: Partes, id: string): Promise<{ e: Puedo; cartero: Cartero } | Salida> {
  const { data, error } = await p.persona.rpc('lab_envio_puedo', { p_id: id })
  if (error) return falloDeLaBase(error.message)
  const e = data as Puedo
  if (e.pruebas) return e.escenario ? { e, cartero: new CarteroDoble(e.escenario) } : falloDeLaBase('')
  const cartero = (p.carteros ?? CARTEROS)[e.tramite]
  if (!cartero || !(await p.puedeSalir(e.cuenta))) return { ok: false, mensaje: CERRADO, http: 409 }
  return { e, cartero }
}

async function apuntar(p: Partes, id: string, intento: number, resultado: string, texto: string, r?: Respuesta): Promise<Salida> {
  const { data, error } = await p.servidor.rpc('lab_envio_volver', {
    p_id: id, p_intento: intento, p_user: p.usuario, p_resultado: resultado, p_texto: texto, p_referencia: r?.referencia ?? null, p_respuesta: r?.cuerpo ?? null,
  })
  if (error) return { ok: false, estado: 'no_se_sabe', mensaje: 'Ha salido, pero Sumied no ha podido apuntar la respuesta. Vuelve a abrirlo y consúltalo.', http: 500 }
  return { ok: resultado !== 'no_salio' && resultado !== 'no_se_sabe', estado: (data as { estado: string }).estado, mensaje: texto, http: 200 }
}

export async function enviar(p: Partes, id: string): Promise<Salida> {
  const q = await preparar(p, id)
  if ('http' in q) return q
  if (q.e.estado !== 'confirmado') return FALLOS.ENVIO_CAMBIADO
  const { data, error } = await p.servidor.rpc('lab_envio_salir', { p_id: id, p_user: p.usuario })
  if (error) return falloDeLaBase(error.message)
  const e = data as Envio & { pruebas: boolean }
  let r: Respuesta
  try {
    // Lo que se cogió tiene que ser lo que se miró: un doble no atiende un envío de verdad, ni al revés.
    if (e.pruebas !== q.e.pruebas) throw new NoHaSalido('El envío no es del mismo tipo. No ha salido nada.')
    r = await q.cartero.mandar(e)
  } catch (x) {
    return x instanceof NoHaSalido ? await apuntar(p, id, e.intento, 'no_salio', `${x.message} No ha salido: se puede repetir.`) : await apuntar(p, id, e.intento, 'no_se_sabe', SIN_SABER)
  }
  return await apuntar(p, id, e.intento, r.resultado, r.texto, r)
}

export async function consultar(p: Partes, id: string): Promise<Salida> {
  const q = await preparar(p, id)
  if ('http' in q) return q
  if (q.e.estado !== 'enviado' && q.e.estado !== 'no_se_sabe') return FALLOS.ENVIO_CAMBIADO
  let r: Respuesta
  try {
    r = await q.cartero.consultar({ tramite: q.e.tramite, intento: q.e.intento, contenido: {}, referencia: q.e.referencia })
  } catch {
    return { ok: false, estado: q.e.estado, mensaje: 'El organismo no contesta ahora. El envío sigue como estaba.', http: 200 }
  }
  return await apuntar(p, id, q.e.intento, r.resultado, r.texto, r)
}
