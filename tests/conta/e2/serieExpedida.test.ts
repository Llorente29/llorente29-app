import { describe, expect, it } from 'vitest'
import { campoQueFalta } from '@/modules/conta/nucleo/emitida/serieExpedida'

describe('E2 · en la expedida, lo que falta en su casilla', () => {
  it('cada falta, su casilla de la 18e3', () => {
    expect(campoQueFalta('el cliente')).toBe('f2-1')
    expect(campoQueFalta('el número de factura')).toBe('f3-1')
    expect(campoQueFalta('la fecha')).toBe('f1-6')
    expect(campoQueFalta('el importe')).toBe('c1-4')
    expect(campoQueFalta('la cuenta de venta')).toBe('c1-1')
    expect(campoQueFalta('la 477 del 21 %')).toBe('iva-3')
    expect(campoQueFalta('otra cosa')).toBeNull()
  })
})
