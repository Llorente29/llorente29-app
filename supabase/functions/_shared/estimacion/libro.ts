// supabase/functions/_shared/estimacion/libro.ts  (CN2a, 18/12: mudado desde src/modules/conta/estimacion/libro.ts sin cambiar nada; src lo reexporta)
//
// AUT1 (13/12) · Los libros de ingresos y de gastos de un autónomo en estimación, como los «Libros contables» de ERP10
// (Listados › Ingresos / Gastos): una fila por factura emitida o recibida y por cada línea de otro ingreso / otro gasto,
// con su actividad y su GRUPO, por trimestre —«Acumulado al trimestre» (desde el 1 de enero) o «Solo el trimestre»— y
// los totales por grupo. De los mismos apuntes saldrá el 130 (siguiente encargo).
//
// El grupo de una factura, en este orden (el primero que haya):
//   1. el que le ha puesto una persona (conta_estimacion_grupo);
//   2. el de su serie, si la serie tiene uno (conta_erp10_libro_ingresos.grupos: «3» → 07), como sale hoy a ERP10;
//   3. el de su actividad (company_activity.income_group / expense_group);
//   4. el de todas las series («*» de conta_erp10_libro_ingresos), para emitidas;
//   5. ninguno: la fila sale igual, «Sin grupo», en rojo, y cuenta aparte (regla 7: nunca se esconde una fila).
// AUT1b: una expedida de Facturación es una venta ya emitida y entra sola, con el grupo de 2–4 (Julio, 13/12 11:08). Una
// RECIBIDA (gasto) es una PROPUESTA hasta que alguien la GUARDA (1): no sale como anotación; se cuenta, con su base, y el
// libro lo dice con su enlace para revisarlas (no se esconden: tienen su pantalla).
//
// GRP1 (14/12) · Una factura guardada puede ir REPARTIDA EN VARIOS GRUPOS, como en ERP10 (conta_estimacion_linea): cada
// línea es una anotación del libro con su grupo, su base, su I.V.A. y su retención, y todas juntas suman la factura (el
// total de la factura no cambia: la última línea se queda con lo que falte, p. ej. los suplidos). Con una sola línea, la
// factura entera, como siempre.
//
// ACT1 (14/12) · La ACTIVIDAD de una factura sin actividad guardada ya no es «la principal»: sale de los criterios de Julio
// (actividad.ts: lo facturado, la serie, una sola activa, el historial o el concepto). Si nada decide, «Actividad por
// asignar» (actividadId null): la anotación sale igual y cuenta en el 130 (que es del conjunto de las actividades), y el libro
// cuenta cuántas hay para avisar delante del 130. Lo guardado y lo traído de ERP10 se respeta tal cual.
//
// Importes en céntimos. Puro: sin red ni base.

import { actividadDeFactura, claveTercero, historialDe, type ContextoActividad, type ResolucionActividad } from './actividad.ts'

export type TipoLibro = 'ingresos' | 'gastos'
export type Trimestre = 1 | 2 | 3 | 4
export type ModoTrimestre = 'acumulado' | 'trimestre'

export interface Grupo { codigo: string; descripcion: string; tipoOficial: string; casilla130: string | null; noComputa: boolean }

export interface ActividadLibro {
  id: string; numero: number | null; descripcion: string; grupoIngresos: string | null; grupoGastos: string | null
  /** ACT1 · Para decidir la actividad de una factura: profesional o empresarial, y desde y hasta cuándo está activa. */
  kind?: string | null; inicio?: string | null; fin?: string | null
}

