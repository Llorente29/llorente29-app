// F3b-2 · El paso 2: por qué no entra cada cobro y qué se hace. Regla 31: los motivos son LOS QUE HAY HOY en producción
// (conta_cobro_emision de diciembre de QBO, medido en solo lectura el 13/12, con los números cambiados por N), uno por clase.
// Fichas, NIF y números inventados (T11).
import { describe, expect, it } from 'vitest'
import { conLoQueFalta, hacenFaltaClases, pareceSuplido, primeraFrase, queFaltaEnLaFicha, type EmisionCobro } from '@/modules/conta/gestoria/f3/completarFicha'
import type { CasoF3 } from '@/modules/conta/gestoria/f3/faltaDecidir'

// Los motivos de producción (13/12), tal cual salen de la base.
const MOTIVOS_DE_HOY = {
  direccion: 'Le falta la dirección en la ficha.', // 17 cobros de QBO
  concepto: 'Falta elegir con qué concepto se factura: confirma el que se propone o elige otro.', // 7
  porConfirmar: 'Su cliente está por confirmar: decide qué es.', // 3 del banco
  sinFicha: 'El cobro no tiene su cliente atado a una ficha.', // 2
  otraFicha: 'Su cliente de GoCardless también está en la ficha del cliente 1013: revisa cuál es la buena.', // 1
  nif: 'Le falta el NIF en la ficha.', // 1
  noPaga: 'No paga ningún recibo: decide qué es.', // 1 del banco
}

const caso = (clave: string, grupo: CasoF3['grupo'] = 'duda'): CasoF3 => ({ clave, grupo, cobros: [{ clave, fecha: '2099-12-03', cent: 12100, quien: 'Cliente Ejemplo', concepto: 'CUOTA', deAntes: null, via: 'GoCardless' }],
  cent: 12100, fecha: '2099-12-03', concepto: 'CUOTA', via: 'GoCardless', quien: 'Cliente Ejemplo', propuesta: null, texto: '', marca: null, tipo: 'sin_codigo' })
const emision = (xs: [string, string | null, boolean, string | null][]) => new Map(xs.map(([clave, motivo, entra, partyId]) => [clave, { clave, motivo, entra, partyId } as EmisionCobro]))

describe('F3b-2 · lo que falta en la ficha, con los motivos de hoy', () => {
  it('dirección y NIF: «Completar la ficha», y lo que hay que poner', () => {
    expect(queFaltaEnLaFicha(MOTIVOS_DE_HOY.direccion, 'p1')).toMatchObject({ que: 'direccion', partyId: 'p1', esElCliente: [] })
    expect(queFaltaEnLaFicha(MOTIVOS_DE_HOY.direccion, 'p1')!.queHacer).toContain('calle, código postal y población')
    expect(queFaltaEnLaFicha(MOTIVOS_DE_HOY.nif, 'p1')).toMatchObject({ que: 'nif' })
  })
  it('cliente de GoCardless en otra ficha: revisar la otra y unirlas', () => {
    expect(queFaltaEnLaFicha(MOTIVOS_DE_HOY.otraFicha, 'p1')).toMatchObject({ que: 'otra_ficha' })
  })
  it('«posible el mismo» y «varios en Cegid»: «Es el cliente N» con los de su clase (nunca sacados del texto)', () => {
    const m = 'Puede ser el mismo cliente que 1204 de Cegid: revisa el NIF.'
    expect(queFaltaEnLaFicha(m, 'p1', { partyId: 'p1', clase: 'posible_el_mismo', cegid: [1204], otro: null })).toMatchObject({ que: 'numero', esElCliente: [1204] })
    expect(queFaltaEnLaFicha(m, 'p1')).toMatchObject({ que: 'numero', esElCliente: [] })
    const v = queFaltaEnLaFicha('Su NIF está en 2 clientes de Cegid (1100, 1101): elige cuál es.', 'p1', { partyId: 'p1', clase: 'varios_en_cegid', cegid: [1100, 1101], otro: null })!
    expect(v.esElCliente).toEqual([1100, 1101])
    expect(v.queHacer).toBe('Su NIF está en varios clientes de Cegid: elige cuál es.')
  })
  it('lo que no es de la ficha no lleva «Completar la ficha»', () => {
    for (const m of [MOTIVOS_DE_HOY.concepto, MOTIVOS_DE_HOY.porConfirmar, MOTIVOS_DE_HOY.noPaga]) expect(queFaltaEnLaFicha(m, 'p1')).toBeNull()
    expect(queFaltaEnLaFicha(MOTIVOS_DE_HOY.sinFicha, null)).toMatchObject({ que: 'sin_ficha' })
  })
  it('ningún motivo ni texto de qué hacer dice «Cegid» si no es literalmente Cegid, ni «mandar» ni «incidencia»', () => {
    for (const m of Object.values(MOTIVOS_DE_HOY)) {
      const f = queFaltaEnLaFicha(m, 'p1')
      if (f) expect(f.queHacer).not.toMatch(/Cegid|mandar|incidencia/i)
    }
  })
})

