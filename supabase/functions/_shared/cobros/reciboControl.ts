// supabase/functions/_shared/cobros/reciboControl.ts
//
// R24 · paso 1 · El recibo del mes, con un solo estado (Julio, 29/11). Puro: lo usan la lectura de GoCardless, las
// pantallas y el recobro (pasos 2 y 3). Es el mismo cálculo que conta_recibos_control_igualar (la 20261129T0733), que es
// quien lo guarda: si cambia uno, cambia el otro (lo comprueban las dos pruebas con los mismos casos).
//
// Un recibo por cliente (su ficha), emisor y mes: una lista de control de lo previsto, lo cobrado y lo devuelto. Un
// solo estado:
//   previsto → mandado → cobrado | devuelto → reclamado → pagado | incobrable | anulado.
// A19 (03/12): «anulado», un recibo que ya no tiene nada en el mes (la ficha se unió a otra o la cuota se quitó); lo pone
// la función de igualar desde diciembre de 2026, y la pantalla «El mes» lo lee con su modelo (gestoria/a19/modelo.ts).
// Los cuatro primeros los pone GoCardless (y el banco); reclamado, pagado e incobrable, el recobro y la persona.
// Lo que no se llegó a cargar (cancelado o rechazado por el cliente) es devuelto «sin cargo».
// A19c (10/12): desde diciembre de 2026, la cuota que GoCardless da por «cancelled» (cancelada antes de cobrarse) es
// «anulada»: la anula la gestoría a propósito y no es deuda. Su línea se queda en el recibo, pero no cuenta en lo devuelto
// ni hace el recibo devuelto; si el recibo solo tiene anuladas, el recibo está anulado (sin cifras). Noviembre, como estaba.

export type EstadoRecibo = 'previsto' | 'mandado' | 'cobrado' | 'devuelto' | 'reclamado' | 'pagado' | 'incobrable' | 'anulado'
export const ESTADOS: readonly EstadoRecibo[] = ['previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable', 'anulado']
/** Los que pone el recobro o la persona: GoCardless ya no los cambia. */
export const ESTADOS_DEL_RECOBRO: readonly EstadoRecibo[] = ['reclamado', 'pagado', 'incobrable']

/** En palabras de la calle, para la pantalla. */
export const ESTADO_EN_PALABRAS: Readonly<Record<EstadoRecibo, string>> = {
  previsto: 'Previsto', mandado: 'En curso', cobrado: 'Cobrado', devuelto: 'Devuelto', reclamado: 'Reclamado', pagado: 'Pagado', incobrable: 'Incobrable',
  anulado: 'Anulado',
}

/** Los pasos que se pueden dar a mano o por el recobro (GoCardless puede llevar de previsto a devuelto sin pasar por todos). */
const PASOS: Readonly<Record<EstadoRecibo, readonly EstadoRecibo[]>> = {
  previsto: ['mandado', 'cobrado', 'devuelto'],
  mandado: ['cobrado', 'devuelto'],
  cobrado: ['devuelto'],
  devuelto: ['cobrado', 'reclamado', 'pagado', 'incobrable'],
  reclamado: ['pagado', 'incobrable'],
  pagado: [],
  incobrable: ['reclamado', 'pagado'],
  // A19 · Lo pone igualar cuando ya no hay nada; si vuelve a haber cuotas, vuelve a lo que digan.
  anulado: ['previsto', 'mandado', 'cobrado', 'devuelto'],
}
/** ¿Se puede pasar de `de` a `a`? Pagado es el final: nada pasa a pagado sin ver el dinero, y de pagado no se vuelve. */
export function puedePasar(de: EstadoRecibo, a: EstadoRecibo): boolean {
  return de !== a && PASOS[de].includes(a)
}

/** Cómo cuenta un cobro de GoCardless según su estado en GoCardless. */
export type Clase = 'previsto' | 'mandado' | 'cobrado' | 'devuelto' | 'sin_cargo' | 'anulada'
/** A19c · Desde este mes, «cancelled» es «anulada» (no es deuda). Antes (noviembre), «sin cargo», como estaba. */
export const ANULADA_DESDE_MES = '2026-12'
export function claseDeGoCardless(estadoGc: string, mes?: string): Clase {
  if (estadoGc === 'pending_submission' || estadoGc === 'pending_customer_approval') return 'previsto'
  if (estadoGc === 'submitted') return 'mandado'
  if (estadoGc === 'confirmed' || estadoGc === 'paid_out') return 'cobrado'
  if (estadoGc === 'cancelled' && mes !== undefined && mes >= ANULADA_DESDE_MES) return 'anulada'
  if (estadoGc === 'cancelled' || estadoGc === 'customer_approval_denied') return 'sin_cargo'
  if (['failed', 'charged_back', 'late_failure_settled', 'chargeback_settled'].includes(estadoGc)) return 'devuelto'
  return 'previsto'
}

export type Via = 'gocardless' | 'transferencia' | 'traspaso' | 'bizum' | 'cajero' | 'tarjeta'
export interface LineaRecibo { via: Via; id: string; clase: Clase; cent: number; fecha: string; motivo: string | null; concepto: string | null }