/** Una anotación del libro: una factura o una línea de un otro ingreso / gasto. */
export interface Anotacion {
  /** emitida, recibida, otro (con el id del documento o del apunte). BIE1: amortizacion (calculada desde Inmovilizado) y personal. */
  origen: 'emitida' | 'recibida' | 'otro' | 'amortizacion' | 'personal' | 'existencias'
  id: string
  fecha: string
  numero: string
  tercero: string
  nif: string
  actividadId: string | null
  grupo: string | null
  /** De dónde sale el grupo, en palabras («a mano», «de la serie 3», «de la actividad»…). */
  grupoDe: string
  concepto: string
  base: number
  iva: number
  retencion: number
  total: number
  /** GRP1 · Una línea de una factura repartida en varios grupos: cuál de cuántas. */
  parte?: { i: number; n: number }
  /** CUA1 (18/12) · Los suplidos de una emitida (fuera de la base y del I.V.A.): ERP10 los cuenta como ingreso en la casilla 01 del 130
   *  («Otros ingresos» de su libro), y Julio decidió que Sumied igual (regla 1, espejos). En céntimos; en la primera línea si va repartida. */
  suplido?: number
  /** DIF10 (23/12) · El suplido que ERP10 lleva en un grupo que NO computa (el 10): no es ingreso en ningún cálculo; solo sale en el listado de suplidos. */
  suplidoFuera?: number
  /** REQ3 · Una recibida traída de ERP10: lo que ERP10 lleva al gasto si no es su base (base + I.V.A. + recargo que no se deducen). El 130,
   *  la Renta y la cuenta de resultados cuentan esto (computaDe); `base` sigue siendo la base imponible (libro de IVA). En céntimos, con signo. */
  gasto?: number
  /** COM1 · La parte de `gasto` que es el I.V.A. (y el recargo) de la factura: ERP10 la lleva en su propio grupo, el 19 «IVA soportado», y así
   *  sale en los totales por grupo, la Renta (0205) y la cuenta de resultados. En céntimos, con signo. */
  ivaGasto?: number
  /** VEN1 (26/12) · Una emitida traída de ERP10 cuyo I.V.A. repercutido cuenta además como ingreso (quien no deduce): ERP10 lo lleva en el grupo 06
   *  «IVA devengado». Va aparte de `base` y suma en computaDe. El 303 lo declara igual. En céntimos, con signo; en la primera línea si va repartida. */
  ivaIngreso?: number
  /** ACT1 · De dónde sale la actividad, en palabras («guardada», «por la serie 1»…), y el aviso de la retención (criterio 5). */
  actividadDe?: string
  avisoActividad?: string | null
}

export interface FacturaParaLibro {
  id: string
  fecha: string
  numero: string
  serie: string
  tercero: string
  nif: string
  base: number
  iva: number
  retencion: number
  total: number
  concepto: string
  /** El I.V.A. por tipo (hasta 4 líneas, como ERP10), en céntimos; y el % de la retención, si lo hay. */
  ivas?: { pct: number; base: number; cuota: number }[]
  retencionPct?: number | null
  /** AUT1b · De una recibida: cuándo se introdujo y se aprobó, su vencimiento, su pago, su documento y su proveedor. */
  recibida?: {
    introducida: string | null; aprobada: string | null; vence: string | null; pagada: string | null; medio: string | null; documento: string | null; proveedorId: string | null; recargo: number
    /** REC1 · De dónde vino: leída del PDF (Documentos), traída de ERP10 o de Compras; su clave de ERP10 y el nombre del PDF. */
    origen?: 'pdf' | 'erp10' | 'compras'
    erp10?: { ejercicio: number; actividad: number; numero: number } | null
    archivo?: string | null
    /** REC1 · Sin fecha leída: la fecha que se enseña es la del día que llegó, y no se puede guardar hasta ponerla. */
    sinFecha?: boolean
    /** PRO1 · La casilla «Prorrata I.V.A.» de Sumied (con prorrata especial, deduce el % del año en el 303). */
    prorrata?: boolean
  }
  /** IMP2 · Una emitida traída de ERP10 (conta_estimacion_emitida): no es factura de Sumied; su clave de ERP10. */
  emitida?: { origen: 'erp10'; erp10: { ejercicio: number; actividad: number; numero: number } }
  /** ACT1 · El concepto de cada línea (para el catálogo) y si la emitió Sumied (una importada, no). */
  conceptos?: string[]
  /** CUA1 · Los suplidos de una emitida, en céntimos (cuentan en la 01 del 130, como en ERP10). */
  suplido?: number
  /** DIF10 · El suplido que no computa (ERP10 lo lleva en un grupo que no computa). Va en este o en `suplido`, nunca en los dos. */
  suplidoFuera?: number
  importada?: boolean
  /** REQ3 · Una recibida traída de ERP10 cuyo gasto en ERP10 no es la base (ImporteGasto): lo que va al gasto, en céntimos, con el signo
   *  de la factura. Una compra de un minorista en recargo: base + I.V.A. + recargo, que no se deducen. El libro de gastos y el 130 cuentan esto. */
  gastoErp10?: number
  /** COM1 · La parte de `gastoErp10` que es su I.V.A., en el grupo 19 de ERP10. En céntimos, con el signo de la factura. */
  ivaGasto?: number
  /** VEN1 · Una emitida traída de ERP10: su I.V.A., si ERP10 lo cuenta como ingreso (grupo 06). En céntimos, con el signo de la factura. */
  ivaIngreso?: number
}

