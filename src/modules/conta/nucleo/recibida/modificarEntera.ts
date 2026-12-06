// src/modules/conta/nucleo/recibida/modificarEntera.ts
//
// X40 · «Modificar» una recibida contabilizada abre la factura ENTERA, como ERP10 (Julio, 06/12). Lo que se calcula sin
// React ni red:
//   · lo que se le manda a la base (conta_recibida_modificar_entera, 1200): la factura como está en la ficha (el
//     proveedor, el número, las fechas, el tipo de operación, el IVA por tipos, la retención, el recargo, las
//     contrapartidas, el concepto y las observaciones). La base guarda solo lo que cambia y lo apunta en el historial;
//   · la factura leída con lo escrito encima (filaModificada), para sacar su asiento con la MISMA propuesta que al
//     validarla (asientoDeLaModificada), sin guardar nada;
//   · las cuentas cambiadas a mano en el asiento (aMano), sobre esas líneas;
//   · el aviso de los pagos: se quedan; si el total nuevo no los cubre o queda por debajo, se dice (como pagos.ts).

import { cambiosParaLaBase, totalesDe, type BorradorFicha } from '@/modules/conta/documentos/fichaRecibida'
import { estadoDePagos } from './pagos'
import { esLineaDeGasto } from './contabilizada'

type Fila = Record<string, unknown>

/** Lo que se manda a la base: las claves de conta_recibida_modificar_entera. */
export interface CambiosEnteros {
  proveedor?: string | null
  numero?: string
  fecha?: string | null
  fecha_contable?: string | null
  operacion?: string | null
  iva?: { tipo: number; base: number; cuota: number; recargo_tipo?: number | null; recargo?: number | null }[]
  retencion?: { tipo?: number; tipo_id?: string; base: number; importe: number } | null
  gasto?: { cuenta: string; local: string | null; comun: boolean; importe: number }[]
  concepto?: string | null
  observaciones?: string | null
}

/** Lo de la cabecera y de «Otros datos» que también se cambia al modificar (sin guardarse al momento, como en la nueva). */
export interface CabeceraModificada { operacion?: string | null; concepto?: string | null; observaciones?: string | null; fechaContable?: string | null }

/** Las claves de la cabecera que «Modificar» guarda con lo demás; las otras (trimestre, marca, datos de línea…) no. */
export const CLAVES_CABECERA = ['operacion', 'concepto', 'observaciones'] as const

/**
 * Lo que se le manda a la base, de la ficha entera. `retencionTipoId`: el tipo de la retención de la factura si sigue
 * siendo el mismo tanto (si no, la base lo busca por su %). La fecha contable: null = la de la factura.
 */
export function cambiosDeLaFicha(b: BorradorFicha, cab: { operacion: string | null; concepto: string | null; observaciones: string | null; fechaContable: string | null },
  o: { retencionTipoId?: string | null } = {}): CambiosEnteros {
  const p = cambiosParaLaBase(b, ['proveedorId', 'numero', 'fecha', 'iva', 'retencion', 'gastos'], { comun: '', retencionTipoId: o.retencionTipoId ?? null })
  const iva = ((p.iva ?? []) as { tipo: number | null; base: number | null; cuota: number; recargo_tipo?: number | null; recargo?: number | null }[])
    .filter((l) => l.tipo !== null && l.base !== null && !(l.base === 0 && l.cuota === 0))
    .map((l) => ({ ...l, tipo: l.tipo as number, base: l.base as number }))
  const fechaContable = cab.fechaContable && cab.fechaContable !== b.fecha ? cab.fechaContable : null
  return {
    proveedor: (p.proveedor as string | null) ?? null,
    numero: String(p.numero ?? ''),
    fecha: (p.fecha as string | null) ?? null,
    fecha_contable: fechaContable,
    operacion: cab.operacion,
    iva,
    retencion: (p.retencion as CambiosEnteros['retencion']) ?? null,
    gasto: (p.gasto ?? []) as CambiosEnteros['gasto'],
    concepto: cab.concepto?.trim() || null,
    observaciones: cab.observaciones?.trim() || null,
  }
}

const cent = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100)

/**
 * La factura leída (la fila de facturasDeProveedor) con lo escrito encima, como si se hubiera guardado: así su asiento
 * sale de la MISMA propuesta que al validarla. `proveedor`: la ficha del proveedor nuevo (si cambia), con los campos
 * que lee la propuesta. Sin asiento a mano guardado: el asiento sale de lo escrito (y las cuentas tocadas, con aMano).
 */
