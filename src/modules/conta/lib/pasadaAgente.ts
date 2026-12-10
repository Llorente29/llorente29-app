// src/modules/conta/lib/pasadaAgente.ts
//
// B31 · Lo que dice la pantalla cuando la pasada del agente de Bancos (conciliar lo pendiente y cruzar los cobros de
// clientes, K14) no sale. El 10/12 QBO subió un extracto y la conciliación cayó por tiempo (57014, «canceling statement
// due to statement timeout»): la pantalla lo dijo en ámbar y con el texto de la base, y K14 ni corrió porque iba detrás
// en el mismo try. Ahora cada parte se intenta por su lado, y cada fallo se dice en una frase para un administrativo,
// con «Conciliar ahora» para reintentar (regla 8).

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
