// supabase/functions/_shared/erp10IngresosTraer.ts
//
// ALT4 (19/12) · TRAER DE ERP10 POR LA API LAS EMITIDAS Y LOS OTROS INGRESOS de un autónomo en estimación, en la forma corta que
// guarda conta_estimacion_traer_erp10_ingresos (la misma que da el fichero: EmitidaCorta y OtroIngresoCorto de erp10Libros.ts, así
// que fichero y API no se duplican: la clave es la de ERP10, ejercicio + actividad + número).
//
// Los nombres de la API, de lo ya medido en este repositorio (erp10Estimacion.ts cuerpoEmitida y erp10Cuadre.ts, CN0/RECT1/API1):
//   · GET /api/facturasestimaciones/emitidas → Ejercicio, Actividad, Numero, Fecha (AAAAMMDD), NombreCliente (40), CifCliente,
//     NumeroFactura (20), GrupoIngresos (+2..5 con ImporteIngreso1..5), ConceptoIngreso (40), Base1..4, Iva1..4, Cuota1..4,
//     CuotaRecargo1..4, BaseRetencion, PorcentajeRetencion, CuotaRetencion, TipoRetencion, Total, FechaPago, ImporteCobrado.
//   · GET /api/otros/ingresos → Ejercicio, Actividad, Numero, TipoIngreso (3, el grupo), Concepto (40), Fecha, Importe. NO medido:
//     nombre y NIF del cliente (Anny no tiene ninguno): se leen si vienen (NombreCliente/CifCliente/NifCliente) y, si no, quedan vacíos.
//   · El suplido (SUPLI en el fichero) NO está medido en la API: se lee de «Suplidos» o «Suplido» si viene; si no, 0.
//
// El TipoRetencion (1 normal, 5 módulos al 1 %) NO se guarda aparte: la base no tiene dónde (haría falta SQL). El % y la cuota de
// la retención sí entran con la factura. Solo importa a las empresas en módulos, que ALT no da de alta todavía.
// Puro: sin red ni base. Lo prueba tests/conta/alt4/ingresosTraer.test.ts con filas inventadas.

import { clave, fechaIso, grupoSumied, gruposRepartidos } from './erp10EstimacionTraer.ts'
import type { EmitidaCorta, OtroIngresoCorto } from './erp10Libros.ts'

type Fila = Record<string, unknown>

export const RUTAS_TRAER_INGRESOS = { emitidas: '/api/facturasestimaciones/emitidas', otrosIngresos: '/api/otros/ingresos' } as const

const num = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null
  const n = typeof x === 'number' ? x : Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const cero = (x: unknown) => num(x) ?? 0
const txt = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim())
const e2 = (n: number) => Math.round(n * 100) / 100
const ent = (x: unknown) => { const n = num(x); return n != null && Number.isInteger(n) ? n : null }

/** Una emitida de ERP10 (API) en la forma corta; sin clave válida, no entra y dice por qué. */
export function emitidaDeApi(f: Fila): { fila: EmitidaCorta | null; aviso: string | null } {
  const k = clave(f)
  if (typeof k === 'string') return { fila: null, aviso: `Una emitida de ERP10 ${k}: no entra.` }
  // REQ1 · Cada tramo con su recargo de equivalencia (CuotaRecargoN), solo si lo lleva: el 303 lo pone en la casilla de su tipo.
  const tramos = [1, 2, 3, 4]
    .map((i) => {
      const t: EmitidaCorta['tramos'][number] = { base: e2(cero(f[`Base${i}`])), pct: e2(cero(f[`Iva${i}`])), cuota: e2(cero(f[`Cuota${i}`])) }
      const rec = e2(cero(f[`CuotaRecargo${i}`]))
      if (rec !== 0) t.recargo = rec
      return t
    })
    .filter((t) => t.base !== 0 || t.cuota !== 0 || (t.recargo ?? 0) !== 0)
  const recargo = e2([1, 2, 3, 4].reduce((s, i) => s + cero(f[`CuotaRecargo${i}`]), 0))
  const cuotaRet = e2(cero(f.CuotaRetencion))
  const retencion = cuotaRet !== 0 ? { base: e2(cero(f.BaseRetencion)), pct: e2(cero(f.PorcentajeRetencion)), cuota: cuotaRet } : null
  const grupos = [
    { g: grupoSumied(f.GrupoIngresos), imp: cero(f.ImporteIngreso1) },
    ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(f[`GrupoIngresos${i}`]), imp: cero(f[`ImporteIngreso${i}`]) })),
  ].filter((x) => x.g)
  const conImporte = grupos.filter((x) => x.imp !== 0)
  const repartida = gruposRepartidos(grupos)
  const cobrada = fechaIso(f.FechaPago)
  return {
    fila: {
      ...k, fecha: fechaIso(f.Fecha), cliente: txt(f.NombreCliente).slice(0, 120), nif: txt(f.CifCliente), factura: txt(f.NumeroFactura),
      grupo: conImporte[0]?.g ?? grupos[0]?.g ?? null, ...(repartida ? { grupos: repartida } : {}), concepto: txt(f.ConceptoIngreso),
      tramos, recargo, retencion, total: num(f.Total) == null ? null : e2(cero(f.Total)), suplido: e2(cero(f.Suplidos ?? f.Suplido)),
      cobrada, importe_cobrado: cobrada && num(f.ImporteCobrado) ? e2(cero(f.ImporteCobrado)) : null,
    },
    aviso: null,
  }
}

/** Un otro ingreso de ERP10 (API) en la forma corta. */
export function otroIngresoDeApi(o: Fila): { fila: OtroIngresoCorto | null; aviso: string | null } {
  const k = clave(o)
  if (typeof k === 'string') return { fila: null, aviso: `Un otro ingreso de ERP10 ${k}: no entra.` }
  return {
    fila: {
      ...k, fecha: fechaIso(o.Fecha), cliente: txt(o.NombreCliente), nif: txt(o.CifCliente ?? o.NifCliente), grupo: grupoSumied(o.TipoIngreso),
      concepto: txt(o.Concepto), importe: num(o.Importe) == null ? null : e2(cero(o.Importe)), cobrada: fechaIso(o.FechaPago),
    },
    aviso: null,
  }
}

/** Lo leído de ERP10 → lo que se manda a la base (de todos los ejercicios o solo del pedido), con los avisos. */
export function ingresosParaLaBase(emitidas: readonly Fila[], otros: readonly Fila[], ejercicio: number | null = null):
  { emitidas: EmitidaCorta[]; otrosIngresos: OtroIngresoCorto[]; avisos: string[]; deOtroAnio: number } {
  const avisos: string[] = []
  let deOtroAnio = 0
  const es: EmitidaCorta[] = []
  for (const f of emitidas) {
    if (ejercicio != null && ent(f.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = emitidaDeApi(f)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) es.push(x.fila)
  }
  const os: OtroIngresoCorto[] = []
  for (const o of otros) {
    if (ejercicio != null && ent(o.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = otroIngresoDeApi(o)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) os.push(x.fila)
  }
  return { emitidas: es, otrosIngresos: os, avisos, deOtroAnio }
}
