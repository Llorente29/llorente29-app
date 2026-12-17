// Renta · P1 · Las descripciones de casillas (D3): solo con cita. Cada texto es el principio de la traza que el motor da.
import { describe, expect, it } from 'vitest'
import { DESCRIPCIONES, FUENTE_DESCRIPCIONES, descripcionDe } from '@/modules/conta/renta/pantalla/casillas'
import { EJEMPLOS, calcularEjemplo } from '@/modules/conta/renta/pantalla/ejemplos'

const todasLasTrazas = () => {
  const m = new Map<string, string[]>()
  for (const e of EJEMPLOS) {
    const c = calcularEjemplo(e)
    const rs = c.tipo === 'individual' ? [c.resultado] : [...c.comparacion.individuales, ...(c.comparacion.conjunta ? [c.comparacion.conjunta] : [])]
    for (const r of rs) for (const t of r.traza) m.set(t.casilla, [...(m.get(t.casilla) ?? []), t.como])
  }
  return m
}

describe('Descripciones de casillas con su cita', () => {
  it('tienen fuente y cada texto es el principio de la traza del motor (y el artículo, si lo hay, está en ella)', () => {
    expect(FUENTE_DESCRIPCIONES).toMatch(/motor/i)
    const trazas = todasLasTrazas()
    let comprobadas = 0
    for (const [casilla, d] of Object.entries(DESCRIPCIONES)) {
      expect(casilla).toMatch(/^\d{4}$/)
      const comos = trazas.get(casilla)
      if (!comos) continue // no sale en estos seis ejemplos: se comprobará cuando salga
      comprobadas++
      for (const como of comos) {
        expect(como.startsWith(d.texto), `${casilla}: «${como}» no empieza por «${d.texto}»`).toBe(true)
        if (d.articulo) expect(como.includes(d.articulo), `${casilla}: «${como}» no cita ${d.articulo}`).toBe(true)
      }
    }
    expect(comprobadas).toBeGreaterThan(30)
  })
  it('lo que no se puede citar queda sin descripción (ámbar): entradas y fórmulas', () => {
    for (const k of ['0003', '0013', '0171', '0596', '0604', '0017', '0022', '0435']) expect(descripcionDe(k)).toBeNull()
    expect(descripcionDe('0670')?.texto).toBe('Resultado de la declaración')
  })
})
