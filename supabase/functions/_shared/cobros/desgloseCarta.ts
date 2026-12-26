// supabase/functions/_shared/cobros/desgloseCarta.ts
//
// CS1 (Julio, 16/12 12:24, en tarjeta: «Sumied manda la carta con desglose») · LA SITUACIÓN DE LA CUENTA DE UN CLIENTE,
// LÍNEA A LÍNEA, DENTRO DEL CORREO DE RECOBRO. Puro: lo usan el envío de verdad (conta-recobro-enviar) y la vista previa de
// «Reclamar ahora», con los mismos datos y el mismo motor, para que lo que se ve sea lo que sale.
//   · De dónde sale: conta_impagados (la misma función de «Te deben»), pasada por el motor (clasificar), solo las cuotas
//     del cliente. Con ellas, la deuda anterior a noviembre (DA1, «deuda:<id>») y lo pagado por cualquier vía, también lo
//     cobrado en el banco de OTRA empresa del despacho (DA1b: «pagado por otra vía» con el movimiento).
//   · Cada línea: concepto y mes, día del cargo, día de la devolución, importe, si está pagada (cuándo y cómo) y lo que
//     queda. Las anuladas en GoCardless y las que GoCardless ya no da por devueltas no salen: no son deuda.
//   · El recargo: el de la empresa (de serie 2,00 €; REC1) por recibo devuelto que aún se debe, el del motor. Ni la deuda
//     anterior ni lo que no se llegó a cargar llevan recargo.
//   · C6 (17/12) · Si la cuota es el cargo de una NOTA DE CARGO (conta_recibo.numero, NC-AAAA-nnnnn), la línea la nombra
//     («Nota de cargo NC-2027-00012 · enero 2027») y la referencia de la transferencia son los números de las notas que se
//     deben, de la más antigua a la más nueva (Julio, 16/12: el concepto de la transferencia es el número de la nota).
//   · Total = lo pendiente + el recargo. El servidor lo compara con lo que pide el aviso: si no son iguales, no sale y se
//     dice con las dos cifras (regla 31).

