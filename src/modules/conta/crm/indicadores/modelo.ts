// src/modules/conta/crm/indicadores/modelo.ts
//
// IND0 · Indicadores del despacho, fase 0 (docs/conta/despacho/indicadores_diseno_v2.md §5.2 y §3; maqueta
// indicadores_maqueta_v2.html, vista «panel»). Núcleo puro: lo que devuelve conta_desp_indicadores, convertido en lo
// que pinta la pantalla. Sin historia no hay cero: «Sin serie todavía» y lo que falta. Cada semáforo, con su umbral.
// Se prueba sin navegador (tests/unit/modules/conta/crm/indicadores.test.ts).

export type Estado = 'bien' | 'vigilar' | 'fuera'
export type Marca = 'A' | 'B' | 'R'

interface Cuenta { n: number; eur: number }
export interface Puente { altas: Cuenta; subidas: Cuenta; bajadas: Cuenta; bajas: Cuenta }
interface C3Detalle { perdidos: number; base: number; eur: number; eur_base: number }
interface K2Detalle { cargado: number; devuelto: number; recibos: number; cobros: number }
export interface PuntoSerie { mes: string; c1: number | null; c3: number | null; c5: number | null; k2: number | null }

export interface Indicadores {
  mes: string
  calculado_at: string
  meses_de_historia: number
  historia_desde: string | null
  serie: PuntoSerie[]
  c1: { valor: number | null; clientes: number; anterior: number | null; anio_anterior: number | null; crec_anual_pct: number | null; puente: Puente | null; estado: Estado | null; umbral: string }
  c3: { valor: number | null; detalle: C3Detalle | null; anterior: C3Detalle | null; anio_anterior: C3Detalle | null; falta: string | null; umbral: string }
  c5: { valor: number | null; pct_ingresos: number | null; meses: number; sin_ficha?: { clientes: number; eur: number }; anterior: number | null; anio_anterior: number | null; falta: string | null; umbral: string }
  r0: { ingresos: number | null; coste: number | null; margen: number | null; pct: number | null; objetivo: number; estado: Estado | null; falta: string | null; umbral: string }
  r2: { valor: number | null; clientes: number | null; eur_mes: number | null; pct: number | null; variante: string; falta: string | null; umbral: string }
  s1: { mes: string; vencen: number; en_plazo: number; fuera_de_plazo: number; sin_justificante: number; vencidas_sin_presentar: number; por_venir: number; desde: string | null; incompleto?: boolean; umbral: string }
  k2: { valor: number | null; detalle: K2Detalle | null; anterior: K2Detalle | null; anio_anterior: K2Detalle | null; falta: string | null; umbral: string }
  /** INDCR · Cómo se mide la cuota (conceptos fijos de la ficha de hoy) y lo facturado del mes por fuente. */
  cuota?: { definicion: string; sin_ficha: number; sin_ficha_eur?: number; origen?: OrigenCuota; ingresos_mes?: { diezrec: number; sumied: number; clientes: number; sin_ficha: number; sin_ficha_eur?: number } }
  avisos: {
    concentracion: { top1_pct?: number; top10_pct?: number; salta?: boolean; mayores?: { cliente: string; nombre: string | null; eur: number; pct: number }[]; umbral: string }
    deuda_60: { corte?: string; mas_60_cent: number; mas_60_clientes: number; viva_cent: number; salta: boolean; umbral: string }
    dias_cobro: { dias: number | null; salta: boolean | null; umbral: string }
  }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const partes = (iso: string) => { const [a, m] = iso.slice(0, 10).split('-').map(Number); return { a, m } }

/** «Noviembre 2026». */
export function nombreMes(iso: string): string { const { a, m } = partes(iso); return `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} ${a}` }
/** «octubre» (el mes anterior) o «nov-2025» (el del año anterior), como la maqueta. */
export function mesAnterior(iso: string): string { const { m } = partes(iso); return MESES[(m + 10) % 12] }
export function mesDelAnioAnterior(iso: string): string { const { a, m } = partes(iso); return `${MESES_CORTOS[m - 1]}-${String(a - 1).slice(2)}` }
/** «noviembre de 2025» (el subtítulo, como la maqueta). */
export function mesDelAnioAnteriorLargo(iso: string): string { const { a, m } = partes(iso); return `${MESES[m - 1]} de ${a - 1}` }
/** «30/11», el corte de la deuda. */
export function diaMes(iso: string): string { return `${iso.slice(8, 10)}/${iso.slice(5, 7)}` }
/** Cuántas de las siete cifras del panel tienen dato (el chip «Ahora · N»). */
export function cifrasConDato(x: Indicadores): number { return (x.c1.valor != null ? 1 : 0) + tarjetas(x).filter((t) => t.valor != null).length }
export function mesCorto(iso: string): string { const { m } = partes(iso); return MESES_CORTOS[m - 1] }

/** El primer día de un mes, desplazado n meses (n negativo, hacia atrás). */
export function moverMes(iso: string, n: number): string {
  const { a, m } = partes(iso)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}

const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: true })
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** 48.920 (con el punto de miles también en cuatro cifras, como la maqueta). */
export function miles(n: number): string { const s = nf0.format(Math.round(n)); return Math.abs(n) >= 1000 && Math.abs(n) < 10000 && !s.includes('.') ? s.replace(/^(-?\d)(\d{3})$/, '$1.$2') : s }
export const euros = (n: number) => `${miles(n)} €`
export const pct = (n: number) => `${nf1.format(n)} %`
/** Con signo y el menos tipográfico: «+875 €», «−95 €». */
export function conSigno(n: number, unidad: '€' | '%' | 'pp' | '' = '€'): string {
  const v = unidad === '%' || unidad === 'pp' ? nf1.format(Math.abs(n)) : miles(Math.abs(n))
  return `${n < 0 ? '−' : '+'}${v}${unidad ? ` ${unidad}` : ''}`
}

