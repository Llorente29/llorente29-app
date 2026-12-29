// src/modules/conta/facturacion/recibos/modelo.ts
//
// E9b · «Recibos y cobros» (Facturación, maqueta E9 aprobada por Julio el 10/12), por dentro. Puro: no lee nada.
// Lo alimentan conta_recibos_cobros (los recibos del mes, la 20261210T0625) y conta_impagados (lo devuelto y su recobro,
// R24r/A19b), y lo pinta RecibosCobrosPage.
//
// Lo que se controla es el RECIBO (lo que cada cliente tiene que pagar en el mes), no la factura: la factura se emite
// cuando entra el cobro. Reglas de Julio que guarda este modelo:
//   · Deuda real: «Te deben» es lo que el cliente no ha pagado por ninguna vía. Lo que GoCardless no cobró es el punto de
//     partida, nunca la cifra: cada cuota devuelta se cruza con el motor de impagados (banco, tarjeta y «pagado por otra
//     vía», _shared/cobros/impagados.ts), y solo cuenta lo que ahí sigue debiéndose.
//   · El pago se reconoce solo: aquí nada pasa a «pagado» sin que la base haya visto el dinero.
//   · Un umbral ordena, no esconde (regla 7): los anulados y los pagadores sin ficha salen en la lista; los filtros los
//     elige quien mira.

import { clasificar, claseImpagado, esDeudaAnterior, euros, type CobroSinCuota, type CuotaClasificada, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { caminoDeCausas, type Camino } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { cuotasDeLaBase } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'
import { cuentaParaTeDeben, debeDe, teDebenHoy } from './teDeben'
import { DESPACHO_SIN_NOMBRE, loDecide, nombreDelDespacho } from '@/modules/conta/lib/nombreDespacho'
import { fraseFacturas } from '../../../../../supabase/functions/_shared/cobro/porBanco.ts'
import { avisosNormales, calendario, proximoDiaDelMes, recargoDevuelto, repartoDe, seReparten, AJUSTES_DE_SERIE, type AjustesRecobro, type Parada, type Paso, avisoQueToca, ultimoAviso } from '../../../../../supabase/functions/_shared/cobros/recobro.ts'

export { euros }

// ── Lo que llega de la base ─────────────────────────────────────────────────────────────────────────────────────────────

export type Fila = Record<string, unknown>

/** Una línea del recibo (conta_recibo_control.lineas, A19). */
export interface LineaBd {
  via: string; id: string; clase: string; cent: number; fecha: string | null; motivo: string | null; concepto: string | null
  estado_gc: string | null; causa?: string | null; arrastrado?: boolean; origen?: string | null; recargo?: number | null
  pagado_el?: string | null; pagado_via?: string | null
}

export interface ReciboBd {
  id: string; numero: number; party_id: string; nombre: string; nif: string | null; codigo: number | null; correo: string | null; movil: string | null
  pagador: string | null; estado: string; forma_pago: string | null
  previsto_cent: number; mandado_cent: number; cobrado_cent: number; devuelto_cent: number; arrastrado_cent: number; recargo_cent: number
  sin_cargo: boolean; devuelto_el: string | null; cobrado_el: string | null; motivo: string | null; anulado_motivo: string | null
  lineas: LineaBd[]; facturas: { id: string; numero: string; fecha: string | null; estado: string | null }[]
  historial: { de: string | null; a: string; texto: string; quien: string | null; cuando: string }[]
  /** E9e · Lo que podría pagarlo (la 20261210T1318): las entradas del banco que K14 deja por confirmar o sin cliente. */
  propuestas?: PropuestaBd[]
}

/**
 * E9e · Una entrada del banco que podría pagar un recibo devuelto: K14 la tiene «por confirmar» (con este cliente u otro)
 * o «sin cliente», nadie la ha decidido y es de este cliente o trae justo lo que debe. Es la propuesta del «Cobrado por
 * otra vía» (E9b, paso 3); se puede elegir otra.
 */
export interface PropuestaBd {
  movement_id: string; fecha: string; cent: number; ordenante: string | null; via: string
  estado: 'por_confirmar' | 'sin_cliente'; por: 'cliente' | 'importe'; porque: string
}

export interface CuotaSinFichaBd { id: string; estado_gc: string; fecha: string; cent: number; motivo: string | null; causa: string | null; devuelto_el: string | null; concepto: string | null }
export interface SinFichaBd { gc_cliente_id: string; nombre: string; nif: string | null; numero: number; cuotas: CuotaSinFichaBd[] }

export interface RecibosBd {
  mes: string; recibos: ReciboBd[]; sin_ficha: SinFichaBd[]; gocardless_leido_at: string | null; bancos: { nombre: string; hasta: string | null }[]
  /** E9e · La última pasada de K14 (lo cobrado por el banco, casado con su cliente), la haga la app o el servidor. */
  banco_cruzado_at?: string | null
  /** E9b · paso 3 · Las entradas del banco casadas del mes, con lo que dejó K14 (se leen aparte, de conta_banco_cobro). */
  cobros_banco?: CobroBancoBd[]
}

/**
 * E9b · paso 3 · Una entrada del banco casada (conta_banco_cobro): cuánto es recargo de devolución y cuánto es cobro del
 * mes. Lo demás de la entrada paga cuotas devueltas. En el recibo llega como la línea «mov:<movement_id>».
 */
export interface CobroBancoBd { movementId: string; recargoCent: number; cobroCent: number
  /** K14f · Las facturas ya hechas que paga (conta_banco_cobro.paga_facturas): entonces se dice «Paga la factura …», no cuotas. */
  facturas?: string[] }

/** Lo de conta_impagados que usa la pantalla. */
export interface ImpagadosBd {
  hoy: string
  empresa: string
  cuotas: Fila[]
  cobros_sin_cuota: Fila[]
  /** FP2d · suspension_dia: el día del mes en que se prepara la suspensión del servicio (null: sin suspensión). */
  ajustes: { cada_dias: number; avisos: number; reclamar_solo: boolean; suspension_dia?: number | null; /** SUS5 · Los avisos se reparten hasta la suspensión, y qué sale solo. */ repartir?: boolean; solos?: { avisos: boolean; suspension: boolean }; /** REC1 · El recargo por devuelto de la empresa, en céntimos con IVA (null o sin él: 2,00 €). */ recargo_cent?: number | null }
  tpv: boolean
  iban: string | null
  avisos: { recibo_id: string; n: number; el: string }[]
  paradas: { recibo_id: string; parada: string }[]
  /** Los recibos de noviembre en adelante ya cerrados («pagado», «incobrable»). */
  recibos_cerrados?: { recibo_id: string; estado: string }[]
  /** E9d · Lo de los pagadores sin ficha desde noviembre (resumen de conta_impagados): cuotas devueltas y céntimos. */
  sin_ficha?: { cuotas: number; cent: number } | null
  /** E9b · paso 2 · Las paradas con quién y cuándo (la tabla conta_recobro_parada, que la pantalla lee aparte). */
  paradas_detalle?: { recibo_id: string; parada: string; por: string | null; at: string }[]
  /** PROM1 · Lo que el CRM sabe del cobro de cada cliente (conta_recobro_promesas, solo lectura): su promesa de pago vigente, su responsable y su última gestión. */
  promesas_crm?: PromesaCrmBd[]
}

export interface PromesaCrmBd {
  party_id: string
  /** La fecha prometida de la promesa vigente (de hoy en adelante), o null. */
  promesa: string | null
  responsable_id: string | null
  responsable: string | null
  gestion_tipo: 'promesa' | 'justificante' | 'confirmado' | 'llamada' | null
  gestion_el: string | null
  gestion_promesa: string | null
  gestion_nota: string | null
}

/** PROM1 · La última gestión de cobranza del CRM de un cliente, con su frase. */
export interface GestionCrm { tipo: string; el: string; texto: string; nota: string | null }

const TIPO_GESTION: Readonly<Record<string, string>> = { promesa: 'Promesa de pago', justificante: 'Justificante de pago', confirmado: 'Cobro confirmado', llamada: 'Llamada' }

export function gestionCrmDe(g: PromesaCrmBd | undefined): GestionCrm | null {
  if (!g?.gestion_tipo || !g.gestion_el) return null
  const el = diaMadrid(g.gestion_el)
  const base = TIPO_GESTION[g.gestion_tipo] ?? g.gestion_tipo
  return { tipo: g.gestion_tipo, el, texto: `${base}${g.gestion_tipo === 'promesa' && g.gestion_promesa ? ` para el ${ddmm(g.gestion_promesa)}` : ''} · ${ddmm(el)}`, nota: g.gestion_nota }
}

// ── Fechas y textos ────────────────────────────────────────────────────────────────────────────────────────────────────

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** «2026-12» → «Diciembre 2026». */
export const mesEnPalabras = (mes: string) => `${mayus(MESES[Number(mes.slice(5, 7)) - 1] ?? mes)} ${mes.slice(0, 4)}`
/** «2026-12» → «diciembre». */
export const nombreDelMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes
/** «2026-12-04» → «04/12». */
export const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
/** «2026-12-04» → «04/12/2026». */
export const fechaLarga = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
/** Un importe en céntimos como la lista: «1.205,70», sin el símbolo. */
export const importe = (cent: number) => euros(cent).replace(' €', '')

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Cuándo es un día visto desde hoy: «Hoy», «Mañana», «El jueves 10/12». */
export function cuandoEs(hoy: string, el: string): string {
  const n = diasEntre(hoy, el)
  if (n <= 0) return 'Hoy'
  if (n === 1) return 'Mañana'
  const d = DIAS[new Date(`${el}T00:00:00Z`).getUTCDay()]
  return `El ${d} ${ddmm(el)}`
}

/** «03:00» de una marca de tiempo, en la hora de Madrid. */
export function horaMadrid(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Madrid' }).format(new Date(iso))
}
/** El día (AAAA-MM-DD) de una marca de tiempo, en Madrid. */
export function diaMadrid(iso: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(iso))
  return p.slice(0, 10)
}

