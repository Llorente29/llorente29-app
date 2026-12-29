// supabase/functions/_shared/drive/proveedores.ts
//
// GDP1 · Las facturas de proveedores que llegan al buzón compartido (contacto@) y no son de un cliente: lo puro, sin red.
// Cada despacho apunta, por empresa, los remitentes de sus proveedores (una dirección o «@dominio»); conta-drive-guardar
// copia sus adjuntos a la carpeta de gastos de esa empresa y conta-drive-gastos los lee, con la regla de oro de siempre
// (nada entra dos veces: mismo contenido en Drive, mismo documento en Sumied o en Cegid).

import { nifLimpio, nifsDe, normalizarNombre } from './guardar.ts'

const DIRECCION = /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/
const DOMINIO = /^@[a-z0-9.-]+\.[a-z]{2,}$/

/** Un remitente tal como lo escribe una persona → «dir@x.es» o «@x.es», o null si no vale. */
export function normalizarPatron(texto: string | null | undefined): string | null {
  const t = String(texto ?? '').trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, '$1').trim()
  return DIRECCION.test(t) || DOMINIO.test(t) ? t : null
}

/** ¿La dirección de quien envía es la de esta regla? «@x.es» vale para x.es y sus subdominios (avisos.x.es). */
export function patronCoincide(patron: string, direccion: string | null | undefined): boolean {
  const d = String(direccion ?? '').trim().toLowerCase()
  if (!d || !DIRECCION.test(d)) return false
  if (patron.startsWith('@')) { const dom = patron.slice(1); const del = d.slice(d.indexOf('@') + 1); return del === dom || del.endsWith(`.${dom}`) }
  return d === patron
}

/** La regla que le toca a una dirección: la más concreta (una dirección gana a un dominio). Null si ninguna. */
export function reglaDe<T extends { patron: string }>(reglas: T[], direccion: string | null | undefined): T | null {
  const dir = reglas.filter((r) => !r.patron.startsWith('@') && patronCoincide(r.patron, direccion))
  if (dir.length) return dir[0]
  const dom = reglas.filter((r) => patronCoincide(r.patron, direccion)).sort((a, b) => b.patron.length - a.patron.length)
  return dom[0] ?? null
}

/** La búsqueda de Gmail: correos con adjunto de esos remitentes desde un día (el filtro fino lo hace reglaDe). */
export function consultaGmail(patrones: string[], desde: string): string {
  const quienes = [...new Set(patrones)].map((p) => (p.startsWith('@') ? p.slice(1) : p)).join(' OR ')
  return `has:attachment from:(${quienes}) after:${desde.slice(0, 10).replace(/-/g, '/')}`
}

export interface EmpresaRegla { company_id: string; nif: string | null; nombres: (string | null)[] }

const UNICA = <T>(xs: T[]): T | null => (xs.length === 1 ? xs[0] : null)

/**
 * Cuando el mismo remitente factura a varias empresas del despacho (GoCardless a QBO y a Anny), de quién es el correo se decide
 * por lo que dice: gana el N.I.F. de UNA de ellas en el texto; si ninguno, el nombre (entero, de 5 letras o más). Si no sale UNA
 * sola, devuelve null: no se adivina, el correo queda «a revisar» y una persona elige.
 */
export function empresaPorContenido(empresas: EmpresaRegla[], texto: string): string | null {
  if (empresas.length === 1) return empresas[0].company_id
  const nifs = new Set(nifsDe(texto).map(nifLimpio))
  const porNif = empresas.filter((e) => e.nif && nifs.has(nifLimpio(e.nif)))
  if (porNif.length) return UNICA(porNif)?.company_id ?? null
  const t = ` ${normalizarNombre(texto)} `
  const porNombre = empresas.filter((e) => e.nombres.some((n) => { const x = normalizarNombre(n); return x.length >= 5 && t.includes(` ${x} `) }))
  return UNICA(porNombre)?.company_id ?? null
}