export interface OtroParaLibro {
  id: string
  numero: number
  fecha: string
  actividadId: string | null
  tercero: string
  nif: string
  lineas: { grupo: string; concepto: string; importe: number }[]
}

export interface CobroGuardado { vence: string | null; fecha: string | null; medio: string | null; datos: string | null; importe: number | null; /** REC1 · El cargo del banco que la paga. */ movimiento?: string | null }

/** GRP1 · Una línea de una factura guardada (conta_estimacion_linea), en céntimos y con el signo de su documento en la base. */
export interface LineaGuardada { grupo: string; concepto: string | null; base: number; iva: number; recargo: number; retencion: number }

/**
 * Una factura guardada en los libros: su grupo (el de su primera línea), su actividad, quién y cuándo, su número (AUT1b),
 * su cobro o pago y, desde el GRP1, sus líneas (una, la factura entera; varias, repartida en varios grupos).
 */
export interface GrupoPuesto { grupo: string; actividadId: string | null; quien: string | null; cuando?: string | null; numero?: number | null; cobro?: CobroGuardado; lineas?: LineaGuardada[] }

/** GRP1 · ¿Va repartida en varios grupos? */
export const repartida = (p: GrupoPuesto | undefined): boolean => (p?.lineas?.length ?? 0) > 1

/**
 * GRP1 · Las anotaciones de las líneas de una factura repartida: cada una con su base, su I.V.A. y su retención, con el signo
 * de la factura (un abono de compra guarda sus líneas en positivo y la factura va en negativo), y su total (base + I.V.A.
 * + recargo − retención). La última se queda con lo que falte hasta el total de la factura: la suma es siempre la factura.
 */
export function partesDeFactura(f: Pick<FacturaParaLibro, 'base' | 'total'>, lineas: readonly LineaGuardada[]): { linea: LineaGuardada; base: number; iva: number; retencion: number; total: number }[] {
  const suma = lineas.reduce((s, l) => s + l.base, 0)
  const signo = suma !== 0 && suma === -f.base ? -1 : 1
  let acumulado = 0
  return lineas.map((l, i) => {
    const base = signo * l.base, iva = signo * l.iva, retencion = signo * l.retencion
    const total = i < lineas.length - 1 ? base + iva + signo * l.recargo - retencion : f.total - acumulado
    acumulado += total
    return { linea: l, base, iva, retencion, total }
  })
}

export interface ReglasGrupo {
  /** El grupo por serie de conta_erp10_libro_ingresos («*» el de todas). Solo emitidas. */
  porSerie: Record<string, string>
  /** La actividad de la empresa por defecto (la principal viva). Desde el ACT1 ya no decide la de una factura: solo da el número
   *  de ERP10 de la salida y lo que se propone al escribir a mano un otro ingreso o gasto. */
  actividadPorDefecto: ActividadLibro | null
  /** ACT1 · Lo que decide la actividad de una factura sin actividad guardada (las series y el catálogo con su actividad). Sin
   *  él, solo con las actividades de la empresa (criterio 3). */
  contexto?: ContextoActividad
}

/** ACT1 · ¿La emitió Sumied? Una emitida de Facturación sí; una traída de ERP10, una importada o una recibida, no. */
export const deSumied = (tipo: TipoLibro, f: Pick<FacturaParaLibro, 'emitida' | 'importada' | 'recibida'>): boolean =>
  tipo === 'ingresos' && !f.emitida && !f.importada && !f.recibida

/** ACT1 · El contexto de decisión: el de las reglas o, sin él, solo las actividades (criterio 3). */
export const contextoDe = (r: Pick<ReglasGrupo, 'contexto'>, actividades: readonly ActividadLibro[]): ContextoActividad =>
  r.contexto ?? { actividades, porSerie: {}, catalogo: [] }

