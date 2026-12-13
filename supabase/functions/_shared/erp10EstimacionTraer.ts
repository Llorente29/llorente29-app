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
// La clave de cada documento es la de ERP10: ejercicio, actividad y número. Una factura de ERP10 repartida en varios
// grupos entra con el de MAYOR importe (Sumied aún pone un grupo por factura) y se dice en los avisos.
//
// Puro: sin red ni base. Lo prueba tests/conta/rec1/estimacionTraer.test.ts.

export const RUTAS_TRAER_ESTIMACION = {
  recibidas: '/api/facturasestimaciones/recibidas',
  otrosGastos: '/api/otros/gastos',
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

/** Una recibida de ERP10 en la forma corta, con sus avisos. */
export function recibidaCorta(f: Fila): { fila: RecibidaCorta | null; aviso: string | null } {
  const k = clave(f)
  if (typeof k === 'string') return { fila: null, aviso: `Una recibida de ERP10 ${k}: no entra.` }
  const nom = `n.º ${k.numero} del ${k.ejercicio} (actividad ${k.actividad})`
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
  let grupo = grupos[0]?.g ?? null
  let aviso: string | null = null
  if (conImporte.length > 1) {
    const mayor = [...conImporte].sort((a, b) => Math.abs(b.imp) - Math.abs(a.imp))[0]
    grupo = mayor.g
    aviso = `Recibida ${nom}: en ERP10 va repartida en ${conImporte.length} grupos; entra con el ${grupo}, el de mayor importe. Mírala.`
  }
  const pagada = f.FacturaPagada === true || fechaIso(f.FechaPago) ? fechaIso(f.FechaPago) : null
  return {
    fila: {
      ...k, fecha: fechaIso(f.Fecha), proveedor: txt(f.NombreProveedor).slice(0, 120), nif: txt(f.CifProveedor), factura: txt(f.NumeroFactura),
      grupo, tramos, recargo, retencion, total: num(f.Total) == null ? null : e2(cero(f.Total)), pagada,
      importe_pagado: pagada && num(f.ImporteCobrado) ? e2(cero(f.ImporteCobrado)) : null,
    },
    aviso,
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

/** Lo leído de ERP10 → lo que se manda a la base: solo el ejercicio pedido, en la forma corta, y los avisos. */
export function paraLaBase(recibidas: readonly Fila[], otros: readonly Fila[], ejercicio: number): { recibidas: RecibidaCorta[]; otros: OtroCorto[]; avisos: string[]; deOtroAnio: number } {
  const avisos: string[] = []
  let deOtroAnio = 0
  const rs: RecibidaCorta[] = []
  for (const f of recibidas) {
    if (ent(f.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = recibidaCorta(f)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) rs.push(x.fila)
  }
  const os: OtroCorto[] = []
  for (const o of otros) {
    if (ent(o.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = otroCorto(o)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) os.push(x.fila)
  }
  return { recibidas: rs, otros: os, avisos, deOtroAnio }
}

/** La ruta de un listado del ejercicio, ordenada (para que las páginas salgan siempre en el mismo orden), con la misma
 *  forma de los parámetros que el resto de ERP10 (la clave tal cual, el valor con encodeURIComponent). */
export function rutaDelEjercicio(ruta: string, ejercicio: number, conFiltro: boolean): string {
  const p: [string, string][] = [...(conFiltro ? [['$filter', `Ejercicio eq ${ejercicio}`] as [string, string]] : []), ['$orderby', 'Numero']]
  return `${ruta}?${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}
