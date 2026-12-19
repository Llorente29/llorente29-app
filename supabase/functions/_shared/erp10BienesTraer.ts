// supabase/functions/_shared/erp10BienesTraer.ts
//
// ALT4c (19/12) · TRAER DE ERP10 POR LA API LOS BIENES DE INVERSIÓN de un autónomo en estimación, en la forma de BienParaLaBase
// (la misma que da el fichero 016: erp10Bienes.ts), para conta_importar_empresa_erp10_bienes (BIE1). Clave: empresa + Codigo.
//
// GET /api/facturasestimaciones/inmovilizados/{empresa} (medido 19/12): Codigo, Actividad, Denominacion, Proveedor (CÓDIGO de ERP10, sin
// NIF ni nombre), FechaDisposicion, FechaCompra, FechaVenta (AAAAMMDD), PrecioCompra, ImporteVenta, ValorResidual, TipoElemento,
// Clasificacion, NumFacturaCompra, PorcentAmortizacionAnual. NO trae amortización año a año, ni TIP/TIPINM ni observaciones.
//
// REGLA DE JULIO (19/12, nada se deduce): solo es CONOCIDO TipoElemento = 1 y Clasificacion = 1 (los 5 de 6 bienes medidos; el 6.º tiene
// Clasificacion 2 y no se sabe qué es). Un bien con otro TipoElemento u otra Clasificacion, o con un 0 % (o sin %), entra MARCADO
// «a revisar» y NO AMORTIZA hasta que una persona lo confirme: porcentaje y grupo van vacíos (la base lo lee como «no se amortiza») y el
// % de ERP10 se guarda en `erp10`. También entra a revisar lo que la base rechazaría (% > 100, importes negativos, venta anterior a la puesta en marcha, sin fecha de puesta en marcha). Nada se da por material ni por inmaterial: `inmaterial` es siempre false y TipoElemento y
// Clasificacion se guardan TAL CUAL en `erp10`.
// Puro: sin red ni base. Lo prueba tests/conta/alt4c/bienesTraer.test.ts con filas inventadas.

import { fechaIso } from './erp10EstimacionTraer.ts'
import type { BienParaLaBase } from './erp10Bienes.ts'

type Fila = Record<string, unknown>

export const RUTA_TRAER_BIENES = (empresa: string) => `/api/facturasestimaciones/inmovilizados/${encodeURIComponent(empresa.replace(/\D/g, '') || '0')}`

const TIPO_ELEMENTO_CONOCIDO = 1
const CLASIFICACION_CONOCIDA = 1
const GRUPO_POR_PCT: Record<number, number> = { 3: 1, 10: 2, 12: 3, 26: 5, 30: 6, 8: 8, 4: 9, 2: 10 }

const num = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null
  const n = typeof x === 'number' ? x : Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const txt = (x: unknown) => (x == null ? '' : String(x).trim())
const e2 = (n: number) => Math.round(n * 100) / 100
const ent = (x: unknown) => { const n = num(x); return n != null && Number.isInteger(n) ? n : null }

export interface BienDeApi extends BienParaLaBase { erp10: BienParaLaBase['erp10'] & Record<string, unknown> }

