// src/modules/conta/renta/anterior/lote.ts
//
// REN5 · Lo que se enseña antes de guardar las rentas del año anterior, sin red ni pantalla: qué trae cada fichero, de quién es cada una y qué
// va a pasar con ella. Todo lo elegido sale, también lo que no se puede leer, con su porqué (regla 7).
import { COMUNIDADES } from '@/modules/conta/renta/mesa/comunidades'
import type { RentaAnterior } from './modelo100'

/** Lo que dice la base de un NIF: `conta_renta_anterior_mirar`. */
export interface Mirada { nif: string; cliente: string | null; cliente_nombre: string | null; activo: boolean; ya: boolean; abierta: boolean }
export interface NoLeido { fichero: string; porque: string }
export interface Fila { renta: RentaAnterior; mirada: Mirada | null; /** Por qué no se puede guardar aquí. */ noSePuede: string | null }
export interface Cargadas { nuevas: number; sustituidas: number; rellenadas: number }

export const TIPO_LOTE = 'sumied-rentas-modelo-100'
const PAPELES = ['declarante', 'conyuge', 'descendiente', 'ascendiente']

/** Un fichero con rentas ya leídas. Si una sola no tiene la forma, no vale ninguna: a medias no se sabría qué falta. */
export function leerLote(texto: string): RentaAnterior[] {
  let x: unknown
  try { x = JSON.parse(texto) } catch { throw new Error('No es un fichero de rentas de Sumied.') }
  const l = x as { tipo?: unknown; rentas?: unknown }
  if (l?.tipo !== TIPO_LOTE || !Array.isArray(l.rentas)) throw new Error('No es un fichero de rentas de Sumied.')
  const bien = (r: RentaAnterior) => typeof r?.nif === 'string' && /^[A-Z0-9]{9}$/.test(r.nif) && typeof r.nombre === 'string' && !!r.nombre.trim() && Number.isInteger(r.ejercicio)
    && (r.resultado === null || Number.isInteger(r.resultado)) && Array.isArray(r.datos?.casas)
    && Array.isArray(r.datos?.personas) && r.datos.personas.every((p) => PAPELES.includes(p?.papel) && typeof p.nombre === 'string')
  const mala = (l.rentas as RentaAnterior[]).findIndex((r) => !bien(r))
  if (mala >= 0) throw new Error(`La renta número ${mala + 1} del fichero no está bien. No se ha cogido ninguna.`)
  return l.rentas as RentaAnterior[]
}

export function filasDe(rentas: readonly RentaAnterior[], miradas: readonly Mirada[], ejercicio: number): Fila[] {
  const m = new Map(miradas.map((x) => [x.nif, x]))
  return rentas.map((renta) => ({ renta, mirada: m.get(renta.nif) ?? null, noSePuede: renta.ejercicio === ejercicio ? null : `Es la de ${renta.ejercicio}` }))
    .sort((a, b) => Number(!!b.noSePuede) - Number(!!a.noSePuede) || a.renta.nombre.localeCompare(b.renta.nombre, 'es'))
}

const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** «Conjunta · Madrid · cónyuge, 2 hijos · 1 casa alquilada». */
export function resumenDeRenta(r: RentaAnterior): string {
  const n = (p: string) => r.datos.personas.filter((x) => x.papel === p).length, h = n('descendiente'), a = n('ascendiente')
  const familia = [n('conyuge') ? 'cónyuge' : '', h ? cuantos(h, 'hijo', 'hijos') : '', a ? cuantos(a, 'ascendiente', 'ascendientes') : ''].filter(Boolean).join(', ')
  const alquiladas = r.datos.casas.filter((c) => c.uso === 'alquilada').length, casas = r.datos.casas.length
  return [
    r.datos.modalidad === 'conjunta' ? 'Conjunta' : r.datos.modalidad === 'individual' ? 'Individual' : '',
    COMUNIDADES.find((c) => c.clave === r.datos.comunidad)?.nombre ?? 'sin comunidad', familia,
    casas ? `${cuantos(casas, 'inmueble', 'inmuebles')}${alquiladas ? ` (${cuantos(alquiladas, 'alquilado', 'alquilados')})` : ''}` : '',
    r.datos.alquiler ? 'vive de alquiler' : '',
  ].filter(Boolean).join(' · ')
}
/** Lo que pasará con ella al guardar. */
export function quePasa(f: Fila): string {
  if (f.noSePuede) return f.noSePuede
  return [f.mirada?.cliente ? (f.mirada.activo ? '' : 'sin cliente activo') : 'sin ficha de cliente', f.mirada?.ya ? 'ya estaba: se sustituye' : '', f.mirada?.abierta ? 'renta abierta' : ''].filter(Boolean).join(' · ')
}
export function fraseDeCarga(c: Cargadas, ejercicio: number): string {
  const v = [c.nuevas ? `${cuantos(c.nuevas, 'renta', 'rentas')} de ${ejercicio} ${c.nuevas === 1 ? 'guardada' : 'guardadas'}` : '', c.sustituidas ? `${cuantos(c.sustituidas, 'sustituida', 'sustituidas')}` : ''].filter(Boolean).join(' y ')
  return `${v || 'No se ha guardado ninguna'}.${c.rellenadas ? ` ${cuantos(c.rellenadas, 'renta abierta de', 'rentas abiertas de')} ${ejercicio + 1} ya ${c.rellenadas === 1 ? 'tiene' : 'tienen'} la familia puesta.` : ''}`
}
