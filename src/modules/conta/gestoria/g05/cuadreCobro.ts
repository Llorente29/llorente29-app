// src/modules/conta/gestoria/g05/cuadreCobro.ts
//
// C5b (17/12) · Plan «Enero de Anny desde Sumied» · El cuadre del cobro de un mes, paso a paso:
//   nota emitida → cargo en GoCardless → presentado al banco → cobrado → abonado por GoCardless → llegado al banco.
// Cada nota cuadra con su cargo (mismo importe), cada cargo con su abono (payout) y cada abono con su movimiento del banco
// (el casado de Bancos o de «Revisar el banco», o el criterio de Bancos abonoDeGocardless: neto exacto ± 4 días y el banco
// nombra a GoCardless, sin otro igual). Lo que no cuadra va arriba; lo que se queda parado más de lo normal, también.
//   · «Lo normal» de cada paso: presentar antes del día del cargo; confirmar en 3 días hábiles de SEPA; abonar en lo que
//     esta cuenta tarda de verdad (la mediana de los 6 meses de antes, medida aquí) y, si no hay historia, los 2 días
//     hábiles de SEPA; llegar al banco el día hábil siguiente al del abono. Pasado eso + 2 días hábiles, «parada».
//   · Un umbral ORDENA, no esconde (regla 7): todas las filas están; las que esperan dentro de plazo, en su sitio.
//   · Un devuelto no es un descuadre: lo lleva el recobro (C6). Aquí se dice y se cuenta aparte.
//   · Un cargo de GoCardless sin nota en un mes en que Sumied cobra con notas es un descuadre (¿una suscripción sin
//     pausar? riesgo de cobrar dos veces).
// Sin red ni base: lo prueba tests/unit/modules/conta/c5b/cuadreCobro.test.ts.

import { abonoDeGocardless, type AbonoGocardless, type Movimiento as MovimientoBancos } from '@/modules/conta/lib/conciliacion'

// ── Lo que se lee (conta_pantalla_cuadre_cobro) ─────────────────────────────────────────────────────────────────────────
export interface NotaC {
  id: string; numero: string | null; cliente: string; clienteId: string | null; cobrarCent: number
  estado: string; gcCobroId: string | null; cargoEl: string | null; enviadoAt: string | null
  anuladaMotivo: string | null; factura: string | null
}
export interface CargoC {
  id: string; fecha: string; importeCent: number; estado: string; suscripcion: string | null; payout: string | null
  devueltoEl: string | null; motivo: string | null; cliente: string | null; clienteId: string | null
}
export interface MovC { id: string; fecha: string; importeCent: number; concepto: string }
export interface PartidaC { tipo: string; pago: string | null; cent: number }
export interface PayoutC {
  id: string; llegada: string | null; netoCent: number; comisionCent: number | null; estado: string; referencia: string | null
  cobros: { id: string; fecha: string; importeCent: number; estado: string }[]
  partidas: PartidaC[] | null
  /** El movimiento con el que lo casó Bancos (bank_match vivo) o «Revisar el banco» (conta_banco_revision). */
  casado: string | null; revisado: string | null
  /** Los movimientos del banco del abono con su neto exacto ± 4 días. */
  movimientos: MovC[]
}
export interface DatosCuadre {
  mes: string; hoy: string; banco: string | null; bancoHasta: string | null; cobroReal: boolean
  notas: NotaC[]; cargos: CargoC[]; payouts: PayoutC[]
  /** Los ingresos del banco que nombran a GoCardless, del mes y los 31 días de después. */
  ingresosGc: MovC[]
}