/** Un bien de ERP10 (API) → BienParaLaBase, o null con el porqué si no entra. */
export function bienDeApi(f: Fila): { fila: BienDeApi | null; aviso: string | null; revisar: boolean } {
  const codigo = ent(f.Codigo)
  const nombre = txt(f.Denominacion)
  const fecha = fechaIso(f.FechaDisposicion) ?? fechaIso(f.FechaCompra)
  if (codigo == null || codigo < 1 || codigo > 999999 || !fecha || num(f.PrecioCompra) == null) {
    return { fila: null, revisar: false, aviso: `Bien de inversión ${codigo ?? '(sin código)'} («${nombre}»): en ERP10 no tiene código, fecha de puesta en funcionamiento o precio; no entra. Ponlo en ERP10 y vuelve a pulsar «Traer de ERP10».` }
  }
  const tipo = ent(f.TipoElemento), clasif = ent(f.Clasificacion)
  const pctErp = num(f.PorcentAmortizacionAnual)
  const pct = pctErp != null && pctErp > 0 ? e2(pctErp) : null
  const motivos: string[] = []
  if (tipo !== TIPO_ELEMENTO_CONOCIDO) motivos.push(`TipoElemento ${tipo ?? 'vacío'} de ERP10 sin significado conocido`)
  if (clasif !== CLASIFICACION_CONOCIDA) motivos.push(`Clasificacion ${clasif ?? 'vacía'} de ERP10 sin significado conocido`)
  if (pct == null) motivos.push('sin % de amortización (0 % en ERP10)')
  if (pct != null && pct > 100) motivos.push(`% de amortización ${pct} fuera de 0–100`)
  if (!fechaIso(f.FechaDisposicion)) motivos.push('sin fecha de puesta en funcionamiento (se usa la de compra)')
  const venta = fechaIso(f.FechaVenta)
  const bajaValida = !!venta && venta >= fecha
  if (venta && !bajaValida) motivos.push('fecha de venta anterior a la puesta en funcionamiento (no se aplica)')
  if ((num(f.ImporteVenta) ?? 0) < 0 || (num(f.ValorResidual) ?? 0) < 0 || (num(f.PrecioCompra) ?? 0) < 0) motivos.push('importe negativo en ERP10 (se pone a 0)')
  const revisar = motivos.length > 0
  const precioOk = Math.max(0, e2(num(f.PrecioCompra) ?? 0))
  return {
    revisar,
    aviso: revisar ? `Bien de inversión ${codigo} («${nombre}»): A REVISAR, no se amortiza hasta que lo confirmes (${motivos.join('; ')}).` : null,
    fila: {
      codigo, descripcion: nombre || `Bien ${codigo} de ERP10`, actividad: ent(f.Actividad) || null,
      proveedor: null, proveedor_nif: null, proveedor_erp10: ent(f.Proveedor) || null,
      fecha_funcionamiento: fecha, fecha_compra: fechaIso(f.FechaCompra), factura_compra: txt(f.NumFacturaCompra) || null,
      precio: precioOk, valor_residual: Math.max(0, Math.min(e2(num(f.ValorResidual) ?? 0), precioOk)),
      porcentaje: revisar ? null : pct, grupo_tabla: !revisar && pct != null ? GRUPO_POR_PCT[pct] ?? null : null,
      inmaterial: false,
      fecha_baja: bajaValida ? venta : null, motivo_baja: bajaValida ? 'venta' : null, importe_venta: bajaValida ? Math.max(0, e2(num(f.ImporteVenta) ?? 0)) : null,
      observaciones: revisar ? `A revisar: ${motivos.join('; ')}. No se amortiza hasta confirmarlo.` : null,
      erp10: { TIP: null, TIPINM: null, TipoElemento: f.TipoElemento ?? null, Clasificacion: f.Clasificacion ?? null, PorcentAmortizacionAnual: f.PorcentAmortizacionAnual ?? null, FechaVenta: f.FechaVenta ?? null, revisar },
    },
  }
}

/** Lo leído de ERP10 → lo que se manda a la base, con los avisos. Un código repetido en la lista no entra dos veces. */
export function bienesParaLaBase(filas: readonly Fila[]): { bienes: BienDeApi[]; avisos: string[]; aRevisar: number } {
  const avisos: string[] = []
  const bienes: BienDeApi[] = []
  const vistos = new Set<number>()
  let aRevisar = 0
  for (const f of filas) {
    const x = bienDeApi(f)
    if (x.aviso) avisos.push(x.aviso)
    if (!x.fila) continue
    if (vistos.has(x.fila.codigo)) { avisos.push(`Bien de inversión ${x.fila.codigo}: repetido en ERP10; solo entra el primero.`); continue }
    vistos.add(x.fila.codigo)
    if (x.revisar) aRevisar++
    bienes.push(x.fila)
  }
  return { bienes, avisos, aRevisar }
}

/** La respuesta de GET …/inmovilizados/{empresa} (medida: una sola llamada, sin paginar) → sus filas. Una forma que no es lista, error. */
export function filasDeBienes(j: unknown): Fila[] {
  const d = Array.isArray(j) ? j : (j as { Datos?: unknown } | null)?.Datos
  if (!Array.isArray(d)) throw new Error('ERP10 no ha dado la lista de bienes de inversión en la forma esperada')
  return d as Fila[]
}
