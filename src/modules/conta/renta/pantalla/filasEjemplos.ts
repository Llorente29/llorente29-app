// src/modules/conta/renta/pantalla/filasEjemplos.ts
//
// Renta · R3 · Los ejemplos inventados como filas de la lista: sin estado y sin fechas (no las tienen), con lo que el motor calcula.
import { EJEMPLOS, calcularEjemplo, type Ejemplo } from './ejemplos'
import type { FilaLista } from './lista'

function textoTributacion(e: Ejemplo, mejor?: 'individual' | 'conjunta'): string {
  if (e.tipo === 'individual') return 'Individual'
  return mejor === 'conjunta' ? 'Conjunta (la propuesta)' : 'Individual (la propuesta)'
}

export function filasDeEjemplos(): FilaLista[] {
  return EJEMPLOS.map((e) => {
    const c = calcularEjemplo(e)
    return {
      id: e.id, quien: e.quien, subtitulo: e.titulo, detalle: e.ensena,
      tributacion: textoTributacion(e, c.tipo === 'unidad' ? c.comparacion.mejor : undefined),
      estado: null, resultadoCents: c.resultadoFinal, calculadoAt: null, presentadaAt: null,
    }
  })
}
