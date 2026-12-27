// tests/unit/modules/personal/lse1cCentros.test.ts
//
// LSE1c · Los centros son de una empresa, y lo que dice «Estaba mal puesta».

import { describe, expect, it } from 'vitest'
import { FOLVY, SUMIED, centroVisible } from '@/modules/personal/laboral/productoLaboral'
import { avisoDeCorreccion, hechoDeCorreccion } from '@/modules/conta/laboral/ficha/correccion'

describe('centros por empresa', () => {
  const centros = [{ n: 'A', companyId: 'a' }, { n: 'B', companyId: 'b' }, { n: 'sin', companyId: null }]
  const vistos = (p: Parameters<typeof centroVisible>[1]) => centros.filter((c) => centroVisible(c.companyId, p)).map((c) => c.n)

  it('en Folvy se ven todos', () => {
    expect(vistos(FOLVY)).toEqual(['A', 'B', 'sin'])
  })

  it('en Sumied, los de la abierta; uno sin empresa no se esconde', () => {
    expect(vistos({ ...SUMIED, empresaId: 'b', unaEmpresa: false })).toEqual(['B', 'sin'])
  })
})

describe('corregir la empresa', () => {
  it('dice antes lo que se mueve', () => {
    expect(avisoDeCorreccion({ contratos: 1, nominas: 2 })).toBe('Se mueven 1 contrato y 2 nóminas. Si tiene un centro de la empresa anterior, se le quita. Revisa después su cuenta de cotización y sus turnos.')
  })

  it('dice después lo que se ha movido', () => {
    expect(hechoDeCorreccion('Persona Alfa', 'Empresa B', { contratos: 0, nominas: 1, sinCentro: true }))
      .toBe('Corregido: Persona Alfa está ahora en Empresa B, con 0 contratos y 1 nómina. Se ha quitado su centro: ponle uno de esa empresa.')
  })
})
