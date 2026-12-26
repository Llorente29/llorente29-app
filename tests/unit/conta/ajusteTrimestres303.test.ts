import { describe, expect, it } from 'vitest'
import { lineasAjuste, type DeclaracionVer } from '@/modules/conta/impuestos/declaracion'

// El 303 de un autónomo mete en el trimestre lo que no se declaró en los ya presentados (como ERP10): la pantalla lo
// parte en dos sumandos que dan la casilla (regla 9).
const casilla = (casilla: string, valor: number, origen: 'calculated' | 'manual' = 'calculated') => ({ casilla, valor, texto: null, origen, motivo: null })
const sinEspacios = (s: string) => s.replace(/\s/g, ' ')

describe('lineasAjuste', () => {
  const casillas = [casilla('07', 22289.93), casilla('09', 4680.87)]
  const ajuste = [{ caja: '09', valor: 1203.35 }, { caja: '07', valor: 5730.24 }]

  it('parte cada casilla en lo de este trimestre y lo de antes, en orden', () => {
    const l = lineasAjuste(casillas, ajuste, { '07': 22289.93, '09': 4680.87 })
    expect(l.map((x) => x.casilla)).toEqual(['07', '09'])
    expect(sinEspacios(l[0].texto)).toBe('[07] 22.289,93 € = 16.559,69 € de este trimestre + 5.730,24 € de trimestres anteriores')
  })

  it('un ajuste negativo resta', () => {
    const l = lineasAjuste([casilla('150', -582.51)], [{ caja: '150', valor: -582.51 }], { '150': -582.51 })
    expect(sinEspacios(l[0].texto)).toContain('= 0,00 € de este trimestre − 582,51 €')
  })

  it('no enseña nada si la casilla guardada no es la de ahora, o la puso una persona', () => {
    expect(lineasAjuste(casillas, ajuste, { '07': 23000, '09': 5000 })).toEqual([])
    expect(lineasAjuste([casilla('07', 22289.93, 'manual')], ajuste, { '07': 22289.93 })).toEqual([])
  })
})
