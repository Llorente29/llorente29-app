// src/modules/conta/crm/clientes/ficha/modeloContratado.ts
//
// FD5 · Lógica PURA de las secciones «Contratado» y «Cobros y facturas» (SOLO LECTURA). Sin red y sin escribir en nada.
// No recalcula lo que ya calcula `modeloCobros.ts` (Paga al mes, Próximo cobro, cobrado por mes) ni G04 (Debe): lo
// REUTILIZA, y esta capa solo ordena y da forma. Dinero en CÉNTIMOS (enteros); euros solo al pintar (regla 5 del encargo).
// Las fechas de la base que son `date` (inicio, próximo cobro, fecha_cegid, issue_date) no llevan hora: se pintan tal cual;
// las que son `timestamptz` (leído_at) se pasan a Europe/Madrid antes de mostrarse (regla 4).
import { euros, eurosExactos } from '@/modules/conta/lib/formato'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'
import { cobradoPorMes, resumenCobros, type DatosCobros, type MesCobrado } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { origenDelPrecio } from '@/modules/conta/crm/clientes/ficha/cobros'

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined || v === '') return 0
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}
/** euros (numeric de la base) → céntimos enteros. */
/** Un solo formato en las tablas de dinero: siempre dos decimales (alinean). */
export const eur2 = (cent: number): string => eurosExactos(cent / 100)
export const aCent = (v: number | string | null | undefined): number => Math.round(num(v) * 100)

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «4 feb 2026» desde AAAA-MM-DD (sin hora: no hay zona que convertir). */
export function fechaCorta(iso: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${MESES_CORTOS[m - 1]} ${a}`
}

/** AAAA-MM-DD de un instante, en Europe/Madrid (regla 4). */
export function diaMadridDe(instante: string | Date): string {
  const d = typeof instante === 'string' ? new Date(instante) : instante
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${g('year')}-${g('month')}-${g('day')}`
}

// ── Contratado · Cuotas ───────────────────────────────────────────────────────────────────────────────────────────────

/** Lo que se lee de más en la suscripción (conta_gc_suscripcion.intervalo/cada); modeloCobros no lo trae. */
export interface PeriodoSuscripcion { gcId: string; intervalo: string | null; cada: number | null }

export interface CuotaFila {
  gcId: string
  servicio: string
  detalle: string | null
  /** «mensual · día 4» o null si no se sabe (no se inventa). */
  comoSeCobra: string | null
  desde: string | null
  alMesCent: number
  /** Cómo se llegó al precio: 'Tarifa', 'Precio propio'… (origenDelPrecio de G04), o null. */
  precio: ReturnType<typeof origenDelPrecio>
}
export interface CuotasContratado { filas: CuotaFila[]; totalCent: number; conTarifa: number }

const INTERVALO: Record<string, [string, string]> = { monthly: ['mensual', 'meses'], weekly: ['semanal', 'semanas'], yearly: ['anual', 'años'] }

export function comoSeCobra(p: PeriodoSuscripcion | undefined, proximoCobro: string | null): string | null {
  if (!p || !p.intervalo) return null
  const base = INTERVALO[p.intervalo]
  if (!base) return null
  const cada = p.cada && p.cada > 1 ? `cada ${p.cada} ${base[1]}` : base[0]
  const dia = proximoCobro && /^\d{4}-\d{2}-\d{2}/.test(proximoCobro) ? Number(proximoCobro.slice(8, 10)) : null
  return dia ? `${cada} · día ${dia}` : cada
}

/**
 * Las cuotas de la tarjeta «Cuotas»: UNA FILA POR SUSCRIPCIÓN ACTIVA de GoCardless, que es exactamente el conjunto que
 * suma `resumenCobros().pagaAlMes` (la cifra «Paga al mes»). Por eso el Total de la tarjeta y esa cifra no pueden diferir:
 * se prueba en fichaGestoriaFD5.test.ts con los mismos datos inventados.
 */