export interface Recibo {
  partyId: string
  mes: string
  estado: EstadoRecibo
  previstoCent: number
  mandadoCent: number
  cobradoCent: number
  devueltoCent: number
  sinCargo: boolean
  devueltoEl: string | null
  motivoDevuelto: string | null
  lineas: LineaRecibo[]
}

/**
 * El estado que dan las líneas (GoCardless y el banco): devuelto si algo se devolvió o no se cargó; si no, lo menos
 * avanzado. A19c: las anuladas no cuentan; si solo hay anuladas, anulado.
 */
export function estadoDeLasLineas(lineas: readonly LineaRecibo[]): EstadoRecibo {
  if (lineas.some((l) => l.clase === 'devuelto' || l.clase === 'sin_cargo')) return 'devuelto'
  if (lineas.some((l) => l.clase === 'previsto')) return 'previsto'
  if (lineas.some((l) => l.clase === 'mandado')) return 'mandado'
  if (lineas.length > 0 && lineas.every((l) => l.clase === 'anulada')) return 'anulado'
  return 'cobrado'
}

/**
 * Los recibos de un mes de un emisor: uno por ficha con sus líneas. `anterior` es lo guardado: si estaba reclamado,
 * pagado o incobrable, sigue así (cambian solo las cifras). Las líneas sin ficha no hacen recibo: se devuelven aparte
 * (van a «Pendiente de revisar» desde la lectura de GoCardless).
 */
export function recibosDelMes(mes: string, lineas: readonly (LineaRecibo & { partyId: string | null })[], anterior: ReadonlyMap<string, EstadoRecibo> = new Map()):
  { recibos: Recibo[]; sinFicha: LineaRecibo[] } {
  const porFicha = new Map<string, LineaRecibo[]>()
  const sinFicha: LineaRecibo[] = []
  for (const { partyId, ...l } of lineas) {
    if (!partyId) { sinFicha.push(l); continue }
    porFicha.set(partyId, [...(porFicha.get(partyId) ?? []), l])
  }
  const recibos: Recibo[] = []
  for (const [partyId, ls] of porFicha) {
    const suma = (c: Clase[]) => ls.filter((l) => c.includes(l.clase)).reduce((t, l) => t + l.cent, 0)
    const dev = ls.filter((l) => l.clase === 'devuelto' || l.clase === 'sin_cargo').sort((a, b) => a.fecha.localeCompare(b.fecha))
    const deLasLineas = estadoDeLasLineas(ls)
    const antes = anterior.get(partyId)
    recibos.push({
      partyId, mes, estado: antes && ESTADOS_DEL_RECOBRO.includes(antes) ? antes : deLasLineas,
      previstoCent: suma(['previsto']), mandadoCent: suma(['mandado']), cobradoCent: suma(['cobrado']), devueltoCent: suma(['devuelto', 'sin_cargo']),
      sinCargo: ls.some((l) => l.clase === 'sin_cargo') && !ls.some((l) => l.clase === 'devuelto'),
      devueltoEl: dev[0]?.fecha ?? null, motivoDevuelto: dev.find((l) => l.motivo)?.motivo ?? null,
      lineas: [...ls].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.via.localeCompare(b.via) || a.id.localeCompare(b.id)),
    })
  }
  return { recibos: recibos.sort((a, b) => a.partyId.localeCompare(b.partyId)), sinFicha }
}

/** El cuadre de un mes con GoCardless: lo de los recibos más lo sin ficha tiene que ser lo de GoCardless, al céntimo. */
export function cuadreConGoCardless(recibos: readonly Recibo[], sinFicha: readonly LineaRecibo[], gocardless: { cobradoCent: number; devueltoCent: number }):
  { cobradoCent: number; devueltoCent: number; cuadra: boolean } {
  const deGc = (r: Recibo, c: Clase[]) => r.lineas.filter((l) => l.via === 'gocardless' && c.includes(l.clase)).reduce((t, l) => t + l.cent, 0)
  const cobradoCent = recibos.reduce((t, r) => t + deGc(r, ['cobrado']), 0) + sinFicha.filter((l) => l.clase === 'cobrado').reduce((t, l) => t + l.cent, 0)
  const devueltoCent = recibos.reduce((t, r) => t + deGc(r, ['devuelto', 'sin_cargo']), 0) + sinFicha.filter((l) => l.clase === 'devuelto' || l.clase === 'sin_cargo').reduce((t, l) => t + l.cent, 0)
  return { cobradoCent, devueltoCent, cuadra: cobradoCent === gocardless.cobradoCent && devueltoCent === gocardless.devueltoCent }
}

// ---------------------------------------------------------------------------------------------------------------------
// A19b (10/12) · Cuándo está pagada una cuota devuelta, y anulado = cero. Es el mismo cálculo que
// _conta_cuota_devuelta_pagada y conta_recibos_control_igualar (la 20261210T0533), que son quienes lo guardan: si cambia
// uno, cambia el otro (lo comprueban las dos pruebas con los mismos casos: tests/unit/modules/conta/r24/cuotaDevuelta.test.ts
// y supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql).

