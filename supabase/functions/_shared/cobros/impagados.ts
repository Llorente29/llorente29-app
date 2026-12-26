// supabase/functions/_shared/cobros/impagados.ts
//
// R24r (09/12) · Los impagados, por dentro. Puro: no lee nada. Lo alimenta conta_impagados (la 20261210T0930), que lo saca
// de la lista del mes (A19) y del recibo del mes (R24 · paso 1, conta_recibo_control), no de una lista propia; y lo usará
// la pantalla de Impagados (va después, con su maqueta).
//
// Un impagado es una cuota de GoCardless devuelta o fallida, de cualquier mes desde el 01/11/2026 (el banco de QBO entra
// en Sumied ese día), que el cliente no ha pagado por ninguna vía:
//   · GoCardless después: el MISMO cargo vuelve a estar cobrado (la siguiente cuota de la misma suscripción es la del mes
//     siguiente, no paga la devuelta: lo comprueba la medición del 09/12, mismo importe todos los meses);
//   · el banco (K14): un cobro casado a esa cuota (conta_banco_cobro_recibo);
//   · «pagado por otra vía», apuntado a mano (conta_gc_cobro_otra_via);
//   · A19b: un cargo nuevo de GoCardless por ella (suelto, mismo mandato, importe y concepto). Las tres las decide un solo
//     sitio, _conta_cuota_devuelta_pagada (la 20261210T0533), igual para la lista del mes y para aquí;
//   · la tarjeta asignada a su ficha, o un cobro del banco casado a su ficha pero no a una cuota: no dicen qué cuota pagan,
//     así que no se dan por pagado seguro. Se aplican a la cuota pendiente más antigua de ese cliente (regla de Julio del
//     26/11) y la cuota queda «cubierta, por revisar»: no se le reclama, no cuenta en «Te deben» y va a revisar.
// La regla de la deuda real (26/11): lo que GoCardless no cobró es el punto de partida, nunca la cifra de deuda.
//
// Cada impagado lleva su antigüedad (0–30, 31–60, 61–90 y más de 90 días desde que se devolvió) y su recargo: 2,00 € por
// cuota devuelta (concepto 0018, 1,65 € + IVA). Lo que el cliente rechazó antes de cargarse («sin cargo») es impagado,
// pero sin recargo: el banco no cobró ninguna devolución.
//
// A19c (10/12) · Una cuota ANULADA (en GoCardless «cancelled»: cancelada antes de cobrarse) no es deuda: la anula la
// gestoría a propósito (Julio, 10/12). No es impagado, no se reclama y no lleva recargo; sale aparte, como «Anulada», para
// que se vea y cuadre con GoCardless. Solo «cancelled»: «customer_approval_denied» sigue siendo «sin cargo», y las
// devueltas (failed, charged_back y sus «settled»), devueltas. La lista del mes (conta_recibos_control_igualar,
// la 20261210T0624) la marca igual: línea «anulada», que no cuenta en lo devuelto.

import { avisosDeHoy, puedeSalir, RECARGO_SERIE_CENT, type AjustesRecobro, type AvisoPreparado, type FormaDePago, type Parada, type ReciboEnRecobro } from './recobro.ts'

/** Desde cuándo: el 01/11/2026 el banco de QBO entra en Sumied. Antes, la verdad es ERP10. */
export const IMPAGADOS_DESDE = '2026-11-01'

export type Clase = 'devuelto' | 'sin_cargo'

/**
 * DA1 (16/12) · La deuda de antes del 01/11/2026 apuntada a mano por cliente (conta_deuda_anterior; Julio, 16/12 11:11).
 * conta_impagados la da como una cuota más, con id «deuda:<id>» y este estado: cuenta como devuelta (se debe, se reclama
 * y entra en «Te deben»), pero sin recargo (no hubo devolución del banco) y sin que un cobro del cliente sin cuota la
 * cubra (un cliente que paga sus meses por transferencia no está pagando su deuda vieja). Se paga como lo devuelto:
 * «cobrado por otra vía» o el banco casado a ella.
 */
