// tests/unit/modules/conta/e9b/reclamar.test.ts
//
// E9b · paso 4 · «Reclamar ahora», lo que se calcula: cuándo se puede, el IBAN como en la maqueta, el chip, qué aviso es,
// el mensaje de la vista previa y, sobre todo, que «Enviar» nunca dice que ha salido: con «Reclamar solo» apagado no sale
// nada, y encendido Sumied aún no tiene el envío. Importes como los de la maqueta; nombres, IBAN (banco 9999) inventados (T11).

import { describe, expect, it } from 'vitest'
import { cabeceraVista, chipReclamar, conceptoPago, cualAviso, ibanOculto, mensajeReclamar, pieReclamar, puedeReclamar, resultadoEnviar, type Canal } from '../../../../../src/modules/conta/facturacion/recibos/reclamar'
import type { FilaRecibo } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const fila = (x: Partial<FilaRecibo> = {}): FilaRecibo => ({
  clave: 'r3', reciboId: 'r3', numero: '2026-12/0003', partyId: 'p3', nombre: 'CAMBIOS DE EJEMPLO SL', sinFicha: false, anulado: false, fase: 'aviso',
  debeCent: 27830, recargoCent: 200, arrastradoCent: 0, mes: '2026-12', devueltoEl: '2026-12-04', correo: 'cliente3@ejemplo.test', movil: null,
  reciboRecobro: 'r3', parada: null,
  ...x,
} as FilaRecibo)
const AJ = { cadaDias: 3, avisos: 3 }
const canales = (...c: Canal[]) => new Set<Canal>(c)

describe('E9b · paso 4 · cuándo se puede reclamar', () => {
  it('lo que debe, con ficha y con correo: sí', () => expect(puedeReclamar(fila())).toEqual({ puede: true, porque: null }))
  it('con solo el móvil, también', () => expect(puedeReclamar(fila({ correo: null, movil: '600000000' })).puede).toBe(true))
  it('no, y dice por qué', () => {
    expect(puedeReclamar(null).porque).toBe('Elige un recibo de la lista')
    expect(puedeReclamar(fila({ anulado: true })).porque).toBe('Está anulado: no es deuda')
    expect(puedeReclamar(fila({ sinFicha: true })).porque).toBe('Antes hay que atar el pagador a su cliente')
    expect(puedeReclamar(fila({ fase: 'incobrable' })).porque).toBe('Está dado por incobrable: no se le reclama')
    expect(puedeReclamar(fila({ debeCent: 0 })).porque).toBe('No debe nada: no hay nada que reclamar')
    expect(puedeReclamar(fila({ parada: 'dice_que_ha_pagado' })).porque).toBe('Dice que ha pagado: se espera a ver el dinero en el banco')
    expect(puedeReclamar(fila({ parada: 'pausado' })).porque).toBe('Los avisos están en pausa: pulsa «Seguir con los avisos»')
    expect(puedeReclamar(fila({ correo: null, movil: null })).porque).toBe('Su ficha no tiene correo ni móvil: no hay por dónde avisarle')
  })
})

describe('E9b · paso 4 · los datos del pago', () => {
  it('el IBAN como en la maqueta: solo los 4 últimos', () => {
    expect(ibanOculto('ES00 9999 0000 0000 0000 7181')).toBe('ES•• •••• •••• •••• •••• 7181')
    expect(ibanOculto(null)).toBeNull()
  })
  it('el concepto con el que se reconoce el pago', () => expect(conceptoPago(fila())).toBe('REC 2026-12/0003'))
  it('el chip: lo que debe más el recargo', () => {
    expect(chipReclamar(fila())).toBe('280,30 € · recibo de diciembre + recargo')
    expect(chipReclamar(fila({ recargoCent: 0 }))).toBe('278,30 € · recibo de diciembre')
    expect(chipReclamar(fila({ arrastradoCent: 1000 }))).toBe('280,30 € · recibos hasta diciembre + recargo')
  })
})

describe('E9b · paso 4 · qué aviso es (el calendario del R24r)', () => {
  const e = (enviados: string[]) => ({ devueltoEl: '2026-12-04', hoy: '2026-12-10', ajustes: AJ, parada: null, enviados: enviados.map((el, i) => ({ n: i + 1, el })) })
  it('con dos enviados, el 3 de 3, y después lo decide el despacho (la maqueta)', () => {
    expect(cualAviso(e(['2026-12-04', '2026-12-07']))).toEqual({ n: 3, de: 3, nota: 'Cuenta como el aviso 3 de 3. Después, si no paga, pasa a «Lo decide el despacho».' })
  })
  it('E9b · paso 5 · con el nombre del despacho de la cuenta', () => {
    expect(cualAviso({ ...e(['2026-12-04', '2026-12-07']), despacho: 'Gestoría Inventada Sur' }).nota).toBe('Cuenta como el aviso 3 de 3. Después, si no paga, pasa a «Lo decide Gestoría Inventada Sur».')
  })
  it('sin ninguno, el 1, y el 2 a los 3 días', () => {
    expect(cualAviso(e([]))).toMatchObject({ n: 1, de: 3, nota: 'Cuenta como el aviso 1 de 3. Si sigue sin pagar, el domingo 13/12 toca el aviso 2.' })
  })
  it('con todos enviados, va aparte', () => {
    expect(cualAviso(e(['2026-12-04', '2026-12-07', '2026-12-10'])).nota).toBe('Ya salieron los 3 avisos: este va aparte y no cambia el calendario. Lo decide el despacho.')
  })
})

