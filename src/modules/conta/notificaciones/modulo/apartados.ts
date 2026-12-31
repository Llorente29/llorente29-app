// src/modules/conta/notificaciones/modulo/apartados.ts
//
// NOT5 · Los cinco apartados del módulo y en cuál está cada dirección.
export type Apartado = 'trabajo' | 'cartas' | 'prevenir' | 'accesos' | 'servicio'
interface Entrada { id: string; nombre: string; ruta: string }

export const APARTADOS: readonly (Entrada & { id: Apartado; dentro?: readonly Entrada[] })[] = [
  { id: 'trabajo', nombre: 'Mi trabajo', ruta: 'despacho/notificaciones' },
  { id: 'cartas', nombre: 'Cartas', ruta: 'despacho/notificaciones?ver=pendientes' },
  { id: 'prevenir', nombre: 'Prevenir', ruta: 'despacho/simulacro', dentro: [
    { id: '', nombre: 'Simulacro de inspección', ruta: 'despacho/simulacro' },
    { id: 'cartas', nombre: 'Cartas parecidas', ruta: 'despacho/simulacro?ver=cartas' },
    { id: 'aplazamientos', nombre: 'Aplazamientos', ruta: 'despacho/simulacro?ver=aplazamientos' },
  ] },
  { id: 'accesos', nombre: 'Accesos', ruta: 'despacho/certificados' },
  { id: 'servicio', nombre: 'Servicio', ruta: 'despacho/servicio', dentro: [
    { id: '', nombre: 'Informe del cliente', ruta: 'despacho/servicio' },
    { id: 'radiografia', nombre: 'Radiografía', ruta: 'despacho/servicio?ver=radiografia' },
    { id: 'subvenciones', nombre: 'Subvenciones', ruta: 'despacho/subvenciones' },
  ] },
]

/** En el buzón manda lo que lleva la dirección: con una pestaña, una búsqueda, una persona o una vista es «Cartas»; si no, «Mi trabajo». */
export const enCartas = (p: URLSearchParams): boolean => ['ver', 'q', 'de', 'vista'].some((k) => p.has(k))

export function apartadoDe(pathname: string, search: string): Apartado {
  if (/\/simulacro\/?$/.test(pathname)) return 'prevenir'
  if (/\/certificados\/?$/.test(pathname)) return 'accesos'
  if (/\/(subvenciones|servicio)\/?$/.test(pathname)) return 'servicio'
  return enCartas(new URLSearchParams(search)) ? 'cartas' : 'trabajo'
}

/** Dentro de «Prevenir», los clientes por estado (graves, leves…) son todos el simulacro; dentro de «Servicio», las pestañas de subvenciones también son una. */
export const subapartadoDe = (search: string, pathname = ''): string => {
  if (/\/subvenciones\/?$/.test(pathname)) return 'subvenciones'
  const v = new URLSearchParams(search).get('ver') ?? ''
  return v === 'cartas' || v === 'aplazamientos' || v === 'radiografia' ? v : ''
}
