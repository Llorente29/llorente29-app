// supabase/functions/_shared/erp10Huella.ts
//
// SYN1 (17/12) · La HUELLA de lo que se sincroniza con ERP10: una factura emitida de estimación (arriba), un otro ingreso/gasto y un
// asiento de sociedad (abajo), cada una igual desde Sumied y desde ERP10. Para la factura emitida:
// La HUELLA del contenido de una factura emitida de un autónomo en estimación: la misma desde Sumied y desde lo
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
export async function sha256(t: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const huellaContenido = (c: ContenidoHuella): Promise<string> => sha256(canonico(c))

export const huellaSumied = (x: LeidaLibro) => huellaContenido(contenidoDeLeida(x))
export const huellaErp10 = (r: Record<string, unknown>) => huellaContenido(contenidoDeErp10(r))

// ── Otro movimiento (otro ingreso / otro gasto de estimación) ────────────────────────────────────────────────────────────

export const LARGO_CONCEPTO = 40

/** Un otro ingreso o gasto: ERP10 lleva un grupo por apunte (fecha, grupo, concepto de 40, importe). Importe en céntimos. */
export type ContenidoOtro = { tipo: 'ingreso' | 'gasto'; fecha: string; grupo: string; concepto: string; importe: number }

/** Desde Sumied: la cabecera (conta_otro_movimiento) y su línea (conta_otro_movimiento_linea; importe en euros, como en la base). */
export function contenidoDeOtro(m: { tipo: 'ingreso' | 'gasto'; fecha: string }, l: { grupo: string; concepto: string; importe: number }): ContenidoOtro {
  return { tipo: m.tipo, fecha: m.fecha.slice(0, 10), grupo: texto(l.grupo, LARGO_GRUPO), concepto: texto(l.concepto, LARGO_CONCEPTO), importe: cent(l.importe) }
}

/** Desde ERP10: OtroIngreso (TipoIngreso) u OtroGasto (TipoGasto), en euros. */
export function contenidoDeOtroErp10(tipo: 'ingreso' | 'gasto', r: Record<string, unknown>): ContenidoOtro {
  return {
    tipo, fecha: isoDeAaaammdd(r.Fecha), grupo: texto(r[tipo === 'ingreso' ? 'TipoIngreso' : 'TipoGasto'], LARGO_GRUPO),
    concepto: texto(r.Concepto, LARGO_CONCEPTO), importe: cent(r.Importe),
  }
}

export async function huellaOtro(c: ContenidoOtro): Promise<string> {
  return sha256(JSON.stringify(['otro', c.tipo, c.fecha, c.grupo, c.concepto, c.importe]))
}

// ── Asiento de sociedad ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Un asiento: la fecha y sus líneas (subcuenta solo con cifras; debe y haber en céntimos), ordenadas por (subcuenta, debe, haber). */
export type ContenidoAsiento = { fecha: string; lineas: { cuenta: string; debe: number; haber: number }[] }

const soloCifras = (x: unknown) => String(x ?? '').replace(/\D/g, '')
const ordenado = (ls: ContenidoAsiento['lineas']) => [...ls].sort((a, b) => (a.cuenta < b.cuenta ? -1 : a.cuenta > b.cuenta ? 1 : a.debe - b.debe || a.haber - b.haber))

/** Desde Sumied: journal_entry.entry_date y journal_line (cuenta de company_account.code; debit y credit en euros). */
export function contenidoDeAsiento(fecha: string, lineas: readonly { cuenta: string; debit: number; credit: number }[]): ContenidoAsiento {
  return { fecha: fecha.slice(0, 10), lineas: ordenado(lineas.map((l) => ({ cuenta: soloCifras(l.cuenta), debe: cent(l.debit), haber: cent(l.credit) }))) }
}

/** Desde ERP10: lo que lee /api/apuntes (Fecha AAAAMMDD y Detalles con Cuenta, Debe y Haber), como en apunteT (erp10Traer.ts). */
export function contenidoDeAsientoErp10(a: { Fecha?: unknown; Detalles?: readonly Record<string, unknown>[] | null }): ContenidoAsiento {
  return { fecha: isoDeAaaammdd(a.Fecha), lineas: ordenado((a.Detalles ?? []).map((l) => ({ cuenta: soloCifras(l.Cuenta), debe: cent(l.Debe), haber: cent(l.Haber) }))) }
}

export async function huellaAsiento(c: ContenidoAsiento): Promise<string> {
  return sha256(JSON.stringify(['asiento', c.fecha, c.lineas.map((l) => [l.cuenta, l.debe, l.haber])]))
}