export const ESTADO_DEUDA_ANTERIOR = 'deuda_anterior'
export const esDeudaAnterior = (c: { gcId: string }) => c.gcId.startsWith('deuda:')
/**
 * Cómo cuenta una cuota de GoCardless según su estado allí: devuelta, sin cargo o nada (no es impagado). A19c: la anulada
 * («cancelled») no es impagado: nada.
 */
export function claseImpagado(estadoGc: string): Clase | null {
  if (estadoGc === ESTADO_DEUDA_ANTERIOR) return 'devuelto'
  if (['failed', 'charged_back', 'late_failure_settled', 'chargeback_settled'].includes(estadoGc)) return 'devuelto'
  if (estadoGc === 'customer_approval_denied') return 'sin_cargo'
  return null
}
/** A19c · Anulada en GoCardless antes de cobrarse: la gestoría la anuló a propósito. No es deuda. */
export const anuladaEnGoCardless = (estadoGc: string) => estadoGc === 'cancelled'
export const cobradaEnGoCardless = (estadoGc: string) => estadoGc === 'confirmed' || estadoGc === 'paid_out'

/** Lo que la base sabe de una cuota que estuvo devuelta (una fila de conta_impagados). */
export interface CuotaDevuelta {
  gcId: string
  /** El recibo del mes de la cuota (conta_recibo_control), o null si no lo hay. */
  reciboId: string | null
  partyId: string
  cliente: string
  /** El mes de la cuota (AAAA-MM). */
  mes: string
  estadoGc: string
  /** El día del cargo (AAAA-MM-DD). */
  fecha: string
  /** El día en que pasó de cobrada a devuelta (A31), si lo hay. */
  devueltoEl: string | null
  cent: number
  motivo: string | null
  /** Pagada con certeza por esta vía, atada a ESTA cuota (A19b: también un cargo nuevo de GoCardless por ella). */
  /** «no_se_debe» (REP1): una persona dijo que esa cuota no se debe (un trabajador ya de baja): no es un pago, pero no es deuda. */
  pagadoPor: 'otra_via' | 'banco' | 'gocardless' | 'no_se_debe' | null
  pagadoEl: string | null
  /** El correo de su ficha, si vale. */
  correo: string | null
  /** DA1 · De qué es la deuda anterior (solo en ellas). */
  concepto?: string | null
  /**
   * REC2 · Una persona perdonó el recargo de esta cuota (o de todas las del cliente): no lleva recargo en ninguna cifra. Con quién,
   * cuándo y por qué, y si el perdón es de esta cuota o de todo el cliente.
   */
  recargoPerdonado?: boolean
  perdonado?: { alcance: 'cuota' | 'cliente'; por: string | null; motivo: string | null; el: string | null } | null
}

/** Un cobro de un cliente casado a su ficha pero no a una cuota (tarjeta asignada, o banco sin cuota). */
export interface CobroSinCuota { partyId: string; via: 'tarjeta' | 'transferencia' | 'traspaso' | 'bizum' | 'cajero'; fecha: string; cent: number }

export type Tramo = '0-30' | '31-60' | '61-90' | '>90'
export const TRAMOS: readonly Tramo[] = ['0-30', '31-60', '61-90', '>90']
export const TRAMO_EN_PALABRAS: Readonly<Record<Tramo, string>> = { '0-30': 'Hasta 30 días', '31-60': 'De 31 a 60 días', '61-90': 'De 61 a 90 días', '>90': 'Más de 90 días' }

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** El tramo de antigüedad de unos días. */
export function tramoDe(dias: number): Tramo {
  if (dias <= 30) return '0-30'
  if (dias <= 60) return '31-60'
  if (dias <= 90) return '61-90'
  return '>90'
}

export type Situacion = 'impagado' | 'pagado' | 'cubierto' | 'fuera' | 'anulada'