export function filaModificada(f: Fila, c: CambiosEnteros, proveedor: Fila | null = null): Fila {
  const x: Fila = { ...f, entry_overrides: null }
  if (c.proveedor && c.proveedor !== f.supplier_id) { x.supplier_id = c.proveedor; if (proveedor) x.supplier = proveedor }
  if (c.numero !== undefined) x.invoice_number = c.numero
  if (c.fecha) x.invoice_date = c.fecha
  if (c.fecha_contable !== undefined) x.accounting_date = c.fecha_contable
  if (c.operacion !== undefined) x.vat_operation = c.operacion
  if (c.concepto !== undefined) x.entry_concept = c.concepto
  const gasto = c.gasto ?? []
  if (c.iva) {
    const cuenta = gasto[0]?.cuenta ?? null
    x.supplier_invoice_tax = c.iva.map((l) => ({ vat_pct: l.tipo, base: l.base, vat_amount: l.cuota }))
    // Una línea por tipo, con su base: la propuesta reparte el gasto desde las líneas (lineasYCuotas).
    x.supplier_invoice_line = c.iva.map((l) => ({ line_amount: l.base, vat_pct: l.tipo, expense_account_code: cuenta }))
  }
  if (c.retencion !== undefined) {
    x.withholding_amount = c.retencion ? c.retencion.importe : null
    if (c.retencion?.tipo_id) x.withholding_rate_id = c.retencion.tipo_id
    if (!c.retencion) x.withholding_rate_id = null
  }
  if (c.iva || c.retencion !== undefined) {
    const t = (c.iva ?? []).reduce((s, l) => s + cent(l.base) + cent(l.cuota) + cent(l.recargo ?? 0), 0) - cent(c.retencion?.importe ?? 0)
    const total = t / 100
    x.grand_total = Number(f.grand_total) < 0 ? -Math.abs(total) : total
  }
  if (c.gasto) {
    x.supplier_invoice_expense = gasto.map((g, i) => ({ position: i, account_code: g.cuenta, location_id: g.local, is_common: g.comun, amount: g.importe }))
  }
  return x
}

/** Una línea del asiento tal como la espera la base (la de journal_entry_proponer). */
export interface LineaAsientoBase { cuenta: string; debe: number; haber: number; [k: string]: unknown }

/**
 * Las cuentas cambiadas a mano en el asiento («Editar el asiento a mano»: código de antes → código nuevo), sobre las
 * líneas que salen. Solo las de gasto: la del proveedor y la del IVA son las de su ficha y su tipo.
 */
export function conAMano<T extends LineaAsientoBase>(lineas: readonly T[], aMano: Readonly<Record<string, string>>): T[] {
  return lineas.map((l) => {
    const otra = aMano[l.cuenta]
    return otra && otra !== l.cuenta && esLineaDeGasto(l.cuenta) ? { ...l, cuenta: otra } : l
  })
}

/**
 * Los pagos se quedan al modificar. Lo que dice la ficha, en ámbar, mientras se escribe: null sin pagos o si el total
 * nuevo los sigue cubriendo igual. `no`: la base no lo dejará guardar (el total por debajo de lo pagado).
 */
export function avisoDePagos(totalNuevo: number, pagado: number, totalAntes: number): { no: boolean; texto: string } | null {
  if (cent(pagado) <= 0) return null
  const e = estadoDePagos(totalNuevo, [{ importe: pagado }])
  const euros = (n: number) => `${(cent(n) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
  if (cent(pagado) > cent(totalNuevo)) return { no: true, texto: `Tiene ${euros(pagado)} pagados: el total no puede quedar en ${euros(totalNuevo)}, por debajo. Cambia o quita un pago antes.` }
  if (cent(totalNuevo) === cent(totalAntes)) return null
  return e.pendiente > 0
    ? { no: false, texto: `Sus pagos se quedan (${euros(pagado)}): con el total nuevo faltarán ${euros(e.pendiente)} por pagar.` }
    : { no: false, texto: `Sus pagos (${euros(pagado)}) siguen cubriendo el total nuevo.` }
}

/** El total de la ficha mientras se escribe (base + cuota + recargo − retención), para el aviso de los pagos. */
export const totalDeLaFicha = (b: Pick<BorradorFicha, 'iva' | 'retencion' | 'recargo'>) => totalesDe(b).total

/** La cabecera que se ve mientras se modifica: lo escrito (aún sin guardar) encima de lo leído. */
export function cabeceraVista<T extends { operacion: unknown; concepto: string | null; observaciones: string | null }>(leida: T | null | undefined, mod: CabeceraModificada): T | null | undefined {
  if (!leida) return leida
  return {
    ...leida,
    ...(mod.operacion !== undefined ? { operacion: mod.operacion } : {}),
    ...(mod.concepto !== undefined ? { concepto: mod.concepto } : {}),
    ...(mod.observaciones !== undefined ? { observaciones: mod.observaciones } : {}),
  }
}

/**
 * Las contrapartidas de la ficha de una contabilizada: las líneas de gasto de su asiento (cuenta, local e importe), las
 * que de verdad están en él. null si no suman la base (con recargo o IVA no deducible metidos en el gasto): entonces
 * la ficha usa las guardadas, como hasta ahora.
 */
export function repartoDelAsiento(apuntes: readonly { cuenta: string; debe: number; haber: number; localId: string | null; comun: boolean }[], base: number | null | undefined):
  { cuenta: string; local: string | null; importe: number }[] | null {
  if (base === null || base === undefined) return null
  const abono = base < 0
  const g = apuntes.filter((a) => esLineaDeGasto(a.cuenta) && (abono ? a.haber : a.debe) > 0)
    .map((a) => ({ cuenta: a.cuenta, local: a.comun ? null : a.localId, importe: abono ? -a.haber : a.debe }))
  if (!g.length || g.reduce((t, x) => t + cent(x.importe), 0) !== cent(base)) return null
  return g
}
