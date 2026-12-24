// SEL2 · Lo marcado manda: qué se numera, a quién se avisa y qué total se teclea para confirmar.
import { describe, expect, it } from 'vitest'
import { emisionDeLoMarcado, notasMarcadas, totalTecleadoCuadra } from '../../../../../src/modules/conta/gestoria/g05/seleccionCobro'
import type { FilaNota } from '../../../../../src/modules/conta/gestoria/g05/modeloCobro'

const por = [
  { id: 'r1', clave: 'k1', cliente: 'Alfa Inventada SL', cent: 12100 },
  { id: 'r2', clave: 'k2', cliente: 'Beta Inventada SL', cent: 6050 },
  { id: 'r3', clave: 'k3', cliente: 'Gamma Inventada SL', cent: 3025 },
  { id: 'r4', clave: 'k4', cliente: 'Delta Inventada SL', cent: 24200 },
  { id: 'r5', clave: 'k5', cliente: 'Épsilon Inventada SL', cent: 9999 },
]

describe('emisionDeLoMarcado', () => {
  it('marcar 3 de 5: salen 3 con su total al céntimo y los otros 2 ni aparecen', () => {
    const e = emisionDeLoMarcado({ porEmitirLista: por }, new Set(['k1', 'k3', 'k5']), new Set())
    expect(e.ids).toEqual(['r1', 'r3', 'r5'])
    expect(e.totalCent).toBe(12100 + 3025 + 9999)
    expect(e.frenan).toEqual([])
  })
  it('lo marcado cuya ficha frena no se numera y se dice quién es', () => {
    const e = emisionDeLoMarcado({ porEmitirLista: por }, new Set(['k1', 'k2']), new Set(['k2']))
    expect(e.ids).toEqual(['r1'])
    expect(e.totalCent).toBe(12100)
    expect(e.frenan).toEqual([{ id: 'r2', cliente: 'Beta Inventada SL' }])
  })
  it('sin marcas no hay nada que emitir', () => {
    const e = emisionDeLoMarcado({ porEmitirLista: por }, new Set(), new Set())
    expect(e.ids).toEqual([])
    expect(e.totalCent).toBe(0)
  })
})

describe('notasMarcadas', () => {
  const n = (id: string, clave: string, anulada: string | null = null, porEnviar = true): FilaNota => ({ id, clave, numero: `NC-2027-0000${id}`, cliente: id, importe: '', anulada, puedeAnular: true, cent: 100, porEnviar })
  it('solo las emitidas, por enviar, marcadas y sin anular reciben aviso y cargo', () => {
    const r = notasMarcadas([n('1', 'k1'), n('2', 'k2'), n('3', 'k3', 'duplicada'), n('4', 'k4', null, false)], new Set(['k1', 'k3', 'k4']))
    expect(r.map((x) => x.id)).toEqual(['1'])
  })
})

describe('totalTecleadoCuadra', () => {
  it('acepta las formas normales de escribir el total y solo el total exacto', () => {
    expect(totalTecleadoCuadra('6.065,40', 606540)).toBe(true)
    expect(totalTecleadoCuadra('6065,40', 606540)).toBe(true)
    expect(totalTecleadoCuadra('6065.40', 606540)).toBe(true)
    expect(totalTecleadoCuadra(' 121 ', 12100)).toBe(true)
    expect(totalTecleadoCuadra('6065,41', 606540)).toBe(false)
    expect(totalTecleadoCuadra('', 606540)).toBe(false)
    expect(totalTecleadoCuadra('seis mil', 606540)).toBe(false)
  })
})