export const SIN_SERIE = 'Sin serie todavía'

/** INDCP · Cómo se mide la cuota (coordinadora, 19/12): la ficha o, sin ficha, el patrón de 3 de los 4 meses anteriores. */
export const PEGA_CUOTA = 'La cuota es lo que casa con los conceptos fijos de la ficha (los de hoy) o, sin ficha, lo facturado en 3 de los 4 meses anteriores. Un alta entra al completar el patrón; hasta entonces cuenta como no recurrente.'

/** INDCR · El aviso «En pruebas» se queda hasta que noviembre cuadre con lo emitido en QBO, y dice qué falta. */
export const AVISO_PRUEBAS = 'La cuota sale de la ficha de cada cliente o, sin ficha, del patrón de 3 de los 4 meses anteriores, y suma lo emitido desde Sumied. Falta comprobarla con QBO (cuadre al céntimo, ficha frente a patrón, lo sin clasificar y la estabilidad); hasta entonces, las cifras de cuota son provisionales. Las de cobro (devoluciones, deuda y días de cobro) sí son fiables.'

/** INDCP · Lo facturado en el mes por origen (_conta_desp_ind_lineas): la cuota y, fuera de ella, cada clase. */
export interface OrigenCuota { ficha: number; patron: number; extra: number; alta: number; puntual: number; sin_clasificar: number }

/** INDCP · De dónde sale la cuota del mes y qué queda fuera, para auditarla. Solo las partes con importe. */
export function origenCuota(x: Pick<Indicadores, 'cuota'>): string {
  const o = x.cuota?.origen
  if (!o) return ''
  const dentro = [o.ficha ? `${euros(o.ficha)} de la ficha` : '', o.patron ? `${euros(o.patron)} por patrón` : ''].filter(Boolean)
  const fuera = [o.alta ? `${euros(o.alta)} de altas en espera` : '', o.puntual ? `${euros(o.puntual)} puntual` : '',
    o.extra ? `${euros(o.extra)} de extras de ficha` : '', o.sin_clasificar ? `${euros(o.sin_clasificar)} sin clasificar` : ''].filter(Boolean)
  if (!dentro.length && !fuera.length) return ''
  const y = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0])
  return ` Este mes, la cuota: ${dentro.length ? y(dentro) : 'nada'}${fuera.length ? `; fuera de ella, ${y(fuera)}` : ''}.`
}

