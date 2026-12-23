// AUD1 (23/12) · Elegir el cliente de una factura con el teclado.
import { describe, expect, it } from 'vitest'
import { teclaEnLista } from '@/modules/conta/nucleo/emitida/teclaEnLista'

describe('la lista de clientes, con el teclado', () => {
  it('las flechas se mueven y dan la vuelta', () => {
    expect(teclaEnLista({ tecla: 'ArrowDown', marcado: -1, cuantos: 3 })).toEqual({ marca: 0 })
    expect(teclaEnLista({ tecla: 'ArrowDown', marcado: 2, cuantos: 3 })).toEqual({ marca: 0 })
    expect(teclaEnLista({ tecla: 'ArrowUp', marcado: 0, cuantos: 3 })).toEqual({ marca: 2 })
  })
  it('Intro elige el marcado, o el único; con varios sin marcar, ninguno', () => {
    expect(teclaEnLista({ tecla: 'Enter', marcado: 1, cuantos: 3 })).toEqual({ elige: 1 })
    expect(teclaEnLista({ tecla: 'Enter', marcado: -1, cuantos: 1 })).toEqual({ elige: 0 })
    expect(teclaEnLista({ tecla: 'Enter', marcado: -1, cuantos: 3 })).toBeNull()
  })
  it('sin candidatos, o con otra tecla, nada', () => {
    expect(teclaEnLista({ tecla: 'Enter', marcado: -1, cuantos: 0 })).toBeNull()
    expect(teclaEnLista({ tecla: 'a', marcado: 0, cuantos: 3 })).toBeNull()
  })
})