/**
 * La línea de arriba: «GoCardless leído hoy a las 03:00 · banco CaixaBank hasta el 08/12», con la hora real de la última
 * lectura que acabó bien. Sin lectura, lo dice; sin banco, no lo nombra.
 */
export function textoLeido(leidoAt: string | null, bancos: readonly { nombre: string; hasta: string | null }[], hoy: string,
  cruzadoAt?: string | null): { texto: string; bien: boolean } {
  const cuandoFue = (at: string) => {
    const dia = diaMadrid(at)
    return `${dia === hoy ? 'hoy' : dia === sumarDias(hoy, -1) ? 'ayer' : `el ${ddmm(dia)}`} a las ${horaMadrid(at)}`
  }
  let gc = 'GoCardless aún no se ha leído'
  let bien = false
  if (leidoAt) {
    gc = `GoCardless leído ${cuandoFue(leidoAt)}`
    bien = diaMadrid(leidoAt) === hoy
  }
  const b = bancos.filter((x) => x.hasta).map((x) => `banco ${x.nombre} hasta el ${ddmm(x.hasta!)}`)
  // E9e · Cuándo pasó K14 por última vez (la app al subir un extracto, o el servidor al leer el banco y cada noche). Sin
  // pasada y con banco, se dice: «Te deben» puede no contar lo que ya entró.
  const cruce = cruzadoAt ? [`Banco cruzado ${cuandoFue(cruzadoAt)}`] : cruzadoAt === null && b.length ? ['Banco aún sin cruzar'] : []
  return { texto: [gc, ...b, ...cruce].join(' · '), bien }
}

/** E9e · Las propuestas de un recibo, las de su cliente primero (ya vienen así de la base); sin propuestas, lista vacía. */
export const propuestasDe = (r: Pick<ReciboBd, 'propuestas'>): PropuestaBd[] => r.propuestas ?? []

/** Cómo paga, en palabras. */
export const COMO_PAGA: Readonly<Record<string, string>> = { gocardless: 'GoCardless', transferencia: 'Transferencia', tarjeta: 'Tarjeta', bizum: 'Bizum' }

/**
 * Por qué se devolvió, en palabras cortas (la causa de GoCardless). Las de siempre con la frase de la maqueta; una causa
 * nueva, con el texto de GoCardless en español recortado a su primera frase.
 */
