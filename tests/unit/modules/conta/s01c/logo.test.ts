// tests/unit/modules/conta/s01c/logo.test.ts
//
// S01c · El logo de cada marca (Julio, 18/10).

import { describe, expect, it } from 'vitest'
import { MARCAS } from '../../../../../supabase/functions/_shared/marcas'

describe('S01c · el logo de la identidad del 14/10', () => {
  it('Sumied lleva sus tres ficheros; Folvy y la de pruebas, ninguno (el símbolo y el nombre)', () => {
    expect(MARCAS.sumied).toMatchObject({
      logo: '/marcas/sumied/sumied-simbolo.svg',
      logoHorizontal: '/marcas/sumied/sumied-logo-horizontal.svg',
      logoHorizontalBlanco: '/marcas/sumied/sumied-logo-horizontal-blanco.svg',
    })
    for (const id of ['folvy', 'contabilidad'] as const) expect(MARCAS[id]).toMatchObject({ logoHorizontal: null, logoHorizontalBlanco: null })
  })
})
