// tests/unit/modules/conta/retencionesPago.test.ts
//
// El 111 y el 115 revisados: qué avisos faltan por mirar y cómo se dice el pago.

import { avisosSinMirar, formaDePago } from '@/modules/conta/impuestos/retencionesFichero'

const dia = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7)
const plazo = { domiciliacion: '2027-01-15', presentacion: '2027-01-20', hoy: '2027-01-10' }
const banco = { id: 'b', nombre: 'Banco de prueba', final: '0000' }

describe('El pago del 111 y el 115', () => {
  it('sin domiciliar, con banco y en plazo: se ofrece domiciliar', () => {
    expect(formaDePago({ domiciliado: false, banco: null, bancos: [banco] }, plazo, dia)).toEqual({ texto: 'Sin domiciliar: se paga al presentarlo, hasta el 20/01. Domiciliado se puede hasta el 15/01.', sePuedeDomiciliar: true })
  })
  it('sin banco con IBAN: se dice dónde se escribe la cuenta', () => {
    const f = formaDePago({ domiciliado: false, banco: null, bancos: [] }, plazo, dia)
    expect(f.sePuedeDomiciliar).toBe(false)
    expect(f.texto).toContain('escribe la cuenta en la web de Hacienda')
  })
  it('pasado el plazo de domiciliar, no se ofrece; y si estaba domiciliado, se dice que ya no vale', () => {
    const tarde = { ...plazo, hoy: '2027-01-16' }
    expect(formaDePago({ domiciliado: false, banco: null, bancos: [banco] }, tarde, dia)).toEqual({ texto: 'Sin domiciliar: se paga al presentarlo, hasta el 20/01.', sePuedeDomiciliar: false })
    expect(formaDePago({ domiciliado: true, banco: 'b', bancos: [banco] }, tarde, dia).texto).toContain('ese plazo ya pasó (era hasta el 15/01)')
  })
  it('domiciliado: el banco y su final; sin banco, se pide', () => {
    expect(formaDePago({ domiciliado: true, banco: 'b', bancos: [banco] }, plazo, dia).texto).toBe('Domiciliado en Banco de prueba ···· 0000. Súbelo antes del final del 15/01.')
    expect(formaDePago({ domiciliado: true, banco: null, bancos: [banco] }, plazo, dia)).toMatchObject({ sePuedeDomiciliar: true })
  })
  it('los avisos: solo los que nadie ha dado por buenos', () => {
    const l = [{ id: '1', resultado: 'warning' as const, titulo: 'a', aceptado: false }, { id: '2', resultado: 'warning' as const, titulo: 'b', aceptado: true }, { id: '3', resultado: 'ok' as const, titulo: 'c', aceptado: false }]
    expect(avisosSinMirar(l).map((x) => x.id)).toEqual(['1'])
  })
})
