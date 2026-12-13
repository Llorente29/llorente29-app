// supabase/functions/_shared/erp10EstimacionTraer.ts
//
// REC1 (13/12) · TRAER DE ERP10 LO DE UN AUTÓNOMO EN ESTIMACIÓN: las facturas recibidas y los otros gastos de su
// contabilidad de estimación, leídos de apiCON (la misma API y el mismo cliente que el resto de ERP10: lista cerrada, NIF
// comprobado y solo GET), en la forma corta que guarda conta_estimacion_traer_erp10 (20261213T1305).
//
// Lo que dice el Swagger de apiCON (https://apicon.diezsoftware.com/swagger/docs/v1, leído el 13/12):
//   · GET /api/facturasestimaciones/recibidas → RespuestaPaginada[FacturaRecibida]: Ejercicio, Empresa, Actividad, Numero,
//     Fecha (AAAAMMDD), NombreProveedor (40), CifProveedor (14), NumeroFactura (20), GrupoGastos (3), Base1..4, Iva1..4,
//     Cuota1..4, CuotaRecargo1..4, BaseRetencion, PorcentajeRetencion, CuotaRetencion, Total, FechaPago, FacturaPagada,
//     ImporteCobrado, y hasta cuatro grupos más (GrupoGastos2..5 con ImporteGasto1..5).
//   · GET /api/otros/gastos → RespuestaPaginada[OtroGasto]: Ejercicio, Empresa, Actividad, Numero, TipoGasto (3, el grupo),
//     Concepto (40), Importe, Fecha, NombreProveedor, NifProveedor (15), FechaPago, FacturaPagada.
// El token va por empresa (cod_empresa): lo que devuelven es de la empresa abierta. Se piden con $filter por ejercicio; si
// ERP10 no filtra, se filtra aquí igual (nunca entra otro año).
//
// La clave de cada documento es la de ERP10: ejercicio, actividad y número. Se trae TODO el histórico (Julio, 13/12 14:18):
// todos los ejercicios que tenga la empresa en ERP10, y «Mirar qué entraría» lo cuenta por ejercicio.
// Una factura de ERP10 REPARTIDA EN VARIOS GRUPOS no se trae (Julio, 13/12 14:18): Sumied aún pone un grupo por factura, y
// traerla con uno solo cambiaría su grupo. Se queda fuera, contada aparte («espera a que Sumied admita varios grupos»), con
// su número y su importe; se traerá cuando Sumied los admita (otro encargo). Ninguna entra a medias.
//
// Puro: sin red ni base. Lo prueba tests/conta/rec1/estimacionTraer.test.ts.

export const RUTAS_TRAER_ESTIMACION = {
  recibidas: '/api/facturasestimaciones/recibidas',
  otrosGastos: '/api/otros/gastos',
  actividades: '/api/actividades',
} as const

type Fila = Record<string, unknown>

export interface RecibidaCorta {
  ejercicio: number; actividad: number; numero: number; fecha: string | null
  proveedor: string; nif: string; factura: string; grupo: string | null
  tramos: { base: number; pct: number; cuota: number }[]
  recargo: number
  retencion: { base: number; pct: number; cuota: number } | null
  total: number | null
  pagada: string | null
  importe_pagado: number | null
}

export interface OtroCorto {
  ejercicio: number; actividad: number; numero: number; fecha: string | null
  proveedor: string; nif: string; grupo: string | null; concepto: string; importe: number | null; pagada: string | null
}

const num = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null
  const n = typeof x === 'number' ? x : Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const cero = (x: unknown) => num(x) ?? 0
const txt = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim())
/** Dos decimales, sin el ruido del double de ERP10 (0.1 + 0.2). */
const e2 = (n: number) => Math.round(n * 100) / 100
const ent = (x: unknown) => { const n = num(x); return n != null && Number.isInteger(n) ? n : null }

/** 20261004 → «2026-10-04»; 0, vacío o una fecha que no existe → null. */
export function fechaIso(x: unknown): string | null {
  const s = txt(x)
  if (!/^\d{8}$/.test(s)) return null
  const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso
}

