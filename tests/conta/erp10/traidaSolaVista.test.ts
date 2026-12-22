// tests/conta/erp10/traidaSolaVista.test.ts — ESP6 · Lo que se dice de la traída sola (src/modules/conta/erp10/traidaSola.ts). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { aTraidaSola, comoVa, cuando, tituloRetenidos } from '@/modules/conta/erp10/traidaSola'

const AHORA = new Date('2026-12-22T17:00:00Z')
const base = { encendida: true, ultima_en: '2026-12-22T16:40:00Z', ultima_bien_en: '2026-12-22T16:40:00Z', error: null, entrados: 3, esperan: 0, retenidos: [] }

describe('la traída sola, dicha', () => {
  it('cuándo, en hora de Madrid', () => {
    expect(cuando('2026-12-22T16:40:00Z', AHORA)).toBe('hoy a las 17:40')
    expect(cuando('2026-12-21T23:30:00Z', AHORA)).toBe('hoy a las 0:30')
    expect(cuando('2026-12-21T08:05:00Z', AHORA)).toBe('ayer a las 9:05')
    expect(cuando('2026-12-18T08:05:00Z', AHORA)).toBe('el 18/12 a las 9:05')
  })
  it('cómo va: bien, con algo esperando, sin poder leer y recién encendida', () => {
    expect(comoVa(aTraidaSola(base), AHORA)).toBe('Sumied ha mirado ERP10 hoy a las 17:40.')
    expect(comoVa(aTraidaSola({ ...base, esperan: 1 }), AHORA)).toContain('1 documento nuevo entra en la próxima vuelta.')
    expect(comoVa(aTraidaSola({ ...base, error: 'ERP10 tarda demasiado en contestar.', ultima_bien_en: '2026-12-22T15:00:00Z' }), AHORA))
      .toBe('La última vez, hoy a las 17:40, no se ha podido: ERP10 tarda demasiado en contestar. Lo vuelve a intentar en diez minutos. La última vez que pudo fue hoy a las 16:00.')
    expect(comoVa(aTraidaSola({ encendida: true }), AHORA)).toContain('Todavía no ha mirado')
  })
  it('lo apartado: la cifra de arriba es lo que suma la lista', () => {
    const t = aTraidaSola({ ...base, retenidos: [{ clave: 'a', fecha: '2026-12-01', numero: '1/1', importe: 121.1, motivo: 'x' }, { clave: 'b', fecha: '2026-12-02', numero: '1/2', importe: '-21.2', motivo: null }] })
    expect(tituloRetenidos(t.retenidos)).toEqual({ titulo: 'Hay 2 documentos de ERP10 que no han entrado solos', total: 99.9 })
    expect(t.retenidos[1].motivo).toBe('No se ha podido meter.')
  })
})
