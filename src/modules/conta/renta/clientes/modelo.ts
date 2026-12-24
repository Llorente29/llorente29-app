// src/modules/conta/renta/clientes/modelo.ts
//
// REN6 · Qué clientes salen en cada pestaña y qué se sabe de cada uno en una línea. Sin red ni pantalla (tests/unit/modules/conta/renta/clientes.test.ts).
import { type ClienteRenta, type Fuerza, type Situacion } from '@/modules/conta/renta/mesa/guia'
import { textoResultado } from '@/modules/conta/renta/mesa/modelo'
import { comunidadDe, nombreComunidad } from '@/modules/conta/renta/mesa/comunidades'

export const PESTANAS: readonly { clave: Situacion; nombre: string; ver: string }[] = [
  { clave: 'potencial', nombre: 'Potenciales', ver: 'potenciales' }, { clave: 'confirmado', nombre: 'Confirmados', ver: 'confirmados' }, { clave: 'no', nombre: 'No la hacen', ver: 'no' },
]
export const pestanaDe = (ver: string | null): Situacion => PESTANAS.find((p) => p.ver === ver)?.clave ?? 'potencial'
export const FUERZAS: readonly { clave: Fuerza; nombre: string; porque: string }[] = [
  { clave: 'casi_seguro', nombre: 'Casi seguros', porque: 'Se la habéis facturado este año, la hicisteis aquí o están marcados para Renta.' },
  { clave: 'posible', nombre: 'Posibles', porque: 'Autónomos y socios de clientes activos, y quien la pagó el año anterior y este no.' },
  { clave: 'lejano', nombre: 'Menos probables', porque: 'Tienen ficha, pero nada dice que se la hagáis.' },
]
/** Para buscar sin acentos ni mayúsculas. */
export const llano = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const salen = (cs: readonly ClienteRenta[], situacion: Situacion, fuerza: Fuerza | null, texto: string) => {
  const t = llano(texto.trim())
  return cs.filter((c) => c.situacion === situacion && (situacion !== 'potencial' || !fuerza || c.fuerza === fuerza) && (!t || llano(c.nombre).includes(t)))
}
const dia = (iso: string) => iso.split('-').reverse().join('/')
/** Lo que ya hay de él, en pocas palabras. */
export function yaHay(c: ClienteRenta, ejercicio: number): string[] {
  const s = c.sabe, nace = s?.nacimiento ?? s?.nacimiento_ficha, vive = s ? comunidadDe(s.codigo_postal, s.provincia) : null
  return [
    c.anterior?.resultado_cents != null ? `Renta de ${ejercicio - 1}: ${textoResultado(c.anterior.resultado_cents)!.toLowerCase()}` : null,
    c.libros ? `Libros de ${ejercicio}` : null, nace ? `Nacimiento: ${dia(nace)}` : null, vive ? nombreComunidad(vive) : null, s?.conyuges.length ? 'Cónyuge' : null,
    s?.sociedades.length ? (s.sociedades.length === 1 ? '1 sociedad' : `${s.sociedades.length} sociedades`) : null, s?.apoderado ? 'Apoderamiento en Hacienda' : null,
  ].filter((x): x is string => !!x)
}