/** ACT1 · La actividad propuesta de una factura sin actividad guardada (criterios 1 a 6). */
export function actividadPropuesta(tipo: TipoLibro, f: FacturaParaLibro, ctx: ContextoActividad, historial: ReadonlyMap<string, readonly string[]>): ResolucionActividad {
  return actividadDeFactura({
    tipo, fecha: f.fecha, serie: f.serie || null, conceptos: f.conceptos ?? (f.concepto ? [f.concepto] : []), deSumied: deSumied(tipo, f),
    retencionPct: f.retencionPct ?? null, tercero: claveTercero(f.nif, f.tercero),
  }, ctx, historial)
}

/** ACT1 · Con la actividad por asignar: una actividad «de grupo» si todas las activas en esa fecha comparten el grupo. */
export function actividadParaGrupo(tipo: TipoLibro, fecha: string, actividades: readonly ActividadLibro[]): ActividadLibro | null {
  const activas = actividades.filter((a) => (!a.inicio || a.inicio <= fecha) && (!a.fin || a.fin >= fecha))
  const gs = [...new Set(activas.map((a) => (tipo === 'ingresos' ? a.grupoIngresos : a.grupoGastos)))]
  if (activas.length === 0 || gs.length !== 1 || !gs[0]) return null
  return { id: '', numero: null, descripcion: '', grupoIngresos: tipo === 'ingresos' ? gs[0] : null, grupoGastos: tipo === 'gastos' ? gs[0] : null }
}

/** ACT1 · El historial de las facturas con actividad guardada de verdad (por una persona o traída de ERP10). */
export function historialDeFacturas(facturas: readonly FacturaParaLibro[], puestos: ReadonlyMap<string, GrupoPuesto>): Map<string, string[]> {
  return historialDe(facturas.map((f) => ({ tercero: claveTercero(f.nif, f.tercero), actividadId: puestos.get(f.id)?.actividadId ?? null })))
}

/** El grupo de una factura y de dónde sale. */
export function grupoDeFactura(tipo: TipoLibro, f: Pick<FacturaParaLibro, 'serie'>, puesto: GrupoPuesto | undefined, actividad: ActividadLibro | null, r: Pick<ReglasGrupo, 'porSerie'>): { grupo: string | null; de: string } {
  if (puesto) return { grupo: puesto.grupo, de: puesto.quien ? `guardada (${puesto.quien})` : 'guardada' }
  if (tipo === 'ingresos' && f.serie && r.porSerie[f.serie]) return { grupo: r.porSerie[f.serie], de: `de la serie ${f.serie}` }
  const deAct = tipo === 'ingresos' ? actividad?.grupoIngresos : actividad?.grupoGastos
  if (deAct) return { grupo: deAct, de: 'de la actividad' }
  if (tipo === 'ingresos' && r.porSerie['*']) return { grupo: r.porSerie['*'], de: 'de todas las series' }
  return { grupo: null, de: 'sin grupo' }
}

export function limitesTrimestre(anio: number, t: Trimestre, modo: ModoTrimestre): { desde: string; hasta: string } {
  const finMes = [3, 6, 9, 12][t - 1]
  const iniMes = modo === 'acumulado' ? 1 : finMes - 2
  const ultimo = [31, 30, 30, 31][t - 1]
  return { desde: `${anio}-${String(iniMes).padStart(2, '0')}-01`, hasta: `${anio}-${String(finMes).padStart(2, '0')}-${ultimo}` }
}

export const trimestreDe = (fecha: string): Trimestre => (Math.floor((Number(fecha.slice(5, 7)) - 1) / 3) + 1) as Trimestre

export interface TotalGrupo { grupo: string | null; descripcion: string; casilla130: string | null; noComputa: boolean; n: number; base: number; iva: number; retencion: number; total: number; /** CUA1 · Los suplidos de sus emitidas. */ suplido: number; /** REQ3 · Lo que computa (la base, o el gasto de ERP10 de las traídas que lo llevan). */ computa: number }

/** COM1 · El grupo de gastos «IVA soportado»: ahí lleva ERP10 el I.V.A. que no se deduce y va al gasto. */
export const GRUPO_IVA_SOPORTADO = '19'

