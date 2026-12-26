// supabase/functions/_shared/erp10IngresosTraer.ts
//
// ALT4 (19/12) · TRAER DE ERP10 POR LA API LAS EMITIDAS Y LOS OTROS INGRESOS de un autónomo en estimación, en la forma corta que
// guarda conta_estimacion_traer_erp10_ingresos (la misma que da el fichero: EmitidaCorta y OtroIngresoCorto de erp10Libros.ts, así
// que fichero y API no se duplican: la clave es la de ERP10, ejercicio + actividad + número).
//
// Los nombres de la API, de lo ya medido en este repositorio (erp10Estimacion.ts cuerpoEmitida y erp10Cuadre.ts, CN0/RECT1/API1):
//   · GET /api/facturasestimaciones/emitidas → Ejercicio, Actividad, Numero, Fecha (AAAAMMDD), NombreCliente (40), CifCliente,
//     NumeroFactura (20), GrupoIngresos (+2..5 con ImporteIngreso1..5), ConceptoIngreso (40), Base1..4, Iva1..4, Cuota1..4,
//     CuotaRecargo1..4, BaseRetencion, PorcentajeRetencion, CuotaRetencion, TipoRetencion, Total, FechaPago, ImporteCobrado,
//     TipoFactura (UEV1, 21/12: 1 normal, 5 venta a un cliente de otro país de la UE).
//   · GET /api/otros/ingresos → Ejercicio, Actividad, Numero, TipoIngreso (3, el grupo), Concepto (40), Fecha, Importe. NO medido:
//     nombre y NIF del cliente (Anny no tiene ninguno): se leen si vienen (NombreCliente/CifCliente/NifCliente) y, si no, quedan vacíos.
//   · El suplido (SUPLI en el fichero) NO está medido en la API: se lee de «Suplidos» o «Suplido» si viene; si no, 0.
//
// RET2b · El TipoRetencion de ERP10 (1 profesionales, 5 módulos al 1 %…) y la BaseRetencion se guardan con la emitida
// (conta_estimacion_emitida.retencion_tipo_erp10 y retencion_base), para que el cuadre con ERP10 los compare.
// Puro: sin red ni base. Lo prueba tests/conta/alt4/ingresosTraer.test.ts con filas inventadas.

import { clave, fechaIso, grupoDeAnulada, grupoSumied, gruposRepartidos, sinIvaEnIngresos, sinSuplidoQueNoComputa, suplidoDeErp10 } from './erp10EstimacionTraer.ts'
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
  const retencion = cuotaRet !== 0 ? { base: e2(cero(f.BaseRetencion)), pct: e2(cero(f.PorcentajeRetencion)), cuota: cuotaRet, tipo: ent(f.TipoRetencion) } : null
  const deErp10 = [
    { g: grupoSumied(f.GrupoIngresos), imp: cero(f.ImporteIngreso1) },
    ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(f[`GrupoIngresos${i}`]), imp: cero(f[`ImporteIngreso${i}`]) })),
  ].filter((x) => x.g)
  const cobrada = fechaIso(f.FechaPago)
  // LOTE22 · La API no dice el suplido: es lo que sus grupos (ImporteIngreso1..5) pasan de la base (el 196, n.º 4 y 5 de 2026). No es lo que
  // le sobra al total: ahí entra también el céntimo de redondeo, y ERP10 no lo cuenta como ingreso (medido en 160, 680, 388, 392 y 530).
  // Si los grupos y el total no se confirman, sin suplido: la traída lo dice y no entra.
  const c100 = (n: number) => Math.round(n * 100)
  const base = c100(tramos.reduce((s, t) => s + t.base, 0))
  // VEN1 · Quien no deduce lleva su I.V.A. repercutido al ingreso, en el grupo 06: sale del reparto y va aparte.
  const { grupos: todos, ivaIngreso } = sinIvaEnIngresos(deErp10, base, c100(tramos.reduce((s, t) => s + t.cuota, 0)) + c100(recargo))
  // DIF10 · Si va en un grupo que no computa (el 10), ese grupo sale de los suyos y se dice.
  const { grupos, suplido: noComputa } = sinSuplidoQueNoComputa(todos, base)
  const suplido = noComputa !== null ? noComputa / 100
    : f.Suplidos != null || f.Suplido != null ? e2(cero(f.Suplidos ?? f.Suplido)) : (suplidoDeErp10(base, c100(todos.reduce((s, x) => s + x.imp, 0)), c100(cero(f.Total)) - base - c100(tramos.reduce((s, t) => s + t.cuota, 0)) - c100(recargo) + c100(cuotaRet)) ?? 0) / 100
  const conImporte = grupos.filter((x) => x.imp !== 0)
  const repartida = gruposRepartidos(grupos)
  return {
    fila: {
      ...k, fecha: fechaIso(f.Fecha), cliente: txt(f.NombreCliente).slice(0, 120), nif: txt(f.CifCliente), factura: txt(f.NumeroFactura),
      grupo: conImporte[0]?.g ?? grupos[0]?.g ?? grupoDeAnulada([c100(cero(f.Total)), c100(cuotaRet), ...tramos.flatMap((t) => [c100(t.base), c100(t.cuota), c100(t.recargo ?? 0)])]), ...(repartida ? { grupos: repartida } : {}), concepto: txt(f.ConceptoIngreso),
      tramos, recargo, retencion, total: num(f.Total) == null ? null : e2(cero(f.Total)), suplido, ...(noComputa !== null ? { suplido_no_computa: true } : {}), ...(ivaIngreso !== null ? { iva_ingreso: ivaIngreso / 100 } : {}),
      cobrada, importe_cobrado: cobrada && num(f.ImporteCobrado) ? e2(cero(f.ImporteCobrado)) : null,
      // UEV1 · El TipoFactura (5 = venta a la UE): el 303 lleva su tramo al 0 % y sin cuota a la [59], como ERP10.
      tipo_factura: ent(f.TipoFactura),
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

/** RET2b · Sonda: cuántas facturas hay con cada TipoRetencion y % de retención (solo las que retienen). Puro. */
export function contarRetenciones(filas: readonly Fila[]): { tipo: number | null; pct: number; cuantas: number }[] {
  const m = new Map<string, { tipo: number | null; pct: number; cuantas: number }>()
  for (const f of filas) {
    if (cero(f.CuotaRetencion) === 0) continue
    const tipo = ent(f.TipoRetencion), pct = e2(cero(f.PorcentajeRetencion)), k = `${tipo}|${pct}`
    const x = m.get(k) ?? { tipo, pct, cuantas: 0 }
    x.cuantas++; m.set(k, x)
  }
  return [...m.values()].sort((a, b) => (a.tipo ?? 99) - (b.tipo ?? 99) || a.pct - b.pct)
}
