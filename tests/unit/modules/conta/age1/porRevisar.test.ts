// Regla 9 · La cifra de «por revisar» de un autónomo es la suma de los tres contadores de «Revisar el banco».
import { describe, expect, it } from 'vitest'
import { porRevisar } from '../../../../../src/modules/conta/estimacion/banco'

describe('porRevisar', () => {
  it('suma los tres contadores, vengan de la base o de la pantalla', () => {
    expect(porRevisar({ cargos_sin_gasto: { n: 3 }, por_aprobar: { n: 2 }, abonos_sin_ingreso: { n: 1 } })).toBe(6)
    expect(porRevisar({ cargosSinGasto: { n: 3, importe: 0 }, porAprobar: { n: 2, importe: 0 }, abonosSinIngreso: { n: 1, importe: 0 } })).toBe(6)
  })
})