/** VEN1 · El grupo de ingresos «IVA devengado»: ahí lleva ERP10 el I.V.A. repercutido que cuenta como ingreso (quien no deduce). */
export const GRUPO_IVA_DEVENGADO = '06'

/** COM1, VEN1 · Lo que computa una anotación, por grupo: lo suyo en el suyo y el I.V.A. que va al gasto, en el 19 (o al ingreso, en el 06). Suma computaDe. */
export const computaPorGrupo = (a: Pick<Anotacion, 'base' | 'gasto' | 'ivaGasto' | 'ivaIngreso' | 'grupo'>): { grupo: string | null; importe: number }[] => {
  const iva = a.ivaGasto || a.ivaIngreso
  return iva ? [{ grupo: a.grupo, importe: computaDe(a) - iva }, { grupo: a.ivaGasto ? GRUPO_IVA_SOPORTADO : GRUPO_IVA_DEVENGADO, importe: iva }] : [{ grupo: a.grupo, importe: computaDe(a) }]
}

/** COM1, VEN1 · Una anotación con su I.V.A. aparte, como un apunte más en su grupo (el 19 o el 06), igual que ERP10. El suplido se queda en la primera. */
export const conSuIvaAparte = (a: Anotacion): Anotacion[] => (a.ivaGasto || a.ivaIngreso
  ? computaPorGrupo(a).map((c, i) => ({ ...a, grupo: c.grupo, gasto: c.importe, ivaGasto: undefined, ivaIngreso: undefined, ...(i ? { suplido: undefined, suplidoFuera: undefined } : {}) }))
  : [a])

/** REQ3 · Lo que computa una anotación en el 130, la Renta y la cuenta de resultados: el gasto de ERP10 si lo lleva; si no, su base (VEN1: y su I.V.A., si cuenta como ingreso). */
export const computaDe = (a: Pick<Anotacion, 'base' | 'gasto' | 'ivaIngreso'>): number => a.gasto ?? a.base + (a.ivaIngreso ?? 0)

/** COM1, VEN1 · Cómo se dice, detrás del total del libro, el I.V.A. que computa sin ser base. */
export const textoIvaAparte = (tipo: TipoLibro): string => (tipo === 'gastos' ? 'I.V.A. que no se deduce, además, al gasto' : 'I.V.A. repercutido, además, al ingreso')

export interface Libro {
  tipo: TipoLibro
  anotaciones: Anotacion[]
  porGrupo: TotalGrupo[]
  porTrimestre: { trimestre: Trimestre; base: number; iva: number; retencion: number; total: number }[]
  totales: { n: number; base: number; iva: number; retencion: number; total: number }
  /** Lo que computa para la casilla del 130 (01 ingresos, 02 gastos; sin el 5 %). BIE1: con la amortización calculada, si se le pasó. */
  computable: number
  /** BIE1 · La amortización calculada desde Inmovilizado que lleva el libro (grupos 22 y 23), dentro de `computable`. */
  amortizacionCalculada: number
  sinGrupo: number
  /** AUT1b · Las propuestas de Sumied del periodo aún sin guardar: no son anotaciones hasta que se guardan. */
  propuestas: { n: number; base: number }
  /** ACT1 · Las facturas del libro con la actividad por asignar (cuentan en el total; el 130 avisa delante). */
  porAsignar: { n: number; base: number }
  /** ACT1 · Las facturas con la retención profesional en una actividad que no es profesional (criterio 5). */
  avisosActividad: { numero: string; tercero: string; texto: string }[]
}

// BIE1 · El mismo día, la amortización calculada va la última (como la maqueta).
const calc = (a: Anotacion) => (a.origen === 'amortizacion' ? 1 : 0)
const porFechaYNumero = (a: Anotacion, b: Anotacion) => a.fecha.localeCompare(b.fecha) || calc(a) - calc(b) || a.numero.localeCompare(b.numero, 'es', { numeric: true })

/**
 * El libro de un tipo, con las facturas y los otros ya filtrados por fecha (los del periodo) y por actividad si se pide.
 * `actividad`: null = todas.
 */