/** Los estados de GoCardless en los que una cuota está devuelta (con cargo y devolución). */
export const ESTADOS_DEVUELTA: readonly string[] = ['failed', 'charged_back', 'late_failure_settled', 'chargeback_settled']
const cobradaEnGc = (estadoGc: string) => estadoGc === 'confirmed' || estadoGc === 'paid_out'

/** Una cuota de GoCardless, como la lee la base (conta_gc_cobro con el nombre de su suscripción). */
export interface CuotaGc {
  gcId: string
  mandato: string | null
  /** La suscripción, o null si es un cargo suelto. */
  suscripcion: string | null
  estadoGc: string
  fecha: string
  cent: number
  /** El concepto: el nombre de la suscripción o, si es suelto, su descripción. */
  concepto: string | null
}
/** Un pago atado a una cuota concreta: «pagado por otra vía» (a mano) o un cobro del banco casado a ella (K14). */
export interface PagoAtado { gcId: string; fecha: string; via: string }
export interface PagoDeCuota { el: string; por: 'otra_via' | 'banco' | 'gocardless'; via: string }

const mismoConcepto = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()
const viaOtra = (v: string) => (v === 'efectivo' ? 'efectivo' : v === 'portal_tarjeta' ? 'tarjeta' : 'transferencia')
const viaBanco = (v: string) => (v === 'tarjeta' || v === 'bizum' ? v : 'transferencia')

/**
 * Si una cuota devuelta está pagada, y cuándo y cómo: SOLO con dinero que la paga a ella. «Pagado por otra vía», un cobro
 * del banco casado a ella, o un cargo NUEVO de GoCardless por ella (suelto, del mismo mandato, posterior, cobrado, mismo
 * importe y mismo concepto) que no encaje con ninguna otra devuelta. La cuota siguiente de la misma suscripción es la del
 * mes siguiente: no la paga. El reintento de GoCardless es la misma cuota: si se cobra, ya no está devuelta. Si hay duda,
 * null: la cuota sigue debiéndose.
 */
export function pagoDeLaDevuelta(devuelta: CuotaGc, d: { otraVia: readonly PagoAtado[]; banco: readonly PagoAtado[]; cuotas: readonly CuotaGc[] }): PagoDeCuota | null {
  const pagos: (PagoDeCuota & { orden: number })[] = [
    ...d.otraVia.filter((o) => o.gcId === devuelta.gcId).map((o) => ({ el: o.fecha, por: 'otra_via' as const, via: viaOtra(o.via), orden: 1 })),
    ...d.banco.filter((b) => b.gcId === devuelta.gcId).map((b) => ({ el: b.fecha, por: 'banco' as const, via: viaBanco(b.via), orden: 2 })),
  ]
  const encaja = (devueltaX: CuotaGc, nuevo: CuotaGc) =>
    nuevo.suscripcion === null && nuevo.gcId !== devueltaX.gcId && nuevo.mandato !== null && nuevo.mandato === devueltaX.mandato
    && nuevo.fecha > devueltaX.fecha && nuevo.cent === devueltaX.cent && mismoConcepto(devueltaX.concepto, nuevo.concepto)
  for (const n of d.cuotas) {
    if (!cobradaEnGc(n.estadoGc) || !encaja(devuelta, n)) continue
    const conLasQueEncaja = d.cuotas.filter((x) => ESTADOS_DEVUELTA.includes(x.estadoGc) && encaja(x, n))
    if (conLasQueEncaja.length === 1) pagos.push({ el: n.fecha, por: 'gocardless', via: 'gocardless', orden: 3 })
  }
  pagos.sort((a, b) => a.el.localeCompare(b.el) || a.orden - b.orden)
  return pagos[0] ? { el: pagos[0].el, por: pagos[0].por, via: pagos[0].via } : null
}

/** Las cifras de un recibo que cuentan en cualquier suma o lista. */
export interface CifrasRecibo { previstoCent: number; mandadoCent: number; cobradoCent: number; devueltoCent: number; arrastradoCent: number; recargoCent: number; lineas: number }

/** Anulado = cero: un recibo anulado no tiene cifras ni líneas vivas. Lo demás, las suyas. */
export function cifrasVivas(r: { estado: EstadoRecibo } & Omit<CifrasRecibo, 'lineas'> & { lineas: readonly unknown[] }): CifrasRecibo {
  if (r.estado === 'anulado') return { previstoCent: 0, mandadoCent: 0, cobradoCent: 0, devueltoCent: 0, arrastradoCent: 0, recargoCent: 0, lineas: 0 }
  return { previstoCent: r.previstoCent, mandadoCent: r.mandadoCent, cobradoCent: r.cobradoCent, devueltoCent: r.devueltoCent, arrastradoCent: r.arrastradoCent, recargoCent: r.recargoCent, lineas: r.lineas.length }
}
