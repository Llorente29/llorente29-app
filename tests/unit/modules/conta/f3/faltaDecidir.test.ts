// F3c-1 · Las propuestas del paso 2 y su recuento en COBROS (el mismo que «Falta decidir» del paso 1). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { citaFactura, cuantos, faltaDecidir, nombreParecido, porqueDelMotor, proponerBanco, type CobroBancoF3 } from '@/modules/conta/gestoria/f3/faltaDecidir'
import type { FilaPaso1, LoCobrado } from '@/modules/conta/gestoria/f3/loCobrado'

const vacia = { cent: 0, cobros: [] }
const cobro = (clave: string, cent: number, fecha = '2099-12-05') => ({ clave, fecha, cent, quien: 'Cliente Ejemplo', concepto: 'TRANSF. CLIENTE EJEMPLO', deAntes: null })
const fila = (via: FilaPaso1['via'], cobros: ReturnType<typeof cobro>[]): FilaPaso1 => ({ via, cobradoCent: 0, cobros: cobros.length, facturado: vacia, deAntes: 0, listo: vacia,
  falta: { cent: cobros.reduce((s, c) => s + c.cent, 0), cobros }, diferenciaCent: 0 })
const lo = (filas: FilaPaso1[]): LoCobrado => ({ filas, total: filas[0], apartado: [], cuadra: true })
const banco = (x: Partial<CobroBancoF3>): CobroBancoF3 => ({ clave: 'mov:1', fecha: '2099-12-05', cent: 12100, codigo: 7, texto: 'CLIENTE EJEMPLO', porque: 'El que paga: «X»', ordenante: 'ORDENANTE UNO', ...x })
const base = { decisionesAntes: [], facturas: [], bitrix: [], nombresCegid: new Map([[7, 'Cliente Ejemplo 7 SL']]), conceptos: [{ codigo: '0022', nombre: 'Alta de trabajador' }] }

