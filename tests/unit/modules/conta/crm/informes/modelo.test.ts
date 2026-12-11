// tests/unit/modules/conta/crm/informes/modelo.test.ts
//
// CRM04 · Las cuentas de la pantalla de informes. El embudo, con los mismos números que la prueba de staging
// (20261211_crm04_informes_prueba.sql, punto 2): uno 4, dos 3 (1 perdida, 1 atascada), tres 1, gana 1, pierde 1.
import { describe, expect, it } from 'vitest'
import {
  dondeMasSePierden, duracion, fechasDelPeriodo, haceCuanto, nombreDeClave, nombreDelMes, pasosConConversion, porcentaje,
  totalesPorMes, type PasoDelEmbudo,
} from '@/modules/conta/crm/informes/modelo'

const paso = (nombre: string, orden: number, llegaron: number, extra: Partial<PasoDelEmbudo> = {}): PasoDelEmbudo => ({
  paso_id: nombre, nombre, orden, cierre: null, color: null, llegaron, estan: 0, perdidas_desde: 0, atascadas: 0, ...extra,
})
const PASOS: PasoDelEmbudo[] = [
  paso('Pierde', 50, 1, { cierre: 'perdido' }),
  paso('Tres', 30, 1),
  paso('Uno', 10, 4),
  paso('Gana', 40, 1, { cierre: 'ganado' }),
  paso('Dos', 20, 3, { perdidas_desde: 1, atascadas: 1 }),
]

describe('pasosConConversion', () => {
  it('ordena los abiertos y deja los de cierre al final (ganado antes que perdido)', () => {
    expect(pasosConConversion(PASOS).map((p) => p.nombre)).toEqual(['Uno', 'Dos', 'Tres', 'Gana', 'Pierde'])
  })
  it('da la conversión desde el anterior y desde el primero', () => {
    const r = pasosConConversion(PASOS)
    expect(r.map((p) => [p.desdeAnterior, p.desdePrimero])).toEqual([[null, 100], [75, 75], [33, 25], [null, 25], [null, 25]])
  })
  it('sin fichas no inventa porcentajes', () => {
    expect(pasosConConversion([paso('Uno', 10, 0), paso('Dos', 20, 0)]).map((p) => p.desdeAnterior)).toEqual([null, null])
  })
})

describe('dondeMasSePierden', () => {
  it('es el paso abierto con más perdidas desde él', () => {
    expect(dondeMasSePierden(PASOS)?.nombre).toBe('Dos')
  })
  it('null si no se pierde ninguna', () => {
    expect(dondeMasSePierden([paso('Uno', 10, 4)])).toBeNull()
  })
})

describe('textos', () => {
  it('porcentaje: null cuando no hay de qué', () => {
    expect(porcentaje(1, 0)).toBeNull()
    expect(porcentaje(1, 3)).toBe(33)
  })
  it('duracion', () => {
    expect([duracion(null), duracion(30), duracion(60), duracion(65), duracion(1440 + 180)]).toEqual(['—', '30 min', '1 h', '1 h 5 min', '1 d 3 h'])
  })
  it('nombreDelMes', () => {
    expect(nombreDelMes('2026-11')).toBe('noviembre 2026')
  })
  it('nombreDeClave: la opción del campo, si no la clave legible', () => {
    expect(nombreDeClave('alta_autonomo', [{ clave: 'alta_autonomo', nombre: 'Alta autónomo' }])).toBe('Alta autónomo')
    expect(nombreDeClave('cambio_asesoria')).toBe('Cambio asesoria')
    expect(nombreDeClave(null)).toBe('Sin indicar')
    expect(nombreDeClave('sin_origen')).toBe('Sin origen')
  })
  it('haceCuanto', () => {
    const ahora = new Date('2026-12-11T15:00:00Z')
    expect(haceCuanto(null, ahora)).toMatch(/Aún sin calcular/)
    expect(haceCuanto('2026-12-11T14:58:00Z', ahora)).toBe('Calculado hace 2 min')
  })
})

describe('fechasDelPeriodo (días de Madrid)', () => {
  // 23:30 UTC del 31/12 ya es 1 de enero en Madrid.
  const noche = new Date('2026-12-31T23:30:00Z')
  it('este año empieza el 1 de enero de Madrid', () => {
    expect(fechasDelPeriodo('anio', noche)).toEqual({ desde: '2027-01-01', hasta: '2027-01-01' })
  })
  it('últimos 30 días, incluido hoy', () => {
    expect(fechasDelPeriodo('30d', new Date('2026-12-11T12:00:00Z'))).toEqual({ desde: '2026-11-12', hasta: '2026-12-11' })
  })
  it('desde el principio: sin límites', () => {
    expect(fechasDelPeriodo('todo', noche)).toEqual({ desde: null, hasta: null })
  })
})

describe('totalesPorMes', () => {
  it('suma los servicios de cada mes (los importes llegan como texto o número)', () => {
    const r = totalesPorMes([
      { mes: '2026-11', servicio: 'renta', enviadas: 2, enviado: 120, cobradas: 2, cobrado: 120, pendientes: 0, pendiente: 0 },
      { mes: '2026-11', servicio: 'alta_autonomo', enviadas: 1, enviado: '30.00' as unknown as number, cobradas: 0, cobrado: 0, pendientes: 1, pendiente: 30 },
      { mes: '2026-12', servicio: null, enviadas: 1, enviado: 10, cobradas: 0, cobrado: 0, pendientes: 1, pendiente: 10 },
    ])
    expect(r.map((m) => [m.mes, m.enviadas, m.enviado, m.cobrado, m.pendiente])).toEqual([['2026-12', 1, 10, 0, 10], ['2026-11', 3, 150, 120, 30]])
  })
})