export interface CuotaClasificada extends CuotaDevuelta {
  clase: Clase | null
  /** El día desde el que cuenta: el de la devolución (A31) o, si no está, el del cargo. */
  desde: string
  dias: number
  tramo: Tramo
  /** 2,00 € si es devuelta; 0 si no se llegó a cargar. */
  recargoCent: number
  situacion: Situacion
  /** Lo que aún debe de esta cuota (sin el recargo). */
  debeCent: number
  /** Lo cubierto por un cobro del cliente sin cuota (tarjeta o banco), por revisar. */
  cubiertoCent: number
  /** En palabras: por qué está así. */
  porque: string
}

const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const VIA_EN_PALABRAS: Readonly<Record<string, string>> = {
  otra_via: 'otra vía (apuntado a mano)', banco: 'el banco', gocardless: 'un cargo nuevo de GoCardless', tarjeta: 'tarjeta', transferencia: 'transferencia', traspaso: 'traspaso',
  bizum: 'Bizum', cajero: 'cajero',
}

/**
 * Clasifica las cuotas devueltas de una empresa: impagado, pagado (con certeza), cubierto por un cobro del cliente sin
 * cuota (por revisar) o fuera (ya no está devuelta en GoCardless). Lo de los cobros sin cuota se aplica a la cuota
 * pendiente más antigua del cliente, y solo si el cobro es del día de la devolución o después.
 * REC1 · recargoCent: el recargo por devuelto de la empresa (de serie 2,00 €).
 */
export function clasificar(cuotas: readonly CuotaDevuelta[], sinCuota: readonly CobroSinCuota[], hoy: string, recargoCent: number = RECARGO_SERIE_CENT): CuotaClasificada[] {
  const base: CuotaClasificada[] = cuotas.map((c) => {
    const clase = claseImpagado(c.estadoGc)
    const desde = c.devueltoEl ?? c.fecha
    const dias = Math.max(0, diasEntre(desde, hoy))
    const comun = { ...c, clase, desde, dias, tramo: tramoDe(dias), recargoCent: clase === 'devuelto' && !esDeudaAnterior(c) && !c.recargoPerdonado ? recargoCent : 0, cubiertoCent: 0 }
    if (anuladaEnGoCardless(c.estadoGc)) {
      return { ...comun, recargoCent: 0, situacion: 'anulada' as const, debeCent: 0, porque: 'Anulada en GoCardless antes de cobrarse: no es deuda y no se reclama.' }
    }
    if (cobradaEnGoCardless(c.estadoGc)) return { ...comun, recargoCent: 0, situacion: 'pagado' as const, debeCent: 0, porque: 'GoCardless lo ha cobrado después (el mismo cargo).' }
    if (!clase) return { ...comun, recargoCent: 0, situacion: 'fuera' as const, debeCent: 0, porque: `En GoCardless ya no está devuelto (está «${c.estadoGc}»).` }
    if (c.pagadoPor === 'no_se_debe') return { ...comun, situacion: 'pagado' as const, debeCent: 0, porque: 'No se debe: la quitó el despacho.' }
    if (c.pagadoPor) {
      return { ...comun, situacion: 'pagado' as const, debeCent: 0, porque: `Pagado por ${VIA_EN_PALABRAS[c.pagadoPor]}${c.pagadoEl ? ` el ${ddmm(c.pagadoEl)}` : ''}: no se le reclama.` }
    }
    if (esDeudaAnterior(c)) return { ...comun, situacion: 'impagado' as const, debeCent: c.cent, porque: `Deuda anterior a noviembre${c.concepto ? `: ${c.concepto}` : ''}.` }
    return { ...comun, situacion: 'impagado' as const, debeCent: c.cent, porque: clase === 'sin_cargo' ? 'No se llegó a cargar.' : (c.motivo ?? 'Devuelto.') }
  })
  // Los cobros sin cuota de cada cliente, del más antiguo al más nuevo, a sus cuotas pendientes más antiguas.
  const porCliente = new Map<string, CobroSinCuota[]>()
  for (const s of sinCuota) if (s.cent > 0) porCliente.set(s.partyId, [...(porCliente.get(s.partyId) ?? []), s])
  for (const [partyId, cobros] of porCliente) {
    const pendientes = base.filter((c) => c.partyId === partyId && c.situacion === 'impagado' && !esDeudaAnterior(c)).sort((a, b) => a.desde.localeCompare(b.desde) || a.gcId.localeCompare(b.gcId))
    for (const cobro of [...cobros].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      let queda = cobro.cent
      for (const c of pendientes) {
        if (queda <= 0) break
        if (c.debeCent <= 0 || c.desde > cobro.fecha) continue
        const usa = Math.min(queda, c.debeCent)
        c.debeCent -= usa
        c.cubiertoCent += usa
        queda -= usa
        if (c.debeCent === 0) {
          c.situacion = 'cubierto'
          c.porque = `Cubierto por un cobro de ${VIA_EN_PALABRAS[cobro.via] ?? cobro.via} del ${ddmm(cobro.fecha)} sin cuota asignada: no se le reclama; hay que revisar a qué cuota va.`
        } else {
          c.porque = `Ha pagado ${euros(c.cubiertoCent)} por ${VIA_EN_PALABRAS[cobro.via] ?? cobro.via} sin cuota asignada: debe el resto.`
        }
      }
    }
  }
  return base.sort((a, b) => a.cliente.localeCompare(b.cliente, 'es') || a.desde.localeCompare(b.desde) || a.gcId.localeCompare(b.gcId))
}