describe('F3c-1 · propuestas', () => {
  it('con el cliente del motor y una factura suya del mismo importe: listo, con su porqué', () => {
    const p = proponerBanco(banco({}), { ...base, facturas: [{ cliente: 7, fecha: '2099-10-03', totalCent: 12100, conceptos: ['0022'] }] })
    expect(p).toMatchObject({ cliente: 7, concepto: '0022', conceptoNombre: 'Alta de trabajador', seguro: true })
    expect(p!.porque).toEqual(['el nombre de quien paga coincide con su ficha', 'es lo que paga otros meses'])
  })
  it('TXT1 · el banco nombra otro servicio que el propuesto: aviso delante y sin «seguro»', () => {
    const p = proponerBanco(banco({ texto: 'SERVICIO SOLICITUD DE AYUDA DE TARIFA 0' }), { ...base, facturas: [{ cliente: 7, fecha: '2099-10-03', totalCent: 12100, conceptos: ['0022'] }] })
    expect(p).toMatchObject({ concepto: '0022', seguro: false })
    expect(p!.porque[0]).toMatch(/^⚠ El texto del banco dice «SERVICIO SOLICITUD DE AYUDA DE TARIFA 0»/)
  })
  it('solo lo que más se le factura: duda', () => {
    const p = proponerBanco(banco({ cent: 9999 }), { ...base, facturas: [{ cliente: 7, fecha: '2099-10-03', totalCent: 12100, conceptos: ['0022'] }] })
    expect(p).toMatchObject({ concepto: '0022', seguro: false })
    expect(p!.porque).toContain('es lo que más se le factura otros meses')
  })
  it('sin ficha, la misma persona decidida antes da el cliente, con duda', () => {
    const p = proponerBanco(banco({ codigo: null }), { ...base, decisionesAntes: [{ clave: 'mov:0', decision: 'facturar', cliente: 7, concepto: '0022', ordenante: 'ORDENANTE UNO', fecha: '2099-10-02' }] })
    expect(p).toMatchObject({ cliente: 7, concepto: '0022', seguro: false })
    expect(p!.porque).toEqual(['la misma persona pagó en octubre'])
  })
  it('Bitrix: mismo importe y nombre parecido, en los 75 días de antes', () => {
    const p = proponerBanco(banco({}), { ...base, bitrix: [{ titulo: 'Ejemplo 7 alta', importeCent: 12100, creado: '2099-11-20' }, { titulo: 'Ejemplo 7 viejo', importeCent: 12100, creado: '2099-08-01' }] })
    expect(p!.porque).toContain('según su negociación de Bitrix «Ejemplo 7 alta», 121,00 €')
  })
  it('sin cliente ni persona de antes: no hay propuesta', () => { expect(proponerBanco(banco({ codigo: null, ordenante: null }), base)).toBeNull() })
  it('el porqué del motor, en palabras de cualquiera', () => {
    expect(porqueDelMotor('NIF 00000000T en el concepto')).toBe('su NIF está en el concepto del banco')
    expect(porqueDelMotor(null)).toBe('el nombre de quien paga coincide con su ficha')
  })
  it('CSF1 · si el motor duda del cliente, lo dice y nunca es «Listo para aceptar»', () => {
    const facturas = [{ cliente: 7, fecha: '2099-10-03', totalCent: 12100, conceptos: ['0022'] }]
    const parecido = proponerBanco(banco({ porque: 'El que paga: «X» se parece, pero no basta (2 palabras)' }), { ...base, facturas })
    expect(parecido).toMatchObject({ cliente: 7, seguro: false })
    expect(parecido!.porque[0]).toBe('⚠ el nombre de quien paga se parece al de su ficha, pero no es igual: compruébalo')
    const varios = proponerBanco(banco({ porque: 'El que paga: «X» encaja con 3 clientes' }), { ...base, facturas })
    expect(varios).toMatchObject({ seguro: false })
    expect(varios!.porque[0]).toBe('⚠ el nombre de quien paga es el de varios clientes: comprueba cuál es')
    // «Encaja con 5; solo uno tiene recibos sin cobrar de este importe» sí es seguro.
    expect(proponerBanco(banco({ porque: 'El que paga: «X» encaja con 5 clientes; solo uno tiene recibos sin cobrar de este importe' }), { ...base, facturas })).toMatchObject({ seguro: true })
  })
  it('CSF1 · el porqué dice de dónde sale el cliente: el nombre, el texto, el NIF o la cuenta', () => {
    expect(porqueDelMotor('El que paga: «X»')).toBe('el nombre de quien paga coincide con su ficha')
    expect(porqueDelMotor('El texto: «X»')).toBe('el concepto del banco lleva el nombre de su ficha')
    expect(porqueDelMotor('El NIF X es de 2 clientes')).toBe('⚠ el NIF del concepto es el de varios clientes: comprueba cuál es')
    expect(porqueDelMotor('El IBAN ····1234 es de 2 clientes')).toBe('⚠ la cuenta del banco es la de varios clientes: comprueba cuál es')
  })
  it('cita de factura y nombre parecido', () => {
    expect(citaFactura('PAGO FRA 2099/1/2516')).toBe('2099/1/2516')
    expect(citaFactura('CUOTA DICIEMBRE')).toBeNull()
    expect(nombreParecido('Gestoría Ejemplo SL', 'EJEMPLO GESTORIA')).toBe(true)
    expect(nombreParecido('Ejemplo SL', 'Otra SL')).toBe(false)
  })
})

describe('F3c-1 · se cuenta en cobros, como el paso 1', () => {
  it('cada cobro de «Falta decidir» está en un caso; varios cobros de una ficha, en uno', () => {
    const l = lo([fila('GoCardless', [cobro('gc1', 1000), cobro('gc2', 2000)]), fila('Transferencia', [cobro('mov:1', 12100), cobro('mov:9', 500)])])
    const r = faltaDecidir({ lo: l, casos: [{ clave: 'ficha:nif:p1', tipo: 'sin_datos', cliente: 'Cliente Ejemplo', frase: 'Sin NIF.', falta: null, propuesta: null },
      { clave: 'mov:1', tipo: 'paga_sin_recibo', cliente: 'Cliente Ejemplo 7 SL (7)', frase: 'Pagó.', falta: null, propuesta: null }],
      partyDeGc: new Map([['gc1', 'p1'], ['gc2', 'p1']]), banco: [banco({})], ...base })
    expect(r.cobros).toBe(4)
    expect(r.cent).toBe(15600)
    const dato = r.casos.find((c) => c.grupo === 'dato')!
    expect(dato.cobros).toHaveLength(2)
    expect(cuantos(1, 2)).toBe('1 caso · 2 cobros')
    expect(r.casos.find((c) => c.clave === 'suelto:mov:9')?.grupo).toBe('sin')
    expect(r.porGrupo.dato.cobros + r.porGrupo.duda.cobros + r.porGrupo.sin.cobros + r.porGrupo.listo.cobros).toBe(4)
  })
})
