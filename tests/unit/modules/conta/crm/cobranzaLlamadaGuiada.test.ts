import { describe, expect, it } from 'vitest'
import { falta, guionDeLlamada, notaDeLlamada, RESULTADOS } from '@/modules/conta/crm/cobranza/llamada'

describe('RS2 · llamada guiada', () => {
  it('cinco resultados', () => expect(RESULTADOS.map((r) => r.id)).toEqual(['pagado', 'promesa', 'plazos', 'duda', 'no_contesta']))
  it('el guion cambia con el camino y dice el importe', () => {
    const g = (c: Parameters<typeof guionDeLlamada>[0]) => guionDeLlamada(c, 'Cliente Ejemplo', 13120, 'Sin saldo')
    expect(g('despiste')).toContain('despiste')
    expect(g('cuenta')).toContain('cuenta nueva')
    expect(g('reclamado')).toContain('reclamado')
    expect(g(null)).toContain('131,20')
    expect(new Set([g('despiste'), g('cuenta'), g('reclamado'), g(null)]).size).toBe(4)
  })
  it('la nota lleva la etiqueta y cabe en 2000', () => {
    expect(notaDeLlamada('no_contesta', '')).toBe('Llamada guiada · No contesta')
    expect(notaDeLlamada('duda', ' no entiende el recargo ')).toBe('Llamada guiada · Duda o queja: no entiende el recargo')
    expect(notaDeLlamada('duda', 'x'.repeat(5000)).length).toBe(2000)
  })
  it('falta pide lo que toca', () => {
    expect(falta(null, '', '', '2026-12-22')).toMatch(/Elige/)
    expect(falta('promesa', '', '', '2026-12-22')).toMatch(/día/)
    expect(falta('promesa', '', '2026-12-01', '2026-12-22')).toMatch(/hoy en adelante/)
    expect(falta('duda', '  ', '', '2026-12-22')).toMatch(/duda/)
    expect(falta('promesa', '', '2026-12-30', '2026-12-22')).toBeNull()
    expect(falta('no_contesta', '', '', '2026-12-22')).toBeNull()
  })
})

import { motivoDelCliente } from '@/modules/conta/crm/cobranza/llamada'
describe('RS2 · motivo del cliente con varios recibos', () => {
  it('manda el camino más grave de lo que debe', () => {
    const filas = [
      { partyId: 'a', debeCent: 100, camino: 'despiste' as const, motivo: 'Sin saldo' },
      { partyId: 'a', debeCent: 100, camino: 'reclamado' as const, motivo: 'Reclamado al banco' },
      { partyId: 'a', debeCent: 0, camino: 'cuenta' as const, motivo: 'Cuenta cerrada' },
      { partyId: 'b', debeCent: 100, camino: 'cuenta' as const, motivo: 'otro' },
    ]
    expect(motivoDelCliente(filas, 'a')).toEqual({ camino: 'reclamado', texto: 'Reclamado al banco' })
    expect(motivoDelCliente(filas, 'z')).toEqual({ camino: null, texto: null })
  })
})