// ── Días hábiles de SEPA (TARGET2, como _conta_dia_sepa de la base) ─────────────────────────────────────────────────────
function pascua(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${y}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}
const masDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
export function esHabilSepa(iso: string): boolean {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay()
  if (dow === 0 || dow === 6) return false
  const md = iso.slice(5)
  if (['01-01', '05-01', '12-25', '12-26'].includes(md)) return false
  const p = pascua(Number(iso.slice(0, 4)))
  return iso !== masDias(p, -2) && iso !== masDias(p, 1)
}
/** Días hábiles de SEPA después de `desde` hasta `hasta` incluido (0 si hasta ≤ desde). */
export function habilesEntre(desde: string, hasta: string): number {
  let n = 0
  for (let d = masDias(desde, 1); d <= hasta; d = masDias(d, 1)) if (esHabilSepa(d)) n++
  return n
}
/** El día hábil de SEPA `n` días hábiles después de `desde`. */
export function sumarHabiles(desde: string, n: number): string {
  let d = desde
  for (let k = 0; k < n; ) { d = masDias(d, 1); if (esHabilSepa(d)) k++ }
  return d
}

// ── El resultado ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const PASOS = ['nota', 'cargo', 'presentado', 'cobrado', 'abonado', 'banco'] as const
export type Paso = (typeof PASOS)[number]
export const NOMBRE_PASO: Record<Paso, string> = {
  nota: 'Nota', cargo: 'Cargo en GoCardless', presentado: 'Presentado al banco', cobrado: 'Cobrado', abonado: 'Abonado por GoCardless', banco: 'En el banco',
}
/** no_cuadra: dos cifras o dos sitios que no dicen lo mismo · parada: más tiempo del normal · en_curso: dentro de plazo. */
export type Estado = 'no_cuadra' | 'parada' | 'en_curso' | 'cuadra' | 'devuelto' | 'fuera'

export interface FilaCuadre {
  clave: string
  numero: string | null
  cliente: string
  clienteId: string | null
  notaCent: number | null
  cargoCent: number | null
  /** El día del cargo (el de GoCardless o, sin cargo, el previsto de la nota). */
  cargoEl: string | null
  cargoId: string | null
  payoutId: string | null
  /** El último paso cumplido. */
  paso: Paso
  estado: Estado
  /** Qué pasa, en palabras. */
  texto: string
  factura: string | null
  /** C6 · La nota cuyo cargo devolvió el banco (no el cliente) y sigue sin pagar: se puede volver a pasar, otro día. */
  notaId: string | null
  reintento: boolean
}

export interface FilaAbono {
  id: string
  referencia: string | null
  llegada: string | null
  netoCent: number
  cobradoCent: number
  comisionCent: number
  /** Lo que GoCardless descontó que no es comisión (devoluciones, contracargos…), en positivo. */
  descontadoCent: number
  descuentos: string[]
  cobros: number
  /** Días hábiles de SEPA del cargo más antiguo y del más nuevo al abono. */
  diasMin: number | null
  diasMax: number | null
  banco: { movimiento: string; fecha: string | null; como: 'bancos' | 'revisar' | 'solo' } | null
  estado: Estado
  texto: string
}

export interface PlazoMes { mes: string; cobros: number; media: number; max: number; alBanco: number | null }

export interface Cuadre {
  mes: string
  filas: FilaCuadre[]
  abonos: FilaAbono[]
  /** Ingresos del banco que nombran a GoCardless y no son de ningún abono leído. */
  sueltos: MovC[]
  cuantas: Record<Estado, number>
  enPaso: Record<Paso, number>
  totales: { notasCent: number; cargadoCent: number; cobradoCent: number; abonadoCent: number; enBancoCent: number; devueltoCent: number }
  /** Lo que tarda GoCardless en abonar: lo normal de esta cuenta (mediana, días hábiles del cargo al abono) y por mes. */
  plazo: { normal: number; sepa: number; medido: boolean; meses: PlazoMes[] }
  problemas: number
}

export const SEPA_ABONO = 2
const HOLGURA = 2
const eur = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const ddmm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const dias = (n: number) => `${n} ${n === 1 ? 'día hábil' : 'días hábiles'}`
const COMISIONES = new Set(['gocardless_fee', 'app_fee', 'surcharge_fee'])
const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0 }