/** El grupo de ERP10 («15», «015», 15) como el de Sumied («15»); lo que no es un número de 1 a 99 → null. */
export function grupoSumied(x: unknown): string | null {
  const s = txt(x)
  if (!/^\d{1,3}$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= 99 ? String(n).padStart(2, '0') : null
}

/** La clave de ERP10 de un documento, o por qué no la tiene. */
function clave(f: Fila): { ejercicio: number; actividad: number; numero: number } | string {
  const ejercicio = ent(f.Ejercicio), actividad = ent(f.Actividad), numero = ent(f.Numero)
  if (ejercicio == null || ejercicio < 2000 || ejercicio > 2100) return 'sin ejercicio'
  if (actividad == null || actividad < 0) return 'sin actividad'
  if (numero == null || numero <= 0) return 'sin número'
  return { ejercicio, actividad, numero }
}

/** Una recibida de ERP10 repartida en varios grupos: espera a que Sumied los admita. */
export interface RecibidaQueEspera { ejercicio: number; actividad: number; numero: number; factura: string; proveedor: string; total: number | null; grupos: string[] }

/** Una recibida de ERP10 en la forma corta, con sus avisos; o, si va repartida en varios grupos, la que espera. */
export function recibidaCorta(f: Fila): { fila: RecibidaCorta | null; aviso: string | null; espera?: RecibidaQueEspera } {
  const k = clave(f)
  if (typeof k === 'string') return { fila: null, aviso: `Una recibida de ERP10 ${k}: no entra.` }
  const tramos = [1, 2, 3, 4]
    .map((i) => ({ base: e2(cero(f[`Base${i}`])), pct: e2(cero(f[`Iva${i}`])), cuota: e2(cero(f[`Cuota${i}`])) }))
    .filter((t) => t.base !== 0 || t.cuota !== 0)
  const recargo = e2([1, 2, 3, 4].reduce((s, i) => s + cero(f[`CuotaRecargo${i}`]), 0))
  const cuotaRet = e2(cero(f.CuotaRetencion))
  const retencion = cuotaRet !== 0 ? { base: e2(cero(f.BaseRetencion)), pct: e2(cero(f.PorcentajeRetencion)), cuota: cuotaRet } : null
  // Los grupos: el principal (GrupoGastos con ImporteGasto1) y hasta cuatro más.
  const grupos = [
    { g: grupoSumied(f.GrupoGastos), imp: cero(f.ImporteGasto1) },
    ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(f[`GrupoGastos${i}`]), imp: cero(f[`ImporteGasto${i}`]) })),
  ].filter((x) => x.g)
  const conImporte = grupos.filter((x) => x.imp !== 0)
  if (new Set(conImporte.map((x) => x.g)).size > 1) {
    return { fila: null, aviso: null, espera: { ...k, factura: txt(f.NumeroFactura), proveedor: txt(f.NombreProveedor), total: num(f.Total) == null ? null : e2(cero(f.Total)), grupos: [...new Set(conImporte.map((x) => x.g as string))] } }
  }
  const grupo = conImporte[0]?.g ?? grupos[0]?.g ?? null
  const pagada = f.FacturaPagada === true || fechaIso(f.FechaPago) ? fechaIso(f.FechaPago) : null
  return {
    fila: {
      ...k, fecha: fechaIso(f.Fecha), proveedor: txt(f.NombreProveedor).slice(0, 120), nif: txt(f.CifProveedor), factura: txt(f.NumeroFactura),
      grupo, tramos, recargo, retencion, total: num(f.Total) == null ? null : e2(cero(f.Total)), pagada,
      importe_pagado: pagada && num(f.ImporteCobrado) ? e2(cero(f.ImporteCobrado)) : null,
    },
    aviso: null,
  }
}

/** Un otro gasto de ERP10 en la forma corta. */
export function otroCorto(o: Fila): { fila: OtroCorto | null; aviso: string | null } {
  const k = clave(o)
  if (typeof k === 'string') return { fila: null, aviso: `Un otro gasto de ERP10 ${k}: no entra.` }
  const pagada = o.FacturaPagada === true || fechaIso(o.FechaPago) ? fechaIso(o.FechaPago) : null
  return {
    fila: {
      ...k, fecha: fechaIso(o.Fecha), proveedor: txt(o.NombreProveedor), nif: txt(o.NifProveedor), grupo: grupoSumied(o.TipoGasto),
      concepto: txt(o.Concepto), importe: num(o.Importe) == null ? null : e2(cero(o.Importe)), pagada,
    },
    aviso: null,
  }
}

/**
 * Lo leído de ERP10 → lo que se manda a la base: en la forma corta (de todos los ejercicios, o solo del pedido), los
 * avisos y las repartidas en varios grupos, que esperan (no se mandan).
 */
