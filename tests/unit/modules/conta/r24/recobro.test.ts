// R24 · paso 2 · El recobro por calendario (_shared/cobros/recobro.ts). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { calendario, DIAS_DE_SERIE, diasValidos, puedeSalir, type EntradaCalendario } from '../../../../../supabase/functions/_shared/cobros/recobro'

const base = (x: Partial<EntradaCalendario> = {}): EntradaCalendario => ({ devueltoEl: '2026-11-04', hoy: '2026-11-04', dias: DIAS_DE_SERIE, parada: null, hechos: [], ...x })

describe('R24 · el calendario: los días', () => {
  it('día 0: toca el aviso; después, el recordatorio el día 3', () => {
    const c = calendario(base())
    expect([c.dia, c.tocanHoy, c.siguiente]).toEqual([0, ['aviso'], { paso: 'recordatorio', el: '2026-11-07' }])
    expect(c.frase).toBe('Día 0 desde el devuelto. Hoy sale el aviso con el enlace de pago.')
  })
  it('hecho el aviso, el día 2 dice «Mañana sale el recordatorio»', () => {
    expect(calendario(base({ hoy: '2026-11-06', hechos: ['aviso'] })).frase).toBe('Va por: aviso con el enlace de pago (día 2). Mañana sale el recordatorio.')
  })
  it('el día 7 toca el reintento; sin reintento (la cuenta no lo permite), ese paso no sale y el siguiente es llamar el día 15', () => {
    expect(calendario(base({ hoy: '2026-11-11', hechos: ['aviso', 'recordatorio'] })).tocanHoy).toEqual(['reintento'])
    const c = calendario(base({ hoy: '2026-11-11', hechos: ['aviso', 'recordatorio'], sinReintento: true }))
    expect([c.tocanHoy, c.siguiente]).toEqual([[], { paso: 'llamar', el: '2026-11-19' }])
  })
  it('un paso que no salió a su hora sale al día siguiente (no se pierde), sin repetir los hechos', () => {
    expect(calendario(base({ hoy: '2026-11-12', hechos: ['aviso'] })).tocanHoy).toEqual(['recordatorio', 'reintento'])
  })
  it('el día 30 pasa a «Lo decide QBO», y después ya no queda nada', () => {
    const c = calendario(base({ hoy: '2026-12-04', hechos: ['aviso', 'recordatorio', 'reintento', 'llamar'] }))
    expect(c.tocanHoy).toEqual(['decide_qbo'])
    expect(calendario(base({ hoy: '2026-12-05', hechos: ['aviso', 'recordatorio', 'reintento', 'llamar', 'decide_qbo'] })).frase).toContain('Ya no queda ningún paso')
  })
  it('con otros días (Ajustes › Cobros), el calendario los sigue', () => {
    expect(calendario(base({ hoy: '2026-11-06', hechos: ['aviso'], dias: { ...DIAS_DE_SERIE, recordatorio: 2 } })).tocanHoy).toEqual(['recordatorio'])
  })
})

describe('R24 · el calendario se para', () => {
  it('por el pago, por «Dice que ha pagado» y por la pausa: nada toca y lo dice', () => {
    for (const [parada, texto] of [['pagado', 'ha entrado el pago'], ['dice_que_ha_pagado', 'dice que ha pagado'], ['pausado', 'QBO lo ha pausado']] as const) {
      const c = calendario(base({ hoy: '2026-11-11', parada }))
      expect([c.tocanHoy, c.siguiente]).toEqual([[], null])
      expect(c.frase).toContain(texto)
    }
  })
})

describe('R24 · los días de Ajustes', () => {
  it('los de serie valen; desordenados o fuera de 0–60, no', () => {
    expect(diasValidos(DIAS_DE_SERIE)).toBeNull()
    expect(diasValidos({ ...DIAS_DE_SERIE, reintento: 3 })).toBe('«Reintento por GoCardless» tiene que ir después de «Recordatorio».')
    expect(diasValidos({ ...DIAS_DE_SERIE, decide_qbo: 90 })).toBe('Cada día va de 0 a 60.')
  })
})

describe('R24 · «Reclamar solo»', () => {
  it('apagado, nada sale; encendido, sí; la prueba a mano, solo a un cliente', () => {
    expect(puedeSalir(false).si).toBe(false)
    expect(puedeSalir(false).porque).toBe('«Reclamar solo» está apagado: lo enciende Julio en Ajustes. No sale nada.')
    expect(puedeSalir(true).si).toBe(true)
    expect(puedeSalir(false, { aMano: true, clientes: 1 }).si).toBe(true)
    expect(puedeSalir(false, { aMano: true, clientes: 2 }).si).toBe(false)
  })
})