/** El movimiento del banco de cada abono: el casado (Bancos o «Revisar el banco») o el criterio de Bancos, sin repetir. */
export function bancoDeAbonos(payouts: readonly PayoutC[]): Map<string, FilaAbono['banco'] | { dudoso: string }> {
  const fuera = new Map<string, FilaAbono['banco'] | { dudoso: string }>()
  const usados = new Set<string>()
  const fechaDe = new Map(payouts.flatMap((p) => p.movimientos.map((m) => [m.id, m.fecha] as const)))
  for (const p of payouts) {
    const ya = p.casado ?? p.revisado
    if (ya) { fuera.set(p.id, { movimiento: ya, fecha: fechaDe.get(ya) ?? null, como: p.casado ? 'bancos' : 'revisar' }); usados.add(ya) }
  }
  const abonos: AbonoGocardless[] = payouts.filter((p) => p.llegada && !fuera.has(p.id))
    .map((p) => ({ id: p.id, llegada: p.llegada!, netoCent: p.netoCent, referencia: p.referencia, cuenta: '', cobros: p.cobros.length }))
  const vistos = new Set<string>()
  for (const p of [...payouts].sort((a, b) => (a.llegada ?? '').localeCompare(b.llegada ?? '') || a.id.localeCompare(b.id))) {
    if (fuera.has(p.id) || !p.llegada) continue
    for (const m of p.movimientos) {
      if (usados.has(m.id)) continue
      const mov: MovimientoBancos = { id: m.id, cuentaId: '', fecha: m.fecha, importeCent: m.importeCent, concepto: m.concepto, conceptoComun: null, referencias: [], antesDelCorte: false }
      const r = abonoDeGocardless(mov, abonos, vistos)
      if (!r || r.abono.id !== p.id) continue
      if (r.confianza === 'seguro') { fuera.set(p.id, { movimiento: m.id, fecha: m.fecha, como: 'solo' }); usados.add(m.id); vistos.add(`gc:${p.id}`) }
      else fuera.set(p.id, { dudoso: r.porque })
      break
    }
  }
  return fuera
}

