// src/modules/conta/empresa/ejercicioElegido.ts
//
// SAL5 · El año elegido se mantiene al pasar de una pestaña de Contabilidad a otra, dentro de la misma empresa (2/01). Al
// cambiar de empresa, o al volver a abrir el programa, cada pantalla empieza en el suyo de siempre: el año en curso. Por eso
// se recuerda en memoria y no en el navegador.

import { useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

export interface Recordado {
  empresa: string
  /** El año elegido en esa empresa; null, ninguno. */
  code: string | null
  /** La última dirección mirada (location.key): para saber si se cambió de empresa sin cambiar de página. */
  direccion: string
  /** La dirección cuyo ?ejercicio= no vale, porque se eligió para la empresa de antes. */
  caduca: string | null
}

/** Lo que toca ahora, con lo recordado, la empresa abierta y el ?ejercicio= de la dirección (que manda). Puro. */
export function recordar(r: Recordado | null, empresa: string, enDireccion: string | null, direccion: string): Recordado {
  if (!r) return { empresa, code: enDireccion, direccion, caduca: null }
  if (r.empresa !== empresa) {
    const deLaDeAntes = enDireccion !== null && r.direccion === direccion
    return { empresa, code: deLaDeAntes ? null : enDireccion, direccion, caduca: deLaDeAntes ? direccion : null }
  }
  if (r.caduca === direccion) return r
  return { empresa, code: enDireccion ?? r.code, direccion, caduca: null }
}

let recordado: Recordado | null = null

/** El código del ejercicio elegido en la empresa abierta, o null: la pantalla abre en el suyo de siempre. */
export function useEjercicioElegido(empresa: string | null): string | null {
  const { key } = useLocation()
  const [params, setParams] = useSearchParams()
  const enDireccion = params.get('ejercicio')
  const ahora = empresa ? recordar(recordado, empresa, enDireccion, key) : null
  const caducada = ahora?.caduca === key && enDireccion !== null
  useEffect(() => {
    if (!empresa) return
    recordado = recordar(recordado, empresa, enDireccion, key)
    // El año de la empresa de antes, fuera de la dirección: si no, volvería al tocar cualquier filtro.
    if (caducada) setParams((p) => { const n = new URLSearchParams(p); for (const k of ['ejercicio', 'desde', 'hasta']) n.delete(k); return n }, { replace: true })
  }, [empresa, enDireccion, key, caducada, setParams])
  return ahora ? ahora.code : enDireccion
}
