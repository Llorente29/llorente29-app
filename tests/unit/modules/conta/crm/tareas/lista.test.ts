// tests/unit/modules/conta/crm/tareas/lista.test.ts
//
// TAR2 · Las cuentas de la lista y la ficha de escritorio: grupos por plazo, número de paso, hitos, ruta que existe y resumen.
import { describe, expect, it } from 'vitest'
import { agruparLista, hitosDe, pasosNumerados, plazoDeLista, resumenPlazo, rutaExiste, VISTAS_LISTA } from '@/modules/conta/crm/tareas/modelo'

const AHORA = new Date('2026-12-09T09:00:00Z') // miércoles 9/12 10:00 Madrid

describe('agruparLista', () => {
  it('Vencidas, Esta semana (con las de hoy), Más adelante y Sin fecha; sin grupos vacíos y sin esconder filas', () => {
    const t = (vence_at: string | null, estado: 'pendiente' | 'hecha' = 'pendiente') => ({ estado, vence_at })
    const g = agruparLista([t('2026-12-08T10:00:00Z'), t('2026-12-09T20:00:00Z'), t('2026-12-11T10:00:00Z'), t('2026-12-30T10:00:00Z'), t(null), t(null, 'hecha')], AHORA)
    expect(g.map((x) => [x.clave, x.tareas.length])).toEqual([['vencidas', 1], ['semana', 2], ['despues', 1], ['sin_fecha', 1], ['cerradas', 1]])
  })
})

describe('plazoDeLista', () => {
  it('una vencida dice hace cuánto; una futura, solo el día', () => {
    expect(plazoDeLista({ estado: 'pendiente', vence_at: '2026-12-01T10:00:00Z' }, AHORA)).toBe('mar 1 dic · hace 8 días')
    expect(plazoDeLista({ estado: 'pendiente', vence_at: '2026-12-22T10:00:00Z' }, AHORA)).toBe('mar 22 dic')
    expect(plazoDeLista({ estado: 'pendiente', vence_at: null }, AHORA)).toBe('')
  })
})

const P = (lista: string, orden: number, hecho: boolean, vence: string | null) => ({ lista, orden, hecho_at: hecho ? 'x' : null, vence_at: vence })

describe('pasos numerados y hitos', () => {
  const pasos = [P('B', 3, false, '2026-12-29T10:00:00Z'), P('A', 1, true, '2026-12-21T10:00:00Z'), P('A', 2, false, '2026-12-22T10:00:00Z'), P('B', 4, false, null)]
  it('numera por fases y orden', () => {
    expect(pasosNumerados(pasos).map((p) => [p.lista, p.numero])).toEqual([['A', 1], ['A', 2], ['B', 3], ['B', 4]])
  })
  it('el hito de una fase es su último paso con fecha, o ninguno si no tiene', () => {
    expect(hitosDe(pasos)).toEqual([{ fase: 'A', numero: 2, vence_at: '2026-12-22T10:00:00Z', hecho: false }])
  })
})

describe('rutaExiste', () => {
  const mapa = ['crm/tareas', 'despacho/semaforo-autonomos']
  it('sin ruta no se marca; con ruta, solo si el mapa la tiene (con o sin consulta)', () => {
    expect(rutaExiste(null, mapa)).toBe(true)
    expect(rutaExiste('/conta/crm/tareas?vista=todas', mapa)).toBe(true)
    expect(rutaExiste('/conta/crm/tareas/otra', mapa)).toBe(true)
    expect(rutaExiste('/conta/cobros/enero', mapa)).toBe(false)
  })
})

describe('resumenPlazo y vistas', () => {
  it('resume el siguiente paso y cuándo termina', () => {
    expect(resumenPlazo({ numero: 3, vence_at: '2026-12-10T10:00:00Z' }, '2027-01-12T17:00:00Z', AHORA)).toBe('Siguiente: paso 3, mañana · Termina el 12 ene')
    expect(resumenPlazo(null, null, AHORA)).toBe('Todo hecho')
  })
  it('las vistas son las cinco de la especificación', () => {
    expect(VISTAS_LISTA.map((v) => v.clave)).toEqual(['hago', 'sin_asignar', 'encargue', 'observo', 'todas'])
  })
})
