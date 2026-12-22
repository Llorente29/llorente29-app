// ALT5 · Lo puro de «Dar de alta desde ERP10»: el código y las líneas de la comprobación por libro.
import { describe, expect, it } from 'vitest'
import { codigoValido, lineasDeComprobacion, type ResultadoAlta } from '@/modules/conta/seleccion/altaErp10'

describe('ALT5 · altaErp10', () => {
  it('el código: solo cifras', () => {
    expect(['22', ' 78 ', '0051'].map(codigoValido)).toEqual([true, true, true])
    expect(['', 'ab', '2 2', '1.5'].map(codigoValido)).toEqual([false, false, false, false])
  })
  it('la comprobación enseña los cuatro libros aunque estén a cero', () => {
    const r: ResultadoAlta = { company_id: 'x', frase: '', avisos: [], traida: { leidas: { recibidas: 172, otros: 28 } }, ingresos: { leidas: { emitidas: 19, otros: 2 } } }
    expect(lineasDeComprobacion(r)).toEqual([
      { libro: 'Emitidas', erp10: 19 }, { libro: 'Otros ingresos', erp10: 2 }, { libro: 'Recibidas', erp10: 172 }, { libro: 'Otros gastos', erp10: 28 },
    ])
    expect(lineasDeComprobacion({ ...r, traida: null, ingresos: null }).map((l) => l.erp10)).toEqual([0, 0, 0, 0])
  })
})