export function paraLaBase(recibidas: readonly Fila[], otros: readonly Fila[], ejercicio: number | null = null):
  { recibidas: RecibidaCorta[]; otros: OtroCorto[]; avisos: string[]; deOtroAnio: number; esperan: RecibidaQueEspera[] } {
  const avisos: string[] = []
  let deOtroAnio = 0
  const rs: RecibidaCorta[] = []
  const esperan: RecibidaQueEspera[] = []
  for (const f of recibidas) {
    if (ejercicio != null && ent(f.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = recibidaCorta(f)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) rs.push(x.fila)
    if (x.espera) esperan.push(x.espera)
  }
  const os: OtroCorto[] = []
  for (const o of otros) {
    if (ejercicio != null && ent(o.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = otroCorto(o)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) os.push(x.fila)
  }
  return { recibidas: rs, otros: os, avisos, deOtroAnio, esperan }
}

/** 50.5 → «50,50» (sin miles: es para una línea de aviso). */
const euros = (n: number) => { const c = Math.round(n * 100); const a = Math.abs(c); return `${c < 0 ? '-' : ''}${Math.floor(a / 100)},${String(a % 100).padStart(2, '0')}` }

/** Lo que «Mirar qué entraría» enseña año a año: lo de la base y las que esperan (con su importe). */
export interface PorEjercicio {
  ejercicio: number
  recibidas: { nuevas: number; casadas: number; ya: number; no_entran: number; sin_actividad: number }
  otros: { nuevos: number; casados: number; ya: number; no_entran: number; sin_actividad: number }
  esperan: { n: number; importe: number; facturas: string[] }
}
export function porEjercicio(deLaBase: Record<string, Record<string, number>> | null | undefined, esperan: readonly RecibidaQueEspera[]): PorEjercicio[] {
  const anios = new Set<number>([...Object.keys(deLaBase ?? {}).map(Number).filter(Number.isFinite), ...esperan.map((x) => x.ejercicio)])
  return [...anios].sort((a, b) => b - a).map((a) => {
    const b = (deLaBase ?? {})[String(a)] ?? {}
    const n = (k: string) => Number(b[k] ?? 0)
    const es = esperan.filter((x) => x.ejercicio === a)
    return {
      ejercicio: a,
      recibidas: { nuevas: n('recibidas_nuevas'), casadas: n('recibidas_casadas'), ya: n('recibidas_ya'), no_entran: n('recibidas_no_entran'), sin_actividad: n('recibidas_sin_actividad') },
      otros: { nuevos: n('otros_nuevos'), casados: n('otros_casados'), ya: n('otros_ya'), no_entran: n('otros_no_entran'), sin_actividad: n('otros_sin_actividad') },
      esperan: { n: es.length, importe: e2(es.reduce((s, x) => s + (x.total ?? 0), 0)), facturas: es.map((x) => `n.º ${x.numero}${x.factura ? ` (${x.factura})` : ''}: ${euros(x.total ?? 0)} €, grupos ${x.grupos.join(' y ')}`) },
    }
  })
}

/** La ruta de un listado del ejercicio, ordenada (para que las páginas salgan siempre en el mismo orden), con la misma
 *  forma de los parámetros que el resto de ERP10 (la clave tal cual, el valor con encodeURIComponent). */
export function rutaDelEjercicio(ruta: string, ejercicio: number, conFiltro: boolean): string {
  const p: [string, string][] = [...(conFiltro ? [['$filter', `Ejercicio eq ${ejercicio}`] as [string, string]] : []), ['$orderby', 'Numero']]
  return `${ruta}?${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}

// ── Las actividades: las de ERP10 atadas a las de Sumied por su epígrafe ─────────────────────────────────────────────
//
// GET /api/actividades → RespuestaPaginada[Actividad]: Codigo (el número que llevan las facturas en «Actividad»),
// NombreFiscal (40), Epigrafe (6), FechaInicio, FechaFin, TipoActividad… (Swagger, 13/12). En Sumied, company_activity
// guarda el epígrafe como «<sección>_<epígrafe>» (1 empresarial, 2 profesional: «2_799», «1_722»). Se atan por epígrafe y
// solo con las actividades VIVAS de Sumied (una dada de baja no recibe nada). Una actividad de ERP10 que no se puede atar
// (ninguna o más de una de Sumied con su epígrafe, o la de Sumied ya atada a otro número) NO se ata: lo suyo no se trae y
// se dice por qué. Nada va a la principal por defecto.

export interface ActividadSumied { id: string; iae: string | null; descripcion: string; viva: boolean; numeroErp10: number | null }
export interface ActividadAtada { numero: number; epigrafe: string; nombre: string; actividad_id: string | null; sumied: string | null; porque: string | null }

/** «2_799» → { seccion: '2', epigrafe: '799' }; «721.2» → { seccion: null, epigrafe: '7212' }. Solo cifras. */
export function epigrafeSumied(iae: string | null | undefined): { seccion: string | null; epigrafe: string } {
  const t = String(iae ?? '').trim()
  const m = /^([123])_(.+)$/.exec(t)
  return { seccion: m ? m[1] : null, epigrafe: (m ? m[2] : t).replace(/\D/g, '') }
}

/** ¿El epígrafe de ERP10 es el de esta actividad de Sumied? El mismo número, o con la sección delante («2799»). */
export function mismoEpigrafe(erp10: string, s: string | null | undefined): boolean {
  // «722.0» es el 722; «721.2» se queda como 7212, igual que en Sumied.
  const e = String(erp10 ?? '').trim().replace(/[.,]0+$/, '').replace(/\D/g, '')
  const { seccion, epigrafe } = epigrafeSumied(s)
  if (!e || !epigrafe) return false
  return e === epigrafe || (!!seccion && e === seccion + epigrafe)
}

/** Ata cada actividad de ERP10 a una de Sumied. Primero, la que ya tiene ese número; si no, la única viva con su epígrafe. */
export function atarActividades(erp10: readonly Fila[], sumied: readonly ActividadSumied[]): ActividadAtada[] {
  const usadas = new Map<string, number>()
  const fuera: ActividadAtada[] = []
  const vivas = sumied.filter((a) => a.viva)
  const lista = erp10.map((a) => ({ numero: ent(a.Codigo), epigrafe: txt(a.Epigrafe), nombre: txt(a.NombreFiscal) }))
    .filter((a): a is { numero: number; epigrafe: string; nombre: string } => a.numero != null && a.numero >= 0)
    .sort((a, b) => a.numero - b.numero)
  for (const a of lista) {
    const nombreS = (x: ActividadSumied) => `${epigrafeSumied(x.iae).epigrafe} ${x.descripcion}`.trim()
    const ya = vivas.find((x) => x.numeroErp10 === a.numero)
    if (ya) { usadas.set(ya.id, a.numero); fuera.push({ ...a, actividad_id: ya.id, sumied: nombreS(ya), porque: null }); continue }
    const cand = vivas.filter((x) => mismoEpigrafe(a.epigrafe, x.iae))
    let porque: string | null = null
    if (!a.epigrafe) porque = 'ERP10 no dice su epígrafe'
    else if (cand.length === 0) porque = `ninguna actividad viva de Sumied tiene el epígrafe ${a.epigrafe}`
    else if (cand.length > 1) porque = `hay ${cand.length} actividades vivas en Sumied con el epígrafe ${a.epigrafe}`
    else if (cand[0].numeroErp10 != null && cand[0].numeroErp10 !== a.numero) porque = `la de Sumied con ese epígrafe ya es la actividad ${cand[0].numeroErp10} de ERP10`
    else if (usadas.has(cand[0].id)) porque = `la de Sumied con ese epígrafe ya está atada a la actividad ${usadas.get(cand[0].id)} de ERP10`
    if (porque) { fuera.push({ ...a, actividad_id: null, sumied: null, porque }); continue }
    usadas.set(cand[0].id, a.numero)
    fuera.push({ ...a, actividad_id: cand[0].id, sumied: nombreS(cand[0]), porque: null })
  }
  return fuera
}

/** Una línea por actividad, para la pantalla: «Actividad 1 de ERP10 (799 …) → 799 Gestorías» o por qué no se ata. */
export function textoActividad(a: ActividadAtada): string {
  const de = `Actividad ${a.numero} de ERP10 (epígrafe ${a.epigrafe || '—'}${a.nombre ? `, ${a.nombre}` : ''})`
  return a.actividad_id ? `${de} → ${a.sumied}.` : `${de}: no se ata porque ${a.porque}; lo suyo no se trae.`
}
