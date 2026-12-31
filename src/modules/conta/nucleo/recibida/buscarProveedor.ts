// src/modules/conta/nucleo/recibida/buscarProveedor.ts
//
// K10 · El proveedor, también por su código, como en ERP10: escribir «40000002»
// (o «400.2», con el punto que rellena ceros, o «4002») lo encuentra. Por el nombre
// y el NIF, como antes.

import { nifClave } from '@/modules/conta/lib/nif'
import { codigoEscrito } from '@/modules/conta/nucleo/ficha/teclas'

export interface ProveedorBuscable {
  id: string; nombre: string; nif: string | null
  /** TER2 · Es de otra empresa del despacho. */
  deOtra?: boolean
}

const sinAcentos = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** TER2 · Al de otra empresa solo se llega con su NIF entero, o con su nombre entero si no tiene NIF. */
export function esElDeOtra(texto: string, p: Pick<ProveedorBuscable, 'nombre' | 'nif'>): boolean {
  // La misma clave que el índice de la base (la del NIF repetido): «ES B-00000000» es «B00000000».
  const nif = nifClave(p.nif)
  if (nif) return nif.length >= 5 && nifClave(texto) === nif
  const q = sinAcentos(texto).trim().replace(/\s+/g, ' ')
  return q.length > 1 && sinAcentos(p.nombre).trim().replace(/\s+/g, ' ') === q
}

/** TER2 · Los que salen en un desplegable: los de esta empresa y el que ya está elegido (o reconocido en el papel), aunque sea de otra. */
export const paraElegir = <T extends { id: string; deOtra?: boolean }>(proveedores: readonly T[], ...elegidos: readonly (string | null | undefined)[]): T[] =>
  proveedores.filter((p) => !p.deOtra || elegidos.includes(p.id))

/** Los proveedores que encajan con lo escrito: por su código (su subcuenta en la empresa), su nombre o su NIF. Primero los del código. */
export function proveedoresQueEncajan<T extends ProveedorBuscable>(texto: string, proveedores: readonly T[], codigos: ReadonlyMap<string, string>, digitos = 8): T[] {
  const q = texto.trim()
  if (!q) return paraElegir(proveedores)
  // Por su código: el completo de «400.2» o «4002» (los ceros, en medio), o los que empiezan por esas cifras.
  const entero = codigoEscrito(q, digitos)
  const cifras = /^\d+$/.test(q) ? q : null
  const porCodigo = entero || cifras
    ? proveedores.filter((p) => { const c = codigos.get(p.id) ?? ''; return !!c && ((!!entero && c === entero) || (!!cifras && c.startsWith(cifras))) })
    : []
  const n = sinAcentos(q)
  const nifq = q.replace(/[\s.-]/g, '').toUpperCase()
  const resto = proveedores.filter((p) => !porCodigo.includes(p) && (p.deOtra ? esElDeOtra(q, p) : sinAcentos(p.nombre).includes(n) || (!!nifq && (p.nif ?? '').replace(/[\s.-]/g, '').toUpperCase().includes(nifq))))
  return [...porCodigo, ...resto]
}
