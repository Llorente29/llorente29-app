// supabase/functions/_shared/erp10Huella.ts
//
// SYN1 (17/12) · La HUELLA del contenido de una factura emitida de un autónomo en estimación: la misma desde Sumied y desde lo
// leído de ERP10 (GET /api/facturasestimaciones/emitidas), para saber sin mirar a mano si algo ha cambiado a un lado (SYN3/SYN4).
// Solo cuentan los campos que ERP10 guarda: fecha, NIF, n.º de factura, nombre, bases, tipos y cuotas de I.V.A., retención,
// total y grupos de ingresos. Los importes van en céntimos y los textos recortados a su largo en ERP10 (nombre 40, número 20,
// NIF 14, grupo 3), así que una factura sin cambios da la misma huella en los dos lados. Puro: sin red ni base.

import type { LeidaLibro } from './erp10LibroIngresos.ts'

export const LARGO_NOMBRE = 40
export const LARGO_NUMERO = 20
export const LARGO_NIF = 14
export const LARGO_GRUPO = 3

/** La factura ya normalizada: lo único que entra en la huella. Importes en céntimos. */
export type ContenidoHuella = {
  fecha: string // AAAA-MM-DD
  nif: string
  nombre: string
  numero: string
  ivas: { pct: number; base: number; cuota: number }[]
  retencion: { base: number; pct: number; cuota: number } | null
  total: number
  grupos: { grupo: string; importe: number }[]
}

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
const texto = (v: unknown, largo: number) => String(v ?? '').trim().slice(0, largo)

/** El contenido de una factura leída de Sumied para el libro (importes ya en céntimos). */
export function contenidoDeLeida(x: LeidaLibro): ContenidoHuella {
  return {
    fecha: x.fecha.slice(0, 10),
    nif: texto(x.nif, LARGO_NIF).toUpperCase(),
    nombre: texto(x.nombre, LARGO_NOMBRE),
    numero: texto(x.numero, LARGO_NUMERO),
    ivas: x.iva.filter((i) => i.base !== 0 || i.cuota !== 0).map((i) => ({ pct: Number(i.pct), base: Math.round(i.base), cuota: Math.round(i.cuota) })),
    retencion: x.retencion ? { base: Math.round(x.retencion.base), pct: Number(x.retencion.pct), cuota: Math.round(x.retencion.cuota) } : null,
    total: Math.round(x.total),
    grupos: x.grupo ? [{ grupo: texto(x.grupo, LARGO_GRUPO), importe: x.iva.reduce((s, i) => s + Math.round(i.base), 0) }] : [],
  }
}

/** AAAAMMDD (entero de ERP10) → AAAA-MM-DD. */
const isoDeAaaammdd = (n: unknown) => {
  const s = String(Math.trunc(Number(n ?? 0))).padStart(8, '0')
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

/** El contenido de una factura emitida tal como la devuelve ERP10 (euros; hasta 4 tipos de I.V.A. y 5 grupos). */
export function contenidoDeErp10(r: Record<string, unknown>): ContenidoHuella {
  const ivas: ContenidoHuella['ivas'] = []
  for (let i = 1; i <= 4; i++) {
    const base = cent(r[`Base${i}`]), cuota = cent(r[`Cuota${i}`])
    if (base !== 0 || cuota !== 0) ivas.push({ pct: Number(r[`Iva${i}`] ?? 0), base, cuota })
  }
  const bret = cent(r.BaseRetencion), cret = cent(r.CuotaRetencion)
  const grupos: ContenidoHuella['grupos'] = []
  for (let i = 1; i <= 5; i++) {
    const g = texto(r[i === 1 ? 'GrupoIngresos' : `GrupoIngresos${i}`], LARGO_GRUPO)
    if (g) grupos.push({ grupo: g, importe: cent(r[`ImporteIngreso${i}`]) })
  }
  return {
    fecha: isoDeAaaammdd(r.Fecha),
    nif: texto(r.CifCliente, LARGO_NIF).toUpperCase(),
    nombre: texto(r.NombreCliente, LARGO_NOMBRE),
    numero: texto(r.NumeroFactura, LARGO_NUMERO),
    ivas,
    retencion: bret !== 0 || cret !== 0 ? { base: bret, pct: Number(r.PorcentajeRetencion ?? 0), cuota: cret } : null,
    total: cent(r.Total),
    grupos,
  }
}

/** La forma canónica (claves en orden fijo) que se resume. */
export function canonico(c: ContenidoHuella): string {
  return JSON.stringify([
    c.fecha, c.nif, c.nombre, c.numero,
    c.ivas.map((i) => [i.pct, i.base, i.cuota]),
    c.retencion ? [c.retencion.base, c.retencion.pct, c.retencion.cuota] : null,
    c.total,
    c.grupos.map((g) => [g.grupo, g.importe]),
  ])
}

/** SHA-256 en hexadecimal. */
export async function huellaContenido(c: ContenidoHuella): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonico(c)))
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const huellaSumied = (x: LeidaLibro) => huellaContenido(contenidoDeLeida(x))
export const huellaErp10 = (r: Record<string, unknown>) => huellaContenido(contenidoDeErp10(r))
