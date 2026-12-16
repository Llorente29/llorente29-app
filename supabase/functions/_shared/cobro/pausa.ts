// supabase/functions/_shared/cobro/pausa.ts
//
// C4 (16/12/2026) · PAUSAR LAS SUSCRIPCIONES DE GOCARDLESS POR TANDAS, Y REANUDARLAS. Plan «Enero de Anny desde
// Sumied»: desde enero el cargo de cada cliente lo crea Sumied (C3), así que las suscripciones de GoCardless se pausan
// antes de que GoCardless cree los cargos del mes (los crea unos dos días hábiles antes del día de cargo). Puro: lo usa
// conta-cobro y lo prueba tests/unit/modules/conta/c4/pausa.test.ts.
//
// Lo que dice GoCardless (docs.gocardless.com/docs/api-reference/subscription, 16/12):
//   · POST /subscriptions/{id}/actions/pause sin pause_cycles: pausada sin fecha de fin, hasta que se reanude. Su
//     upcoming_payments queda vacío. Solo se pausa una activa.
//   · POST /subscriptions/{id}/actions/resume: vuelve a cobrar con su regla de siempre; el siguiente cargo es su
//     earliest_charge_date_after_resume.
//   · Pausar NO anula un cargo que ya esté creado: se cobra igual, salvo que se cancele aparte mientras está
//     pending_submission. Por eso, al pausar, se mira y se dice si la suscripción ya tenía su cargo creado.
//   · GoCardless manda un correo al cliente al pausar («Your subscription … has been paused») y al reanudar.
//
// Los frenos (cómo no se cobra dos veces):
//   · Pausar: solo una suscripción activa; la ya pausada se salta (no se vuelve a pausar).
//   · Reanudar: solo una suscripción que pausó Sumied (la última acción del registro es su pausa) y que sigue pausada.
//     Y nunca si en el mes de su siguiente cargo ya hay un cargo vivo del cliente que no es de ninguna suscripción (el de
//     la nota de Sumied o uno suelto): GoCardless crearía el suyo y el cliente pagaría dos veces.
//   · Lo que la persona confirmó (cuántas y por cuánto al mes) tiene que ser lo que sale ahora, leído en vivo.

import { euros } from '../tarifa/precio.ts'
import { CARGO_VIVO, limitesDelMes, type CargoEnVivo } from './frenos.ts'

export type AccionPausa = 'pausar' | 'reanudar'

/** Una suscripción leída en vivo de GoCardless (GET /subscriptions/{id}). */
export interface SuscripcionLeida {
  id: string
  estado: string
  importeCent: number
  nombre: string | null
  proximos: string[]
  /** earliest_charge_date_after_resume: el primer cargo si se reanuda hoy. */
  reanudaEl: string | null
}

/** Lo último que hizo Sumied con esa suscripción (conta_cobro_pausa). */
export interface UltimoDeSumied { accion: AccionPausa; estado: string }

export type QueHacer =
  | { tipo: 'hacer' }
  | { tipo: 'saltar'; porque: string }

const ESTADOS: Record<string, string> = {
  active: 'activa', paused: 'pausada', cancelled: 'cancelada', finished: 'terminada',
  pending_customer_approval: 'pendiente de que la apruebe el cliente', customer_approval_denied: 'rechazada por el cliente',
}
export const estadoEnPalabras = (e: string) => ESTADOS[e] ?? e
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Lee la suscripción que contesta GoCardless (GET, pause o resume: todas devuelven { subscriptions: {…} }). */
export function leerSuscripcion(cuerpo: unknown): SuscripcionLeida {
  const s = (cuerpo as { subscriptions?: unknown } | null)?.subscriptions as {
    id?: string; status?: string; amount?: number; name?: string | null
    upcoming_payments?: { charge_date?: string }[]; earliest_charge_date_after_resume?: string | null
  } | undefined
  if (!s || typeof s !== 'object' || !s.id) throw new Error('GoCardless no ha devuelto la suscripción.')
  return {
    id: String(s.id), estado: String(s.status ?? ''), importeCent: Number(s.amount ?? 0), nombre: s.name ?? null,
    proximos: (s.upcoming_payments ?? []).map((p) => String(p.charge_date ?? '')).filter(Boolean),
    reanudaEl: s.earliest_charge_date_after_resume ?? null,
  }
}

/** Si se pausa: solo una activa. Una ya pausada se salta, la pausara quien la pausara. */
export function queHacerAlPausar(s: SuscripcionLeida): QueHacer {
  if (s.estado === 'active') return { tipo: 'hacer' }
  if (s.estado === 'paused') return { tipo: 'saltar', porque: 'Ya estaba pausada en GoCardless.' }
  return { tipo: 'saltar', porque: `Está ${estadoEnPalabras(s.estado)} en GoCardless: no se pausa.` }
}

