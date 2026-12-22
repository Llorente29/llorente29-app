import { describe, expect, it } from 'vitest'
import { fraseSinRecorrido, frenoDelSemaforo } from '@/modules/conta/facturacion/recibos/semaforo'

const limpio = { encendido: true, rojos: 0, revisado: [] }
const rojo = { encendido: true, rojos: 1, revisado: [{ clave: 'banco', ok: false, texto: 'x' }] }

describe('RS3 · semáforo antes de suspender', () => {
  it('no deja salir sin haber podido revisar', () => {
    expect(frenoDelSemaforo(undefined, '')).toContain('Revisando')
    expect(frenoDelSemaforo({ fallo: 'sin red' }, 'motivo escrito')).toContain('sin red')
  })
  it('en verde sale; en rojo, solo con motivo', () => {
    expect(frenoDelSemaforo(limpio, '')).toBeNull()
    expect(frenoDelSemaforo(rojo, '')).not.toBeNull()
    expect(frenoDelSemaforo(rojo, '  ab ')).not.toBeNull()
    expect(frenoDelSemaforo(rojo, 'Lo hemos comprobado')).toBeNull()
  })
  it('frase de sin recorrido', () => {
    expect(fraseSinRecorrido(0)).toBe('')
    expect(fraseSinRecorrido(1)).toContain('1 devuelto')
    expect(fraseSinRecorrido(3)).toContain('3 devueltos')
  })
})
