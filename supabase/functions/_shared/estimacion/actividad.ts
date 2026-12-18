// supabase/functions/_shared/estimacion/actividad.ts  (CN2a, 18/12: mudado desde src/modules/conta/estimacion/actividad.ts sin cambiar nada; src lo reexporta)
//
// ACT1 (14/12) · LA ACTIVIDAD DE CADA FACTURA DE UN AUTÓNOMO, en un solo sitio. Decisión de Julio (13/12, 11:19; no se
// pregunta otra vez): tiene que valer para cualquier autónomo, no solo para despachos. Criterios, en orden; se para en el
// primero que decide:
//   1. Por lo que se factura: cada producto o servicio del catálogo lleva su actividad. Lo más fiable cuando la factura sale de
//      Sumied. Decide si TODAS sus líneas son de productos o servicios del catálogo con actividad, y de la misma.
//   2. Por la serie, si el autónomo factura con una serie por actividad (la serie lleva su actividad).
//   3. Una sola actividad activa en la fecha de la factura → esa.
//   4. Lo que no sale de Sumied (importado, leído de un PDF, las recibidas): por el historial del cliente o del proveedor (dos
//      o más facturas suyas guardadas, todas en la misma actividad) y por la lectura del concepto (el concepto es el nombre de
//      un producto o servicio del catálogo con actividad). Con confianza alta; si no, no se adivina.
//   5. Comprobación propia: la retención profesional (15 % o 7 %) solo corresponde a una actividad profesional. Si la factura
//      la lleva y su actividad no es profesional, aviso. No decide nada.
//   6. Si nada decide: «Actividad por asignar», con aviso delante del 130. Nunca se adivina.
// En los gastos, lo mismo, con el historial del proveedor (los criterios 1 y 2 son de lo que se factura).
// Lo que viene de ERP10, y lo que una persona ya guardó con su actividad, NO pasa por aquí: se respeta tal cual (Julio,
// 14/12: «no se puede modificar nada, en especial anterior al ejercicio en curso»).
//
// Nota del catálogo: hoy las líneas de una factura de Sumied no guardan de qué producto o servicio salen (solo su concepto),
// así que el criterio 1 casa la línea con el producto o servicio por su NOMBRE exacto (sin mayúsculas, acentos ni lo que va
// detrás de « · », que es el mes). Un concepto escrito a mano que no es el nombre de ningún producto no decide.
//
// Puro: sin red ni base. Lo prueba tests/unit/modules/conta/estimacion/actividad.test.ts.

export type CriterioActividad = 'producto' | 'serie' | 'unica' | 'historial' | 'concepto' | 'por-asignar'

/** Una actividad de la empresa, con lo que hace falta para decidir. */
export interface ActividadParaDecidir {
  id: string
  numero: number | null
  descripcion: string
  /** company_activity.kind: 'professional' | 'business' | … */
  kind?: string | null
  /** company_activity.started_on / ended_on (ISO); sin fecha, abierta por ese lado. */
  inicio?: string | null
  fin?: string | null
}

/** Lo que sabe la empresa para decidir: sus actividades, las de sus series y las de su catálogo. */
export interface ContextoActividad {
  actividades: readonly ActividadParaDecidir[]
  /** Código de la serie → id de su actividad (solo las series que la tienen). */
  porSerie: Readonly<Record<string, string>>
  /** Los productos o servicios del catálogo con actividad: su nombre y su actividad. */
  catalogo: readonly { nombre: string; actividadId: string }[]
}

/** Lo de una factura que cuenta para decidir. */
export interface FacturaParaDecidir {
  tipo: 'ingresos' | 'gastos'
  fecha: string
  serie?: string | null
  /** El concepto de cada línea. */
  conceptos?: readonly string[]
  /** ¿La emitió Sumied (Facturación)? Una importada, leída de un PDF o una recibida, no. */
  deSumied: boolean
  /** El % de la retención (15, 7, 1…), si la lleva. */
  retencionPct?: number | null
  /** El cliente o el proveedor (su N.I.F. o, sin él, su nombre): para el historial. */
  tercero?: string | null
}

export interface ResolucionActividad {
  actividadId: string | null
  criterio: CriterioActividad
  /** Por qué, en palabras, para el aviso «Propuesto por Sumied»: «por la serie 1», «una sola actividad activa»… */
  porque: string
  /** Criterio 5: la retención profesional en una actividad que no es profesional. */
  aviso: string | null
}

/** Historial: tercero → las actividades de sus facturas guardadas (una entrada por factura). */
export type HistorialActividad = ReadonlyMap<string, readonly string[]>

/** Las retenciones de una actividad profesional (art. 101.5 de la Ley del IRPF: 15 %, y 7 % los primeros años). */
export const RETENCIONES_PROFESIONALES: readonly number[] = [15, 7]