export function armarLibro(o: {
  tipo: TipoLibro
  facturas: readonly FacturaParaLibro[]
  otros: readonly OtroParaLibro[]
  puestos: ReadonlyMap<string, GrupoPuesto>
  actividades: readonly ActividadLibro[]
  reglas: ReglasGrupo
  grupos: readonly Grupo[]
  actividad?: string | null
  /** BIE1 · Anotaciones que no salen de un documento: la amortización calculada desde Inmovilizado y el personal del mes. */
  extras?: readonly Anotacion[]
}): Libro {
  const porId = new Map(o.actividades.map((a) => [a.id, a]))
  const anotaciones: Anotacion[] = []
  const propuestas = { n: 0, base: 0 }
  const ctx = contextoDe(o.reglas, o.actividades)
  const historial = historialDeFacturas(o.facturas, o.puestos)
  for (const f of o.facturas) {
    const p = o.puestos.get(f.id)
    // ACT1 · La guardada (o traída de ERP10) con su actividad, tal cual; si no, la de los criterios de Julio.
    const res = p?.actividadId ? null : actividadPropuesta(o.tipo, f, ctx, historial)
    const actId = p?.actividadId ?? res?.actividadId ?? null
    // Julio (13/12 11:08): las expedidas de Facturación entran solas (ventas ya emitidas); solo los gastos esperan a Guardar.
    if (!p && o.tipo === 'gastos') {
      if (!o.actividad || actId === o.actividad) { propuestas.n++; propuestas.base += f.base }
      continue
    }
    // Con la actividad por asignar, el grupo de la actividad solo si todas las activas en su fecha tienen el mismo (no se elige
    // actividad: el grupo es el mismo sea cual sea).
    const act = actId ? porId.get(actId) ?? null : actividadParaGrupo(o.tipo, f.fecha, o.actividades)
    const deAct = { actividadDe: res ? res.porque : 'guardada', avisoActividad: res?.aviso ?? null }
    const g = grupoDeFactura(o.tipo, f, p, act, o.reglas)
    if (p && repartida(p)) {
      const xs = partesDeFactura(f, p.lineas ?? [])
      xs.forEach((x, i) => anotaciones.push({
        origen: o.tipo === 'ingresos' ? 'emitida' : 'recibida', id: `${f.id}#${i + 1}`, fecha: f.fecha, numero: f.numero, tercero: f.tercero, nif: f.nif,
        actividadId: actId, grupo: x.linea.grupo, grupoDe: `${g.de} · repartida en ${xs.length} grupos`, concepto: x.linea.concepto ?? f.concepto,
        base: x.base, iva: x.iva, retencion: x.retencion, total: x.total, parte: { i: i + 1, n: xs.length }, ...deAct,
        ...(o.tipo === 'gastos' && i === 0 && f.ivaGasto ? { gasto: x.base + f.ivaGasto, ivaGasto: f.ivaGasto } : {}),
        ...(o.tipo === 'ingresos' && i === 0 && f.suplido ? { suplido: f.suplido } : {}),
        ...(o.tipo === 'ingresos' && i === 0 && f.suplidoFuera ? { suplidoFuera: f.suplidoFuera } : {}),
        ...(o.tipo === 'ingresos' && i === 0 && f.ivaIngreso ? { ivaIngreso: f.ivaIngreso } : {}),
      }))
      continue
    }
    // REQ3 · Un gasto traído de ERP10 cuenta lo que ERP10 lleva al gasto (base + I.V.A. + recargo que no se deducen), no solo su base.
    const gastoErp10 = o.tipo === 'gastos' && f.gastoErp10 !== undefined ? f.gastoErp10 : null
    anotaciones.push({
      origen: o.tipo === 'ingresos' ? 'emitida' : 'recibida', id: f.id, fecha: f.fecha, numero: f.numero, tercero: f.tercero, nif: f.nif,
      actividadId: actId, grupo: g.grupo, grupoDe: gastoErp10 === null ? g.de : `${g.de} · con el I.V.A. no deducible, como ERP10`, concepto: f.concepto,
      base: f.base, iva: f.iva, retencion: f.retencion, total: f.total, ...deAct, ...(gastoErp10 !== null ? { gasto: gastoErp10, ...(f.ivaGasto ? { ivaGasto: f.ivaGasto } : {}) } : {}),
      ...(o.tipo === 'ingresos' && f.suplido ? { suplido: f.suplido } : {}),
      ...(o.tipo === 'ingresos' && f.suplidoFuera ? { suplidoFuera: f.suplidoFuera } : {}),
      ...(o.tipo === 'ingresos' && f.ivaIngreso ? { ivaIngreso: f.ivaIngreso } : {}),
    })
  }
  for (const m of o.otros) {
    const act = (m.actividadId ? porId.get(m.actividadId) : null) ?? o.reglas.actividadPorDefecto
    m.lineas.forEach((l, i) => anotaciones.push({
      origen: 'otro', id: `${m.id}#${i + 1}`, fecha: m.fecha, numero: m.lineas.length > 1 ? `${m.numero}/${i + 1}` : String(m.numero), tercero: m.tercero, nif: m.nif,
      actividadId: act?.id ?? null, grupo: l.grupo, grupoDe: o.tipo === 'ingresos' ? 'otro ingreso' : 'otro gasto', concepto: l.concepto,
      base: l.importe, iva: 0, retencion: 0, total: l.importe,
    }))
  }
  anotaciones.push(...(o.extras ?? []))
  const filtradas = (o.actividad ? anotaciones.filter((a) => a.actividadId === o.actividad) : anotaciones).sort(porFechaYNumero)

  const cat = new Map(o.grupos.map((g) => [g.codigo, g]))
  const mapa = new Map<string, TotalGrupo>()
  const trim = new Map<Trimestre, { trimestre: Trimestre; base: number; iva: number; retencion: number; total: number }>()
  const totalDe = (grupo: string | null): TotalGrupo => {
    const g = grupo ? cat.get(grupo) : undefined
    const t = mapa.get(grupo ?? '—') ?? { grupo, descripcion: g?.descripcion ?? (grupo ? `Grupo ${grupo} (no está en el catálogo)` : 'Sin grupo'), casilla130: g?.casilla130 ?? null, noComputa: g?.noComputa ?? false, n: 0, base: 0, iva: 0, retencion: 0, total: 0, suplido: 0, computa: 0 }
    mapa.set(grupo ?? '—', t)
    return t
  }
  for (const a of filtradas) {
    const t = totalDe(a.grupo)
    t.n++; t.base += a.base; t.iva += a.iva; t.retencion += a.retencion; t.total += a.total; t.suplido += a.suplido ?? 0
    for (const c of computaPorGrupo(a)) totalDe(c.grupo).computa += c.importe
    const q = trimestreDe(a.fecha)
    const x = trim.get(q) ?? { trimestre: q, base: 0, iva: 0, retencion: 0, total: 0 }
    x.base += a.base; x.iva += a.iva; x.retencion += a.retencion; x.total += a.total
    trim.set(q, x)
  }
  const porGrupo = [...mapa.values()].sort((a, b) => (a.grupo === null ? 1 : b.grupo === null ? -1 : a.grupo.localeCompare(b.grupo)))
  const totales = filtradas.reduce((s, a) => ({ n: s.n + 1, base: s.base + a.base, iva: s.iva + a.iva, retencion: s.retencion + a.retencion, total: s.total + a.total }), { n: 0, base: 0, iva: 0, retencion: 0, total: 0 })
  // CUA1 · Con los suplidos de las emitidas, como ERP10 (Julio, 18/12).
  const computable = porGrupo.filter((g) => g.casilla130).reduce((s, g) => s + g.computa + g.suplido, 0)  // REQ3: computa (no base)
  // ACT1 · Una factura por asignar cuenta una vez aunque vaya repartida en varios grupos.
  const facturasDe = (xs: Anotacion[]) => xs.filter((a) => (a.origen === 'emitida' || a.origen === 'recibida') && (!a.parte || a.parte.i === 1))
  const sinAct = facturasDe(filtradas.filter((a) => !a.actividadId))
  const porAsignar = { n: sinAct.length, base: filtradas.filter((a) => !a.actividadId && (a.origen === 'emitida' || a.origen === 'recibida')).reduce((s, a) => s + a.base, 0) }
  const avisosActividad = facturasDe(filtradas.filter((a) => a.avisoActividad)).map((a) => ({ numero: a.numero, tercero: a.tercero, texto: a.avisoActividad as string }))
  const amortizacionCalculada = filtradas.filter((a) => a.origen === 'amortizacion').reduce((s, a) => s + a.base, 0)
  return {
    tipo: o.tipo, anotaciones: filtradas, porGrupo, porTrimestre: [...trim.values()].sort((a, b) => a.trimestre - b.trimestre), totales, computable, amortizacionCalculada,
    sinGrupo: filtradas.filter((a) => !a.grupo).length,
    propuestas, porAsignar, avisosActividad,
  }
}

