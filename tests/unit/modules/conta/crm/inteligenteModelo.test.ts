// tests/unit/modules/conta/crm/inteligenteModelo.test.ts
// CW8 · El número inteligente de WhatsApp: lo que la pantalla de ajustes comprueba y dice sin la base.
import { describe, expect, it } from 'vitest'
import { ajusteDeSerie, desdeServidor, enPalabras, mover, palabrasDeTexto, problemas, type EdicionWa } from '@/modules/conta/crm/inteligenteModelo'

const base = (): EdicionWa => ({
  ajuste: { ...ajusteDeSerie(), encendido: true },
  colas: [
    { clave: 'r', nombre: 'Rentas', reparto: 'turnos', encargado: null, personas: [{ user_id: 'u1', puede: 'escribir' }] },
    { clave: 'l', nombre: 'Laboral', reparto: 'menos_carga', encargado: 'u2', personas: [{ user_id: 'u2', puede: 'escribir' }] },
  ],
  reglas: [
    { tipo: 'cliente_conocido', palabras: [], cola: null },
    { tipo: 'palabras', palabras: ['renta', 'declaración'], cola: 'r' },
    { tipo: 'siempre', palabras: [], cola: 'l' },
  ],
})

describe('número inteligente · comprobar antes de guardar', () => {
  it('una configuración completa se puede guardar', () => {
    expect(problemas(base())).toEqual([])
  })
  it('dice lo que falta, en palabras', () => {
    const e = base()
    e.colas.push({ clave: 'x', nombre: 'rentas', reparto: 'turnos', encargado: null, personas: [] })
    e.reglas[1] = { tipo: 'palabras', palabras: [], cola: null }
    e.reglas.pop()
    e.ajuste.horario = { dias: [1], desde: '19:00', hasta: '09:00' }
    expect(problemas(e)).toEqual([
      'Hay dos colas que se llaman «rentas».',
      'En «rentas» no hay nadie: lo que le llegue se quedará sin responsable.',
      'La regla 2 no tiene palabras.',
      'La regla 2 no dice a qué cola va.',
      'Añade al final una regla «El resto» para que nada se quede sin cola.',
      'El horario no cuadra: la hora de cierre tiene que ser después de la de apertura.',
    ])
  })
  it('apagado no exige reglas', () => {
    const e = base()
    e.ajuste.encendido = false
    e.reglas = []
    expect(problemas(e)).toEqual([])
  })
  it('una regla que apunta a una cola quitada no pasa', () => {
    const e = base()
    e.colas = e.colas.filter((c) => c.clave !== 'r')
    expect(problemas(e)).toContain('La regla 2 va a una cola que ya no existe.')
  })
})

describe('número inteligente · cada regla en una frase', () => {
  it('como la leería el despacho', () => {
    const e = base()
    expect(e.reglas.map((r) => enPalabras(r, e.colas))).toEqual([
      'Si ya es cliente y su ficha tiene responsable, va a esa persona.',
      'Si el mensaje dice «renta» o «declaración», va a Rentas.',
      'Todo lo demás va a Laboral.',
    ])
    expect(enPalabras({ tipo: 'fuera_horario', palabras: [], cola: null }, e.colas)).toBe('Fuera de horario se contesta solo con el mensaje de fuera de horario.')
  })
})

describe('número inteligente · piezas', () => {
  it('palabras separadas por comas, sin vacías ni repetidas', () => {
    expect(palabrasDeTexto(' renta, declaración;; Renta\nnómina ')).toEqual(['renta', 'declaración', 'nómina'])
  })
  it('subir y bajar reglas sin salirse', () => {
    expect(mover([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(mover([1, 2, 3], 0, 1)).toEqual([2, 1, 3])
    expect(mover([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
  it('lo del servidor queda listo para editar: la cola por su id', () => {
    const e = desdeServidor({
      puede_cambiar: true, ajuste: null, personas: [],
      colas: [{ id: 'c1', nombre: 'Rentas', reparto: 'turnos', encargado: null, personas: [] }],
      reglas: [{ id: 'r1', tipo: 'siempre', palabras: [], cola_id: 'c1' }],
    })
    expect(e.colas[0].clave).toBe('c1')
    expect(e.reglas).toEqual([{ tipo: 'siempre', palabras: [], cola: 'c1' }])
    expect(e.ajuste.encendido).toBe(false)
    expect(e.ajuste.firma).toBe(true)
  })
})
