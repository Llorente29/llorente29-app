// supabase/functions/_shared/cobros/recobro.ts
//
// R24 · paso 2 · El recobro por calendario (Julio, 29/11). Puro: lo usan el aviso de cada mañana, las pantallas y el
// botón «Reclamar». El reloj empieza el día del devuelto o del «sin cargo» (devuelto_el del recibo, reciboControl.ts).
//
//   Día 0   aviso al cliente con el enlace de pago        Sumied, solo
//   Día 3   recordatorio, con el mismo enlace             Sumied, solo
//   Día 7   reintento del cobro por GoCardless            Sumied, solo (si la cuenta lo permite)
//   Día 15  tarea «Llamar» en Bitrix24 para el responsable Sumied crea la tarea
//   Día 30  pasa a «Lo decide QBO»                         QBO: seguir, dar de baja o incobrable
//
// Los días se cambian en Ajustes › Cobros (estos, de serie). El calendario se para cuando entra el pago, cuando QBO pone
// «Dice que ha pagado» o cuando QBO lo pausa a mano. Nada sale a un cliente con «Reclamar solo» apagado (de serie, y
// solo lo enciende Julio), salvo «Mandar solo a este para probar», a un cliente, a mano.

export type PasoRecobro = 'aviso' | 'recordatorio' | 'reintento' | 'llamar' | 'decide_qbo'
export const PASOS_RECOBRO: readonly PasoRecobro[] = ['aviso', 'recordatorio', 'reintento', 'llamar', 'decide_qbo']

export interface DiasRecobro { aviso: number; recordatorio: number; reintento: number; llamar: number; decide_qbo: number }
export const DIAS_DE_SERIE: Readonly<DiasRecobro> = { aviso: 0, recordatorio: 3, reintento: 7, llamar: 15, decide_qbo: 30 }

/** Unos días valen si van en orden y dentro del mes y medio: ni uno antes que el anterior, ni negativos, ni más de 60. */
export function diasValidos(d: DiasRecobro): string | null {
  const xs = PASOS_RECOBRO.map((p) => d[p])
  if (xs.some((x) => !Number.isInteger(x) || x < 0 || x > 60)) return 'Cada día va de 0 a 60.'
  for (let i = 1; i < xs.length; i++) if (xs[i] <= xs[i - 1]) return `«${NOMBRE[PASOS_RECOBRO[i]]}» tiene que ir después de «${NOMBRE[PASOS_RECOBRO[i - 1]]}».`
  return null
}

export const NOMBRE: Readonly<Record<PasoRecobro, string>> = {
  aviso: 'Aviso con el enlace de pago', recordatorio: 'Recordatorio', reintento: 'Reintento por GoCardless', llamar: 'Llamar', decide_qbo: 'Lo decide QBO',
}
/** Lo que se dice antes de que pase («Mañana sale el recordatorio»). */
const QUE_PASA: Readonly<Record<PasoRecobro, string>> = {
  aviso: 'sale el aviso con el enlace de pago', recordatorio: 'sale el recordatorio', reintento: 'GoCardless lo vuelve a intentar',
  llamar: 'sale la tarea «Llamar» en Bitrix24', decide_qbo: 'pasa a «Lo decide QBO»',
}

/** Por qué está parado el calendario de un recibo (null: no está parado). */
export type Parada = 'pagado' | 'dice_que_ha_pagado' | 'pausado' | null

export interface EntradaCalendario {
  /** El día del devuelto o del «sin cargo» (AAAA-MM-DD). */
  devueltoEl: string
  hoy: string
  dias: DiasRecobro
  parada: Parada
  /** Lo que ya ha hecho el recobro (para no repetir un paso). */
  hechos: readonly PasoRecobro[]
  /** Sin reintento por GoCardless (la cuenta no lo permite o el recibo no salió de GoCardless): ese paso no sale. */
  sinReintento?: boolean
}

export interface EstadoCalendario {
  /** Días desde el devuelto. */
  dia: number
  /** Los pasos que tocan hoy y aún no se han hecho (en orden). Vacío si está parado. */
  tocanHoy: PasoRecobro[]
  /** El último paso hecho. */
  ultimo: PasoRecobro | null
  /** El siguiente paso y su fecha, o null si ya no queda ninguno o está parado. */
  siguiente: { paso: PasoRecobro; el: string } | null
  /** En palabras: en qué paso va y qué pasa después y cuándo. */
  frase: string
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const sumar = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const cuandoEs = (hoy: string, el: string) => {
  const n = diasEntre(hoy, el)
  if (n <= 0) return 'Hoy'
  if (n === 1) return 'Mañana'
  return `El ${el.slice(8, 10)}/${el.slice(5, 7)}`
}

/** En qué paso del calendario va un recibo devuelto, qué toca hoy y qué viene después. */
export function calendario(e: EntradaCalendario): EstadoCalendario {
  const dia = Math.max(0, diasEntre(e.devueltoEl, e.hoy))
  const pasos = PASOS_RECOBRO.filter((p) => !(p === 'reintento' && e.sinReintento))
  const ultimo = [...pasos].reverse().find((p) => e.hechos.includes(p)) ?? null
  if (e.parada) {
    const por = e.parada === 'pagado' ? 'ha entrado el pago' : e.parada === 'dice_que_ha_pagado' ? 'el cliente dice que ha pagado: se espera a ver el dinero' : 'QBO lo ha pausado'
    return { dia, tocanHoy: [], ultimo, siguiente: null, frase: `Calendario parado: ${por}.` }
  }
  const tocanHoy = pasos.filter((p) => e.dias[p] <= dia && !e.hechos.includes(p))
  const pendiente = pasos.find((p) => e.dias[p] > dia && !e.hechos.includes(p)) ?? null
  const siguiente = pendiente ? { paso: pendiente, el: sumar(e.devueltoEl, e.dias[pendiente]) } : null
  const va = ultimo ? `Va por: ${NOMBRE[ultimo].toLowerCase()} (día ${dia}).` : `Día ${dia} desde el devuelto.`
  const luego = tocanHoy.length ? ` Hoy ${QUE_PASA[tocanHoy[0]]}.` : siguiente ? ` ${cuandoEs(e.hoy, siguiente.el)} ${QUE_PASA[siguiente.paso]}.` : ' Ya no queda ningún paso: lo decide QBO.'
  return { dia, tocanHoy, ultimo, siguiente, frase: `${va}${luego}` }
}

/** ¿Puede salir un mensaje a un cliente? Solo con «Reclamar solo» encendido, o la prueba a mano a un solo cliente. */
export function puedeSalir(reclamarSolo: boolean, prueba: { aMano: boolean; clientes: number } = { aMano: false, clientes: 0 }): { si: boolean; porque: string } {
  if (reclamarSolo) return { si: true, porque: '«Reclamar solo» está encendido.' }
  if (prueba.aMano && prueba.clientes === 1) return { si: true, porque: 'Prueba a mano a un solo cliente («Mandar solo a este para probar»).' }
  return { si: false, porque: '«Reclamar solo» está apagado: lo enciende Julio en Ajustes. No sale nada.' }
}
