// src/modules/conta/estimacion/unaSolaPantalla.ts
//
// AUT2 (Julio, 27/12: «¿pero eso es un plan general contable? Este es un autónomo») · Un autónomo que lleva libros tiene UNA
// pantalla de facturas recibidas, la del libro («Introducción de facturas recibidas»). La lista con asiento (documentos) y su
// ficha son de quien lleva plan general: todo lo que llevaba a ellas (el menú, Hoy, Revisar, el buscador, un enlace
// guardado) lleva a la del libro. Aquí, solo a dónde va cada dirección; puro, sin red.
//
// Dos cosas de la lista siguen, porque la del libro no las hace (regla 7: nada se pierde):
//   · «sin-factura=1»: lo que llegó y aún no es una factura (un correo sin PDF, un documento sin leer), para aclararlo;
//   · «corregir=1» en una factura: cambiar lo que Sumied leyó mal, sin cuentas ni asiento.

import { CONTA, rutaConta } from '@/config/navegacion'

const conConsulta = (q: Record<string, string | null>) => {
  const p = new URLSearchParams(Object.entries(q).filter((x): x is [string, string] => !!x[1]))
  return `${rutaConta(CONTA.rutas.estRecibidas)}${p.toString() ? `?${p.toString()}` : ''}`
}

/** «Lo que llegó y no es una factura», de un autónomo de libros: solo lo que está por aclarar, o también lo ya descartado. */
export const rutaPapelesSueltos = (soloPorAclarar: boolean): string => `${rutaConta(CONTA.rutas.documentos)}?sin-factura=1${soloPorAclarar ? '&ver=por-aclarar' : ''}`

/** Corregir lo leído de una recibida (proveedor, número, fecha e importes) antes de guardarla en el libro. */
export const rutaCorregirRecibida = (id: string): string => `${rutaConta(CONTA.rutas.revisarFactura, { invoiceId: id })}?corregir=1`

/** Una recibida, abierta en la pantalla del libro. Con su año, si no es el de hoy (la pantalla lee un año). */
export function rutaRecibidaDelLibro(id: string, fecha: string | null, hoy: string): string {
  const anio = fecha && /^\d{4}-/.test(fecha) ? fecha.slice(0, 4) : null
  return conConsulta({ factura: id, anio: anio && anio !== hoy.slice(0, 4) ? anio : null })
}

/** La lista de recibidas de un autónomo de libros: a dónde va, o null si se queda (los papeles sueltos). */
export function destinoDeLaLista(q: URLSearchParams): string | null {
  if (q.get('sin-factura') === '1') return null
  const ver = q.get('ver')
  return conConsulta({ ver: ver === 'por-revisar' || ver === 'para-mirar' || ver === 'por-aclarar' ? 'propuestas' : null })
}

/**
 * Cómo se llega a la pantalla del libro desde fuera: que abra lo que dice la dirección, aunque ya estuviera abierta (las ventanas
 * del núcleo no la vuelven a montar, y otra factura en la misma dirección tampoco). Sin esto, se queda como la dejó la persona.
 */
export interface LlegadaAlLibro { abrir?: true; aviso?: string }
export const ABRIR: LlegadaAlLibro = { abrir: true }

/** El año que lee la pantalla del libro: el de la dirección, si es un año; si no, el de hoy. */
export function anioDe(q: URLSearchParams, deHoy: number): number {
  const a = q.get('anio')
  return a && /^20\d{2}$/.test(a) ? Number(a) : deHoy
}

/**
 * Desde cuándo lee las recibidas: diciembre del año anterior, como siempre, y nunca menos que los 12 meses que cuenta el
 * menú (en enero, una de marzo pasado sin guardar contaba en el menú y no salía en la pantalla).
 */
export function desdeDeLasRecibidas(anio: number, hoy: string): string {
  const diciembre = `${anio - 1}-12-01`
  if (anio !== Number(hoy.slice(0, 4))) return diciembre
  const m = Number(hoy.slice(5, 7))
  const doce = m === 12 ? `${anio}-01-01` : `${anio - 1}-${String(m + 1).padStart(2, '0')}-01`
  return doce < diciembre ? doce : diciembre
}
