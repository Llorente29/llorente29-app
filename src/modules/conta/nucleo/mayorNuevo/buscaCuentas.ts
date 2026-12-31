// src/modules/conta/nucleo/mayorNuevo/buscaCuentas.ts
//
// MAY1 · Las cajas «Desde la cuenta» y «Hasta la cuenta»: por número, por rango, por nombre o por una palabra de la calle. Puro.
// No es cuentasQueEncajan (ficha/teclas.ts), que con un código completo devuelve solo esa y la usan otras pantallas.

import { codigoEscrito, type CuentaDelPlan } from '../ficha/teclas'
import { enRango } from '../listado/arbol'

/** Varias cuentas juntas: lo que va en la dirección («43», «4300-4309») y cómo se dice. */
export interface GrupoDeCuentas { valor: string; texto: string; cuantas: number }
export interface Encontrado { grupo: GrupoDeCuentas | null; cuentas: CuentaDelPlan[] }

const limpio = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')

/** Lo que se dice en la calle y las cuentas del plan donde suele ir. Lista fija y corta. */
export const DE_LA_CALLE: Record<string, readonly string[]> = {
  luz: ['628'], agua: ['628'], gas: ['628'], telefono: ['628', '629'], internet: ['628', '629'], alquiler: ['621'],
  gestoria: ['623'], abogado: ['623'], seguro: ['625'], seguros: ['625'], banco: ['572', '626'], bancos: ['572', '626'], caja: ['570'],
  sueldos: ['640'], nominas: ['640'], 'seguridad social': ['642', '476'],
}

export function buscaCuentas(texto: string, cuentas: readonly CuentaDelPlan[], digitos: number): Encontrado {
  const t = texto.trim()
  const nada: Encontrado = { grupo: null, cuentas: [] }
  if (!t) return nada
  const juntas = (valor: string, dicho: string, ms: CuentaDelPlan[]): Encontrado => (ms.length ? { grupo: { valor, texto: dicho, cuantas: ms.length }, cuentas: ms } : nada)

  const rango = /^(\d+)\s*-\s*(\d+)$/.exec(t)
  if (rango) {
    const [, a, b] = rango
    return juntas(`${a}-${b}`, `De la ${a} a la ${b}`, cuentas.filter((c) => enRango(c.codigo, a, b)))
  }
  if (/^\d+(\.\d*)?$/.test(t)) {
    const conPunto = /\.\d/.test(t)
    const cifras = t.replace(/\.$/, '')
    if (!conPunto && cifras.length <= 3) return juntas(cifras, `Todas las que empiezan por ${cifras}`, cuentas.filter((c) => c.codigo.startsWith(cifras)))
    const completo = codigoEscrito(cifras, digitos)
    const exacta = completo ? cuentas.find((c) => c.codigo === completo) : undefined
    // Con punto se ha dicho la cuenta entera: no se buscan «las que empiezan por».
    const empiezan = conPunto ? [] : cuentas.filter((c) => c !== exacta && c.codigo.startsWith(cifras))
    return { grupo: null, cuentas: exacta ? [exacta, ...empiezan] : empiezan }
  }
  const q = limpio(t)
  const calle = DE_LA_CALLE[q]
  const palabras = q.split(' ')
  // Una palabra de la calle se busca entera en el nombre: «gas» no es «gastos».
  const porNombre = cuentas.filter((c) => {
    const n = limpio(c.nombre)
    if (!calle) return palabras.every((p) => n.includes(p))
    const sueltas = n.split(/[^a-z0-9]+/)
    return palabras.every((p) => sueltas.includes(p))
  })
  const porCalle = calle ? cuentas.filter((c) => !porNombre.includes(c) && calle.some((p) => c.codigo.startsWith(p))) : []
  return { grupo: null, cuentas: [...porNombre, ...porCalle] }
}

/**
 * Lo que queda escrito en la caja. Con una cuenta abierta la caja enseña su nombre (`mostrado`): al teclear sin haberla
 * pulsado, empieza de cero (solo lo tecleado), sin mezclarse con el nombre.
 */
export function loEscrito(mostrado: string | null, valor: string): string {
  if (mostrado === null || mostrado === '') return valor
  let i = 0
  while (i < mostrado.length && i < valor.length && mostrado[i] === valor[i]) i++
  let j = 0
  while (j < mostrado.length - i && j < valor.length - i && mostrado[mostrado.length - 1 - j] === valor[valor.length - 1 - j]) j++
  return valor.slice(i, valor.length - j)
}
