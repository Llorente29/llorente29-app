// src/modules/conta/gestoria/r22/correcciones.ts
//
// R22f · «Corregir» en cada línea de las facturas de QBO (Julio, 28/11: «hay que darle un sistema que no dependa de su
// memoria ni de sus apuntes»). Sustituye a «Hay un error», que solo apuntaba una frase. Puro: no lee ni escribe nada.
// Se guarda en conta_factura_correccion (la 0015 de esta rama, datos.ts); lo aplica armarRevision (borradores.ts) y la
// factura cambia al momento, en la pantalla y en el PDF.
//
//   · «El servicio o el mes»: el servicio (un concepto de Cegid de los que se pueden elegir), el mes del servicio y, en
//     la gestión laboral, los trabajadores de la línea (nombre e importe sin IVA: suman la base de la línea al céntimo).
//   · «No se factura»: ya estaba facturado (con la factura en la que está) o no es de un cliente (con qué es). La línea
//     sale de la factura y va aparte, con su explicación: lo mandado sigue cuadrando con el paso 4.
//   · «Es suplido (sin IVA)»: el del R22e (suplidos.ts), que ahora se abre desde este menú.
//   · «A quién se factura» y «Que Sumied lo recuerde» llegan en los PR siguientes.
// Lo prueba tests/unit/modules/conta/r22/correcciones.test.tsx.

import { CONCEPTOS_CEGID } from '../../../../../supabase/functions/_shared/cegidMandar'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { mesDeLinea } from '../../../../../supabase/functions/_shared/facturaQboPdf'

export type TipoCorreccion = 'servicio' | 'no_se_factura'

export interface TrabajadorCorregido { nombre: string; cent: number }
/** «El servicio o el mes»: lo que se cambia (lo que no viene, se queda como viene). */
/**
 * R22g · `texto`: «Añadir un texto», lo que sale en la factura del cliente detrás del mes, en la misma línea
 * («Vigilancia de notificaciones · octubre 2026 · <texto>»). Solo para esta factura. Como mucho MAX_TEXTO letras.
 */
/**
 * A05 (Julio, 02/12) · `enLugarDelNombre`: con un texto, la línea dice ese texto y no el nombre del servicio (el título
 * del concepto de Cegid puede ser de otro año: «Renta anual 2025», no «Renta anual año 2024»). El mes, si lo lleva, detrás.
 */
export interface CorreccionServicio { concepto?: string; mes?: string; trabajadores?: TrabajadorCorregido[]; texto?: string; enLugarDelNombre?: boolean }
/** R22g · El largo máximo del texto añadido a una línea. */
export const MAX_TEXTO = 80
/** «No se factura», con su motivo. */
export type NoSeFactura = { motivo: 'ya_facturado'; factura: string } | { motivo: 'no_es_cliente'; frase: string }
  /** R23m · Un suplido recibido: a nombre de quién, la 555 elegida (o ninguna: la de ese nombre o una nueva) y, ya guardado, su código. */
  | { motivo: 'suplido_recibido'; titular: string; cuenta_id?: string | null; cuenta?: string | null }

/** Una corrección guardada (conta_factura_correccion): de qué factura y de qué línea (el cobro), qué, quién y cuándo. */
export type CorreccionGuardada = {
  cliente: number
  serie: string
  /** La línea: la clave del cobro mandado (conta_cegid_incidencia.gc_cobro_id). */
  clave: string
  quien: string | null
  at: string
  /** Cuándo se deshizo (null: viva). */
  deshechoAt: string | null
} & ({ tipo: 'servicio'; datos: CorreccionServicio } | { tipo: 'no_se_factura'; datos: NoSeFactura })

/** Lo corregido vivo de una línea. */
export interface CorreccionDeLinea { servicio?: CorreccionServicio; noSeFactura?: NoSeFactura }

/** Las correcciones vivas por factura (`serie|cliente`) y línea, y cuándo cambió la última de cada factura. */
export function correccionesPorFactura(cs: readonly CorreccionGuardada[], serie: string): { vivas: Map<string, Map<string, CorreccionDeLinea>>; at: Map<string, string> } {
  const vivas = new Map<string, Map<string, CorreccionDeLinea>>()
  const at = new Map<string, string>()
  for (const x of cs) {
    if (x.serie !== serie) continue
    const k = `${x.serie}|${x.cliente}`
    const cuando = [x.at, x.deshechoAt].filter((t): t is string => !!t).sort((p, q) => Date.parse(p) - Date.parse(q)).at(-1)!
    if (!at.has(k) || Date.parse(at.get(k)!) < Date.parse(cuando)) at.set(k, cuando)
    if (x.deshechoAt) continue
    const m = vivas.get(k) ?? new Map<string, CorreccionDeLinea>()
    const l = { ...(m.get(x.clave) ?? {}) }
    if (x.tipo === 'servicio') l.servicio = x.datos
    else l.noSeFactura = x.datos
    m.set(x.clave, l)
    vivas.set(k, m)
  }
  return { vivas, at }
}

/** La frase de por qué no se factura: «Ya facturado en la 2026/1/0412» o «No es de un cliente: …». */
export function fraseNoSeFactura(n: NoSeFactura): string {
  if (n.motivo === 'suplido_recibido') return `Suplido recibido: a la ${n.cuenta ?? '555'} de ${n.titular} (no se factura hasta que acabe el trámite)`
  return n.motivo === 'ya_facturado' ? `Ya facturado en la ${n.factura}` : `No es de un cliente: ${n.frase}`
}

/** Los servicios que se pueden elegir (los conceptos de Cegid de la serie 1), por su nombre. */
export function serviciosParaElegir(): { codigo: string; nombre: string }[] {
  const vistos = new Set<string>()
  return Object.values(CONCEPTOS_CEGID).filter((c) => c.serie === '1' && !vistos.has(c.codigo) && vistos.add(c.codigo)).map((c) => ({ codigo: c.codigo, nombre: c.nombre }))
}

/** Los meses del servicio que se pueden elegir: del de la factura hacia atrás, 13 meses (AAAA-MM y «octubre 2026»). */
export function mesesParaElegir(mes: string): { mes: string; texto: string }[] {
  const [a, m] = mes.split('-').map(Number)
  return Array.from({ length: 13 }, (_, k) => {
    const t = a * 12 + (m - 1) - k
    const x = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
    return { mes: x, texto: mesDeLinea(x) }
  })
}

/** Si los trabajadores suman la base de la línea: la frase de debajo («Suma 40,00 € · igual que la línea») y si vale. */
export function sumaTrabajadores(ts: readonly { cent: number | null }[], baseCent: number): { ok: boolean; texto: string } {
  if (ts.some((t) => t.cent == null || t.cent <= 0)) return { ok: false, texto: 'Escribe el importe de cada trabajador, en euros (por ejemplo 20,00).' }
  const suma = ts.reduce((t, x) => t + (x.cent ?? 0), 0)
  if (suma === baseCent) return { ok: true, texto: `Suma ${euros(suma)} · igual que la línea (sin IVA)` }
  return { ok: false, texto: `Suma ${euros(suma)} y la línea es de ${euros(baseCent)} (sin IVA): ${suma > baseCent ? 'sobran' : 'faltan'} ${euros(Math.abs(suma - baseCent))}.` }
}

/** El contador de arriba: las correcciones vivas del mes (las de esta tabla y los suplidos). */
export function contarCorrecciones(cs: readonly { deshechoAt: string | null }[], suplidos: readonly { deshechoAt: string | null }[]): number {
  return cs.filter((x) => !x.deshechoAt).length + suplidos.filter((x) => !x.deshechoAt).length
}