describe('E9b · paso 4 · la vista previa', () => {
  it('el mensaje de la maqueta', () => {
    const m = mensajeReclamar(fila(), 'Gestoría de Prueba Norte', 'ES0099990000000000007181')
    expect(m).toMatchObject({
      asunto: 'Recibo de diciembre pendiente · Gestoría de Prueba Norte',
      antes: 'El recibo de diciembre de ', cliente: 'CAMBIOS DE EJEMPLO SL', despues: ' (278,30 €) nos ha llegado devuelto por el banco el 04/12.',
      pide: 'Puedes pagarlo por transferencia, con 2,00 € de gastos de devolución:',
      iban: 'ES•• •••• •••• •••• •••• 7181', titular: 'GESTORÍA DE PRUEBA NORTE', importe: '280,30 €', concepto: 'REC 2026-12/0003',
      cierre: 'En cuanto lo veamos en el banco te mandamos la factura.', firma: 'Gestoría de Prueba Norte',
    })
  })
  it('sin cargo: no se ha podido cobrar, sin gastos', () => {
    const m = mensajeReclamar(fila({ recargoCent: 0 }), 'Gestoría de Prueba Norte', null)
    expect(m.despues).toBe(' (278,30 €) no se ha podido cobrar.')
    expect(m.pide).toBe('Puedes pagarlo por transferencia:')
    expect(m.iban).toBeNull()
  })
  it('la cabecera según por dónde va', () => {
    expect(cabeceraVista(canales('correo'))).toBe('Vista previa del correo')
    expect(cabeceraVista(canales('whatsapp'))).toBe('Vista previa del WhatsApp')
    expect(cabeceraVista(canales('correo', 'whatsapp'))).toBe('Vista previa del correo (el WhatsApp lleva el mismo texto, sin asunto)')
  })
})

describe('E9b · paso 4 · «Enviar el aviso» nunca manda nada', () => {
  it('con «Reclamar solo» apagado: no ha salido, por qué y que el recibo sigue igual', () => {
    expect(resultadoEnviar(fila(), false, canales('correo'))).toBe(
      'No ha salido. «Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende Julio en Ajustes › Cobros. ' +
      'No le ha llegado nada a CAMBIOS DE EJEMPLO SL por correo y el recibo 2026-12/0003 sigue igual.')
  })
  it('encendido, tampoco: Sumied aún no tiene el envío', () => {
    const r = resultadoEnviar(fila(), true, canales('correo', 'whatsapp'))
    expect(r).toBe('No ha salido: Sumied aún no tiene el envío de los avisos (ni correo ni WhatsApp). No le ha llegado nada a CAMBIOS DE EJEMPLO SL por correo ni por WhatsApp y el recibo 2026-12/0003 sigue igual.')
  })
  it('ninguna frase dice que ha salido', () => {
    for (const on of [true, false]) {
      expect(resultadoEnviar(fila(), on, canales('correo'))).toMatch(/^No ha salido/)
      expect(pieReclamar(on)).not.toMatch(/solo sale si pulsas/)
    }
  })
})

describe('FP2b · el aviso lleva las formas de pago encendidas', () => {
  const m = (vias?: { tarjeta: boolean; bizum: boolean; transferencia: boolean }) =>
    mensajeReclamar(fila(), 'Gestoría de Prueba Norte', 'ES0099990000000000007181', vias)
  it('sin formas (no se han leído): como de serie, solo transferencia', () => {
    expect(m()).toMatchObject({ enlace: null, conTransferencia: true })
  })
  it('tarjeta y Bizum con transferencia: enlace y referencia', () => {
    expect(m({ tarjeta: true, bizum: true, transferencia: true })).toMatchObject({ enlace: 'Con tarjeta o Bizum, en un minuto: enlace de pago de este recibo', conTransferencia: true, concepto: 'REC 2026-12/0003' })
  })
  it('solo Bizum, sin transferencia', () => {
    expect(m({ tarjeta: false, bizum: true, transferencia: false })).toMatchObject({ enlace: 'Con Bizum, en un minuto: enlace de pago de este recibo', conTransferencia: false })
  })
})
