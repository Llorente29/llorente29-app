// src/modules/conta/estimacion/recibidas.ts
//
// REC1 (13/12) · Lo que Sumied propone en «Introducción de facturas recibidas» de un autónomo en estimación, puro (sin
// base): de dónde vino cada factura, el grupo que le pone, el cargo del banco que la paga y si un papel leído parece de
// verdad una factura. Lo prueba tests/unit/modules/conta/estimacion/recibidas.test.ts.

import type { FacturaParaLibro, GrupoPuesto } from './libro'

/** De dónde vino una recibida: leída de un PDF subido (Documentos), traída de ERP10, o de Compras (a mano, del correo…). */
export type OrigenRecibida = 'pdf' | 'erp10' | 'compras'

export const TEXTO_ORIGEN: Record<OrigenRecibida, string> = {
  pdf: 'Leída del PDF',
  erp10: 'Traída de ERP10',
  compras: 'De Compras',
}
/** Lo que cabe en la columna «De dónde» de «Últimas facturas» a 1366 (el texto entero, al pasar el ratón). */
export const CORTO_ORIGEN: Record<OrigenRecibida, string> = { pdf: 'PDF', erp10: 'ERP10', compras: 'Compras' }

/** source de supplier_invoice → su origen. */
export function origenDe(source: string | null | undefined): OrigenRecibida {
  return source === 'ocr' ? 'pdf' : source === 'traida' ? 'erp10' : 'compras'
}

/** Un NIF comparable (sin espacios, guiones ni «ES» delante), como _conta_nif_clave de la base. */
export function nifClave(x: string | null | undefined): string {
  const t = String(x ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^(EUVAT|NIFIVA|VATNO|VAT|NIF|CIF|TVA)/, '')
  return /^ES[A-Z0-9]{9}$/.test(t) ? t.slice(2) : t
}

/**
 * El grupo de gastos que llevaron las últimas facturas GUARDADAS de cada proveedor (por su NIF): lo que el despacho ya
 * decidió (en Sumied o en ERP10) es la mejor propuesta para la siguiente. La más reciente manda.
 */
export function gruposPorProveedor(facturas: readonly FacturaParaLibro[], puestos: ReadonlyMap<string, GrupoPuesto>): Map<string, string> {
  const m = new Map<string, { grupo: string; fecha: string }>()
  for (const f of facturas) {
    const p = puestos.get(f.id)
    const k = nifClave(f.nif)
    if (!p || !k) continue
    const ya = m.get(k)
    if (!ya || f.fecha > ya.fecha) m.set(k, { grupo: p.grupo, fecha: f.fecha })
  }
  return new Map([...m].map(([k, v]) => [k, v.grupo]))
}

/** ¿Parece una factura? Un papel leído sin número de factura o sin el NIF de quien la emite suele ser otra cosa. */
export function pareceFactura(f: Pick<FacturaParaLibro, 'numero' | 'nif' | 'recibida'>): { si: boolean; porque: string | null } {
  if (f.recibida?.origen !== 'pdf') return { si: true, porque: null }
  const falta = [!f.numero.trim() ? 'número de factura' : null, !nifClave(f.nif) ? 'N.I.F. de quien la emite' : null].filter(Boolean)
  return falta.length ? { si: false, porque: `no trae ${falta.join(' ni ')}` } : { si: true, porque: null }
}

/** Un movimiento del banco de la empresa (solo lo que hace falta para casar un pago). */
export interface CargoBanco { id: string; fecha: string; importe: number; concepto: string; tarjeta: boolean; recibo: boolean }

/** Días entre dos fechas AAAA-MM-DD (b − a). */
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Hasta cuántos días antes y después de la fecha de la factura se busca su cargo. */
export const VENTANA_CARGO = { antes: 7, despues: 60 }

/**
 * El cargo del banco que paga una recibida: el MISMO importe (en céntimos) entre 7 días antes y 60 después de su fecha, que
 * no pague ya otra. Si hay varios, el que nombra al proveedor en su concepto; si sigue habiendo más de uno, ninguno (no se
 * adivina: lo elige la persona en «Revisar el banco»).
 */
export function cargoQuePaga(f: Pick<FacturaParaLibro, 'fecha' | 'total' | 'tercero'>, cargos: readonly CargoBanco[], usados: ReadonlySet<string>): CargoBanco | null {
  if (!f.fecha || !f.total) return null
  const candidatos = cargos.filter((c) => !usados.has(c.id) && c.importe === -f.total && dias(f.fecha, c.fecha) >= -VENTANA_CARGO.antes && dias(f.fecha, c.fecha) <= VENTANA_CARGO.despues)
  if (candidatos.length <= 1) return candidatos[0] ?? null
  const palabras = f.tercero.toUpperCase().split(/[^A-Z0-9ÁÉÍÓÚÑÜ]+/).filter((p) => p.length >= 4 && !['SOCIEDAD', 'LIMITADA', 'ESPAÑA', 'SERVICIOS'].includes(p))
  const nombran = candidatos.filter((c) => palabras.some((p) => c.concepto.toUpperCase().includes(p)))
  return nombran.length === 1 ? nombran[0] : null
}

/** El medio de pago que dice un cargo del banco. */
export function medioDelCargo(c: CargoBanco): string {
  return c.tarjeta ? 'Tarjeta' : c.recibo ? 'Domiciliación' : 'Cargo en cuenta'
}

/** «Cargo del banco del 05/10/2026: CONCEPTO», en 60 letras como mucho (lo que cabe en «Datos del pago»). */
export function datosDelCargo(c: CargoBanco): string {
  const f = `${c.fecha.slice(8, 10)}/${c.fecha.slice(5, 7)}/${c.fecha.slice(0, 4)}`
  return `Cargo del banco del ${f}${c.concepto ? `: ${c.concepto}` : ''}`.slice(0, 60)
}

/** Los Estados de la UE (sin España) por las dos letras de su NIF-IVA. Las mismas que la base (_conta_pais_ue_del_nif, UE1). */
const UE_NIF = /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|GR|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z]{2,13}$/

/**
 * UE1 (17/12) · El tipo de operación de una recibida de un autónomo, con la MISMA regla que su 303 (IVA1b, 0800): es
 * autoliquidada si trae I.V.A. y su total es la base (menos la retención), como las lleva ERP10; de la UE por las dos letras
 * del NIF, intracomunitaria de servicios ([10]/[11] y [36]/[37]); si no, inversión del sujeto pasivo. Lo demás, interiores.
 * Importes en céntimos.
 */
export function operacionRecibida(f: Pick<FacturaParaLibro, 'nif' | 'base' | 'iva' | 'retencion' | 'total'>): string {
  const autoliquidada = f.iva !== 0 && Math.abs(f.total - (f.base - f.retencion)) <= 2
  if (!autoliquidada) return 'Operaciones interiores'
  const nif = String(f.nif ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
  return UE_NIF.test(nif) ? 'Adquisición intracomunitaria de servicios' : 'Inversión del sujeto pasivo'
}