export function cuotasDe(d: DatosCobros, m: ModeloFicha | null, periodos: PeriodoSuscripcion[]): CuotasContratado {
  const servicioDe = new Map<string, string>()
  for (const l of d.lineas) {
    if (l.baja_el || !l.suscripcion_gc_id || !l.servicio_id) continue
    const n = d.servicios.get(l.servicio_id)
    if (n && !servicioDe.has(l.suscripcion_gc_id)) servicioDe.set(l.suscripcion_gc_id, n)
  }
  const per = new Map(periodos.map((p) => [p.gcId, p]))
  const filas: CuotaFila[] = d.suscripciones
    .filter((s) => s.estado === 'active')
    .map((s): CuotaFila => {
      const servicio = servicioDe.get(s.gc_id) ?? (s.nombre?.trim() || 'Suscripción')
      const g4 = m?.servicios.find((x) => x.texto === servicio)
      const o0 = g4 ? origenDelPrecio(g4.detalle) : null
      // En la ficha el rojo es solo deuda: «Sin precio» es un aviso, ámbar.
      const o = o0 && o0.tono === 'rojo' ? { ...o0, tono: 'ambar' as const } : o0
      const resto = g4 ? g4.detalle.split(' · ').slice(o ? 1 : 0).join(' · ').trim() : ''
      return { gcId: s.gc_id, servicio, detalle: resto || null, comoSeCobra: comoSeCobra(per.get(s.gc_id), s.proximo_cobro_fecha), desde: s.inicio, alMesCent: aCent(s.al_mes), precio: o }
    })
    .sort((a, b) => b.alMesCent - a.alMesCent || a.servicio.localeCompare(b.servicio, 'es'))
  return { filas, totalCent: filas.reduce((t, f) => t + f.alMesCent, 0), conTarifa: filas.filter((f) => f.precio?.texto === 'Tarifa').length }
}

/** Lo que debe decir la barra de «Contratado» y que `Paga al mes` repite: mismo origen (resumenCobros). */
export function resumenContratado(d: DatosCobros | null): string | null {
  if (!d) return null
  const r = resumenCobros(d)
  if (r.pagaAlMes === null) return null
  const alMesCent = aCent(r.pagaAlMes)
  return `${r.activas} ${r.activas === 1 ? 'cuota' : 'cuotas'} · ${euros(alMesCent / 100)}/mes`
}

// ── Contratado · Trabajos sueltos ─────────────────────────────────────────────────────────────────────────────────────

export interface FilaSuelta { id: string; trabajo: string; desde: string; importeCent: number }
export interface LineaSueltaBruta { id: string; servicio_id: string | null; detalle: string | null; importe_propio: number | string | null; desde: string }

/** conta_linea con tipo = 'suelto' del año (la base obliga a detalle e importe propio en estas líneas). Más reciente primero. */
export function sueltosDe(lineas: LineaSueltaBruta[], servicios: Map<string, string>, anio: number): FilaSuelta[] {
  return lineas
    .filter((l) => l.desde.startsWith(`${anio}-`))
    .map((l) => ({ id: l.id, trabajo: l.detalle?.trim() || (l.servicio_id ? servicios.get(l.servicio_id) : null) || 'Trabajo suelto', desde: l.desde, importeCent: aCent(l.importe_propio) }))
    .sort((a, b) => (a.desde < b.desde ? 1 : a.desde > b.desde ? -1 : a.trabajo.localeCompare(b.trabajo, 'es')))
}

// ── Cobros y facturas ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface EstadoCobros { tono: 'bien' | 'mal'; texto: string; debeCent: number }

/** «al día» / «debe 120,00 €»: SALE DE `fila.debeCent` (G04), la misma cifra que «Debe» de arriba. Sin cobros leídos: null. */
export function estadoCobros(m: ModeloFicha | null): EstadoCobros | null {
  if (!m) return null
  const debeCent = Math.round(m.fila.debeCent)
  return debeCent > 0
    ? { tono: 'mal', debeCent, texto: `debe ${euros(debeCent / 100)}` }
    : { tono: 'bien', debeCent: 0, texto: 'al día' }
}

export interface BarraMes { clave: string; etiqueta: string; corta: string; cobradoCent: number; devueltoCent: number; recibos: number; devueltos: number; /** Antes del primer recibo leído de GoCardless: no es «cero», es que no hay datos. */ sinDatos: boolean }