/** INDCR · En C5: lo de los clientes sin conceptos fijos en los 12 meses, para que no infle lo no recurrente en silencio. */
export function sinFichaC5(c5: Indicadores['c5']): string {
  const s = c5.sin_ficha
  if (!s || s.clientes <= 0) return ''
  return ` · ${euros(s.eur)} de ${s.clientes} ${s.clientes === 1 ? 'cliente' : 'clientes'} sin ficha`
}

export interface Tarjeta {
  id: 'C3' | 'C5' | 'R0' | 'R2' | 'S1' | 'K2'
  bloque: string; nombre: string; sub: string; marca: Marca
  valor: string | null; unidad: string
  estado: Estado | null; objetivo: string; umbral: string
  serie: number[] | null
  deltas: string[]
  falta: string | null
}

const sinNulos = (xs: (number | null)[]): number[] | null => {
  const v = xs.filter((x): x is number => x != null)
  return v.length >= 2 ? v : null
}

function estadoPorTramos(v: number | null, verdeHasta: number, ambarHasta: number): Estado | null {
  if (v == null) return null
  return v <= verdeHasta ? 'bien' : v <= ambarHasta ? 'vigilar' : 'fuera'
}

const pctDe = (d: C3Detalle | null) => (d && d.base ? (100 * d.perdidos) / d.base : null)
const pctK2 = (d: K2Detalle | null) => (d && d.cargado ? (100 * d.devuelto) / d.cargado : null)