/**
 * Si se reanuda: solo la que pausó Sumied y sigue pausada, y nunca si en el mes de su siguiente cargo ya hay un cargo
 * vivo del cliente que no es de ninguna suscripción (GoCardless crearía el suyo y el cliente pagaría dos veces).
 * `cargos`: los del cliente en el mes de `s.reanudaEl` (o en el mes en curso, si GoCardless no lo dice).
 */
export function queHacerAlReanudar(s: SuscripcionLeida, ultimo: UltimoDeSumied | null, cargos: readonly CargoEnVivo[]): QueHacer {
  if (s.estado !== 'paused') return { tipo: 'saltar', porque: `No está pausada en GoCardless (está ${estadoEnPalabras(s.estado)}): no hay nada que reanudar.` }
  if (!ultimo || ultimo.accion !== 'pausar' || ultimo.estado !== 'hecha') {
    return { tipo: 'saltar', porque: 'No la pausó Sumied: si hay que reanudarla, se hace en GoCardless a mano.' }
  }
  // Los de otra suscripción de GoCardless son los de siempre; los que no son de ninguna (el de la nota de Sumied o uno suelto) no.
  const otros = cargos.filter((c) => (CARGO_VIVO as readonly string[]).includes(c.estado) && c.suscripcion === null)
  if (otros.length) {
    const c = otros[0]
    return { tipo: 'saltar', porque: `El cliente ya tiene un cargo de ${euros(c.importeCent)} para el ${c.fecha ? fechaCorta(c.fecha) : '—'} (${c.id})`
      + `${c.recibo ? ', creado por Sumied' : ''}: si se reanuda, GoCardless crearía otro y cobraría dos veces. No se reanuda.` }
  }
  return { tipo: 'hacer' }
}

/** El mes (AAAA-MM) cuyos cargos se miran antes de reanudar: el del primer cargo tras reanudar, o el de hoy. */
export function mesAlReanudar(s: SuscripcionLeida, hoy: string): { desde: string; hasta: string } {
  return limitesDelMes((s.reanudaEl ?? hoy).slice(0, 7))
}

/**
 * Los cargos que la suscripción YA tenía creados y aún no se han presentado al banco: pausar no los anula. Se dicen
 * en pantalla y quedan en el registro; el freno del C3 no deja que Sumied cree otro encima.
 */
export function cargosYaCreados(subId: string, cargos: readonly CargoEnVivo[], hoy: string): CargoEnVivo[] {
  return cargos.filter((c) => c.suscripcion === subId && (c.estado === 'pending_submission' || c.estado === 'pending_customer_approval')
    && !!c.fecha && c.fecha >= hoy)
}

/** Lo que se va a hacer en la tanda, para la confirmación de la persona. */
export interface ResumenPausa { n: number; cent: number; saltadas: number; frase: string }

export function resumenDePausa(accion: AccionPausa, filas: readonly { que: QueHacer; importeCent: number }[]): ResumenPausa {
  const hacer = filas.filter((f) => f.que.tipo === 'hacer')
  const cent = hacer.reduce((s, f) => s + f.importeCent, 0)
  const saltadas = filas.length - hacer.length
  const verbo = accion === 'pausar' ? 'Se pausan' : 'Se reanudan'
  const frase = `${verbo} ${hacer.length} ${hacer.length === 1 ? 'suscripción' : 'suscripciones'} (${euros(cent)} al mes)`
    + (saltadas ? `; ${saltadas} ${saltadas === 1 ? 'se salta' : 'se saltan'}, con su porqué` : '') + '.'
  return { n: hacer.length, cent, saltadas, frase }
}

/** Lo confirmado en pantalla tiene que ser lo que sale ahora, leído en vivo. Si no, no se toca nada. */
export function pausaCuadra(r: ResumenPausa, confirmado: { n?: unknown; cent?: unknown } | null | undefined): boolean {
  return !!confirmado && Number(confirmado.n) === r.n && Number(confirmado.cent) === r.cent
}

/** La frase final, con contenido (regla 8). */
export function fraseFinal(accion: AccionPausa, hechas: number, cent: number, fallos: number, saltadas: number, conCargo: number): string {
  const que = accion === 'pausar' ? (hechas === 1 ? 'Pausada' : 'Pausadas') : (hechas === 1 ? 'Reanudada' : 'Reanudadas')
  let f = `${que} ${hechas} ${hechas === 1 ? 'suscripción' : 'suscripciones'} (${euros(cent)} al mes) en GoCardless.`
  if (hechas) f += ` GoCardless avisa a cada cliente por correo.`
  if (conCargo) f += ` Ojo: ${conCargo} ya ${conCargo === 1 ? 'tenía su cargo creado' : 'tenían su cargo creado'}; pausar no lo anula (está en el registro).`
  if (saltadas) f += ` ${saltadas} ${saltadas === 1 ? 'saltada' : 'saltadas'}.`
  if (fallos) f += ` ${fallos} ${fallos === 1 ? 'ha fallado' : 'han fallado'}: mira el registro.`
  return f
}
