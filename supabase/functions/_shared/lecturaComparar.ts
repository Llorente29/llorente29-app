// supabase/functions/_shared/lecturaComparar.ts
//
// H55 (09/12) · COMPARAR UNA LECTURA CON SU REFERENCIA, CAMPO A CAMPO.
// La referencia es lo que validó la persona (la factura aprobada, con sus
// tipos y sus líneas); si no hay validación, la lectura guardada (Opus). La
// salida son solo aciertos (1/0) y recuentos: nada de lo leído sale de aquí.
// Núcleo puro: sin red, sin base, sin Deno ni Node.

import { claveNumero, normalizarNif, type Lectura } from './lecturaFactura.ts';
import type { ParsedDoc } from './ocrAlbaranNucleo.ts';

export type LineaRef = { texto: string | null; cantidad: number | null; precio: number | null; importe: number | null };
export type Referencia = {
  nif: string | null;
  numero: string | null;          // ya en clave (claveNumero)
  fecha: string | null;           // AAAA-MM-DD
  base: number | null;
  cuota: number | null;
  recargo: number | null;
  total: number | null;
  tipos: { tipo: number; base: number; cuota: number }[] | null;  // null: no hay con qué comparar
  lineas: LineaRef[];
};

const num = (x: unknown): number | null => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
// En céntimos y sin signo: el signo del abono lo pone cada lado a su manera (la
// factura aprobada lo guarda en negativo; lo leído, según el papel).
const cts = (x: number | null | undefined) => (x == null ? null : Math.abs(Math.round(x * 100)));

/** La referencia de una factura validada por la persona (supplier_invoice + tipos + líneas). */
export function referenciaDeFactura(
  f: { issuer_tax_id: string | null; invoice_number: string | null; invoice_date: string | null; tax_base_total: unknown; tax_total: unknown; grand_total: unknown; surcharge_total: unknown },
  tipos: { vat_pct: unknown; base: unknown; vat_amount: unknown }[],
  lineas: { raw_text: string | null; qty: unknown; unit_price: unknown; line_amount: unknown }[],
): Referencia {
  return {
    nif: normalizarNif(f.issuer_tax_id),
    numero: claveNumero(f.invoice_number),
    fecha: f.invoice_date ? String(f.invoice_date).slice(0, 10) : null,
    base: num(f.tax_base_total),
    cuota: num(f.tax_total),
    recargo: num(f.surcharge_total),
    total: num(f.grand_total),
    tipos: tipos.length ? tipos.map((t) => ({ tipo: num(t.vat_pct) ?? 0, base: num(t.base) ?? 0, cuota: num(t.vat_amount) ?? 0 })) : null,
    lineas: lineas.map((l) => ({ texto: l.raw_text, cantidad: num(l.qty), precio: num(l.unit_price), importe: num(l.line_amount) })),
  };
}

/** Lo leído (por un modelo) con la forma de la referencia. lectura = leerFactura(...) en modo factura. */
export function referenciaDeLectura(parsed: ParsedDoc | null, lectura: Lectura | null): Referencia {
  const d = parsed?.document;
  const f = lectura?.factura;
  return {
    nif: f ? f.proveedor.nif : normalizarNif(d?.supplier_tax_id),
    numero: f ? f.numeroClave : claveNumero(d?.doc_number),
    fecha: f ? f.fecha : d?.doc_date ?? null,
    base: f ? f.base : num(d?.tax_base_total),
    cuota: f ? f.cuota : num(d?.tax_total),
    recargo: f ? f.recargo : null,
    total: f ? f.total : num(d?.grand_total),
    tipos: f ? f.tipos.map((t) => ({ tipo: t.tipo, base: t.base, cuota: t.cuota })) : null,
    lineas: (parsed?.lines ?? []).map((l) => ({ texto: l.raw_text ?? null, cantidad: num(l.quantity), precio: num(l.unit_price_net), importe: num(l.line_amount) })),
  };
}

const textoNorm = (s: string | null) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/** Dos descripciones son la misma si comparten al menos el 60 % de sus palabras (Jaccard). */
export function mismaDescripcion(a: string | null, b: string | null): boolean {
  const x = new Set(textoNorm(a).split(' ').filter(Boolean));
  const y = new Set(textoNorm(b).split(' ').filter(Boolean));
  if (!x.size && !y.size) return true;
  const comunes = [...x].filter((w) => y.has(w)).length;
  return comunes / new Set([...x, ...y]).size >= 0.6;
}
const casi = (a: number | null, b: number | null, tol: number) =>
  a == null && b == null ? true : a == null || b == null ? false : Math.abs(Math.abs(a) - Math.abs(b)) <= tol;

export type Aciertos = {
  nif: 0 | 1; numero: 0 | 1; fecha: 0 | 1; base: 0 | 1; cuota: 0 | 1; recargo: 0 | 1; total: 0 | 1;
  tipos: 0 | 1 | null;  // null: la referencia no trae tipos
  lineas_ref: number; lineas_leidas: number; lineas_emparejadas: number;
  lineas_descripcion: number; lineas_cantidad: number; lineas_precio: number;
};

/**
 * Campo a campo. Las líneas se emparejan por importe (al céntimo) y, si no,
 * por descripción; de cada pareja se mira descripción, cantidad (±0,001) y
 * precio (±0,01).
 */
export function comparar(leida: Referencia, ref: Referencia): Aciertos {
  const b = (v: boolean): 0 | 1 => (v ? 1 : 0);
  const tiposDe = (t: Referencia['tipos']) =>
    (t ?? []).filter((x) => x.base !== 0 || x.cuota !== 0).map((x) => `${x.tipo}|${cts(x.base)}|${cts(x.cuota)}`).sort().join(',');
  const libres = leida.lineas.map((l, i) => ({ l, i }));
  let emparejadas = 0, descripcion = 0, cantidad = 0, precio = 0;
  for (const r of ref.lineas) {
    let k = libres.findIndex((c) => r.importe != null && cts(c.l.importe) === cts(r.importe));
    if (k < 0) k = libres.findIndex((c) => mismaDescripcion(c.l.texto, r.texto));
    if (k < 0) continue;
    const c = libres.splice(k, 1)[0].l;
    emparejadas++;
    if (mismaDescripcion(c.texto, r.texto)) descripcion++;
    if (casi(c.cantidad, r.cantidad, 0.001)) cantidad++;
    if (casi(c.precio, r.precio, 0.01)) precio++;
  }
  return {
    nif: b(leida.nif === ref.nif),
    numero: b(leida.numero === ref.numero),
    fecha: b(leida.fecha === ref.fecha),
    base: b(cts(leida.base) === cts(ref.base)),
    cuota: b(cts(leida.cuota) === cts(ref.cuota)),
    recargo: b((cts(leida.recargo) ?? 0) === (cts(ref.recargo) ?? 0)),
    total: b(cts(leida.total) === cts(ref.total)),
    tipos: ref.tipos == null ? null : b(tiposDe(leida.tipos) === tiposDe(ref.tipos)),
    lineas_ref: ref.lineas.length,
    lineas_leidas: leida.lineas.length,
    lineas_emparejadas: emparejadas,
    lineas_descripcion: descripcion,
    lineas_cantidad: cantidad,
    lineas_precio: precio,
  };
}
