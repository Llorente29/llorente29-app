import { describe, expect, it } from 'vitest'
import { faltaEnLista, frasePuntos, puntosDeTexto } from '@/modules/conta/crm/embudos/clientes/listaTarea'

describe('EMB4 · la lista de puntos de una tarea automática', () => {
  it('lo pegado se vuelve puntos: sin líneas vacías, viñetas ni la numeración', () => {
    expect(puntosDeTexto('1. Pedir el DNI\n\n2) Modelo 600\r\n 3 Firmar ')).toEqual(['Pedir el DNI', 'Modelo 600', 'Firmar'])
    expect(puntosDeTexto('- Uno\n• Dos\n[x] Tres')).toEqual(['Uno', 'Dos', 'Tres'])
  })
  it('un número que es del punto no se pierde', () => {
    expect(puntosDeTexto('2 copias del DNI\n600 firmado')).toEqual(['2 copias del DNI', '600 firmado'])
    expect(puntosDeTexto('1 copia del DNI\n2 fotos')).toEqual(['1 copia del DNI', '2 fotos'])
    expect(puntosDeTexto('1 copia del DNI')).toEqual(['1 copia del DNI'])
  })
  it('dice cuántos puntos tiene', () => {
    expect(frasePuntos({ listas: [{ nombre: 'a', puntos: ['x'] }], subtareas: [] })).toBe('1 punto')
    expect(frasePuntos({ listas: [{ nombre: 'a', puntos: ['x', 'y'] }, { nombre: 'b', puntos: ['z'] }], subtareas: [{ titulo: 's', dias_vence: null }] })).toBe('3 puntos y 1 subtarea')
  })
  it('sin nombre, repetida o vacía no se guarda, y dice por qué', () => {
    expect([faltaEnLista(' ', ['x'], []), faltaEnLista('alta', ['x'], [{ nombre: 'Alta' }]), faltaEnLista('Alta', [], []), faltaEnLista('Alta', ['x'], [])])
      .toEqual(['Ponle un nombre a la lista.', 'Ya hay una que se llama «alta». Elígela arriba o usa otro nombre.', 'Escribe al menos un punto.', null])
  })
})