/** 123456 céntimos → «1.234,56» (con signo menos si es negativo). */
export function eur(c: number): string {
  const n = Math.round(Math.abs(c))
  return `${c < 0 ? '−' : ''}${String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(n % 100).padStart(2, '0')}`
}

export const cent = (x: number | string | null | undefined): number => Math.round(Number(x ?? 0) * 100)

/**
 * ABO1 (17/12) · Un importe de una recibida con su signo en los libros: un abono (doc_kind credit_note) RESTA, lo guarde como
 * lo guarde. Lo traído de ERP10 lo guarda en positivo; lo leído del PDF, ya en negativo. Antes se le daba la vuelta siempre, y
 * el leído del PDF acababa sumando (el abono de GoCardless de Anny, −17,51, salía +17,51 en el libro y en el 303).
 */
export const conSignoDeAbono = (abono: boolean, x: number): number => (abono ? -Math.abs(x) : x)

/** «2026-11-30» → «30/11/2026». */
export const fechaEs = (iso: string): string => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso)

/** Las columnas del libro (pantalla, PDF y Excel), como el listado de ERP10. */
export function columnasLibro(tipo: TipoLibro): string[] {
  return ['N.º', 'Fecha', tipo === 'ingresos' ? 'N.º factura' : 'N.º factura', tipo === 'ingresos' ? 'Cliente' : 'Proveedor', 'N.I.F.', 'Act.', 'Grupo', 'Base / importe', 'I.V.A.', 'Retención', 'Total']
}