export function cuadreCobro(d: DatosCuadre): Cuadre {
  const hoy = d.hoy
  const cargoDe = new Map(d.cargos.map((c) => [c.id, c]))
  const payoutDe = new Map(d.payouts.map((p) => [p.id, p]))
  const bancos = bancoDeAbonos(d.payouts)
  const notaDeCargo = new Map(d.notas.filter((n) => n.gcCobroId).map((n) => [n.gcCobroId!, n]))
  const conNotas = d.notas.some((n) => n.numero)

  // Lo normal de esta cuenta: la mediana de días hábiles del cargo al abono, de los abonos de antes del mes.
  const muestras: { mes: string; dias: number; alBanco: number | null }[] = []
  for (const p of d.payouts) {
    if (!p.llegada || p.llegada >= `${d.mes}-01`) continue
    const b = bancos.get(p.id)
    const alBanco = b && 'movimiento' in b && b.fecha ? habilesEntre(p.llegada, b.fecha) : null
    for (const c of p.cobros) if (c.fecha <= p.llegada) muestras.push({ mes: c.fecha.slice(0, 7), dias: habilesEntre(c.fecha, p.llegada), alBanco })
  }
  const medido = muestras.length > 0
  const normal = medido ? mediana(muestras.map((m) => m.dias)) : SEPA_ABONO
  const meses: PlazoMes[] = [...new Set(muestras.map((m) => m.mes))].sort().reverse().slice(0, 6).map((mes) => {
    const xs = muestras.filter((m) => m.mes === mes)
    const bs = xs.map((x) => x.alBanco).filter((x): x is number => x !== null)
    return { mes, cobros: xs.length, media: Math.round((xs.reduce((s, x) => s + x.dias, 0) / xs.length) * 10) / 10, max: Math.max(...xs.map((x) => x.dias)),
      alBanco: bs.length ? Math.round((bs.reduce((s, x) => s + x, 0) / bs.length) * 10) / 10 : null }
  })

  const filas: FilaCuadre[] = []
  const pasoDelCargo = (c: CargoC, n: NotaC | null): Pick<FilaCuadre, 'paso' | 'estado' | 'texto'> => {
    const delCargo = ` (cargo del ${ddmm(c.fecha)})`
    switch (c.estado) {
      case 'cancelled': case 'customer_approval_denied':
        return n && !n.anuladaMotivo
          ? { paso: 'cargo', estado: 'parada', texto: `El cargo se canceló en GoCardless y la nota sigue sin cobrar${delCargo}.` }
          : { paso: 'cargo', estado: 'fuera', texto: `Cancelado en GoCardless${delCargo}.` }
      case 'failed': case 'charged_back':
        // C6 · Pagada después por transferencia y facturada en «Facturar el mes» (la nota quedó atada a esa factura).
        if (n && n.estado === 'facturado') {
          return { paso: 'banco', estado: 'cuadra', texto: `${c.estado === 'failed' ? 'Devuelto' : 'Retrocedido'}${c.devueltoEl ? ` el ${ddmm(c.devueltoEl)}` : ''}; pagado después por transferencia y facturado.` }
        }
        return { paso: c.estado === 'failed' ? 'presentado' : 'cobrado', estado: 'devuelto',
          texto: `${c.estado === 'failed' ? 'Devuelto' : 'Retrocedido (contracargo)'}${c.devueltoEl ? ` el ${ddmm(c.devueltoEl)}` : ''}${c.motivo ? `: ${c.motivo}` : ''}. Lo lleva el recobro.` }
      case 'pending_submission': case 'pending_customer_approval':
        return hoy >= c.fecha
          ? { paso: 'cargo', estado: 'parada', texto: `Sin presentar al banco y el cargo era el ${ddmm(c.fecha)}.` }
          : { paso: 'cargo', estado: 'en_curso', texto: `GoCardless lo presenta al banco antes del ${ddmm(c.fecha)}.` }
      case 'submitted': {
        const n2 = habilesEntre(c.fecha, hoy)
        return n2 > 1 + HOLGURA
          ? { paso: 'presentado', estado: 'parada', texto: `Presentado y sin confirmar: ${dias(n2)} desde el cargo del ${ddmm(c.fecha)} (lo normal, 1 o 2).` }
          : { paso: 'presentado', estado: 'en_curso', texto: `En el banco del cliente; se confirma hacia el ${ddmm(sumarHabiles(c.fecha, 2))}.` }
      }
      case 'confirmed': {
        const n2 = habilesEntre(c.fecha, hoy)
        const umbral = Math.max(normal, SEPA_ABONO) + HOLGURA
        return n2 > umbral
          ? { paso: 'cobrado', estado: 'parada', texto: `Cobrado y sin abonar: ${dias(n2)} desde el cargo del ${ddmm(c.fecha)} (lo normal en esta cuenta, ${dias(normal)}; en SEPA, ${SEPA_ABONO}).` }
          : { paso: 'cobrado', estado: 'en_curso', texto: `Cobrado; GoCardless lo abona hacia el ${ddmm(sumarHabiles(c.fecha, Math.max(normal, 1)))}.` }
      }
      case 'paid_out': {
        const p = c.payout ? payoutDe.get(c.payout) : undefined
        if (!p || !p.llegada) return { paso: 'abonado', estado: 'en_curso', texto: 'Abonado en un abono que Sumied aún no ha leído entero.' }
        const b = bancos.get(p.id)
        const ref = p.referencia ? ` ${p.referencia}` : ''
        if (b && 'movimiento' in b) return { paso: 'banco', estado: 'cuadra', texto: `En ${d.banco ?? 'el banco'}${b.fecha ? ` el ${ddmm(b.fecha)}` : ''} (abono${ref} de ${eur(p.netoCent)}).` }
        if (b && 'dudoso' in b) return { paso: 'abonado', estado: 'parada', texto: `Abonado el ${ddmm(p.llegada)}; en el banco hay un ingreso que puede ser su abono, sin seguridad: ${b.dudoso}` }
        const llega = sumarHabiles(p.llegada, 1)
        if (!d.bancoHasta || d.bancoHasta < llega) return { paso: 'abonado', estado: 'en_curso', texto: `Abonado el ${ddmm(p.llegada)}; el banco está leído hasta el ${ddmm(d.bancoHasta)}.` }
        if (hoy <= sumarHabiles(llega, HOLGURA)) return { paso: 'abonado', estado: 'en_curso', texto: `Abonado el ${ddmm(p.llegada)}; aún no se ve en el banco.` }
        return { paso: 'abonado', estado: 'no_cuadra', texto: `GoCardless lo abonó el ${ddmm(p.llegada)} (abono${ref} de ${eur(p.netoCent)}) y no está en ${d.banco ?? 'el banco'}.` }
      }
      default:
        return { paso: 'cargo', estado: 'en_curso', texto: `En GoCardless: ${c.estado}.` }
    }
  }

  for (const n of d.notas) {
    const c = n.gcCobroId ? cargoDe.get(n.gcCobroId) ?? null : null
    const base = { clave: `nota:${n.id}`, numero: n.numero, cliente: n.cliente, clienteId: n.clienteId, notaCent: n.cobrarCent,
      cargoCent: c ? c.importeCent : null, cargoEl: c?.fecha ?? n.cargoEl, cargoId: n.gcCobroId, payoutId: c?.payout ?? null, factura: n.factura,
      notaId: n.id, reintento: !!c && c.estado === 'failed' && n.estado === 'devuelto' && !!n.numero }
    if (!n.gcCobroId) {
      if (n.anuladaMotivo || n.estado === 'cancelado') { filas.push({ ...base, paso: 'nota', estado: 'fuera', texto: `Anulada${n.anuladaMotivo ? `: ${n.anuladaMotivo}` : ''}.` }); continue }
      const tarde = !!n.cargoEl && habilesEntre(hoy, n.cargoEl) < 2
      filas.push({ ...base, paso: 'nota', estado: tarde ? 'parada' : 'en_curso',
        texto: tarde ? `Sin cargo en GoCardless y se cobraba el ${ddmm(n.cargoEl)}.` : `Falta crear el cargo${n.cargoEl ? ` (se cobra el ${ddmm(n.cargoEl)})` : ''}.` })
      continue
    }
    if (!c) {
      const reciente = !!n.enviadoAt && Date.parse(n.enviadoAt) > Date.parse(`${hoy}T00:00:00Z`) - 86400000
      filas.push({ ...base, paso: 'cargo', estado: reciente ? 'en_curso' : 'no_cuadra',
        texto: reciente ? 'Cargo creado; Sumied lo verá en la próxima lectura de GoCardless.' : `El cargo ${n.gcCobroId} de la nota no está en lo leído de GoCardless.` })
      continue
    }
    const s = pasoDelCargo(c, n)
    if (c.importeCent !== n.cobrarCent && s.estado !== 'fuera') {
      filas.push({ ...base, ...s, estado: 'no_cuadra', texto: `La nota es de ${eur(n.cobrarCent)} y el cargo de GoCardless, de ${eur(c.importeCent)}. ${s.texto}` })
    } else filas.push({ ...base, ...s })
  }
  for (const c of d.cargos) {
    if (notaDeCargo.has(c.id) || !c.fecha.startsWith(d.mes)) continue
    const s = pasoDelCargo(c, null)
    const base = { clave: `cargo:${c.id}`, numero: null, cliente: c.cliente ?? 'Sin cliente', clienteId: c.clienteId, notaCent: null, cargoCent: c.importeCent,
      cargoEl: c.fecha, cargoId: c.id, payoutId: c.payout, factura: null, notaId: null, reintento: false }
    if (conNotas && s.estado !== 'fuera') {
      filas.push({ ...base, ...s, estado: 'no_cuadra', texto: `Cargo de GoCardless sin nota de Sumied${c.suscripcion ? ' (de una suscripción sin pausar)' : ''}: riesgo de cobrar dos veces. ${s.texto}` })
    } else filas.push({ ...base, ...s, texto: `${c.suscripcion ? 'Suscripción de GoCardless' : 'Cargo suelto de GoCardless'}. ${s.texto}` })
  }
  const orden: Estado[] = ['no_cuadra', 'parada', 'en_curso', 'devuelto', 'cuadra', 'fuera']
  filas.sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || (a.cargoEl ?? '').localeCompare(b.cargoEl ?? '') || a.cliente.localeCompare(b.cliente, 'es'))

  // Los abonos que llevan cargos del mes.
  const delMes = new Set(d.cargos.filter((c) => c.fecha.startsWith(d.mes) || notaDeCargo.has(c.id)).map((c) => c.payout).filter(Boolean) as string[])
  const nombreDePago = (pago: string | null) => {
    if (!pago) return 'sin cobro'
    const n = notaDeCargo.get(pago)
    const c = cargoDe.get(pago)
    return n ? `${n.numero ?? 'nota'} · ${n.cliente}` : c?.cliente ? `${c.cliente} (${ddmm(c.fecha)})` : pago
  }
  const abonos: FilaAbono[] = d.payouts.filter((p) => delMes.has(p.id)).map((p) => {
    const cobradoCent = p.partidas ? Math.round(p.partidas.filter((x) => x.tipo === 'payment_paid_out').reduce((s, x) => s + x.cent, 0)) : p.cobros.reduce((s, c) => s + c.importeCent, 0)
    const comisionCent = p.partidas ? -Math.round(p.partidas.filter((x) => COMISIONES.has(x.tipo)).reduce((s, x) => s + x.cent, 0)) : (p.comisionCent ?? 0)
    const otras = (p.partidas ?? []).filter((x) => x.tipo !== 'payment_paid_out' && !COMISIONES.has(x.tipo))
    const descontadoCent = p.partidas ? -Math.round(otras.reduce((s, x) => s + x.cent, 0)) : cobradoCent - comisionCent - p.netoCent
    const descuentos = otras.map((x) => `${x.tipo === 'payment_charged_back' ? 'Contracargo' : x.tipo === 'payment_refunded' ? 'Reembolso' : x.tipo === 'payment_failed' ? 'Devuelto tarde' : x.tipo} de ${nombreDePago(x.pago)}: ${eur(-Math.round(x.cent))}`)
    const ds = p.llegada ? p.cobros.filter((c) => c.fecha <= p.llegada!).map((c) => habilesEntre(c.fecha, p.llegada!)) : []
    const b = bancos.get(p.id)
    const banco = b && 'movimiento' in b ? b : null
    const base = { id: p.id, referencia: p.referencia, llegada: p.llegada, netoCent: p.netoCent, cobradoCent, comisionCent, descontadoCent, descuentos, cobros: p.cobros.length,
      diasMin: ds.length ? Math.min(...ds) : null, diasMax: ds.length ? Math.max(...ds) : null, banco }
    const suma = p.partidas ? Math.round(p.partidas.reduce((s, x) => s + x.cent, 0)) : null
    if (suma !== null && suma !== p.netoCent) return { ...base, estado: 'no_cuadra' as const, texto: `Sus partidas suman ${eur(suma)} y GoCardless abonó ${eur(p.netoCent)}.` }
    if (!p.partidas && descontadoCent !== 0) {
      return { ...base, estado: 'no_cuadra' as const, texto: `Sus cobros menos la comisión dan ${eur(cobradoCent - comisionCent)} y GoCardless abonó ${eur(p.netoCent)}: descontó ${eur(descontadoCent)} que no son comisiones. El desglose llega con la próxima lectura de GoCardless.` }
    }
    const ajeno = (p.partidas ?? []).filter((x) => x.tipo === 'payment_paid_out' && x.pago && !p.cobros.some((c) => c.id === x.pago))
    if (ajeno.length) return { ...base, estado: 'no_cuadra' as const, texto: `${ajeno.length} ${ajeno.length === 1 ? 'cobro abonado no está' : 'cobros abonados no están'} en lo leído de GoCardless.` }
    const desglose = `${eur(cobradoCent)} cobrados − ${eur(comisionCent)} de comisión${descontadoCent ? ` − ${eur(descontadoCent)} descontados` : ''} = ${eur(p.netoCent)}`
    if (banco) return { ...base, estado: 'cuadra' as const, texto: `${desglose}. En ${d.banco ?? 'el banco'}${banco.fecha ? ` el ${ddmm(banco.fecha)}` : ''}.` }
    if (b && 'dudoso' in b) return { ...base, estado: 'parada' as const, texto: `${desglose}. ${b.dudoso}` }
    if (!p.llegada) return { ...base, estado: 'en_curso' as const, texto: `${desglose}. Sin día de llegada todavía.` }
    const llega = sumarHabiles(p.llegada, 1)
    if (!d.bancoHasta || d.bancoHasta < llega || hoy <= sumarHabiles(llega, HOLGURA)) return { ...base, estado: 'en_curso' as const, texto: `${desglose}. Llega al banco hacia el ${ddmm(llega)}.` }
    return { ...base, estado: 'no_cuadra' as const, texto: `${desglose}. No está en ${d.banco ?? 'el banco'}: ningún ingreso de ${eur(p.netoCent)} entre el ${ddmm(masDias(p.llegada, -4))} y el ${ddmm(masDias(p.llegada, 4))}.` }
  })
  abonos.sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || (a.llegada ?? '').localeCompare(b.llegada ?? ''))

  // Los ingresos de GoCardless del banco que no son de ningún abono leído.
  const deAbono = new Set([...bancos.values()].flatMap((b) => (b && 'movimiento' in b ? [b.movimiento] : [])))
  const enVentana = new Set(d.payouts.flatMap((p) => p.movimientos.map((m) => m.id)))
  const sueltos = d.ingresosGc.filter((m) => !deAbono.has(m.id) && !enVentana.has(m.id))

  const cuantas = Object.fromEntries(orden.map((e) => [e, filas.filter((f) => f.estado === e).length])) as Record<Estado, number>
  const enPaso = Object.fromEntries(PASOS.map((p) => [p, filas.filter((f) => f.paso === p && f.estado !== 'fuera' && f.estado !== 'devuelto').length])) as Record<Paso, number>
  const vivas = filas.filter((f) => f.estado !== 'fuera')
  const desde = (p: Paso) => vivas.filter((f) => f.estado !== 'devuelto' && PASOS.indexOf(f.paso) >= PASOS.indexOf(p))
  const suma = (xs: FilaCuadre[]) => xs.reduce((s, f) => s + (f.cargoCent ?? f.notaCent ?? 0), 0)
  return {
    mes: d.mes, filas, abonos, sueltos, cuantas, enPaso,
    totales: { notasCent: vivas.reduce((s, f) => s + (f.notaCent ?? 0), 0), cargadoCent: suma(desde('cargo')), cobradoCent: suma(desde('cobrado')),
      abonadoCent: suma(desde('abonado')), enBancoCent: suma(desde('banco')), devueltoCent: suma(vivas.filter((f) => f.estado === 'devuelto')) },
    plazo: { normal, sepa: SEPA_ABONO, medido, meses },
    problemas: cuantas.no_cuadra + cuantas.parada + abonos.filter((a) => a.estado === 'no_cuadra' || a.estado === 'parada').length + sueltos.length,
  }
}
