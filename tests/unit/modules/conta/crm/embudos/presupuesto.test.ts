// tests/unit/modules/conta/crm/embudos/presupuesto.test.ts · EMB5 · El presupuesto de una ficha. Datos inventados.
import { describe, expect, it } from 'vitest'
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import { historialDe, type Campo, type TarjetaCliente } from '@/modules/conta/crm/embudos/clientes/modelo'
import { comoVa, formaDe, ibanSeparado, mensajeDe, pasoPropuesto, porDonde, propuesta, puedeCobrar, type EmpresaCobro, type Presupuesto } from '@/modules/conta/crm/embudos/clientes/presupuesto'

const IBAN = 'ES0000000000000000000000'
const empresa: EmpresaCobro = { id: 'e', nombre: 'Asesoría Inventada', titular: 'Asesoría Inventada SL', enlace: true, metodos: ['tarjeta', 'bizum'], iban: IBAN }
const paso = (clave: string, orden: number, cierre: PasoEmbudo['cierre'] = null): PasoEmbudo => ({ id: clave, clave, nombre: clave, orden, dias_max: null, cierre })
const CAMPOS: Campo[] = [{ clave: 'servicio', nombre: 'Servicio', tipo: 'lista', opciones: { opciones: [{ clave: 'renta', nombre: 'Renta', precio: 78.65 }] } }]
const t = (importeCent: number, servicio: string | null) => ({ tipo: servicio && 'Renta', importeCent, ficha: { datos: { servicio } } }) as unknown as TarjetaCliente

describe('lo que se propone', () => {
  it('el servicio y el importe de la ficha; sin importe, el precio del servicio', () => {
    expect(propuesta(t(121000, 'renta'), CAMPOS)).toEqual({ concepto: 'Renta', importe: '1.210' })
    expect(propuesta(t(0, 'renta'), CAMPOS)).toEqual({ concepto: 'Renta', importe: '78,65' })
    expect(propuesta(t(0, null), CAMPOS)).toEqual({ concepto: '', importe: '' })
  })
  it('pasa a «Propuesta enviada» solo hacia delante y si no ha cerrado', () => {
    const pasos = [paso('nuevos', 10), paso('propuesta_enviada', 30), paso('pagado', 40, 'ganado')]
    expect(pasoPropuesto(pasos, pasos[0])).toBe('propuesta_enviada')
    expect([pasoPropuesto(pasos, pasos[1]), pasoPropuesto(pasos, pasos[2]), pasoPropuesto([pasos[0]], pasos[0])]).toEqual(['', '', ''])
  })
  it('con enlace si la empresa puede; si no, transferencia; sin nada, no cobra', () => {
    expect([formaDe(empresa), formaDe({ ...empresa, enlace: false })]).toEqual(['enlace', 'transferencia'])
    expect(puedeCobrar({ ...empresa, enlace: false, iban: null })).toBe(false)
  })
})

describe('el mensaje', () => {
  const base = { empresa, concepto: 'Renta', cent: 7865 }
  it('con enlace lleva el importe y el enlace, y no el IBAN', () => {
    const m = mensajeDe({ ...base, preparado: { id: '1', referencia: 'P-ABC234', token: 'a', iban: null, titular: 'x' }, url: 'https://ejemplo.invalid/pagar.html?t=a' })
    expect(m.asunto).toBe('Tu presupuesto: Renta')
    expect(m.texto).toContain('Renta: 78,65 €, IVA incluido.')
    expect(m.texto).toContain('con tarjeta o Bizum en este enlace:\nhttps://ejemplo.invalid/pagar.html?t=a')
    expect(m.texto).not.toContain('IBAN')
  })
  it('por transferencia, el titular, el IBAN y la referencia', () => {
    const m = mensajeDe({ ...base, preparado: { id: '1', referencia: 'P-ABC234', token: null, iban: IBAN, titular: 'Asesoría Inventada SL' }, url: null })
    expect(m.texto).toContain(`Titular: Asesoría Inventada SL\nIBAN: ${ibanSeparado(IBAN)}\nConcepto: P-ABC234`)
  })
})

describe('cómo va', () => {
  const p: Presupuesto = { id: '1', referencia: 'P-ABC234', concepto: 'Renta', importe_cent: 7865, forma: 'enlace', estado: 'enviado', canales: ['whatsapp', 'correo'], enviado_at: '2026-12-23T10:00:00Z', pagado_at: null, pagado_cent: null, metodo: null, token: 'a', aperturas: 0, abierto_at: null }
  it('si lo ha abierto, cuántas veces', () => {
    expect(porDonde(p.canales)).toBe('correo y WhatsApp')
    expect(comoVa(p)).toMatch(/^Enviado por correo y WhatsApp el .*Aún no ha abierto el enlace$/)
    expect(comoVa({ ...p, aperturas: 1, abierto_at: '2026-12-23T11:00:00Z' })).toContain('Ha abierto el enlace una vez')
    expect(comoVa({ ...p, forma: 'transferencia' })).toContain('con el concepto P-ABC234')
  })
  it('pagado, con qué; y el de antes, que ya no vale', () => {
    expect(comoVa({ ...p, estado: 'pagado', metodo: 'transferencia', pagado_at: '2026-12-23T11:00:00Z' })).toMatch(/^Pagado con transferencia el /)
    expect(comoVa({ ...p, estado: 'pagado', metodo: 'bizum', pagado_at: '2026-12-23T11:00:00Z' })).toMatch(/^Pagado con Bizum el /)
    expect(comoVa({ ...p, estado: 'anulado' })).toMatch(/Ya no vale$/)
  })
  it('el pago sale en el historial', () => {
    const [h] = historialDe([{ id: 'h', tipo: 'pago', datos: { texto: '78,65 € con Bizum' }, origen: 'presupuesto', autor_id: null, at: '2026-12-23T11:00:00Z' } as never], { pasos: [], campos: [], persona: () => '' })
    expect(h).toMatchObject({ icono: 'pago', titulo: 'Ha pagado', texto: '78,65 € con Bizum' })
  })
})