export function euros(cent: number): string {
  const neg = cent < 0
  const [e, c] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${neg ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}

export interface Cifra { cuotas: number; clientes: number; cent: number }
const cifra = (cs: readonly CuotaClasificada[], cent: (c: CuotaClasificada) => number): Cifra =>
  ({ cuotas: cs.length, clientes: new Set(cs.map((c) => c.partyId)).size, cent: cs.reduce((s, c) => s + cent(c), 0) })

export interface Resumen {
  /** Lo que de verdad se debe: cuotas con algo pendiente (sin el recargo). */
  impagados: Cifra & { recargoCent: number; porTramo: Record<Tramo, Cifra> }
  pagados: Cifra & { porVia: Record<string, Cifra> }
  /** Cubiertos por cobros del cliente sin cuota asignada: no se reclaman, se revisan. */
  cubiertos: Cifra
  /** Ya no están devueltos en GoCardless. */
  fuera: Cifra
  /** A19c · Anuladas en GoCardless antes de cobrarse: no son deuda (salen como «Anulada»). */
  anuladas: Cifra
}

/** Las cifras de una empresa: lo que se debe, por antigüedad, y lo que se descarta y por qué. */
export function resumen(cs: readonly CuotaClasificada[]): Resumen {
  const imp = cs.filter((c) => c.debeCent > 0)
  const porTramo = Object.fromEntries(TRAMOS.map((t) => [t, cifra(imp.filter((c) => c.tramo === t), (c) => c.debeCent)])) as Record<Tramo, Cifra>
  const pag = cs.filter((c) => c.situacion === 'pagado')
  const vias = [...new Set(pag.map((c) => (cobradaEnGoCardless(c.estadoGc) ? 'gocardless' : c.pagadoPor ?? 'otra_via')))]
  const porVia = Object.fromEntries(vias.map((v) => [v, cifra(pag.filter((c) => (cobradaEnGoCardless(c.estadoGc) ? 'gocardless' : c.pagadoPor) === v), (c) => c.cent)]))
  return {
    impagados: { ...cifra(imp, (c) => c.debeCent), recargoCent: imp.reduce((s, c) => s + c.recargoCent, 0), porTramo },
    pagados: { ...cifra(pag, (c) => c.cent), porVia },
    cubiertos: cifra(cs.filter((c) => c.situacion === 'cubierto'), (c) => c.cent),
    fuera: cifra(cs.filter((c) => c.situacion === 'fuera'), (c) => c.cent),
    anuladas: cifra(cs.filter((c) => c.situacion === 'anulada'), (c) => c.cent),
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// El recobro encima de los impagados: qué recibos están en recobro y lo que saldría hoy.

/** Lo que la base dice del recobro de una empresa (conta_recobro_ajuste, _aviso y _parada, y el estado del recibo). */
export interface DatosRecobro {
  emisor: string
  ajustes: AjustesRecobro
  /** «Reclamar solo»: apagado de serie. Apagado, no sale nada: solo se calcula lo que saldría hoy. */
  reclamarSolo: boolean
  /** ¿Hay TPV para el enlace? Hoy QBO no lo tiene: el aviso va con el IBAN. */
  tpv: boolean
  /** El IBAN de la empresa para la transferencia (su cuenta de banco activa), o null si no hay una sola clara. */
  iban: string | null
  /** FP2b · Las formas de pago encendidas «en el aviso» y listas (conta_formas_pago). Si viene, manda sobre `tpv` e `iban`. */
  formas?: { tarjeta: boolean; bizum: boolean; transferencia: boolean }
  /** Los avisos ya enviados de cada recibo (días AAAA-MM-DD, en orden). */
  avisosEnviados: ReadonlyMap<string, readonly string[]>
  /** Los recobros parados a mano. */
  paradas: ReadonlyMap<string, Exclude<Parada, null | 'pagado'>>
  /** El estado del recibo del mes (pagado e incobrable ya no se reclaman). */
  estadoRecibo: ReadonlyMap<string, string>
}

export interface ReciboImpagado extends ReciboEnRecobro { partyId: string; correo: string | null; cuotas: number }

/** La clave del recibo de una cuota: su recibo del mes, o cliente y mes si no lo hay. */
const claveRecibo = (c: CuotaClasificada) => c.reciboId ?? `${c.partyId}|${c.mes}`

/** Los recibos con algo que reclamar: lo que se debe de sus cuotas (sin pagado, cubierto, pagado ni incobrable). */
export function recibosEnRecobro(cs: readonly CuotaClasificada[], d: DatosRecobro): ReciboImpagado[] {
  const porRecibo = new Map<string, CuotaClasificada[]>()
  for (const c of cs) if (c.debeCent > 0) porRecibo.set(claveRecibo(c), [...(porRecibo.get(claveRecibo(c)) ?? []), c])
  const out: ReciboImpagado[] = []
  for (const [reciboId, xs] of porRecibo) {
    const estado = d.estadoRecibo.get(reciboId)
    if (estado === 'pagado' || estado === 'incobrable') continue
    out.push({
      reciboId, partyId: xs[0].partyId, cliente: xs[0].cliente, correo: xs[0].correo, emisor: d.emisor, mes: xs[0].mes, cuotas: xs.length,
      devueltoCent: xs.reduce((s, c) => s + c.debeCent, 0), recargoCent: xs.reduce((s, c) => s + c.recargoCent, 0),
      devueltoEl: xs.map((c) => c.desde).sort()[0], parada: d.paradas.get(reciboId) ?? null, avisosEnviados: d.avisosEnviados.get(reciboId) ?? [],
    })
  }
  return out.sort((a, b) => a.cliente.localeCompare(b.cliente, 'es') || a.mes.localeCompare(b.mes))
}

/** Un aviso a un cliente: nunca dos el mismo día, así que sus recibos que tocan hoy van juntos. */
export interface AvisoACliente { partyId: string; cliente: string; correo: string; recibos: AvisoPreparado[]; totalCent: number; faltaTpv: boolean }

export interface LoDeHoy {
  /** Lo que saldría hoy si se confirmara, por cliente. Se calcula siempre, también con «Reclamar solo» apagado. */
  saldria: AvisoACliente[]
  /** Lo que se puede enviar hoy al confirmarlo: vacío con «Reclamar solo» apagado. Nada sale sin la confirmación. */
  listos: AvisoACliente[]
  /** Los que tocan pero no se pueden preparar, con el porqué. */
  sinPoder: { partyId: string; cliente: string; porque: string }[]
  /** Los recibos que han llegado al día de «Lo decide QBO». */
  decideQbo: string[]
  /** Por qué no sale nada, si no sale (null si con la confirmación saldría). */
  bloqueo: string | null
  frase: string
}

/** Lo que saldría hoy: los avisos que tocan por el calendario, juntos por cliente. Apagado, no sale nada. */
export function loDeHoy(cs: readonly CuotaClasificada[], hoy: string, d: DatosRecobro): LoDeHoy {
  const recibos = recibosEnRecobro(cs, d)
  const f = d.formas
  const pago: FormaDePago | null = f
    ? (f.tarjeta || f.bizum || (f.transferencia && d.iban) ? { tipo: 'formas', tarjeta: f.tarjeta, bizum: f.bizum, iban: f.transferencia ? d.iban : null } : null)
    : d.tpv ? { tipo: 'enlace' } : d.iban ? { tipo: 'transferencia', iban: d.iban } : null
  const h = avisosDeHoy(recibos, hoy, d.ajustes, pago ?? { tipo: 'enlace' })
  const porId = new Map(recibos.map((r) => [r.reciboId, r]))
  const porCliente = new Map<string, AvisoACliente>()
  const sinPoder: LoDeHoy['sinPoder'] = []
  const yaSinPoder = new Set<string>()
  for (const a of h.avisos) {
    const r = porId.get(a.reciboId)!
    const porque = !pago ? 'Falta el TPV y la cuenta de banco de la empresa para la transferencia.' : !r.correo ? 'Falta el correo en su ficha.' : null
    if (porque) {
      if (!yaSinPoder.has(r.partyId)) sinPoder.push({ partyId: r.partyId, cliente: r.cliente, porque })
      yaSinPoder.add(r.partyId)
      continue
    }
    const x = porCliente.get(r.partyId) ?? { partyId: r.partyId, cliente: r.cliente, correo: r.correo!, recibos: [], totalCent: 0, faltaTpv: f ? !(f.tarjeta || f.bizum) : !d.tpv }
    x.recibos.push(a)
    x.totalCent += a.enlaceCent
    porCliente.set(r.partyId, x)
  }
  const saldria = [...porCliente.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
  const puerta = puedeSalir({ reclamarSolo: d.reclamarSolo, confirmadoPor: 'la persona que confirme' })
  const bloqueo = puerta.si ? null : puerta.porque
  const listos = bloqueo ? [] : saldria
  const n = saldria.length
  const total = saldria.reduce((s, x) => s + x.totalCent, 0)
  const frase = n === 0
    ? (sinPoder.length ? `Hoy no se puede preparar ningún aviso: ${sinPoder.length} ${sinPoder.length === 1 ? 'cliente' : 'clientes'} sin lo necesario.` : 'Hoy no toca ningún aviso.')
    : bloqueo
      ? `Hoy ${n === 1 ? 'saldría 1 aviso' : `saldrían ${n} avisos`} por ${euros(total)}, pero no sale ninguno: «Reclamar solo» está apagado.`
      : `Hoy ${n === 1 ? 'toca 1 aviso' : `tocan ${n} avisos`} por ${euros(total)}. No sale ninguno hasta que lo confirméis.`
  return { saldria, listos, sinPoder, decideQbo: h.decideQbo, bloqueo, frase: (f ? f.tarjeta || f.bizum : d.tpv) || n === 0 ? frase : `${frase} Van sin enlace de pago, con la cuenta para transferencia: falta el TPV.` }
}