/** «Gestión laboral · octubre 2026» → «gestion laboral»: sin el mes, sin acentos, sin mayúsculas y con un solo espacio. */
export function normalizarConcepto(s: string): string {
  return s.split(' · ')[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** La clave del tercero para el historial: el N.I.F. sin espacios en mayúsculas; sin él, el nombre normalizado. */
export function claveTercero(nif: string | null | undefined, nombre?: string | null): string | null {
  const n = (nif ?? '').replace(/[\s.-]/g, '').toUpperCase()
  if (n) return `nif:${n}`
  const m = normalizarConcepto(nombre ?? '')
  return m ? `nombre:${m}` : null
}

/** ¿Está activa la actividad en esa fecha? */
export const activaEn = (a: ActividadParaDecidir, fecha: string): boolean =>
  (!a.inicio || a.inicio <= fecha) && (!a.fin || a.fin >= fecha)

const nombreAct = (a: ActividadParaDecidir | undefined) => (a ? `${a.numero != null ? `${a.numero} · ` : ''}${a.descripcion}` : 'otra actividad')

/** La actividad de todas las líneas por el catálogo, si todas casan con uno con actividad y es la misma. */
function porCatalogo(conceptos: readonly string[] | undefined, ctx: ContextoActividad): { id: string; nombre: string } | { mezcla: true } | null {
  const ls = (conceptos ?? []).map(normalizarConcepto).filter(Boolean)
  if (!ls.length || !ctx.catalogo.length) return null
  const cat = new Map<string, string>()
  for (const p of ctx.catalogo) cat.set(normalizarConcepto(p.nombre), p.actividadId)
  const ids = ls.map((l) => cat.get(l))
  if (ids.some((x) => !x)) return null
  const distintos = [...new Set(ids as string[])]
  if (distintos.length > 1) return { mezcla: true }
  const nombre = ctx.catalogo.find((p) => normalizarConcepto(p.nombre) === ls[0])?.nombre ?? ls[0]
  return { id: distintos[0], nombre }
}

/** La retención profesional en una actividad que no es profesional (criterio 5). */
export function avisoRetencion(f: Pick<FacturaParaDecidir, 'tipo' | 'retencionPct'>, a: ActividadParaDecidir | undefined): string | null {
  if (f.tipo !== 'ingresos' || !a || f.retencionPct == null || !RETENCIONES_PROFESIONALES.includes(Number(f.retencionPct))) return null
  if (!a.kind || a.kind === 'professional') return null
  return `Lleva la retención profesional del ${Number(f.retencionPct)} % y la actividad ${nombreAct(a)} no es profesional: revisa la actividad.`
}

/** La actividad de una factura que no tiene ninguna guardada, por los criterios 1 a 6. */
export function actividadDeFactura(f: FacturaParaDecidir, ctx: ContextoActividad, historial: HistorialActividad = new Map()): ResolucionActividad {
  const porId = new Map(ctx.actividades.map((a) => [a.id, a]))
  const existe = (id: string | undefined): id is string => !!id && porId.has(id)
  const con = (id: string, criterio: CriterioActividad, porque: string): ResolucionActividad => ({ actividadId: id, criterio, porque, aviso: avisoRetencion(f, porId.get(id)) })
  const ingresos = f.tipo === 'ingresos'

  // 1 · Por lo que se factura (lo emitido en Sumied)
  let mezcla = false
  if (ingresos && f.deSumied) {
    const c = porCatalogo(f.conceptos, ctx)
    if (c && 'id' in c && existe(c.id)) return con(c.id, 'producto', `por lo que se factura («${c.nombre}»)`)
    if (c && 'mezcla' in c) mezcla = true
  }
  // 2 · Por la serie
  if (ingresos && f.deSumied && f.serie && existe(ctx.porSerie[f.serie])) return con(ctx.porSerie[f.serie], 'serie', `por la serie ${f.serie}`)
  // 3 · Una sola actividad activa en su fecha
  const activas = ctx.actividades.filter((a) => activaEn(a, f.fecha))
  if (activas.length === 1) return con(activas[0].id, 'unica', 'es su única actividad activa')
  // 4 · Lo que no sale de Sumied: el historial del tercero y la lectura del concepto
  if (!f.deSumied) {
    const h = f.tercero ? (historial.get(f.tercero) ?? []).filter(existe) : []
    const distintos = [...new Set(h)]
    if (h.length >= 2 && distintos.length === 1) {
      return con(distintos[0], 'historial', `sus ${h.length} facturas guardadas de ${ingresos ? 'este cliente' : 'este proveedor'} van a esa actividad`)
    }
    if (ingresos) {
      const c = porCatalogo(f.conceptos, ctx)
      if (c && 'id' in c && existe(c.id)) return con(c.id, 'concepto', `por el concepto («${c.nombre}»)`)
    }
  }
  // 6 · Nada decide
  const porque = activas.length === 0 ? 'ninguna actividad estaba activa en su fecha'
    : mezcla ? `sus líneas son de ${activas.length > 1 ? 'actividades distintas' : 'otra actividad'}`
      : `hay ${activas.length} actividades activas y ni ${ingresos && f.deSumied ? 'lo facturado ni la serie' : 'su historial ni su concepto'} dicen cuál`
  return { actividadId: null, criterio: 'por-asignar', porque, aviso: null }
}

/**
 * El historial: por cada factura guardada con su actividad (por una persona o traída de ERP10), su tercero → su actividad.
 * Solo cuenta lo que tiene actividad decidida de verdad, nunca lo que propone Sumied.
 */
export function historialDe(xs: Iterable<{ tercero: string | null; actividadId: string | null }>): Map<string, string[]> {
  const h = new Map<string, string[]>()
  for (const x of xs) if (x.tercero && x.actividadId) h.set(x.tercero, [...(h.get(x.tercero) ?? []), x.actividadId])
  return h
}

/** «2 · Gestorias», «Transporte (de baja)»: el nombre de una actividad en una lista para elegir. */
export const nombreActividad = (a: { numero: number | null; descripcion: string; fin?: string | null }): string =>
  `${a.numero != null ? `${a.numero} · ` : ''}${a.descripcion}${a.fin ? ' (de baja)' : ''}`

/** Texto corto para la columna «Act.» y los avisos. */
export const POR_ASIGNAR = 'Actividad por asignar'
