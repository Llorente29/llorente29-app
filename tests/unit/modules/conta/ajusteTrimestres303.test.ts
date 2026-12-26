import { describe, expect, it } from 'vitest'
import { lineasAjuste, type DeclaracionVer } from '@/modules/conta/impuestos/declaracion'

// El 303 de un autónomo mete en el trimestre la diferencia de los ya presentados (como ERP10): la pantalla lo parte en
// dos sumandos que dan la casilla (regla 9), con la cifra que el cálculo dejó guardada.
const casilla = (casilla: string, valor: number, origen: 'calculated' | 'manual' = 'calculated') => ({ casilla, valor, texto: null, origen, motivo: null })
const con = (casillas: ReturnType<typeof casilla>[], ajuste: Record<string, number>) => ({
  casillas,
  comprobaciones: [{ clave: 'regularization', detalle: { casillas: ajuste } }] as unknown as DeclaracionVer['comprobaciones'],
})
const sinEspacios = (s: string) => s.replace(/\s/g, ' ')

describe('lineasAjuste', () => {
  it('parte cada casilla en lo de este trimestre y lo de antes, en orden', () => {
    const l = lineasAjuste(con([casilla('07', 22289.93), casilla('09', 4680.87)], { '09': 1203.35, '07': 5730.24 }))
    expect(l.map((x) => x.casilla)).toEqual(['07', '09'])
    expect(sinEspacios(l[0].texto)).toBe('[07] 22.289,93 € = 16.559,69 € de este trimestre + 5.730,24 € de trimestres anteriores')
  })

  it('un ajuste negativo resta', () => {
    const l = lineasAjuste(con([casilla('150', -582.51)], { '150': -582.51 }))
    expect(sinEspacios(l[0].texto)).toContain('= 0,00 € de este trimestre − 582,51 €')
  })

  it('no parte una casilla puesta a mano, ni enseña nada sin ajuste guardado', () => {
    expect(lineasAjuste(con([casilla('07', 22289.93, 'manual')], { '07': 5730.24 }))).toEqual([])
    expect(lineasAjuste({ casillas: [casilla('07', 16559.69)], comprobaciones: [] })).toEqual([])
  })
})