/** Las seis tarjetas del panel del primer año, en el orden de la maqueta (C3, C5, R0, R2, S1, K2). */
export function tarjetas(x: Indicadores): Tarjeta[] {
  const ant = mesAnterior(x.mes), anio = mesDelAnioAnterior(x.mes)
  const dPP = (a: number | null, b: number | null, cuando: string) => (a != null && b != null ? `${conSigno(a - b, 'pp')} vs ${cuando}` : null)
  const dEur = (a: number | null, b: number | null, cuando: string) => (a != null && b != null ? `${conSigno(a - b)} vs ${cuando}` : null)
  const s = x.s1
  const s1Fuera = s.fuera_de_plazo + s.vencidas_sin_presentar
  const k2 = x.k2.valor
  return [
    {
      id: 'C3', bloque: 'Crecimiento', nombre: 'Pérdida de clientes', sub: '12 meses · en clientes y en €', marca: 'A',
      valor: x.c3.valor != null ? pct(x.c3.valor) : null,
      unidad: x.c3.detalle ? `${x.c3.detalle.perdidos} de ${x.c3.detalle.base} · ${pct(x.c3.detalle.eur_base ? (100 * x.c3.detalle.eur) / x.c3.detalle.eur_base : 0)} de la cuota` : '',
      estado: estadoPorTramos(x.c3.valor, 10, 12.5), objetivo: '≤ 10 %', umbral: x.c3.umbral,
      serie: sinNulos(x.serie.map((p) => p.c3)),
      deltas: [dPP(x.c3.valor, pctDe(x.c3.anterior), ant), dPP(x.c3.valor, pctDe(x.c3.anio_anterior), anio)].filter((d): d is string => !!d),
      falta: x.c3.falta,
    },
    {
      id: 'C5', bloque: 'Crecimiento', nombre: 'Ingresos no recurrentes', sub: 'renta y extras · 12 meses', marca: 'A',
      valor: x.c5.valor != null ? euros(x.c5.valor) : null,
      unidad: x.c5.pct_ingresos != null ? `${pct(x.c5.pct_ingresos)} de los ingresos${sinFichaC5(x.c5)}` : '',
      estado: x.c5.pct_ingresos == null ? null : x.c5.pct_ingresos < 25 ? 'bien' : 'vigilar', objetivo: '< 25 %', umbral: x.c5.umbral,
      serie: sinNulos(x.serie.map((p) => p.c5)),
      deltas: [dEur(x.c5.valor, x.c5.anterior, ant), dEur(x.c5.valor, x.c5.anio_anterior, anio)].filter((d): d is string => !!d),
      falta: x.c5.falta,
    },
    {
      id: 'R0', bloque: 'Rentabilidad', nombre: 'Margen', sub: '12 meses móviles', marca: 'A',
      valor: x.r0.pct != null ? pct(x.r0.pct) : null,
      unidad: x.r0.margen != null ? `${euros(x.r0.margen)} · coste escrito a mano` : '',
      estado: x.r0.estado, objetivo: `objetivo ${miles(x.r0.objetivo)} %`, umbral: x.r0.umbral,
      serie: null,
      deltas: x.r0.ingresos != null ? [`Ingresos ${euros(x.r0.ingresos)}`, x.r0.coste != null ? `Coste ${euros(x.r0.coste)}` : 'Coste sin escribir'] : [],
      falta: x.r0.falta,
    },
    {
      id: 'R2', bloque: 'Rentabilidad', nombre: 'Cuotas sin revisar', sub: '24 meses sin tocar', marca: 'A',
      valor: x.r2.valor != null && x.r2.pct != null ? `${x.r2.valor} · ${pct(x.r2.pct).replace(',0 %', ' %')}` : null,
      unidad: x.r2.eur_mes != null ? `${euros(x.r2.eur_mes)}/mes de cuota sin tocar` : '',
      estado: estadoPorTramos(x.r2.pct, 9.999, 20), objetivo: '< 10 %', umbral: x.r2.umbral,
      serie: null,
      deltas: x.r2.clientes != null ? [`de ${x.r2.clientes} clientes con cuota`, 'el IPC llega en la fase 1'] : [],
      falta: x.r2.falta,
    },
    {
      id: 'S1', bloque: 'Servicio', nombre: 'Plazos con justificante', sub: `CSV con fecha ≤ plazo · ${MESES[partes(s.mes).m - 1]}`, marca: 'A',
      valor: s.vencen ? `${s.en_plazo} de ${s.vencen}` : null,
      unidad: s.vencen ? [s.sin_justificante ? `${s.sin_justificante} sin CSV` : '', s.vencidas_sin_presentar ? `${s.vencidas_sin_presentar} ${s.vencidas_sin_presentar === 1 ? 'vencido' : 'vencidos'} sin presentar` : '', s.fuera_de_plazo ? `${s.fuera_de_plazo} ${s.fuera_de_plazo === 1 ? 'presentado' : 'presentados'} fuera de plazo` : '', s.por_venir ? `${s.por_venir} con plazo por venir` : ''].filter(Boolean).join(' · ') || 'todas en plazo' : '',
      estado: !s.vencen ? null : s1Fuera ? 'fuera' : s.sin_justificante ? 'vigilar' : 'bien', objetivo: s.vencen ? `objetivo ${s.vencen} de ${s.vencen}` : 'todas', umbral: s.umbral,
      serie: null,
      // Si los modelos entraron en Sumied con el mes ya empezado, la tarjeta lo dice: ese mes no está entero.
      deltas: s.incompleto
        ? [s.desde ? `Mes incompleto: modelos en Sumied desde el ${diaMes(s.desde)}` : 'Mes incompleto: aún no hay modelos en Sumied']
        : [s.desde ? `modelos desde el ${diaMes(s.desde)}` : 'aún sin modelos', 'sin comparación'],
      falta: s.vencen ? null : `Ningún modelo vence en ${MESES[partes(s.mes).m - 1]}`,
    },
    {
      id: 'K2', bloque: 'Caja', nombre: 'Devoluciones', sub: 'cuota devuelta ÷ cargada', marca: 'A',
      valor: k2 != null ? pct(k2) : null,
      unidad: x.k2.detalle ? `${x.k2.detalle.recibos} recibos · ${euros(x.k2.detalle.devuelto)}` : '',
      estado: estadoPorTramos(k2, 1.999, 3), objetivo: '< 2 %', umbral: x.k2.umbral,
      serie: sinNulos(x.serie.map((p) => p.k2)),
      deltas: [dPP(k2, pctK2(x.k2.anterior), ant), dPP(k2, pctK2(x.k2.anio_anterior), anio)].filter((d): d is string => !!d),
      falta: x.k2.falta,
    },
  ]
}

/** El puente del mes, con el ancho de cada barra relativo a la mayor (como la maqueta). */
export function filasDelPuente(p: Puente | null): { et: string; n: number; eur: number; ancho: number; resta: boolean }[] | null {
  if (!p) return null
  const filas = [
    { et: 'Altas', ...p.altas, resta: false }, { et: 'Subidas', ...p.subidas, resta: false },
    { et: 'Bajadas', ...p.bajadas, resta: true }, { et: 'Bajas', ...p.bajas, resta: true },
  ]
  const max = Math.max(1, ...filas.map((f) => Math.abs(f.eur)))
  return filas.map((f) => ({ ...f, ancho: Math.round((100 * Math.abs(f.eur)) / max) }))
}