export function motivoCorto(causa: string | null | undefined, motivo: string | null | undefined, clase?: string): string {
  if (clase === 'sin_cargo') return 'No se llegó a cargar'
  switch (causa) {
    case 'insufficient_funds': return 'Sin saldo en la cuenta'
    case 'refund_requested': return 'El cliente lo reclamó a su banco'
    case 'refer_to_payer': return 'El banco lo ha devuelto'
    case 'mandate_cancelled': return 'Mandato cancelado'
    case 'payment_cancelled': return 'Cancelado antes de cobrarse'
    case 'account_blocked_for_any_financial_transaction': return 'La cuenta está bloqueada'
    default: break
  }
  const m = (motivo ?? '').trim()
  if (!m) return 'Devuelto'
  return m.split(/ \(|: /)[0]
}

/** Los meses del selector: desde noviembre de 2026 (el banco de QBO entra en Sumied) hasta el siguiente al de hoy. */
export function mesesDelSelector(hoy: string): string[] {
  const out: string[] = []
  let [a, m] = [2026, 11]
  const [ah, mh] = [Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7))]
  const fin = ah * 12 + mh + 1
  while (a * 12 + m <= fin) { out.push(`${a}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; a++ } }
  return out.reverse()
}

// ── La fila de la lista ────────────────────────────────────────────────────────────────────────────────────────────────

export type Tono = 'ok' | 'dev' | 'cur' | 'gris'
export type Fase = 'aviso' | 'dice' | 'promesa' | 'decide' | 'pausa' | 'sinf' | 'anulada' | 'incobrable' | 'sin_avisos'

export interface LineaRecibo {
  id: string; concepto: string; cent: number
  /** Cómo está esta línea, en palabras («Devuelto», «Cobrado», «En curso», «Previsto», «Pagado»…). */
  estado: string; tono: Tono
  /** Lo arrastrado de un mes anterior: su mes («noviembre»). */
  deMes: string | null
  /** Del pagador sin ficha: la cuota es de un mes anterior (su línea no lleva `deMes`). */
  deAntes?: boolean
}

export interface PasoSeguimiento { el: string | null; tipo: 'ok' | 'dev' | 'av' | 'fut' | 'nada'; que: string; detalle: string | null }

export interface FilaRecibo {
  /** El recibo (su id) o, sin ficha, «gc:» y el pagador de GoCardless. */
  clave: string
  reciboId: string | null
  numero: string
  partyId: string | null
  nombre: string
  nif: string | null
  codigo: number | null
  correo: string | null
  /** FP2e · De dónde sale el correo si no es el de la ficha: GoCardless o Bitrix24. */
  correoDe?: 'gocardless' | 'bitrix' | null
  movil: string | null
  pagador: string | null
  sinFicha: boolean
  mes: string
  formaPago: string | null
  comoPaga: string
  /** El día del primer cargo del mes (de GoCardless o del banco). */
  cargo: string | null
  /** Lo del mes (sin lo arrastrado). */
  importeCent: number
  /**
   * E9f · Si es un recibo DEL MES: lleva algo de este mes (una cuota, un cobro), no solo lo que se debe de meses
   * anteriores. Solo los del mes cuentan en «Se tenía que cobrar» (la fila de quien solo debe de antes se ve igual).
   */
  delMes: boolean
  /** Todas sus líneas, con lo arrastrado: el total del recibo. */
  totalCent: number
  cobradoCent: number
  /** Lo mandado a GoCardless que aún no ha cobrado (en curso). */
  enCursoCent: number
  /** Lo que no ha pagado por ninguna vía (del mes y arrastrado), sin el recargo. */
  debeCent: number
  /** El recargo de lo que debe: 2,00 € por cuota devuelta (0 si no se llegó a cargar). */
  recargoCent: number
  /** E9b · paso 3 · El recargo de devolución que ya pagó por el banco (lo pagado de verdad menos las cuotas, según K14). */
  recargoPagadoCent: number
  /** Lo devuelto de meses anteriores que aún debe (en cuántas cuotas y de qué meses). */
  arrastradoCent: number
  /** Del pagador sin ficha, lo que debe de meses anteriores (regla 9: el reparto de «Te deben»). */
  cuotasDeAntesCent?: number
  mesesAnteriores: string[]
  /** De lo de meses anteriores, lo pagado este mes. */
  recuperadoCent: number
  estado: string
  estadoTexto: string
  tono: Tono
  previsto: boolean
  enCurso: boolean
  cobrado: boolean
  anulado: boolean
  facturas: { numero: string; fecha: string | null }[]
  /** «Al cobrarse», «Por facturar» o el número de la factura. */
  facturaTexto: string
  facturaDetalle: string | null
  motivo: string | null
  /** RS1 · El camino del motivo de las cuotas devueltas que debe (el más grave); la pantalla solo lo enseña con el ajuste encendido. */
  camino?: Camino | null
  devueltoEl: string | null
  antiguedad: { texto: string; extra: string | null }
  fase: Fase | null
  dondeVa: string | null
  quePasa: string | null
  /** FP2e · Lo que el calendario prepara HOY para este recibo (un aviso o la suspensión), o null. Sale solo si se confirma. */
  tocaHoy?: Paso | null
  lineas: LineaRecibo[]
  seguimiento: PasoSeguimiento[]
  anuladoMotivo: string | null
  /** Las cuotas devueltas que debe (para «Cobrado por otra vía» y «Reclamar»). */
  cuotasQueDebe: string[]
  /**
   * E9b · paso 3 · Las mismas, con su día de cargo, lo que debe y si es devuelta (con recargo) o sin cargo: con ellas se
   * enseña qué pagaría un movimiento del banco (el motor K14, «aplicar»). Del pagador sin ficha, vacía.
   */
  cuotasDebe: { gcId: string; fecha: string; cent: number; devuelta: boolean; /** REC2 · el recargo de esta cuota está perdonado. */ sinRecargo?: boolean }[]
  /** REC2 · Las cuotas que debe con el recargo perdonado: de la cuota o de todo el cliente, quién y por qué. Vacía si ninguna. */
  recargoPerdonado: { gcId: string; fecha: string; alcance: 'cuota' | 'cliente'; por: string | null; motivo: string | null; el: string | null; devuelta: boolean }[]
  /** E9e · Lo que podría pagarlo: las entradas del banco que K14 propone (las de su cliente primero). */
  propuestas: PropuestaBd[]
  /**
   * E9b · paso 2 · El recibo donde vive el recobro de lo que debe: el de su cuota devuelta más antigua (puede ser de un
   * mes anterior). Es donde se para y se lee la parada, igual que el motor de impagados.
   */
  reciboRecobro: string | null
  /** Los recibos de las cuotas que debe (para «Incobrable o baja»: todos). */
  recibosQueDebe: string[]
  parada: 'dice_que_ha_pagado' | 'pausado' | null
  /** PROM1 · Promesa de pago vigente del CRM («Promete pagar el dd/mm (CRM)»): pausa los avisos hasta esa fecha. */
  promesaCrm?: string | null
  /** PROM1 · Quién lleva al cliente en el CRM (solo lectura) y su última gestión de cobranza. */
  responsableCrm?: { id: string | null; nombre: string | null } | null
  gestionCrm?: GestionCrm | null
  /** «Dice que ha pagado»: desde qué día, y si ya pasaron los 5 días sin que aparezca el dinero (aviso a la gestoría). */
  diceDesde: string | null
  sinDineroA5Dias: boolean
}

const ESTADO_LINEA: Readonly<Record<string, [string, Tono]>> = {
  previsto: ['Previsto', 'gris'], mandado: ['En curso', 'cur'], cobrado: ['Cobrado', 'ok'], devuelto: ['Devuelto', 'dev'], sin_cargo: ['Sin cargo', 'dev'], pagado: ['Pagado', 'ok'],
  // A19c (#1089): la cuota que GoCardless da por cancelada antes de cobrarse, desde diciembre de 2026. No es deuda.
  anulada: ['Anulada', 'gris'],
}

/**
 * A19c (Julio, 10/12) · Desde diciembre de 2026, la cuota «cancelled» de GoCardless (cancelada antes de cobrarse) es
 * ANULADA: la anula la gestoría a propósito, no es deuda, no se reclama y no lleva recargo. Las líneas de los recibos ya
 * llegan así de la base cuando el A19c esté aplicado (antes llegan como «sin cargo» y se enseñan como llegan); las cuotas
 * de los pagadores sin ficha llegan en crudo de GoCardless, y esta es la misma regla.
 */
export const ANULADA_DESDE_MES = '2026-12'
export const MOTIVO_ANULADAS = 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.'
const esAnulada = (estadoGc: string, mes: string) => estadoGc === 'cancelled' && mes >= ANULADA_DESDE_MES

/** Las causas que no se avisan solas: el cliente reclamó a su banco o canceló el mandato. Lo decide el despacho (maqueta E9). */
const NO_SE_AVISA_SOLO: Readonly<Record<string, string>> = {
  refund_requested: 'Reclamó a su banco: no se avisa solo',
  mandate_cancelled: 'Sin mandato: llamar o dar de baja',
}

interface Recobro {
  ajustes: AjustesRecobro; reclamarSolo: boolean; avisos: Map<string, { n: number; el: string }[]>; paradas: Map<string, string>; hoy: string
  detalle: Map<string, { por: string | null; at: string }>; cerrados: Map<string, string>
  /** PROM1 · Lo del CRM por cliente. */
  crm: Map<string, PromesaCrmBd>
  /** E9b · paso 5 · El nombre del despacho de la cuenta («Lo decide …»), o «el despacho» si no lo hay. */
  despacho: string
}

/** «Dice que ha pagado»: a los cuántos días sin ver el dinero se avisa a la gestoría (maqueta E9, estado 4). */
export const DIAS_DICE_QUE_HA_PAGADO = 5

const num = (x: unknown) => (typeof x === 'number' ? x : Number(x ?? 0)) || 0

/** Las cuotas de conta_impagados, como las lee el motor puro (la misma lectura que el servidor: cuotasDeLaBase). */
export function cuotasDelMotor(d: ImpagadosBd): { cuotas: CuotaDevuelta[]; sinCuota: CobroSinCuota[] } {
  return cuotasDeLaBase(d.cuotas, d.cobros_sin_cuota)
}

function recobroDe(d: ImpagadosBd): Recobro {
  const avisos = new Map<string, { n: number; el: string }[]>()
  for (const a of d.avisos) avisos.set(a.recibo_id, [...(avisos.get(a.recibo_id) ?? []), { n: a.n, el: a.el }].sort((x, y) => x.n - y.n))
  return {
    ajustes: { cadaDias: d.ajustes?.cada_dias ?? AJUSTES_DE_SERIE.cadaDias, avisos: d.ajustes?.avisos ?? AJUSTES_DE_SERIE.avisos, suspensionDia: d.ajustes?.suspension_dia ?? null, repartir: d.ajustes?.repartir, solos: d.ajustes?.solos, recargoCent: recargoDevuelto(d.ajustes?.recargo_cent).totalCent },
    reclamarSolo: !!d.ajustes?.reclamar_solo, avisos, paradas: new Map(d.paradas.map((p) => [p.recibo_id, p.parada])), hoy: d.hoy,
    detalle: new Map((d.paradas_detalle ?? []).map((p) => [p.recibo_id, { por: p.por, at: p.at }])),
    cerrados: new Map((d.recibos_cerrados ?? []).map((c) => [c.recibo_id, c.estado])),
    crm: new Map((d.promesas_crm ?? []).map((c) => [c.party_id, c])),
    despacho: DESPACHO_SIN_NOMBRE,
  }
}

// E9d · Un recibo que la base aún no ha hecho (lo que se debe de antes, de un cliente sin recibo este mes) no tiene número.
const numero = (mes: string, n: number) => (n > 0 ? `${mes}/${String(n).padStart(4, '0')}` : 'Sin número')

/** PROM1 · Con una promesa de pago del CRM vigente: «Promete pagar el dd/mm (CRM)», los avisos esperan y, si vence sin cobro, vuelven solos. */
function promesaPausa<T extends { tocaHoy?: unknown; fase: Fase | null; dondeVa: string | null; quePasa: string | null; futuros: PasoSeguimiento[] }>(dv: T, fecha: string): T {
  if (dv.fase === 'sinf' || dv.fase === 'incobrable' || dv.fase === 'anulada') return dv
  return {
    ...dv, tocaHoy: null, fase: 'promesa', dondeVa: `Promete pagar el ${ddmm(fecha)} (Nexo)`,
    quePasa: `Los avisos esperan hasta el ${ddmm(fecha)}; si no ha cobrado, se reanudan solos`,
    futuros: [{ el: sumarDias(fecha, 1), tipo: 'fut', que: 'Si no ha cobrado, vuelven los avisos', detalle: 'Venció la promesa de pago de Nexo' }],
  }
}

/** Dónde va lo que debe un recibo, y qué pasa después (con su fecha). */
function dondeVaDe(f: { estado: string; anulado: boolean; sinFicha: boolean; debeCent: number; causas: string[]; historial: ReciboBd['historial'] },
  principal: { reciboId: string | null; desde: string } | null, r: Recobro): { fase: Fase | null; dondeVa: string | null; quePasa: string | null; futuros: PasoSeguimiento[]; tocaHoy?: Paso | null } {
  const nada = { fase: null, dondeVa: null, quePasa: null, futuros: [] }
  if (f.anulado) return { fase: 'anulada', dondeVa: 'Anulada', quePasa: 'Ya no tiene nada que cobrar este mes', futuros: [] }
  if (f.debeCent <= 0) return nada
  if (f.sinFicha) {
    const reclamo = f.causas.includes('refund_requested')
    return { fase: 'sinf', dondeVa: 'Sin ficha', quePasa: reclamo ? 'Reclamó a su banco · atar el pagador a su cliente' : 'No se reclama hasta atar el pagador a su cliente', futuros: [] }
  }
  if (f.estado === 'incobrable') return { fase: 'incobrable', dondeVa: 'Incobrable', quePasa: 'No salen más avisos', futuros: [] }
  const parada = principal?.reciboId ? r.paradas.get(principal.reciboId) ?? null : null
  const det = principal?.reciboId ? r.detalle.get(principal.reciboId) ?? null : null
  if (parada === 'dice_que_ha_pagado') {
    const el = diceDesdeDe(f.historial, det)
    const hasta = el ? sumarDias(el, DIAS_DICE_QUE_HA_PAGADO) : null
    if (el && hasta && r.hoy >= hasta) {
      return {
        fase: 'dice', dondeVa: 'Dice que ha pagado',
        quePasa: `Desde el ${ddmm(el)} · a los ${DIAS_DICE_QUE_HA_PAGADO} días el dinero no ha aparecido en el banco: revisarlo con el cliente`,
        futuros: [],
      }
    }
    return {
      fase: 'dice', dondeVa: 'Dice que ha pagado',
      quePasa: `${el ? `Desde el ${ddmm(el)} · ` : ''}Sumied busca el dinero en el banco${hasta ? `; si el ${ddmm(hasta)} no está, aviso a la gestoría` : ''}`,
      futuros: hasta ? [{ el: hasta, tipo: 'fut', que: 'Si no aparece el dinero, aviso a la gestoría', detalle: `A los ${DIAS_DICE_QUE_HA_PAGADO} días de «dice que ha pagado»` }] : [],
    }
  }
  if (parada === 'pausado') {
    const ev = [...f.historial].reverse().find((e) => e.texto.startsWith('Parado: '))
    const quien = det?.por ?? ev?.quien ?? null
    const el = det ? diaMadrid(det.at) : ev ? diaMadrid(ev.cuando) : null
    return { fase: 'pausa', dondeVa: 'Avisos en pausa', quePasa: `Pausado${quien ? ` por ${quien}` : ''}${el ? ` el ${ddmm(el)}` : ''} · no sale ningún aviso hasta que se siga`, futuros: [] }
  }
  const sinAviso = f.causas.find((c) => NO_SE_AVISA_SOLO[c])
  if (sinAviso) return { fase: 'decide', dondeVa: loDecide(r.despacho), quePasa: NO_SE_AVISA_SOLO[sinAviso], futuros: [] }
  if (!principal) return { fase: 'sin_avisos', dondeVa: 'Sin avisos', quePasa: null, futuros: [] }
  const enviados = principal.reciboId ? r.avisos.get(principal.reciboId) ?? [] : []
  const c = calendario({ devueltoEl: principal.desde, hoy: r.hoy, ajustes: r.ajustes, parada: (parada as Parada) ?? null, avisosEnviados: enviados.map((a) => a.el), hechos: ultimoAviso(enviados) })
  const total = r.ajustes.avisos
  const futuros: PasoSeguimiento[] = []
  // Lo que falta del calendario, en el orden en que tocaría.
  let el = c.siguiente?.el ?? null
  if (c.siguiente && el) {
    if (c.siguiente.paso.tipo === 'aviso') {
      // CAL3 · Con día de suspensión, el último de los avisos es la suspensión (se añade debajo).
      const normales = avisosNormales(r.ajustes)
      const reparte = seReparten(r.ajustes)
      const diaS = r.ajustes.suspensionDia as number
      for (let n = c.siguiente.paso.n; n <= normales; n = reparte && n < normales ? avisoQueToca(el, n, normales, diaS) : n + 1) {
        futuros.push({ el, tipo: 'fut', que: n === normales ? `Aviso ${n}, el último` : `Aviso ${n}`, detalle: r.reclamarSolo ? (r.ajustes.solos?.avisos ? 'Sale solo si sigue sin pagar' : 'Sale si sigue sin pagar y lo confirmáis') : '«Reclamar solo» está apagado: no sale' })
        el = reparte ? repartoDe(el, n, normales, diaS) : sumarDias(el, r.ajustes.cadaDias)
      }
    }
    const dia = r.ajustes.suspensionDia
    if (dia && c.siguiente.paso.tipo === 'aviso') el = proximoDiaDelMes(el, dia)
    futuros.push(dia
      ? { el, tipo: 'fut', que: 'Suspensión del servicio', detalle: r.reclamarSolo ? (r.ajustes.solos?.suspension ? 'Sale sola si sigue sin pagar' : 'Se prepara si sigue sin pagar y sale cuando lo confirméis') : '«Reclamar solo» está apagado: no sale' }
      : { el, tipo: 'fut', que: loDecide(r.despacho), detalle: 'Ya no salen más avisos' })
  }
  const hechos = ultimoAviso(enviados)
  if (c.siguiente?.paso.tipo === 'decide_qbo' && c.tocaHoy) return { fase: 'decide', dondeVa: loDecide(r.despacho), quePasa: `Enviados los ${total} avisos: lo decide ${r.despacho}`, futuros: [] }
  const dondeVa = hechos > 0 ? `Aviso ${Math.min(hechos, total)} de ${total}` : 'Sin avisos'
  let quePasa: string | null = null
  if (c.siguiente) {
    const cuando = cuandoEs(r.hoy, c.siguiente.el)
    if (c.siguiente.paso.tipo === 'decide_qbo') quePasa = `${cuando} pasa a «${loDecide(r.despacho)}»`
    else if (c.siguiente.paso.tipo === 'suspension') quePasa = r.reclamarSolo ? `${cuando} toca la suspensión del servicio: ${r.ajustes.solos?.suspension ? 'sale sola' : 'sale cuando la confirméis'}` : `${cuando} tocaría la suspensión del servicio: «Reclamar solo» está apagado`
    else {
      const n = c.siguiente.paso.n
      const cual = n === avisosNormales(r.ajustes) ? 'el último aviso' : `el aviso ${n}`
      quePasa = r.reclamarSolo ? `${cuando} sale ${cual}` : `${cuando} tocaría ${cual}: «Reclamar solo» está apagado`
    }
  }
  const tocaHoy = c.tocaHoy && c.tocaHoy.tipo !== 'decide_qbo' ? c.tocaHoy : null
  return { fase: hechos > 0 ? 'aviso' : 'sin_avisos', dondeVa, quePasa, futuros, tocaHoy }
}

/** El día en que se apuntó «dice que ha pagado»: el de la parada; si no se tiene, el del historial del recibo. */
function diceDesdeDe(historial: ReciboBd['historial'], det: { at: string } | null): string | null {
  if (det) return diaMadrid(det.at)
  const ev = [...historial].reverse().find((e) => e.texto.startsWith('Parado: el cliente dice'))
  return ev ? diaMadrid(ev.cuando) : null
}

/** E9b · paso 3 · De una línea del banco del recibo, lo que es pago de lo devuelto (cuotas y recargo) y el recargo. */
export interface PagoBanco { id: string; pagoCent: number; recargoCent: number
  /** K14f · Si paga una factura ya hecha, su número («2026/1/2746»). */
  facturas?: string[] }

/**
 * Las líneas del banco del mes que pagan algo devuelto: con lo que dejó K14 en su entrada, pago es lo que no es cobro del
 * mes. Sin esa entrada (aún no leída), la línea cuenta entera como cobro, como hasta ahora.
 */
export function pagosDelBanco(lineas: readonly LineaBd[], cobros: ReadonlyMap<string, CobroBancoBd>): PagoBanco[] {
  return lineas.flatMap((l) => {
    const b = !l.arrastrado && l.clase === 'cobrado' ? cobros.get(l.id) : undefined
    if (!b) return []
    const pagoCent = Math.min(num(l.cent), Math.max(0, num(l.cent) - b.cobroCent))
    return pagoCent > 0 ? [{ id: l.id, pagoCent, recargoCent: Math.min(b.recargoCent, pagoCent), ...(b.facturas?.length ? { facturas: b.facturas } : {}) }] : []
  })
}

/** E9d · Lo que se debe de una línea de cuota: lo del motor si la conoce (la misma regla que el informe), si no su importe. */
function debeDeLinea(porGc: ReadonlyMap<string, CuotaClasificada>, l: LineaBd): number {
  const c = porGc.get(l.id)
  return c ? debeDe(c) : num(l.cent)
}

const PAGADO_POR: Readonly<Record<string, string>> = { banco: 'banco', otra_via: 'otra vía', gocardless: 'GoCardless', no_se_debe: 'el despacho (no se debe)' }

/**
 * E9d · «Un único dato, estés donde estés» (Julio, 11/12). Los recibos del mes, con lo que se debe al momento (el motor de
 * impagados sobre conta_impagados, lo mismo que el informe «Situación de cobros»), no con lo que había cuando se rehízo
 * el recibo. Medido el 11/12 en QBO: el recibo de diciembre se rehízo a las 03:19 UTC y K14f devolvió a «debe» una cuota
 * de noviembre a las 06:11; la pantalla decía 6.876,90 € y el informe 6.973,70 €. Lo que cambia el pago de una cuota lo
 * escriben la lectura de la noche, K14 cada hora (que no rehace recibos), Bancos, «Cobrado por otra vía» y cualquier
 * corrección: leer en vivo los cubre todos. Puro.
 *   · Una arrastrada que el recibo da por pagada y el motor dice que se debe vuelve a «devuelto»; y al revés, «pagado»
 *     con el día y la vía del motor (así «Recuperado este mes» también es al momento).
 *   · En el mes de hoy, la cuota que se debe y no está en ningún recibo entra en el de su cliente como arrastrada (si es de
 *     un mes anterior) o, si el cliente no tiene recibo este mes, en uno nuevo «Sin número» (el que hará la lectura de la
 *     noche). Las de pagadores sin ficha de meses anteriores (sinFichaAntes), en la fila de su pagador.
 */
export function recibosAlDia(bd: RecibosBd, clasificadas: readonly CuotaClasificada[], hoy: string, sinFichaAntes: readonly SinFichaBd[] = []): RecibosBd {
  const porGc = new Map<string, CuotaClasificada>(clasificadas.map((c) => [c.gcId, c]))
  const recibos: ReciboBd[] = bd.recibos.map((r) => ({
    ...r,
    lineas: (Array.isArray(r.lineas) ? r.lineas : []).map((l) => {
      const c = l.arrastrado && (l.via === 'gocardless' || l.via === 'deuda') ? porGc.get(l.id) : undefined
      if (!c || !cuentaParaTeDeben(c)) return l
      if (debeDe(c) > 0 && l.clase === 'pagado') return { ...l, clase: c.clase ?? 'devuelto', pagado_el: null, pagado_via: null }
      if (c.situacion === 'pagado' && (l.clase === 'devuelto' || l.clase === 'sin_cargo')) {
        return { ...l, clase: 'pagado', pagado_el: c.pagadoEl, pagado_via: c.pagadoPor ? PAGADO_POR[c.pagadoPor] ?? c.pagadoPor : null }
      }
      return l
    }),
  }))
  let sinFicha = bd.sin_ficha ?? []
  if (bd.mes === hoy.slice(0, 7)) {
    const vistas = new Set<string>([...recibos.flatMap((r) => r.lineas.map((l) => l.id)), ...sinFicha.flatMap((p) => (p.cuotas ?? []).map((c) => c.id))])
    for (const c of clasificadas) {
      if (vistas.has(c.gcId) || !cuentaParaTeDeben(c) || debeDe(c) <= 0) continue
      vistas.add(c.gcId)
      const linea: LineaBd = {
        via: esDeudaAnterior(c) ? 'deuda' : 'gocardless', id: c.gcId, clase: c.clase ?? 'devuelto', cent: c.cent, fecha: c.fecha, motivo: c.motivo,
        concepto: c.concepto ?? null, estado_gc: c.estadoGc,
        // DA1 · La deuda anterior siempre va arrastrada, con el mes de su origen.
        causa: null, arrastrado: esDeudaAnterior(c) || c.mes < bd.mes, origen: esDeudaAnterior(c) ? c.fecha.slice(0, 7) : c.mes, recargo: null, pagado_el: null, pagado_via: null,
      }
      const i = recibos.findIndex((r) => r.party_id === c.partyId)
      if (i >= 0) {
        const r = recibos[i]
        recibos[i] = { ...r, estado: r.estado === 'anulado' || r.estado === 'cobrado' || r.estado === 'pagado' ? 'devuelto' : r.estado, lineas: [...r.lineas, linea] }
      } else {
        recibos.push({
          id: c.reciboId ?? `vivo:${c.partyId}`, numero: 0, party_id: c.partyId, nombre: c.cliente, nif: null, codigo: null, correo: c.correo, movil: null, pagador: null,
          estado: 'devuelto', forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0, arrastrado_cent: 0, recargo_cent: 0,
          sin_cargo: false, devuelto_el: c.devueltoEl, cobrado_el: null, motivo: c.motivo, anulado_motivo: null, lineas: [linea], facturas: [], historial: [],
        })
      }
    }
    // Los pagadores sin ficha: lo devuelto de meses anteriores que no está en la lista de este mes.
    for (const p of sinFichaAntes) {
      const nuevas = (p.cuotas ?? []).filter((c) => claseImpagado(c.estado_gc) && !vistas.has(c.id))
      if (!nuevas.length) continue
      nuevas.forEach((c) => vistas.add(c.id))
      const i = sinFicha.findIndex((x) => x.gc_cliente_id === p.gc_cliente_id)
      sinFicha = i >= 0
        ? sinFicha.map((x, j) => (j === i ? { ...x, cuotas: [...(x.cuotas ?? []), ...nuevas] } : x))
        : [...sinFicha, { ...p, numero: 0, cuotas: nuevas }]
    }
  }
  return { ...bd, recibos, sin_ficha: sinFicha }
}

/**
 * Las filas de la lista: los recibos del mes (con lo que debe cruzado con el motor de impagados) y, detrás, las cuotas de
 * los pagadores de GoCardless sin ficha. En el orden de su número.
 */
export function construirFilas(bdGuardado: RecibosBd, imp: ImpagadosBd, despacho: string = DESPACHO_SIN_NOMBRE, sinFichaAntes: readonly SinFichaBd[] = []): FilaRecibo[] {
  const { cuotas, sinCuota } = cuotasDelMotor(imp)
  const recargoEmpresa = recargoDevuelto(imp.ajustes?.recargo_cent).totalCent
  const clasificadas = clasificar(cuotas, sinCuota, imp.hoy, recargoEmpresa)
  const porGc = new Map<string, CuotaClasificada>(clasificadas.map((c) => [c.gcId, c]))
  // E9d · Lo que se debe, en vivo: el recibo guardado da la lista; si una cuota está pagada o se debe lo dice el motor ahora.
  const bd = recibosAlDia(bdGuardado, clasificadas, imp.hoy, sinFichaAntes)
  const r = { ...recobroDe(imp), despacho: nombreDelDespacho(despacho) }
  const mes = bd.mes
  const filas: FilaRecibo[] = []
  const cobrosBanco = new Map((bd.cobros_banco ?? []).map((b) => [`mov:${b.movementId}`, b]))

  for (const x of bd.recibos) {
    const todas = Array.isArray(x.lineas) ? x.lineas : []
    // E9b · paso 3 · Una entrada del banco que paga lo devuelto no es más importe del recibo: es su pago. De su línea solo
    // cuenta como importe lo que K14 dejó como cobro del mes; lo demás (las cuotas y el recargo) es pago.
    const pagos = pagosDelBanco(todas, cobrosBanco)
    const pagoCent = pagos.reduce((t, p) => t + p.pagoCent, 0)
    const recargoPagado = pagos.reduce((t, p) => t + p.recargoCent, 0)
    const lineas = todas
    const anulado = x.estado === 'anulado'
    const delMes = lineas.filter((l) => !l.arrastrado && l.clase !== 'anulada')
    const devueltas = lineas.filter((l) => l.clase === 'devuelto' || l.clase === 'sin_cargo')
    let debe = 0
    let recargo = 0
    const queDebe: CuotaClasificada[] = []
    for (const l of devueltas) {
      const c = porGc.get(l.id)
      const d = c ? debeDe(c) : num(l.cent)
      if (d > 0) {
        debe += d
        recargo += c ? c.recargoCent : (l.clase === 'devuelto' ? recargoEmpresa : 0)
        if (c) queDebe.push(c)
      }
    }
    if (anulado) { debe = 0; recargo = 0 }
    const arrastradas = lineas.filter((l) => l.arrastrado)
    const arrastradoDebe = arrastradas.filter((l) => l.clase === 'devuelto').reduce((s, l) => s + debeDeLinea(porGc, l), 0)
    const recuperado = arrastradas.filter((l) => l.clase === 'pagado' && l.pagado_el && l.pagado_el.slice(0, 7) === mes).reduce((s, l) => s + num(l.cent), 0)
    const mesesAnteriores = [...new Set(arrastradas.filter((l) => l.clase === 'devuelto' && debeDeLinea(porGc, l) > 0).map((l) => l.origen ?? (l.fecha ?? '').slice(0, 7)))].sort()
    const importeCent = x.previsto_cent + x.mandado_cent + x.cobrado_cent + x.devuelto_cent - pagoCent
    const cargos = delMes.map((l) => l.fecha).filter((f): f is string => !!f).sort()
    const pagadoEl = queDebe.length === 0 ? devueltas.map((l) => porGc.get(l.id)?.pagadoEl).filter((f): f is string => !!f).sort().pop() ?? null : null
    const cubierta = devueltas.some((l) => porGc.get(l.id)?.situacion === 'cubierto')

    let estadoTexto: string
    let tono: Tono
    if (anulado) { estadoTexto = 'Anulado'; tono = 'gris' }
    else if (x.estado === 'incobrable') { estadoTexto = 'Incobrable'; tono = 'gris' }
    else if (debe > 0 && debe <= arrastradoDebe) { estadoTexto = `Debe ${mesesAnteriores.map(nombreDelMes).join(' y ')}`; tono = 'dev' }
    else if (debe > 0 && x.cobrado_cent > 0) { estadoTexto = 'Devuelto en parte'; tono = 'dev' }
    else if (debe > 0) { estadoTexto = x.devuelto_el ? `Devuelto ${ddmm(x.devuelto_el)}` : 'Devuelto'; tono = 'dev' }
    else if (devueltas.length && cubierta) { estadoTexto = 'Cubierto, por revisar'; tono = 'cur' }
    else if (devueltas.length) { estadoTexto = pagadoEl ? `Pagado ${ddmm(pagadoEl)}` : 'Pagado'; tono = 'ok' }
    else if (x.estado === 'mandado' || x.mandado_cent > 0) { estadoTexto = 'En curso'; tono = 'cur' }
    else if (x.estado === 'previsto' || (x.previsto_cent > 0 && x.cobrado_cent === 0)) { estadoTexto = 'Previsto'; tono = 'gris' }
    else { estadoTexto = x.cobrado_el ? `Cobrado ${ddmm(x.cobrado_el)}` : 'Cobrado'; tono = 'ok' }

    const facturas = (x.facturas ?? []).map((f) => ({ numero: f.numero, fecha: f.fecha })).sort((a, b) => a.numero.localeCompare(b.numero))
    const pagadoAlgo = x.cobrado_cent > 0 || (devueltas.length > 0 && debe === 0 && !cubierta)
    const facturaTexto = facturas.length ? facturas[0].numero : anulado ? '—' : pagadoAlgo ? 'Por facturar' : 'Al cobrarse'
    const facturaDetalle = facturas.length > 1 ? `y ${facturas.length - 1} más` : facturas.length && debe > 0 ? 'por lo cobrado' : null

    const principal = queDebe.length ? [...queDebe].sort((a, b) => a.desde.localeCompare(b.desde))[0] : null
    const causas = devueltas.filter((l) => debeDeLinea(porGc, l) > 0).map((l) => l.causa ?? '').filter(Boolean)
    const recibosQueDebe = debe > 0 ? [...new Set(queDebe.map((c) => c.reciboId ?? x.id))] : []
    if (debe > 0 && !recibosQueDebe.length) recibosQueDebe.push(x.id)
    // Incobrable: el recibo, o todos los recibos de lo que debe, dados por incobrables (conta_recobro_incobrable).
    const incobrable = x.estado === 'incobrable' || (recibosQueDebe.length > 0 && recibosQueDebe.every((id) => (id === x.id ? x.estado : r.cerrados.get(id)) === 'incobrable'))
    const reciboRecobro = debe > 0 ? principal?.reciboId ?? x.id : null
    const pr = principal ? { reciboId: principal.reciboId ?? null, desde: principal.desde } : (debe > 0 && x.devuelto_el ? { reciboId: x.id, desde: x.devuelto_el } : null)
    const dv0 = dondeVaDe({ estado: incobrable ? 'incobrable' : x.estado, anulado, sinFicha: false, debeCent: debe, causas, historial: x.historial ?? [] }, pr, r)
    const parada = (reciboRecobro && !incobrable ? r.paradas.get(reciboRecobro) ?? null : null) as FilaRecibo['parada']
    // PROM1 · Una promesa de pago del CRM, vigente, pausa los avisos hasta su fecha (como «Dice que ha pagado»); vencida, se reanudan solos.
    const crm = x.party_id ? r.crm.get(x.party_id) : undefined
    const promesaCrm = crm?.promesa && crm.promesa >= r.hoy && debe > 0 && !incobrable && !anulado && !parada ? crm.promesa : null
    const dv = promesaCrm ? promesaPausa(dv0, promesaCrm) : dv0
    const diceDesde = parada === 'dice_que_ha_pagado' ? diceDesdeDe(x.historial ?? [], r.detalle.get(reciboRecobro!) ?? null) : null
    if (incobrable && !anulado) { estadoTexto = 'Incobrable'; tono = 'gris' }
    const primeraDevuelta = devueltas.find((l) => debeDeLinea(porGc, l) > 0) ?? devueltas[0]

    filas.push({
      clave: x.id, reciboId: x.id, numero: numero(mes, x.numero), partyId: x.party_id, nombre: x.nombre, nif: x.nif, codigo: x.codigo ?? null,
      correo: x.correo, movil: x.movil, pagador: x.pagador, sinFicha: false, mes, formaPago: x.forma_pago,
      comoPaga: x.forma_pago ? COMO_PAGA[x.forma_pago] ?? x.forma_pago : '—', cargo: cargos[0] ?? null,
      importeCent, delMes: delMes.length > 0, totalCent: lineas.filter((l) => l.clase !== 'anulada').reduce((t, l) => t + num(l.cent), 0) - pagoCent, cobradoCent: x.cobrado_cent, enCursoCent: x.mandado_cent, debeCent: debe, recargoCent: recargo,
      recargoPagadoCent: anulado ? 0 : recargoPagado, arrastradoCent: arrastradoDebe, mesesAnteriores, recuperadoCent: recuperado,
      estado: x.estado, estadoTexto, tono,
      previsto: !anulado && x.previsto_cent > 0, enCurso: !anulado && x.mandado_cent > 0, cobrado: !anulado && x.cobrado_cent > 0, anulado,
      facturas, facturaTexto, facturaDetalle,
      motivo: debe > 0 && primeraDevuelta ? motivoCorto(primeraDevuelta.causa, primeraDevuelta.motivo ?? x.motivo, primeraDevuelta.clase) : null,
      camino: debe > 0 ? caminoDeCausas(devueltas.filter((l) => debeDeLinea(porGc, l) > 0).map((l) => l.causa)) : null,
      devueltoEl: x.devuelto_el,
      antiguedad: antiguedadDe(mes, mesesAnteriores, arrastradas.filter((l) => l.clase === 'devuelto' && debeDeLinea(porGc, l) > 0).map((l) => l.origen ?? '')),
      fase: dv.fase, dondeVa: dv.dondeVa, quePasa: dv.quePasa, tocaHoy: dv.tocaHoy ?? null,
      lineas: lineas.flatMap((l) => {
        // La línea del banco que solo paga (las cuotas y su recargo) no es algo que se cobre: sale en el seguimiento.
        const pago = pagos.find((p) => p.id === l.id)
        if (pago && pago.pagoCent >= num(l.cent)) return []
        if (pago) return [{ id: l.id, concepto: `Cobro por ${COMO_PAGA[l.via]?.toLowerCase() ?? l.via} (lo que no paga lo devuelto)`, cent: num(l.cent) - pago.pagoCent, estado: 'Cobrado', tono: 'ok' as Tono, deMes: null }]
        const c = porGc.get(l.id)
        const [e, t] = (l.clase === 'devuelto' || l.clase === 'sin_cargo') && c && debeDe(c) === 0 ? ['Pagado', 'ok'] as [string, Tono] : ESTADO_LINEA[l.clase] ?? [l.clase, 'gris']
        // DA1 · La deuda anterior dice que lo es, con su concepto.
        const concepto = l.via === 'deuda' ? `Deuda anterior · ${l.concepto ?? 'sin concepto'}`
          : l.concepto ?? (l.via === 'gocardless' ? 'Cuota de GoCardless' : `Cobro por ${COMO_PAGA[l.via]?.toLowerCase() ?? l.via}`)
        return [{ id: l.id, concepto, cent: num(l.cent), estado: e, tono: t, deMes: l.arrastrado ? nombreDelMes(l.origen ?? '') : null }]
      }),
      seguimiento: masRecienteArriba([...seguimientoDe(x, lineas, porGc, r, reciboRecobro, pagos), ...dv.futuros]),
      anuladoMotivo: anulado ? x.anulado_motivo : null, cuotasQueDebe: queDebe.map((c) => c.gcId),
      cuotasDebe: queDebe.map((c) => ({ gcId: c.gcId, fecha: c.fecha, cent: debeDe(c), devuelta: c.clase === 'devuelto' && !esDeudaAnterior(c), sinRecargo: c.recargoPerdonado === true })),
      recargoPerdonado: queDebe.filter((c) => c.recargoPerdonado).map((c) => ({ gcId: c.gcId, fecha: c.fecha, alcance: c.perdonado?.alcance ?? 'cuota', por: c.perdonado?.por ?? null, motivo: c.perdonado?.motivo ?? null, el: c.perdonado?.el ?? null, devuelta: c.clase === 'devuelto' && !esDeudaAnterior(c) })),
      propuestas: debe > 0 ? propuestasDe(x) : [],
      reciboRecobro, recibosQueDebe, parada, diceDesde, promesaCrm,
      responsableCrm: crm ? { id: crm.responsable_id, nombre: crm.responsable } : null, gestionCrm: gestionCrmDe(crm),
      sinDineroA5Dias: !!diceDesde && debe > 0 && r.hoy >= sumarDias(diceDesde, DIAS_DICE_QUE_HA_PAGADO),
    })
  }

  for (const s of bd.sin_ficha ?? []) {
    const cuotasSf = s.cuotas ?? []
    const anuladas = cuotasSf.filter((c) => esAnulada(c.estado_gc, mes))
    const vivas = cuotasSf.filter((c) => !anuladas.includes(c))
    const anulado = cuotasSf.length > 0 && vivas.length === 0
    const devueltas = vivas.filter((c) => ['failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'cancelled', 'customer_approval_denied'].includes(c.estado_gc))
    const cobradas = cuotasSf.filter((c) => c.estado_gc === 'confirmed' || c.estado_gc === 'paid_out')
    const enCurso = cuotasSf.filter((c) => c.estado_gc === 'submitted')
    const previstas = cuotasSf.filter((c) => c.estado_gc === 'pending_submission' || c.estado_gc === 'pending_customer_approval')
    const debe = devueltas.reduce((t, c) => t + c.cent, 0)
    const cobrado = cobradas.reduce((t, c) => t + c.cent, 0)
    const sinCargo = (c: CuotaSinFichaBd) => c.estado_gc === 'cancelled' || c.estado_gc === 'customer_approval_denied'
    const recargo = devueltas.filter((c) => !sinCargo(c)).length * recargoEmpresa
    const devueltoEl = devueltas.map((c) => c.devuelto_el ?? c.fecha).sort()[0] ?? null
    // E9f · Lo del mes: sus cuotas de este mes. Lo devuelto de meses anteriores (sinFichaAntes) se debe, pero no es del mes.
    const vivasDelMes = vivas.filter((c) => (c.fecha ?? '').slice(0, 7) === mes)
    const tono: Tono = anulado ? 'gris' : debe > 0 ? 'dev' : enCurso.length ? 'cur' : previstas.length ? 'gris' : 'ok'
    const estadoTexto = anulado ? 'Anulado' : debe > 0 ? (cobrado > 0 ? 'Devuelto en parte' : devueltoEl ? `Devuelto ${ddmm(devueltoEl)}` : 'Devuelto')
      : enCurso.length ? 'En curso' : previstas.length ? 'Previsto' : `Cobrado ${ddmm(cobradas.map((c) => c.fecha).sort().pop() ?? '')}`
    const dv = dondeVaDe({ estado: 'devuelto', anulado, sinFicha: true, debeCent: debe, causas: devueltas.map((c) => c.causa ?? '').filter(Boolean), historial: [] }, null, r)
    filas.push({
      clave: `gc:${s.gc_cliente_id}`, reciboId: null, numero: numero(mes, s.numero), partyId: null, nombre: s.nombre, nif: s.nif, codigo: null, correo: null, movil: null,
      pagador: s.nombre, sinFicha: true, mes, formaPago: 'gocardless', comoPaga: 'GoCardless', cargo: vivas.map((c) => c.fecha).sort()[0] ?? null,
      importeCent: vivasDelMes.reduce((t, c) => t + c.cent, 0), delMes: vivasDelMes.length > 0,
      totalCent: vivas.reduce((t, c) => t + c.cent, 0), cobradoCent: cobrado, enCursoCent: enCurso.reduce((t, c) => t + c.cent, 0), debeCent: debe, recargoCent: recargo, recargoPagadoCent: 0, recargoPerdonado: [], arrastradoCent: 0, mesesAnteriores: [], recuperadoCent: 0,
      cuotasDeAntesCent: devueltas.filter((c) => (c.fecha ?? '').slice(0, 7) !== mes).reduce((t, c) => t + c.cent, 0),
      estado: anulado ? 'anulado' : debe > 0 ? 'devuelto' : 'cobrado', estadoTexto, tono,
      previsto: previstas.length > 0, enCurso: enCurso.length > 0, cobrado: cobrado > 0, anulado,
      facturas: [], facturaTexto: anulado ? '—' : cobrado > 0 && debe === 0 ? 'Por facturar' : 'Al cobrarse', facturaDetalle: null,
      motivo: devueltas[0] ? motivoCorto(devueltas[0].causa, devueltas[0].motivo, sinCargo(devueltas[0]) ? 'sin_cargo' : 'devuelto') : null,
      devueltoEl, antiguedad: antiguedadDe(mes, [], []), fase: dv.fase, dondeVa: dv.dondeVa, quePasa: dv.quePasa,
      lineas: cuotasSf.map((c) => {
        const clase = anuladas.includes(c) ? 'anulada' : c.estado_gc === 'confirmed' || c.estado_gc === 'paid_out' ? 'cobrado' : c.estado_gc === 'submitted' ? 'mandado' : sinCargo(c) ? 'sin_cargo' : devueltas.includes(c) ? 'devuelto' : 'previsto'
        const [e, t] = ESTADO_LINEA[clase]
        return { id: c.id, concepto: c.concepto ?? 'Cuota de GoCardless', cent: c.cent, estado: e, tono: t, deMes: null, deAntes: (c.fecha ?? '').slice(0, 7) !== mes }
      }),
      seguimiento: masRecienteArriba([
        ...(vivas.length ? [{ el: vivas.map((c) => c.fecha).sort()[0], tipo: 'ok' as const, que: 'GoCardless lo intenta cobrar', detalle: `${importe(vivas.reduce((t, c) => t + c.cent, 0))} € en ${vivas.length} ${vivas.length === 1 ? 'cargo' : 'cargos'}` }] : []),
        ...anuladas.map((c) => ({ el: c.fecha, tipo: 'nada' as const, que: 'Anulada en GoCardless', detalle: `${importe(c.cent)} € · cancelada antes de cobrarse: no es deuda` })),
        ...(devueltoEl ? [{ el: devueltoEl, tipo: 'dev' as const, que: `Devuelto · ${(dv.quePasa ?? '').toLowerCase()}`, detalle: 'El pagador de GoCardless aún no está atado a una ficha de cliente' }] : []),
      ]),
      anuladoMotivo: anulado ? MOTIVO_ANULADAS : null, cuotasQueDebe: devueltas.map((c) => c.id), cuotasDebe: [], propuestas: [],
      reciboRecobro: null, recibosQueDebe: [], parada: null, diceDesde: null, sinDineroA5Dias: false,
    })
  }
  return filas
}

function antiguedadDe(mes: string, meses: readonly string[], origenes: readonly string[]): { texto: string; extra: string | null } {
  const texto = mayus(nombreDelMes(mes))
  if (!meses.length) return { texto, extra: null }
  const partes = meses.map((m) => {
    const n = origenes.filter((o) => o === m).length || 1
    return `${n} de ${nombreDelMes(m)}`
  })
  return { texto, extra: `+ ${partes.join(', ')}` }
}

/**
 * E9b · paso 5 · El seguimiento, de lo más nuevo a lo más viejo (Julio, 10/12: a 1366 el último hecho quedaba abajo y
 * había que desplazarse). Lo que aún no ha pasado (los avisos que tocan y «Lo decide …», con su día) va arriba del todo,
 * con su punto discontinuo; debajo, lo último que ha pasado; y al fondo, el primer cargo. Llega en orden de fecha, de lo
 * viejo a lo nuevo (los futuros, después): se le da la vuelta. Lo que no tiene día (no se sabe cuándo pasó) va al
 * fondo, nunca encima de lo que viene.
 */
export function masRecienteArriba(pasos: readonly PasoSeguimiento[]): PasoSeguimiento[] {
  const alReves = [...pasos].reverse()
  return [...alReves.filter((p) => p.tipo === 'fut' || p.el), ...alReves.filter((p) => p.tipo !== 'fut' && !p.el)]
}

/** Lo que le ha pasado al recibo, en orden: el cargo, la devolución, los avisos, las paradas y los pagos. */
function seguimientoDe(x: ReciboBd, lineas: readonly LineaBd[], porGc: Map<string, CuotaClasificada>, r: Recobro, reciboRecobro: string | null, pagos: readonly PagoBanco[] = []): PasoSeguimiento[] {
  const pasos: PasoSeguimiento[] = []
  const gc = lineas.filter((l) => l.via === 'gocardless' && !l.arrastrado && l.clase !== 'anulada')
  if (gc.length) {
    const el = gc.map((l) => l.fecha).filter((f): f is string => !!f).sort()[0] ?? null
    pasos.push({ el, tipo: 'ok', que: 'GoCardless lo intenta cobrar', detalle: `${importe(gc.reduce((t, l) => t + num(l.cent), 0))} € en ${gc.length} ${gc.length === 1 ? 'cargo' : 'cargos'}` })
  }
  const banco = lineas.filter((l) => l.via !== 'gocardless' && l.clase === 'cobrado')
  for (const l of banco) {
    const p = pagos.find((y) => y.id === l.id)
    // K14f · Un cobro que paga una factura ya hecha lo dice así, con su número: no se reparte en cuotas.
    const paga = p?.facturas?.length ? ` · ${fraseFacturas(p.facturas).replace(/^Paga/, 'paga')}`
      : p && p.pagoCent > 0
      ? ` · paga lo devuelto${p.recargoCent > 0 ? ` y ${importe(p.recargoCent)} € de gastos de devolución` : ''}${p.pagoCent < num(l.cent) ? `; ${importe(num(l.cent) - p.pagoCent)} € de cobro del mes` : ''}`
      : ''
    pasos.push({ el: l.fecha, tipo: 'ok', que: `Cobrado por ${COMO_PAGA[l.via]?.toLowerCase() ?? l.via}`, detalle: `${importe(num(l.cent))} €${paga}` })
  }
  // Lo que ya dice la línea del banco que lo paga no se repite como «Pagado».
  const pagaElBanco = new Set(banco.filter((l) => pagos.some((p) => p.id === l.id && p.pagoCent > 0)).map((l) => l.fecha))
  const devueltas = lineas.filter((l) => (l.clase === 'devuelto' || l.clase === 'sin_cargo') && !l.arrastrado)
  if (devueltas.length) {
    const d = devueltas[0]
    pasos.push({ el: x.devuelto_el, tipo: 'dev', que: `${d.clase === 'sin_cargo' ? 'Sin cargo' : 'Devuelto'} · ${motivoCorto(d.causa, d.motivo, d.clase).toLowerCase()}`, detalle: 'Entra solo en «Solo devueltos»' })
  }
  for (const l of lineas.filter((y) => y.clase === 'anulada')) {
    pasos.push({ el: l.fecha, tipo: 'nada', que: 'Anulada en GoCardless', detalle: `${importe(num(l.cent))} € · cancelada antes de cobrarse: no es deuda` })
  }
  if (x.cobrado_el && x.cobrado_cent > 0 && !banco.length) pasos.push({ el: x.cobrado_el, tipo: 'ok', que: 'Cobrado', detalle: `${importe(x.cobrado_cent)} €` })
  for (const l of lineas.filter((y) => y.arrastrado)) {
    if (l.clase === 'pagado') pasos.push({ el: l.pagado_el ?? null, tipo: 'ok', que: l.via === 'deuda' ? `Pagada la deuda anterior · ${l.concepto ?? ''}` : `Pagado lo devuelto de ${nombreDelMes(l.origen ?? '')}`, detalle: `${importe(num(l.cent))} €${l.pagado_via ? ` por ${l.pagado_via}` : ''}` })
  }
  for (const l of lineas.filter((y) => y.clase === 'devuelto' || y.clase === 'sin_cargo')) {
    const c = porGc.get(l.id)
    if (c && c.situacion === 'pagado' && c.pagadoEl && !(c.pagadoPor === 'banco' && pagaElBanco.has(c.pagadoEl))) pasos.push({ el: c.pagadoEl, tipo: 'ok', que: c.pagadoPor === 'no_se_debe' ? 'No se debe' : 'Pagado', detalle: c.porque })
  }
  for (const a of r.avisos.get(x.id) ?? []) pasos.push({ el: a.el, tipo: 'av', que: `Aviso ${a.n} enviado`, detalle: a.n === 1 ? 'Al correo de su ficha' : 'Al mismo correo' })
  for (const e of x.historial ?? []) {
    if (e.quien === 'GoCardless') continue
    pasos.push({ el: diaMadrid(e.cuando), tipo: e.a === 'incobrable' ? 'dev' : 'av', que: e.texto, detalle: e.quien })
  }
  // Una parada apuntada en el recibo de un mes anterior (donde vive el recobro): su historial no llega con este recibo.
  const otra = reciboRecobro && reciboRecobro !== x.id ? r.paradas.get(reciboRecobro) : null
  const otraDet = reciboRecobro ? r.detalle.get(reciboRecobro) : null
  if (otra && otraDet) {
    pasos.push({ el: diaMadrid(otraDet.at), tipo: 'av', que: otra === 'dice_que_ha_pagado' ? 'Dice que ha pagado' : 'Avisos en pausa', detalle: [otraDet.por, 'los avisos se paran'].filter(Boolean).join(' · ') })
  }
  for (const f of x.facturas ?? []) pasos.push({ el: f.fecha, tipo: 'ok', que: `Factura ${f.numero}`, detalle: 'Emitida por lo cobrado' })
  return pasos.sort((a, b) => (a.el ?? '9').localeCompare(b.el ?? '9'))
}

// ── Las operaciones sin envío (E9b · paso 2) ───────────────────────────────────────────────────────────────────────────

export type Operacion = 'dice' | 'pausar' | 'seguir' | 'incobrable'
export interface Disponible { puede: boolean; porque: string | null }
export interface Operaciones { dice: Disponible; pausar: Disponible & { op: 'pausar' | 'seguir' }; incobrable: Disponible }

/**
 * Qué operaciones sin envío se pueden hacer con un recibo, y por qué no cuando no. Solo con lo que debe por ninguna vía y
 * con ficha: un anulado (A19c), un incobrable o un pagador sin ficha no se paran ni se dan por incobrables.
 * «Pausar los avisos» con el recobro ya parado (pausado o «dice que ha pagado») es «Seguir con los avisos».
 */
export function operacionesDe(f: FilaRecibo | null): Operaciones {
  const no = (porque: string): Disponible => ({ puede: false, porque })
  const base = !f ? 'Elige un recibo de la lista'
    : f.anulado ? 'Está anulado: no es deuda'
    : f.sinFicha ? 'Antes hay que atar el pagador a su cliente'
    : f.fase === 'incobrable' ? 'Ya está dado por incobrable: no salen más avisos'
    : f.debeCent <= 0 || !f.reciboRecobro ? 'No debe nada: no hay avisos que parar'
    : null
  if (!f || base) return { dice: no(base!), pausar: { ...no(base!), op: 'pausar' }, incobrable: no(base!) }
  return {
    dice: f.parada === 'dice_que_ha_pagado' ? no(`Ya dice que ha pagado${f.diceDesde ? ` desde el ${ddmm(f.diceDesde)}` : ''}`) : { puede: true, porque: null },
    pausar: { puede: true, porque: null, op: f.parada ? 'seguir' : 'pausar' },
    incobrable: { puede: true, porque: null },
  }
}

/** Lo que va a pasar al guardar, en la lista «Al guardar, Sumied» del diálogo (maqueta E9, estado 4). */
export function loQueHara(op: Operacion, f: FilaRecibo, hoy: string): string[] {
  const n = f.numero
  if (op === 'dice') {
    return [
      `Para los avisos del recibo ${n}: no sale ninguno mientras se espera el dinero.`,
      'Busca el pago en el banco: cuando aparezca, lo que debe se da por pagado y los avisos se acaban.',
      `Si el ${ddmm(sumarDias(hoy, DIAS_DICE_QUE_HA_PAGADO))} el dinero no ha aparecido, te avisa aquí, arriba de «Recibos y cobros».`,
    ]
  }
  if (op === 'pausar') return [`Para los avisos del recibo ${n}: no sale ninguno hasta que pulses «Seguir con los avisos».`, 'Lo que debe sigue en «Devuelto: te deben»: no se ha pagado.']
  if (op === 'seguir') return [`Quita la parada del recibo ${n}: vuelven a tocar sus avisos, con el calendario de siempre.`, 'Si «Reclamar solo» está apagado, sigue sin salir nada.']
  const varios = f.recibosQueDebe.length > 1
  return [
    `Da ${varios ? `los ${f.recibosQueDebe.length} recibos de lo que debe` : `el recibo ${n}`} por incobrable: no salen más avisos.`,
    `Lo que debe (${euros(f.debeCent)}) sigue en «Devuelto: te deben»: no se ha pagado.`,
    'No emite ninguna factura ni toca GoCardless.',
  ]
}

// ── Las cinco cifras ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface Cifras {
  seTenia: { cent: number; recibos: number; clientes: number }
  cobrado: { cent: number; recibos: number; conFactura: number }
  enCurso: { cent: number; recibos: number }
  devuelto: { cent: number; recibos: number }
  recuperado: { cent: number; recibos: number }
}

/**
 * Las cinco cifras de arriba, de todas las filas del mes (no de las filtradas). E9f · «Se tenía que cobrar» cuenta solo los
 * recibos DEL MES (delMes): el de quien solo debe de meses anteriores —el «Sin número» de un cliente sin recibo este mes, o
 * el que la lectura hace con solo lo arrastrado— no es un recibo que se tuviera que cobrar este mes (sumaba 1 recibo con
 * 0 €). Lo que debe sí cuenta en «Devuelto: te deben».
 */
export function cifras(fs: readonly FilaRecibo[]): Cifras {
  const vivos = fs.filter((f) => !f.anulado)
  const delMes = vivos.filter((f) => f.delMes)
  const cob = vivos.filter((f) => f.cobradoCent > 0)
  const cur = vivos.filter((f) => f.enCurso)
  const dev = vivos.filter((f) => f.debeCent > 0)
  const rec = vivos.filter((f) => f.recuperadoCent > 0)
  return {
    seTenia: { cent: delMes.reduce((s, f) => s + f.importeCent, 0), recibos: delMes.length, clientes: new Set(delMes.map((f) => f.partyId ?? f.clave)).size },
    cobrado: { cent: cob.reduce((s, f) => s + f.cobradoCent, 0), recibos: cob.length, conFactura: cob.filter((f) => f.facturas.length > 0).length },
    enCurso: { cent: cur.reduce((s, f) => s + f.enCursoCent, 0), recibos: cur.length },
    devuelto: { cent: dev.reduce((s, f) => s + f.debeCent, 0), recibos: dev.length },
    recuperado: { cent: rec.reduce((s, f) => s + f.recuperadoCent, 0), recibos: rec.length },
  }
}

/**
 * Regla 9 · Las cinco tarjetas no son un reparto (una cuenta lo que ha entrado, con atrasos y recargos; otra lo que se debe,
 * también de antes). Esto sí lo es: «Se tenía que cobrar» línea a línea (lo del mes de cada recibo) y «Te deben» entre este
 * mes y los anteriores. Lo que no encaje en ningún estado sale en «otros», para que la suma sea siempre exacta.
 */
export interface Reparto {
  total: number; cobrado: number; pagado: number; enCurso: number; sinPagar: number; previsto: number; otros: number
  debeTotal: number; debeDelMes: number; debeDeAntes: number
}
export function reparto(fs: readonly FilaRecibo[]): Reparto {
  const vivos = fs.filter((f) => !f.anulado)
  const r = { total: 0, cobrado: 0, pagado: 0, enCurso: 0, sinPagar: 0, previsto: 0, otros: 0, debeTotal: 0, debeDelMes: 0, debeDeAntes: 0 }
  for (const f of vivos) {
    r.debeTotal += f.debeCent
    // Lo de antes: lo arrastrado devuelto o sin cargo (sus líneas llevan el mes). Del pagador sin ficha, sus líneas de
    // meses anteriores no lo llevan: se reconoce por la fecha de la cuota que debe.
    if (f.sinFicha) r.debeDeAntes += f.cuotasDeAntesCent ?? 0
    else for (const l of f.lineas) if (l.deMes && (l.estado === 'Devuelto' || l.estado === 'Sin cargo')) r.debeDeAntes += l.cent
    if (!f.delMes) continue
    r.total += f.importeCent
    for (const l of f.lineas) {
      if (l.deMes || (f.sinFicha && l.deAntes)) continue
      if (l.estado === 'Cobrado') r.cobrado += l.cent
      else if (l.estado === 'Pagado') r.pagado += l.cent
      else if (l.estado === 'En curso') r.enCurso += l.cent
      else if (l.estado === 'Devuelto' || l.estado === 'Sin cargo') r.sinPagar += l.cent
      else if (l.estado === 'Previsto') r.previsto += l.cent
    }
  }
  r.otros = r.total - r.cobrado - r.pagado - r.enCurso - r.sinPagar - r.previsto
  r.debeDelMes = r.debeTotal - r.debeDeAntes
  return r
}

/** La frase del reparto, sin las partes a cero. */
export function frasesReparto(r: Reparto, mes: string): { delMes: string; teDeben: string | null } {
  const partes = ([['cobrado', r.cobrado], ['devuelto y ya pagado', r.pagado], ['en curso', r.enCurso], ['devuelto sin pagar', r.sinPagar], ['previsto', r.previsto], ['otros', r.otros]] as const)
    .filter(([, c]) => c !== 0).map(([t, c]) => `${t} ${euros(c)}`)
  return {
    delMes: `Se tenía que cobrar ${euros(r.total)} = ${partes.join(' + ') || euros(0)}.`,
    teDeben: r.debeDeAntes ? `Te deben ${euros(r.debeTotal)} = ${euros(r.debeDelMes)} de ${nombreDelMes(mes)} + ${euros(r.debeDeAntes)} de antes.` : null,
  }
}

/**
 * Una cuota que sale en dos recibos del mismo mes (un cliente con dos fichas) se cuenta dos veces arriba. No se esconde
 * ninguna fila (regla 7): se dice cuántas y cuánto sobra.
 */
export function cuotasDobles(fs: readonly FilaRecibo[]): { cuotas: number; sobraCent: number; nombres: string[] } {
  const vistas = new Map<string, string>()
  const nombres = new Set<string>()
  let cuotas = 0
  let sobraCent = 0
  for (const f of fs) {
    if (f.anulado) continue
    for (const l of f.lineas) {
      if (l.deMes || l.estado === 'Anulada') continue
      const otro = vistas.get(l.id)
      if (otro === undefined) { vistas.set(l.id, f.nombre); continue }
      cuotas += 1
      sobraCent += l.cent
      nombres.add(`${otro} / ${f.nombre}`)
    }
  }
  return { cuotas, sobraCent, nombres: [...nombres] }
}

/**
 * E9d · «Te deben» de la base al momento: las cuotas de conta_impagados por el motor (teDebenHoy, lo mismo que el informe)
 * más lo de los pagadores sin ficha (el resumen de conta_impagados, que cuadra con su detalle o no hay informe).
 */
export function teDebenDeLaBase(imp: ImpagadosBd): number {
  const { cuotas, sinCuota } = cuotasDelMotor(imp)
  return teDebenHoy(clasificar(cuotas, sinCuota, imp.hoy, recargoDevuelto(imp.ajustes?.recargo_cent).totalCent)).cent + Number(imp.sin_ficha?.cent ?? 0)
}

/**
 * E9d · En el mes de hoy, «Devuelto: te deben» de la pantalla es «Te deben hoy» del informe, al céntimo. Si no, la frase
 * que lo dice (regla 8: no se calla); null si cuadra o si no es el mes de hoy (otro mes dice lo de sus recibos).
 */
export function teDebenNoCuadra(c: Cifras, imp: ImpagadosBd, mes: string): string | null {
  if (mes !== imp.hoy.slice(0, 7) || !imp.sin_ficha) return null
  const base = teDebenDeLaBase(imp)
  return base === c.devuelto.cent ? null
    : `«Devuelto: te deben» (${euros(c.devuelto.cent)}) no es lo que dice la base hoy (${euros(base)}). Pulsa «Actualizar»; si sigue, avisa: una cifra no se dice de dos maneras.`
}

// ── Los filtros ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Filtros {
  cuenta: string
  nombre: string
  desde: string
  hasta: string
  comoPaga: string
  previstos: boolean
  cobrados: boolean
  soloDevueltos: boolean
  deMesesAnteriores: boolean
}
export const FILTROS_DE_SERIE: Readonly<Filtros> = { cuenta: '', nombre: '', desde: '', hasta: '', comoPaga: '', previstos: true, cobrados: true, soloDevueltos: false, deMesesAnteriores: false }
/** «Devuelto: te deben»: solo lo devuelto, también lo de meses anteriores (maqueta E9, estado 2). */
export const FILTROS_DEVUELTOS: Readonly<Filtros> = { ...FILTROS_DE_SERIE, previstos: false, cobrados: false, soloDevueltos: true, deMesesAnteriores: true }

export type Cifra = 'seTenia' | 'cobrado' | 'enCurso' | 'devuelto'
/** Pulsar una cifra filtra la lista. */
export function filtrosDeCifra(c: Cifra, f: Filtros): Filtros {
  const base = { ...f, previstos: false, cobrados: false, soloDevueltos: false, deMesesAnteriores: false }
  if (c === 'seTenia') return { ...f, previstos: true, cobrados: true, soloDevueltos: false, deMesesAnteriores: false }
  if (c === 'cobrado') return { ...base, cobrados: true }
  if (c === 'enCurso') return { ...base, previstos: true }
  return { ...f, previstos: false, cobrados: false, soloDevueltos: true, deMesesAnteriores: true }
}
/** Qué cifra está marcada con estos filtros (ninguna si no encaja con ninguna). */
export function cifraMarcada(f: Filtros): Cifra | null {
  if (f.soloDevueltos) return 'devuelto'
  if (f.previstos && f.cobrados) return 'seTenia'
  if (f.cobrados && !f.previstos) return 'cobrado'
  if (f.previstos && !f.cobrados) return 'enCurso'
  return null
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s.-]+/g, '')

/** La lista con los filtros puestos. Con «Solo devueltos», lo que se debe (con «De meses anteriores», también lo arrastrado). */
export function filtrar(fs: readonly FilaRecibo[], f: Filtros): FilaRecibo[] {
  const nombre = norm(f.nombre)
  const cuenta = f.cuenta.trim()
  return fs.filter((x) => {
    if (cuenta && !String(x.codigo ?? '').startsWith(cuenta)) return false
    if (nombre && !norm(`${x.nombre} ${x.nif ?? ''} ${x.pagador ?? ''}`).includes(nombre)) return false
    if (f.desde && (!x.cargo || x.cargo < f.desde)) return false
    if (f.hasta && (!x.cargo || x.cargo > f.hasta)) return false
    if (f.comoPaga && x.formaPago !== f.comoPaga) return false
    if (f.soloDevueltos) {
      if (x.debeCent <= 0) return false
      if (!f.deMesesAnteriores && x.debeCent - x.arrastradoCent <= 0) return false
      return true
    }
    if (x.debeCent > 0) return f.deMesesAnteriores || x.debeCent - x.arrastradoCent > 0 || f.previstos || f.cobrados
    if (x.anulado) return true
    if (x.previsto || x.enCurso) return f.previstos || (f.cobrados && x.cobrado)
    return f.cobrados
  })
}
