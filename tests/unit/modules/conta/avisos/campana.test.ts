// AVI1 · La campana: adónde lleva cada aviso y cómo se lee cuándo llegó.
import { describe, expect, it } from 'vitest'
import { cifra, cuando, destino } from '@/modules/conta/avisos/campana'

describe('adónde lleva un aviso', () => {
  it('a su pantalla, si la trae', () => {
    expect(destino({ url: '/conta/crm/clientes/x', objeto: null, objeto_id: null })).toBe('/conta/crm/clientes/x')
  })
  it('los de antes, a la de su objeto', () => {
    expect(destino({ objeto: 'tarea', objeto_id: 't' })).toBe('/conta/crm/tareas?tarea=t')
    expect(destino({ url: null, objeto: 'chat', objeto_id: 'c' })).toBe('/conta/crm/chat?chat=c')
    expect(destino({ objeto: 'conversacion', objeto_id: 'v' })).toBe('/conta/crm?conversacion=v')
    expect(destino({ objeto: 'registro', objeto_id: 'r' })).toBe('/conta/crm/embudos?ficha=r')
    expect(destino({ url: '/conta/crm?ficha=r', objeto: 'registro', objeto_id: 'r' })).toBe('/conta/crm/embudos?ficha=r')
    expect(destino({ objeto: null, objeto_id: null })).toBe('/conta/crm/hoy')
  })
  it('nunca fuera de Sumied', () => {
    expect(destino({ url: 'https://otro.sitio', objeto: null, objeto_id: null })).toBe('/conta/crm/hoy')
    expect(destino({ url: '//otro.sitio', objeto: null, objeto_id: null })).toBe('/conta/crm/hoy')
  })
})

describe('cuándo llegó', () => {
  const ahora = new Date('2026-12-21T12:00:00Z')
  it('en minutos, horas o con su día de Madrid', () => {
    expect(cuando('2026-12-21T11:59:40Z', ahora)).toBe('ahora mismo')
    expect(cuando('2026-12-21T11:35:00Z', ahora)).toBe('hace 25 min')
    expect(cuando('2026-12-21T09:00:00Z', ahora)).toBe('hace 3 h')
    expect(cuando('2026-12-19T23:30:00Z', ahora)).toMatch(/^20 dic.*0?0:30$/)
  })
  it('la cifra no pasa de 99+', () => { expect(cifra(7)).toBe('7'); expect(cifra(140)).toBe('99+') })
})