/** Lo que llega después (§5.2), con lo que le falta, cuándo y cuántos meses lleva de los que necesita. */
export interface Despues { nombre: string; falta: string; cuando: string; llevados: number; necesarios: number }
export const LLEGAN_DESPUES: readonly Despues[] = [
  { nombre: 'Cuota por persona', falta: 'Plantilla del despacho en Sumied', cuando: 'feb 2027', llevados: 0, necesarios: 3 },
  { nombre: 'Respuesta en 1 día · Atrasos', falta: 'Tres meses de CRM (desde dic 2026)', cuando: 'mar 2027', llevados: 1, necesarios: 3 },
  { nombre: 'Carga prevista', falta: 'Pesos y obligaciones por cliente (fase 1)', cuando: 'mar 2027', llevados: 0, necesarios: 1 },
  { nombre: 'Trabajo que aporta poco a la estructura', falta: 'Pesos y volumen (fase 1) y sensibilidad < 15 %', cuando: 'abr 2027', llevados: 0, necesarios: 3 },
  { nombre: 'Extras facturados', falta: 'Marca «se factura aparte» en las plantillas (fase 1)', cuando: 'abr 2027', llevados: 0, necesarios: 1 },
  { nombre: 'Cierre del mes', falta: 'La pantalla del cierre, con su coste guardado (fase 2)', cuando: 'fase 2', llevados: 0, necesarios: 1 },
  { nombre: 'Incidencias por error propio', falta: 'Causa obligatoria y seis meses de datos (fase 2)', cuando: 'sep 2027', llevados: 0, necesarios: 6 },
]

/** Los avisos que saltan (regla 7: el panel los enseña todos; salta = el que interrumpiría en el cierre). */
export function avisos(x: Indicadores): { id: string; titulo: string; texto: string; umbral: string; salta: boolean | null }[] {
  const c = x.avisos.concentracion, d = x.avisos.deuda_60, k = x.avisos.dias_cobro
  const mayor = c.mayores?.[0]
  return [
    {
      id: 'concentracion', titulo: 'Concentración', umbral: c.umbral, salta: c.salta ?? null,
      texto: c.top1_pct != null && mayor ? `El mayor cliente es el ${pct(c.top1_pct)} de la cuota (${mayor.nombre ?? `cliente ${mayor.cliente}`}); los diez mayores, el ${pct(c.top10_pct ?? 0)}.` : `${SIN_SERIE}: no hay cuota del mes.`,
    },
    {
      id: 'deuda_60', titulo: 'Deuda de más de 60 días', umbral: d.umbral, salta: d.salta,
      texto: `${d.mas_60_cent > 0 ? `${euros(d.mas_60_cent / 100)} de ${d.mas_60_clientes} ${d.mas_60_clientes === 1 ? 'cliente' : 'clientes'}` : 'Ninguna'}${d.corte ? ` a ${diaMes(d.corte)}` : ''}.`,
    },
    {
      id: 'dias_cobro', titulo: 'Días de cobro', umbral: k.umbral, salta: k.salta,
      texto: k.dias != null ? `La deuda viva${d.corte ? ` a ${diaMes(d.corte)}` : ''} equivale a ${nf1.format(k.dias)} días de facturación (${euros(d.viva_cent / 100)} con IVA).` : `${SIN_SERIE}: hacen falta 12 meses de facturación de DiezREC.`,
    },
  ]
}

/** Los costes de R0 que se escriben a mano (fase 0: viven en este navegador; la fase 2 los guarda en el cierre). */
export interface Coste { personal: number | null; estructura: number | null; objetivo: number }
export const COSTE_VACIO: Coste = { personal: null, estructura: null, objetivo: 25 }
export function leerCoste(texto: string | null): Coste {
  try {
    const j = JSON.parse(texto ?? '') as Partial<Coste>
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
    return { personal: num(j.personal), estructura: num(j.estructura), objetivo: num(j.objetivo) ?? 25 }
  } catch { return COSTE_VACIO }
}