/** GRP1 · El n.º de factura de una anotación; si es una línea de una repartida, con su parte: «F-12 (1/2)». */
export const numeroConParte = (a: Pick<Anotacion, 'numero' | 'parte'>): string => (a.parte ? `${a.numero} (${a.parte.i}/${a.parte.n})` : a.numero)

/** Las filas del Excel: los importes en euros (número), en el orden de columnasLibro. */
export function filasExcel(l: Libro, actividades: readonly ActividadLibro[]): (string | number)[][] {
  const num = new Map(actividades.map((a) => [a.id, a.numero]))
  return l.anotaciones.map((a, i) => [i + 1, fechaEs(a.fecha), numeroConParte(a), a.tercero || a.concepto, a.nif, (a.actividadId && num.get(a.actividadId)) ?? '', a.grupo ?? 'Sin grupo',
    a.base / 100, a.iva / 100, a.retencion / 100, a.total / 100])
}

export const TITULO_LIBRO: Record<TipoLibro, string> = { ingresos: 'Libro de ingresos', gastos: 'Libro de gastos' }

/** El periodo en palabras: «4T 2026 · acumulado desde el 1 de enero» / «4T 2026 · solo el trimestre». */
export const textoPeriodo = (anio: number, t: Trimestre, modo: ModoTrimestre) => `${t}T ${anio} · ${modo === 'acumulado' ? 'acumulado desde el 1 de enero' : 'solo el trimestre'}`

/** AUT1b · El mismo día del mes siguiente (o el último de ese mes): lo que hace «Copiar». */
export function mesSiguiente(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  const am = m === 12 ? a + 1 : a, mm = m === 12 ? 1 : m + 1
  const ultimo = new Date(Date.UTC(am, mm, 0)).getUTCDate()
  return `${am}-${String(mm).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

/**
 * La actividad por defecto: la principal viva; si no, una viva; y (20/12) sin ninguna viva, la principal de baja (el 841: su única
 * actividad, de baja desde el 30/04). La misma en el navegador (estimacionService.leerReglas) y en el cuadre con ERP10.
 */
export function actividadPrincipal<T extends { principal: boolean; viva: boolean }>(fichas: readonly T[]): T | null {
  return fichas.find((a) => a.principal && a.viva) ?? fichas.find((a) => a.viva) ?? fichas.find((a) => a.principal) ?? null
}