import { recargoDevuelto } from './recobro.ts'
import { lineaAparte } from '../cobro/avisoDeCargo.ts'
import { mesAnterior } from '../cobro/recibo.ts'
import { clasificar, esDeudaAnterior, type CobroSinCuota, type CuotaClasificada, type CuotaDevuelta } from './impagados.ts'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesEnPalabras = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} ${mes.slice(0, 4)}`
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

export function euros(cent: number): string {
  // eslint-disable-next-line no-restricted-syntax -- cálculo local: cent es un número del motor (nunca null)
  const [e, c] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${cent < 0 ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}

const num = (x: unknown) => (typeof x === 'number' ? x : Number(x ?? 0)) || 0
const txt = (x: unknown) => (typeof x === 'string' && x ? x : null)

/** Las filas de conta_impagados (cuotas y cobros sin cuota), como las lee el motor. Una sola lectura para todos. */
export function cuotasDeLaBase(cuotas: readonly Record<string, unknown>[], sinCuota: readonly Record<string, unknown>[]): { cuotas: CuotaDevuelta[]; sinCuota: CobroSinCuota[] } {
  return {
    cuotas: cuotas.map((c) => ({
      gcId: String(c.gc_id), reciboId: txt(c.recibo_id), partyId: String(c.party_id), cliente: String(c.cliente ?? ''), mes: String(c.mes ?? ''),
      estadoGc: String(c.estado_gc ?? ''), fecha: String(c.fecha ?? ''), devueltoEl: txt(c.devuelto_el), cent: num(c.cent), motivo: txt(c.motivo), concepto: txt(c.concepto),
      pagadoPor: (txt(c.pagado_por) as CuotaDevuelta['pagadoPor']) ?? null, pagadoEl: txt(c.pagado_el), correo: txt(c.correo),
      // REC2 · El perdón del recargo (de la cuota o del cliente), con quién y por qué.
      recargoPerdonado: c.recargo_perdonado === true,
      perdonado: c.recargo_perdonado === true
        ? { alcance: c.recargo_perdonado_alcance === 'cliente' ? 'cliente' as const : 'cuota' as const, por: txt(c.recargo_perdonado_por), motivo: txt(c.recargo_perdonado_motivo), el: txt(c.recargo_perdonado_el) }
        : null,
    })),
    sinCuota: sinCuota.map((s) => ({ partyId: String(s.party_id), via: String(s.via) as CobroSinCuota['via'], fecha: String(s.fecha), cent: num(s.cent) })),
  }
}

/** Lo pagado «por otra vía» (conta_gc_cobro_otra_via): cómo y, si fue en el banco de otra empresa, cuál. */
export interface PagoOtraVia { via: string; aEmpresa: string | null }

/** Lo que el motor no sabe y la carta dice: el concepto de cada cuota (de las líneas de sus recibos) y cómo se pagó. */
export interface ExtrasDesglose {
  conceptos: ReadonlyMap<string, string>
  otraVia: ReadonlyMap<string, PagoOtraVia>
  /** C6 · El número de la nota de cargo de cada cuota que es el cargo de una nota: id del cargo → NC-AAAA-nnnnn. */
  notas?: ReadonlyMap<string, string>
  /** Julio, 22/12 · Los cargos que son una cuota mensual: id del cargo → mes del cargo original («AAAA-MM»). */
  cuotas?: ReadonlyMap<string, string>
}
export const SIN_EXTRAS: ExtrasDesglose = { conceptos: new Map(), otraVia: new Map(), notas: new Map() }

export interface LineaDesglose {
  id: string
  concepto: string
  /** C6 · El número de la nota de cargo, si la cuota es el cargo de una nota. */
  nota: string | null
  /** AAAA-MM-DD del cargo; null en la deuda anterior (no se cargó en Sumied). */
  cargado: string | null
  /** El mes del cargo si es una cuota mensual (entonces la línea dice de qué mes son los servicios); null si no. */
  mesCuota: string | null
  devuelto: string | null
  importeCent: number
  /** «12/11 · transferencia a QBO Integrity», o null si no está pagada. */
  pagado: string | null
  pendienteCent: number
  recargoCent: number
}

export interface Desglose {
  lineas: LineaDesglose[]
  pendienteCent: number
  /** 2,00 € por recibo devuelto que aún se debe. */
  recargoCent: number
  devueltosConRecargo: number
  totalCent: number
  /** C6 · Los números de las notas que se deben, de la más antigua a la más nueva (la referencia de la transferencia). */
  notasPendientes: string[]
}

const VIA_CLIENTE: Readonly<Record<string, string>> = {
  transferencia: 'transferencia', efectivo: 'efectivo', bizum: 'Bizum', tarjeta: 'tarjeta', traspaso: 'traspaso', cajero: 'ingreso en cajero', otra: 'otra vía',
}

function comoSePago(c: CuotaClasificada, x: ExtrasDesglose): string | null {
  if (c.situacion === 'cubierto') return `${c.pagadoEl ? `${ddmm(c.pagadoEl)} · ` : ''}pago recibido`
  if (c.situacion !== 'pagado') return c.cubiertoCent > 0 ? `${euros(c.cubiertoCent)} pagados` : null
  const dia = c.pagadoEl ? `${ddmm(c.pagadoEl)} · ` : ''
  if (c.pagadoPor === 'no_se_debe') return 'no se debe'
  if (c.pagadoPor === 'otra_via') {
    const o = x.otraVia.get(c.gcId)
    const via = VIA_CLIENTE[o?.via ?? ''] ?? o?.via ?? 'pago recibido'
    return `${dia}${via}${o?.aEmpresa ? ` a ${o.aEmpresa}` : ''}`
  }
  if (c.pagadoPor === 'banco') return `${dia}transferencia`
  if (c.pagadoPor === 'gocardless') return `${dia}nuevo cargo domiciliado`
  return `${dia}cobrado en un nuevo intento`
}

/** El concepto de una línea: el de la deuda anterior, o la cuota del mes con el nombre de su servicio si se sabe. */
function conceptoDe(c: CuotaClasificada, x: ExtrasDesglose): string {
  if (esDeudaAnterior(c)) return `${c.concepto || 'Deuda anterior'} (desde el ${ddmmaaaa(c.fecha)})`
  const servicio = x.conceptos.get(c.gcId)
  const nota = x.notas?.get(c.gcId)
  const mes = x.cuotas?.get(c.gcId)
  if (mes) {
    const s = `${nota ? `Nota de cargo ${nota} · cuota` : 'Cuota'} por servicios de ${mesEnPalabras(mesAnterior(mes))}`
    return `${s}${servicio ? ` · ${servicio}` : ''}`
  }
  if (nota) return `Nota de cargo ${nota} · ${mesEnPalabras(c.fecha.slice(0, 7) || c.mes)}${servicio ? ` · ${servicio}` : ''}`
  return `Recibo de ${mesEnPalabras(c.fecha.slice(0, 7) || c.mes)}${servicio ? ` · ${servicio}` : ''}`
}

/**
 * La situación de UN cliente: sus cuotas de conta_impagados (ya clasificadas por el motor), más antiguas primero. Sale
 * todo lo que fue deuda desde noviembre (y la anterior apuntada), pagado o no, para que el cliente vea la cuenta entera.
 */
export function desgloseDelCliente(cs: readonly CuotaClasificada[], partyId: string, x: ExtrasDesglose = SIN_EXTRAS): Desglose {
  const suyas = cs.filter((c) => c.partyId === partyId && (c.situacion === 'impagado' || c.situacion === 'pagado' || c.situacion === 'cubierto'))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.gcId.localeCompare(b.gcId))
  const lineas: LineaDesglose[] = suyas.map((c) => {
    const debe = c.situacion === 'impagado' ? c.debeCent : 0
    return {
      id: c.gcId, concepto: conceptoDe(c, x), nota: x.notas?.get(c.gcId) ?? null, mesCuota: esDeudaAnterior(c) ? null : x.cuotas?.get(c.gcId) ?? null, cargado: esDeudaAnterior(c) ? null : c.fecha || null, devuelto: esDeudaAnterior(c) ? null : (c.devueltoEl ?? (c.clase === 'devuelto' ? c.fecha : null)),
      importeCent: c.cent, pagado: comoSePago(c, x), pendienteCent: debe, recargoCent: debe > 0 ? c.recargoCent : 0,
    }
  })
  const pendienteCent = lineas.reduce((t, l) => t + l.pendienteCent, 0)
  const recargoCent = lineas.reduce((t, l) => t + l.recargoCent, 0)
  const notasPendientes = [...new Set(lineas.filter((l) => l.pendienteCent > 0 && l.nota).map((l) => l.nota!))]
  return { lineas, pendienteCent, recargoCent, devueltosConRecargo: lineas.filter((l) => l.recargoCent > 0).length, totalCent: pendienteCent + recargoCent, notasPendientes }
}

/** C6 · La referencia de la transferencia: los números de las notas que se deben (todas, de la más antigua), o null. */
export function referenciaDeNotas(d: Pick<Desglose, 'notasPendientes'> | null | undefined): string | null {
  return d && d.notasPendientes.length ? d.notasPendientes.join(' ') : null
}

/** C6 · De las notas de cargo del cliente (conta_recibo con número y cargo), id del cargo → número. */
export function notasDeFilas(filas: readonly Record<string, unknown>[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of filas) { const g = txt(f.gc_cobro_id); const n = txt(f.numero); if (g && n) out.set(g, n) }
  return out
}

/** Atajo: de las filas de conta_impagados a la situación de un cliente, con el motor a fecha `hoy`. */
export function desgloseDeLaBase(imp: { hoy: string; cuotas: readonly Record<string, unknown>[]; cobros_sin_cuota: readonly Record<string, unknown>[]; ajustes?: { recargo_cent?: number | null } | null }, partyId: string, x: ExtrasDesglose = SIN_EXTRAS): Desglose {
  const { cuotas, sinCuota } = cuotasDeLaBase(imp.cuotas, imp.cobros_sin_cuota)
  return desgloseDelCliente(clasificar(cuotas, sinCuota, imp.hoy, recargoDevuelto(imp.ajustes?.recargo_cent).totalCent), partyId, x)
}

/** Los conceptos de las cuotas, de las líneas de los recibos del cliente (conta_recibo_control.lineas): id → concepto. */
export function conceptosDeRecibos(filas: readonly { mes?: unknown; lineas?: unknown }[]): Map<string, string> {
  const out = new Map<string, string>()
  const orden = [...filas].sort((a, b) => String(a.mes ?? '').localeCompare(String(b.mes ?? '')))
  for (const f of orden) {
    if (!Array.isArray(f.lineas)) continue
    for (const l of f.lineas as Record<string, unknown>[]) {
      const id = txt(l?.id)
      const c = txt(l?.concepto)
      if (id && c) out.set(id, c.replace(/\s+/g, ' ').trim().slice(0, 80))
    }
  }
  return out
}

/** Lo pagado por otra vía (filas de conta_gc_cobro_otra_via) con el nombre de la empresa del movimiento, si lo hay. */
export function otraViaDeFilas(filas: readonly Record<string, unknown>[], empresaDelMovimiento: ReadonlyMap<string, string>): Map<string, PagoOtraVia> {
  const out = new Map<string, PagoOtraVia>()
  for (const f of filas) {
    const id = txt(f.gc_id)
    if (!id) continue
    const mov = txt(f.movement_id)
    out.set(id, { via: txt(f.via) ?? 'transferencia', aEmpresa: mov ? empresaDelMovimiento.get(mov) ?? null : null })
  }
  return out
}

/** Lo mínimo de un cliente de Supabase que hace falta para leer los extras (el de la pantalla y el del servidor). */
type Respuesta = { data: unknown; error: { message: string } | null }
interface Filtro extends PromiseLike<Respuesta> {
  eq(c: string, v: string): Filtro
  in(c: string, v: readonly string[]): Filtro
  gte(c: string, v: string): Filtro
}
export interface LectorBd { from(t: string): { select(c: string): Filtro } }

const filas = (r: Respuesta, que: string): Record<string, unknown>[] => {
  if (r.error) throw new Error(`No se ha podido leer ${que}: ${r.error.message}`)
  return Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : []
}

/**
 * Lee lo que la carta necesita además de conta_impagados, con la sesión que se le dé (RLS de la cuenta). Nombres dentro
 * de cadena comprobados contra el esquema de producción el 16/12 (regla 40): conta_recibo_control (company_id, party_id,
 * mes, lineas), conta_gc_cobro_otra_via (company_id, gc_id, via, movement_id), conta_banco_cobro (movement_id,
 * company_id) y company (id, legal_name, trade_name).
 */
export async function leerExtrasDesglose(bd: LectorBd, empresa: string, partyId: string, pagadasOtraVia: readonly string[]): Promise<ExtrasDesglose> {
  const recibos = filas(await bd.from('conta_recibo_control').select('mes, lineas').eq('company_id', empresa).eq('party_id', partyId).gte('mes', '2026-11'), 'los recibos del cliente')
  const conceptos = conceptosDeRecibos(recibos)
  // C6 · Las notas de cargo del cliente (conta_recibo: company_id, party_id, gc_cobro_id, numero; comprobado el 17/12).
  const filasNota = filas(await bd.from('conta_recibo').select('gc_cobro_id, numero, mes, lineas').eq('company_id', empresa).eq('party_id', partyId).gte('mes', '2026-11'), 'las notas de cargo del cliente')
  const notas = notasDeFilas(filasNota)
  const cuotas = await cuotasMensuales(bd, empresa, recibos, filasNota)
  if (!pagadasOtraVia.length) return { conceptos, otraVia: new Map(), notas, cuotas }
  const ov = filas(await bd.from('conta_gc_cobro_otra_via').select('gc_id, via, movement_id').eq('company_id', empresa).in('gc_id', pagadasOtraVia), 'lo pagado por otra vía')
  const movs = [...new Set(ov.map((f) => txt(f.movement_id)).filter((m): m is string => !!m))]
  const empresaDe = new Map<string, string>()
  if (movs.length) {
    const bc = filas(await bd.from('conta_banco_cobro').select('movement_id, company_id').in('movement_id', movs), 'los cobros del banco')
    const cias = [...new Set(bc.map((f) => txt(f.company_id)).filter((m): m is string => !!m && m !== empresa))]
    const nombres = new Map<string, string>()
    if (cias.length) {
      for (const c of filas(await bd.from('company').select('id, legal_name, trade_name').in('id', cias), 'las empresas')) {
        const n = txt(c.trade_name) ?? txt(c.legal_name)
        if (n && txt(c.id)) nombres.set(String(c.id), n)
      }
    }
    for (const f of bc) { const m = txt(f.movement_id); const n = nombres.get(String(f.company_id)); if (m && n) empresaDe.set(m, n) }
  }
  return { conceptos, otraVia: otraViaDeFilas(ov, empresaDe), notas, cuotas }
}

/**
 * Julio, 22/12 · Qué cargos son una cuota mensual y de qué mes. Los de una nota de cargo: el mes de la nota, si ninguna línea va
 * aparte (extra, suelto, anual). Los demás: de una suscripción de cada mes, con el mes del primer recibo en que salieron (si se
 * pasó de nuevo, su fecha cambia) o el de su cargo.
 */
async function cuotasMensuales(bd: LectorBd, empresa: string, recibos: readonly Record<string, unknown>[], notas: readonly Record<string, unknown>[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const lineasDe = (r: Record<string, unknown>) => (Array.isArray(r.lineas) ? (r.lineas as Record<string, unknown>[]) : [])
  const deNota = new Set<string>()
  const conCargo = notas.filter((n) => txt(n.gc_cobro_id))
  if (conCargo.length) {
    const ids = [...new Set(conCargo.flatMap(lineasDe).map((l) => String(l.asignacionId ?? '').replace(/^linea:/, '')).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))]
    const sueltos = new Set(ids.length ? filas(await bd.from('conta_linea').select('id').eq('company_id', empresa).in('id', ids).eq('tipo', 'suelto'), 'los conceptos de las notas').map((x) => String(x.id)) : [])
    for (const n of conCargo) {
      const g = String(n.gc_cobro_id), l = lineasDe(n), mes = txt(n.mes)
      deNota.add(g)
      if (mes && l.length && !l.some((x) => lineaAparte(x, sueltos))) out.set(g, mes)
    }
  }
  const primero = new Map<string, string>()
  for (const r of recibos) {
    const mes = txt(r.mes)
    if (!mes) continue
    for (const l of lineasDe(r)) { const id = txt(l.id); if (id && (!primero.has(id) || mes < primero.get(id)!)) primero.set(id, mes) }
  }
  const ids = [...primero.keys()].filter((x) => !deNota.has(x))
  if (!ids.length) return out
  const cargos = filas(await bd.from('conta_gc_cobro').select('gc_id, fecha, suscripcion_gc_id').eq('company_id', empresa).in('gc_id', ids), 'los cargos del cliente')
  const subs = [...new Set(cargos.map((c) => txt(c.suscripcion_gc_id)).filter((x): x is string => !!x))]
  if (!subs.length) return out
  const mensuales = new Set(filas(await bd.from('conta_gc_suscripcion').select('gc_id, intervalo, cada').eq('company_id', empresa).in('gc_id', subs), 'las suscripciones del cliente')
    .filter((s) => s.intervalo === 'monthly' && Number(s.cada ?? 1) === 1).map((s) => String(s.gc_id)))
  for (const c of cargos) {
    if (!mensuales.has(String(c.suscripcion_gc_id))) continue
    const id = String(c.gc_id), cargo = (txt(c.fecha) ?? '').slice(0, 7), antes = primero.get(id)!
    out.set(id, cargo && cargo < antes ? cargo : antes)
  }
  return out
}

/** Las cuotas del cliente pagadas «por otra vía» (para leer cómo). */
export const pagadasOtraViaDe = (cs: readonly CuotaClasificada[], partyId: string) => cs.filter((c) => c.partyId === partyId && c.pagadoPor === 'otra_via').map((c) => c.gcId)

// ── Cómo se ve ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** En texto (la parte sin HTML del correo y lo que queda apuntado en «Avisos enviados»). */
export function desgloseEnTexto(d: Desglose): string {
  const l = d.lineas.map((x) => {
    const fechas = [x.cargado ? `cargado el ${ddmm(x.cargado)}` : null, x.devuelto ? `devuelto el ${ddmm(x.devuelto)}` : null].filter(Boolean).join(', ')
    const estado = x.pendienteCent > 0 ? `pendiente ${euros(x.pendienteCent)}${x.pagado ? ` (${x.pagado})` : ''}` : `pagado${x.pagado ? ` (${x.pagado})` : ''}`
    return `· ${x.concepto}${fechas ? `, ${fechas}` : ''}: ${euros(x.importeCent)} — ${estado}`
  })
  if (d.recargoCent > 0) l.push(`· Recargo por devolución (${d.devueltosConRecargo} ${d.devueltosConRecargo === 1 ? 'recibo' : 'recibos'} × ${euros(Math.round(d.recargoCent / d.devueltosConRecargo))}): ${euros(d.recargoCent)}`)
  l.push(`TOTAL PENDIENTE: ${euros(d.totalCent)}`)
  return `Situación de tu cuenta:\n${l.join('\n')}`
}

/** En HTML para el correo: la tabla de la maqueta aprobada (cabecera oscura, filas alternas y el total en el color). */
export function desgloseEnHtml(d: Desglose, color: string): string {
  const th = 'background:#17324A;color:#ffffff;font-weight:bold;text-align:left;padding:7px 8px;font-size:12px'
  const td = 'padding:7px 8px;border-bottom:1px solid #E2EBF0;font-size:12.5px;vertical-align:top'
  const r = 'text-align:right;white-space:nowrap'
  const filas = d.lineas.map((x, i) => {
    const fondo = i % 2 === 0 ? 'background:#EEF6F7;' : ''
    const pagado = x.pagado ? esc(x.pagado) : '—'
    return `<tr><td style="${fondo}${td}">${esc(x.concepto)}</td><td style="${fondo}${td};${r}">${x.cargado ? ddmm(x.cargado) : '—'}</td><td style="${fondo}${td};${r}">${x.devuelto ? ddmm(x.devuelto) : '—'}</td>`
      + `<td style="${fondo}${td};${r}">${euros(x.importeCent)}</td><td style="${fondo}${td}">${pagado}</td><td style="${fondo}${td};${r};font-weight:bold">${euros(x.pendienteCent)}</td></tr>`
  })
  if (d.recargoCent > 0) {
    filas.push(`<tr><td style="${td}" colspan="5">Recargo por devolución (${d.devueltosConRecargo} ${d.devueltosConRecargo === 1 ? 'recibo' : 'recibos'} × ${euros(Math.round(d.recargoCent / d.devueltosConRecargo))})</td><td style="${td};${r};font-weight:bold">${euros(d.recargoCent)}</td></tr>`)
  }
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin:0 0 16px;font-family:Arial,Helvetica,sans-serif">`
    + `<thead><tr><th style="${th}">Concepto</th><th style="${th};${r}">Cargado</th><th style="${th};${r}">Devuelto</th><th style="${th};${r}">Importe</th><th style="${th}">Pagado</th><th style="${th};${r}">Pendiente</th></tr></thead>`
    + `<tbody>${filas.join('')}</tbody>`
    + `<tfoot><tr><td colspan="5" style="background:${color};color:#ffffff;font-weight:bold;padding:8px;font-size:13px">TOTAL PENDIENTE</td><td style="background:${color};color:#ffffff;font-weight:bold;padding:8px;font-size:13px;${r}">${euros(d.totalCent)}</td></tr></tfoot></table>`
}