describe('F3b-2 · cada caso con su motivo', () => {
  it('el caso al grupo de la ficha con su motivo; los demás, como estaban pero con su porqué', () => {
    const e = emision([['PMDIR', MOTIVOS_DE_HOY.direccion, false, 'p1'], ['PMCON', MOTIVOS_DE_HOY.concepto, false, 'p2'], ['PMOK', null, true, 'p3'], ['PMSIN', MOTIVOS_DE_HOY.sinFicha, false, null]])
    const [dir, con, ok, sin] = conLoQueFalta([caso('PMDIR'), caso('PMCON'), caso('PMOK'), caso('PMSIN', 'sin')], e)
    expect(dir).toMatchObject({ grupo: 'dato', motivo: MOTIVOS_DE_HOY.direccion, ficha: { que: 'direccion', partyId: 'p1' } })
    expect(con).toMatchObject({ grupo: 'duda', motivo: MOTIVOS_DE_HOY.concepto, ficha: null })
    expect(ok.motivo).toBeUndefined()
    // Sin ficha que abrir, se queda en su grupo (se elige el cliente en «Cambiar»).
    expect(sin).toMatchObject({ grupo: 'sin', ficha: { que: 'sin_ficha', partyId: null } })
  })
  it('un cobro con su línea («:l2», «:reparto») encuentra el motivo de su cobro', () => {
    const e = emision([['mov:0000', MOTIVOS_DE_HOY.nif, false, 'p9']])
    expect(conLoQueFalta([caso('mov:0000:l2')], e)[0]).toMatchObject({ grupo: 'dato', ficha: { que: 'nif' } })
  })
  it('las clases de las fichas solo se leen si algún motivo es de la numeración', () => {
    expect(hacenFaltaClases(emision(Object.values(MOTIVOS_DE_HOY).map((m, i) => [`k${i}`, m, false, 'p'])))).toBe(false)
    expect(hacenFaltaClases(emision([['k', 'Puede ser el mismo cliente que 1204 de Cegid: revisa el NIF.', false, 'p']]))).toBe(true)
  })
})

describe('F3b-2 · el suplido propuesto', () => {
  it('se propone si el concepto dice SUPLIDO (como el de 500,00 € de diciembre), no si no lo dice', () => {
    expect(pareceSuplido({ concepto: 'SUPLIDO PRESTAMO SOCIEDAD EJEMPLO', quien: 'Cliente Ejemplo' })).toBe(true)
    expect(pareceSuplido({ concepto: 'Suplido tasas registro', quien: '' })).toBe(true)
    expect(pareceSuplido({ concepto: 'GESTORIA MENSUAL', quien: 'Cliente Ejemplo' })).toBe(false)
  })
})

describe('F3b-2 · la primera frase de un texto largo («ver más»)', () => {
  it('no corta dentro de unas comillas ni en «TRANSF.»', () => {
    expect(primeraFrase('Entró un cobro de 312,00 € por transferencia el 10/12 con el texto «TRANSF. 0001 SIN CONCEPTO». El banco no dice quién lo manda.'))
      .toBe('Entró un cobro de 312,00 € por transferencia el 10/12 con el texto «TRANSF. 0001 SIN CONCEPTO».')
    expect(primeraFrase('Corto. Otra frase.')).toBeNull()
    expect(primeraFrase('Una frase sin final que sigue y sigue')).toBeNull()
  })
})