/** AAAA-MM de «hoy» menos n meses. */
function restarMeses(clave: string, n: number): string {
  const [a, m] = clave.split('-').map(Number)
  const t = a * 12 + (m - 1) - n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

/**
 * Cobrado por mes, 12 meses SEGUIDOS hasta el mes de `hoy` (los meses sin cobro salen vacíos: una barra a cero es un dato).
 * Los importes salen de `cobradoPorMes` (modeloCobros), los mismos que pinta la cifra «Debe» en sus barritas.
 */
export function barrasPorMes(m: ModeloFicha | null, hoy: string, meses = 12): BarraMes[] {
  const hechos = new Map<string, MesCobrado>((m ? cobradoPorMes(m.cobros, 240) : []).map((x) => [x.clave, x]))
  const devueltosDe = new Map<string, number>()
  for (const c of m?.cobros ?? []) {
    if (c.tono !== 'mal') continue
    const mm = /^(\d{1,2}) ([a-zñ]{3}) (\d{4})$/.exec(c.fecha.trim().toLowerCase())
    const i = mm ? MESES_CORTOS.indexOf(mm[2]) : -1
    if (!mm || i < 0) continue
    const k = `${mm[3]}-${String(i + 1).padStart(2, '0')}`
    devueltosDe.set(k, (devueltosDe.get(k) ?? 0) + 1)
  }
  const primero = [...hechos.keys()].sort()[0] ?? null
  const actual = hoy.slice(0, 7)
  const out: BarraMes[] = []
  for (let i = meses - 1; i >= 0; i--) {
    const k = restarMeses(actual, i)
    const h = hechos.get(k)
    const mi = Number(k.slice(5, 7)) - 1
    out.push({ clave: k, etiqueta: `${MESES_LARGOS[mi]} ${k.slice(0, 4)}`, corta: MESES_CORTOS[mi], cobradoCent: h ? aCent(h.cobrado) : 0, devueltoCent: h ? aCent(h.devuelto) : 0, recibos: h?.recibos ?? 0, devueltos: devueltosDe.get(k) ?? 0, sinDatos: primero !== null && k < primero })
  }
  return out
}

/** «desde may 2026» si los primeros meses no tienen datos; si no, «últimos 12 meses». */
export function subBarras(b: BarraMes[]): string {
  const i = b.findIndex((x) => !x.sinDatos)
  if (i <= 0) return 'últimos 12 meses'
  return `desde ${b[i].corta} ${b[i].clave.slice(0, 4)}`
}

export const pieBarras = (b: BarraMes[]): string => {
  const r = b.reduce((t, x) => t + x.recibos, 0)
  const d = b.reduce((t, x) => t + x.devueltos, 0)
  return `${r} ${r === 1 ? 'recibo' : 'recibos'} · ${d} ${d === 1 ? 'devuelto' : 'devueltos'}`
}

// ── Cómo paga ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface MandatoBruto { estado: string | null; referencia: string | null; banco: string | null; cuenta_pais: string | null; cuenta_final: string | null }

/** IBAN tapado: nunca el número entero (en la base solo hay el final). «ES •••• 4821». */
export function ibanTapado(pais: string | null, final: string | null): string | null {
  const f = (final ?? '').replace(/\s/g, '')
  if (!f) return null
  return `${(pais ?? '').toUpperCase() || 'IBAN'} •••• ${f.slice(-4)}`
}

export const FORMA: Record<string, string> = { gocardless: 'Domiciliación (GoCardless)', transferencia: 'Transferencia', tarjeta: 'Tarjeta', efectivo: 'Efectivo' }

/** Días del mes en que se carga: los de las suscripciones activas con próximo cobro, sin repetir y en orden. */
export function diasDeCargo(d: DatosCobros | null): number[] {
  if (!d) return []
  const dias = d.suscripciones.filter((s) => s.estado === 'active' && s.proximo_cobro_fecha).map((s) => Number((s.proximo_cobro_fecha as string).slice(8, 10)))
  return [...new Set(dias)].filter((x) => x >= 1 && x <= 31).sort((a, b) => a - b)
}

export const textoDias = (dias: number[]): string | null => (dias.length ? `día ${dias.join(' y ')}` : null)

/** El mes de los «Próximos cargos»: suma de los del mes del primer cargo (el total que se enseña al pie). */
export function totalProximosCent(cargos: { fecha: string; importe: number }[]): { cent: number; mes: string | null; etiqueta: string | null } {
  if (!cargos.length) return { cent: 0, mes: null, etiqueta: null }
  const mes = cargos[0].fecha.slice(0, 7)
  return { cent: cargos.filter((c) => c.fecha.startsWith(mes)).reduce((t, c) => t + aCent(c.importe), 0), mes, etiqueta: `${MESES_LARGOS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}` }
}

// ── Facturas ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface FacturaFila { clave: string; origen: 'Cegid' | 'Sumied'; numero: string; fecha: string | null; mes: string | null; conceptos: string | null; totalCent: number }

export interface FacturaCegidBruta { company_id: string; ejercicio: number; serie: string; codigo: number; fecha_cegid: number | null; total: number | string | null; lineas: unknown; leido_at: string }
export interface FacturaSumiedBruta { id: string; number_text: string | null; issue_date: string; total: number | string | null; doc_type: string }

/** `fecha_cegid` es un entero AAAAMMDD (así lo leen ya las migraciones R23m/A05). Fuera de rango: sin fecha, no se inventa. */
export function fechaDeCegid(n: number | null): string | null {
  if (n === null || !Number.isFinite(n) || n < 19000101 || n > 29991231) return null
  const t = String(n)
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`
}

/** Conceptos de las líneas tal cual las guarda la lectura de Cegid (details): tituloConcepto o texto. */
export function conceptosDe(lineas: unknown): string | null {
  if (!Array.isArray(lineas)) return null
  const t = lineas
    .map((l) => (l && typeof l === 'object' ? String((l as Record<string, unknown>).tituloConcepto ?? (l as Record<string, unknown>).texto ?? '').trim() : ''))
    .filter(Boolean)
  const unicos = [...new Set(t)]
  return unicos.length ? unicos.join(' · ') : null
}

export function facturasDe(cegid: FacturaCegidBruta[], sumied: FacturaSumiedBruta[]): FacturaFila[] {
  const a: FacturaFila[] = cegid.map((f) => {
    const fecha = fechaDeCegid(f.fecha_cegid)
    return { clave: `c-${f.company_id}-${f.ejercicio}-${f.serie}-${f.codigo}`, origen: 'Cegid', numero: `${f.ejercicio}/${f.serie}/${f.codigo}`, fecha, mes: fecha?.slice(0, 7) ?? null, conceptos: conceptosDe(f.lineas), totalCent: aCent(f.total) }
  })
  const b: FacturaFila[] = sumied.map((f) => ({ clave: `s-${f.id}`, origen: 'Sumied', numero: f.number_text ?? 'Sin número', fecha: f.issue_date, mes: f.issue_date.slice(0, 7), conceptos: f.doc_type === 'rectificativa' ? 'Factura rectificativa' : null, totalCent: aCent(f.total) }))
  return [...a, ...b].sort((x, y) => ((y.fecha ?? '') < (x.fecha ?? '') ? -1 : (y.fecha ?? '') > (x.fecha ?? '') ? 1 : x.numero.localeCompare(y.numero, 'es')))
}

/** Pulsar una barra filtra Facturas a ese mes. Sin mes: todas. (El corte «Ver las N» lo hace la tabla; aquí nada se esconde.) */
export const facturasDelMes = (f: FacturaFila[], mes: string | null): FacturaFila[] => (mes ? f.filter((x) => x.mes === mes) : f)

/** «leído el 10/12», con la hora de Madrid. null si nunca se leyó. */
export function leidoEl(instante: string | null): string | null {
  if (!instante) return null
  const d = diaMadridDe(instante)
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`
}

/** Cegid sin leer más de 48 h: «leído hace 3 días» (ámbar). null si está al día o no hay lectura. */
export function lecturaAntigua(instante: string | null, ahora: Date): string | null {
  if (!instante) return null
  const horas = (ahora.getTime() - new Date(instante).getTime()) / 3_600_000
  if (!(horas > 48)) return null
  const dias = Math.floor((new Date(diaMadridDe(ahora)).getTime() - new Date(diaMadridDe(instante)).getTime()) / 86_400_000)
  return `leído hace ${dias} ${dias === 1 ? 'día' : 'días'}`
}
