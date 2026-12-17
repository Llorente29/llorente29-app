// tests/unit/modules/conta/crm/firmaModelo.test.ts
//
// CRM P2 · La firma del despacho con el nombre de quien escribe: pintarla, ponerla debajo y lo que impide guardarla.
import { describe, expect, it } from 'vitest'
import { conFirma, errorFirma, firmaDe, MAX_FIRMA, pintarFirma, type Firma } from '@/modules/conta/crm/firmaModelo'

const F = (p: Partial<Firma> = {}): Firma => ({
  texto: '{nombre}\n{cargo}\nDespacho Inventado · 900 000 000', activa: true, actualizado_at: null, puedo: false,
  nombre: 'Ana Inventada', cargo: 'Asesora fiscal', ...p,
})

describe('pintar la firma', () => {
  it('cambia {nombre} y {cargo} por los de quien escribe', () => {
    expect(pintarFirma('{nombre}\n{cargo}\nDespacho', 'Ana Inventada', 'Asesora')).toBe('Ana Inventada\nAsesora\nDespacho')
  })

  it('sin mirar mayúsculas ni espacios dentro de las llaves, y varias veces', () => {
    expect(pintarFirma('{ Nombre } · {NOMBRE}', 'Ana', null)).toBe('Ana · Ana')
  })

  it('una línea que solo tenía el cargo desaparece si no hay cargo; una en blanco de verdad se queda', () => {
    expect(pintarFirma('{nombre}\n{cargo}\n\nDespacho', 'Ana', null)).toBe('Ana\n\nDespacho')
    expect(pintarFirma('{nombre}\n{cargo}', 'Ana', '   ')).toBe('Ana')
  })

  it('quita líneas en blanco al principio y al final, y los saltos de Windows', () => {
    expect(pintarFirma('\r\n\r\n{nombre}\r\nDespacho\r\n\r\n', 'Ana', null)).toBe('Ana\nDespacho')
  })
})

describe('la firma de quien escribe', () => {
  it('puesta: pintada', () => {
    expect(firmaDe(F())).toBe('Ana Inventada\nAsesora fiscal\nDespacho Inventado · 900 000 000')
  })

  it('quitada, vacía o sin cargar: ninguna', () => {
    expect(firmaDe(F({ activa: false }))).toBeNull()
    expect(firmaDe(F({ texto: '   ' }))).toBeNull()
    expect(firmaDe(null)).toBeNull()
    expect(firmaDe(F({ texto: '{cargo}', cargo: null }))).toBeNull()
  })
})

describe('el texto que sale', () => {
  const firma = 'Ana Inventada\nDespacho Inventado'

  it('lo escrito, una línea en blanco, «-- » y la firma', () => {
    expect(conFirma('Hola, te lo miro hoy.\n\n', firma)).toBe('Hola, te lo miro hoy.\n\n-- \nAna Inventada\nDespacho Inventado')
  })

  it('sin firma, lo escrito tal cual (sin el blanco del final)', () => {
    expect(conFirma('Hola.  \n', null)).toBe('Hola.')
  })

  it('no la pone dos veces', () => {
    const una = conFirma('Hola.', firma)
    expect(conFirma(una, firma)).toBe(una)
  })
})

describe('guardar', () => {
  it('vacía y puesta, no; vacía y quitada, sí', () => {
    expect(errorFirma('  ', true)).toBe('Escribe la firma antes de ponerla.')
    expect(errorFirma('', false)).toBeNull()
  })

  it('como mucho 1.000 caracteres', () => {
    expect(errorFirma('x'.repeat(MAX_FIRMA), true)).toBeNull()
    expect(errorFirma('x'.repeat(MAX_FIRMA + 1), true)).toBe('La firma es demasiado larga: como mucho 1.000 caracteres (lleva 1001).')
  })
})
