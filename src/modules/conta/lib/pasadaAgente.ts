// src/modules/conta/lib/pasadaAgente.ts
//
// B31 · Lo que dice la pantalla cuando la pasada del agente de Bancos (conciliar lo pendiente y cruzar los cobros de
// clientes, K14) no sale. El 10/12 QBO subió un extracto y la conciliación cayó por tiempo (57014, «canceling statement
// due to statement timeout»): la pantalla lo dijo en ámbar y con el texto de la base, y K14 ni corrió porque iba detrás
// en el mismo try. Ahora cada parte se intenta por su lado, y cada fallo se dice en una frase para un administrativo,
// con «Conciliar ahora» para reintentar (regla 8).

import { aRegimen, textoRegimenBarra } from '@/modules/conta/estimacion/regimen'

/**
 * El motivo de un fallo, en palabras de la oficina. El texto técnico se queda en la consola y en el registro. Llega de
 * dos formas: el de la base tal cual (la pasada de la noche, las pruebas) o ya cambiado por errorBase.ts dentro de la
 * frase de la lectura («No se ha podido leer …: Está tardando más de lo normal. …», que es lo que ve la app).
 */
export function motivoClaro(e: unknown): string {
  const t = e instanceof Error ? e.message : String(e ?? '')
  if (/statement timeout|canceling statement|57014|tiempo de espera|tardando más de lo normal/i.test(t)) return 'la base de datos ha tardado demasiado en responder'
  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed|err_network|err_internet|no llega la respuesta del servidor/i.test(t)) return 'no hay conexión con Sumied'
  if (/jwt expired|sesión ha caducado|invalid jwt/i.test(t)) return 'la sesión ha caducado: vuelve a entrar'
  if (/permission denied|42501|no tienes permiso/i.test(t)) return 'tu usuario no tiene permiso para hacerlo'
  const limpio = t.replace(/\s+/g, ' ').trim()
  return limpio ? limpio.slice(0, 200) : 'un error sin explicación'
}

/** Lo que queda de una pasada: lo que ha salido y lo que no, cada cosa por separado. */
export interface FallosPasada {
  /** La conciliación (casar, proponer, por aclarar) no ha podido hacerse: su motivo claro. */
  conciliar: string | null
  /** El cruce de los cobros de clientes (K14) no ha podido hacerse: su motivo claro. */
  cobros: string | null
}

/** Las frases en rojo, una por fallo. Vacío si todo ha salido. */
export function frasesDeFallo(f: FallosPasada): string[] {
  const out: string[] = []
  const sinPunto = (x: string) => x.replace(/[.\s]+$/, '')
  f = { conciliar: f.conciliar && sinPunto(f.conciliar), cobros: f.cobros && sinPunto(f.cobros) }
  if (f.conciliar) out.push(`Los movimientos se han leído, pero Sumied no ha podido conciliarlos: ${f.conciliar}.`)
  if (f.cobros) out.push(`Sumied no ha podido cruzar los cobros de clientes con el banco: ${f.cobros}.`)
  return out
}

export const QUE_HACER_SI_FALLA = 'Pulsa «Conciliar ahora» para reintentar. Si vuelve a fallar, los movimientos siguen aquí, pendientes: no se pierde nada.'

/**
 * AGE1 (Julio, 13/12) · Con estimación el agente de conciliación no actúa (no hay asientos que casar): la frase que lo
 * dice, en vez de «he casado 0…», que haría creer que ha mirado y no ha encontrado nada. `regimen`: el de la base
 * (directa_normal, directa_simplificada u objetiva).
 */
export function fraseNoAplica(regimen: string): string {
  const nombre = textoRegimenBarra(aRegimen(regimen)) ?? 'Estimación'
  return `Esta empresa lleva ${nombre.charAt(0).toLowerCase()}${nombre.slice(1)}: Sumied no concilia su banco con asientos. Los movimientos se revisan en Ingresos / Gastos › Revisar el banco.`
}

/** AGE1 · Las cuentas del menú que salen de lo que deja el agente de conciliación (bank_movement por confirmar o aclarar). */
export const CUENTAS_DEL_AGENTE = ['bancos', 'bancosConfirmar', 'bancosAclarar'] as const

/**
 * AGE1 · Con estimación, los números del agente no van en el menú, ni en las pestañas, ni en el «Te toca hoy»: no son
 * tareas (el agente no actúa y el banco se revisa en «Revisar el banco», con sus contadores). Se QUITAN, no se ponen a
 * null: null es «no se ha podido contar», y esto es «no aplica». Puro.
 */
export function sinCuentasDelAgente<T extends Partial<Record<string, number | null>>>(c: T, estimacion: boolean): T {
  if (!estimacion) return c
  const fuera = { ...c }
  for (const k of CUENTAS_DEL_AGENTE) delete fuera[k]
  return fuera
}
