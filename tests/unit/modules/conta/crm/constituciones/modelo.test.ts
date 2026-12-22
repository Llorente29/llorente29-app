// tests/unit/modules/conta/crm/constituciones/modelo.test.ts · CIR1 · El tablero de constituciones por CIRCE.
import { describe, expect, it } from 'vitest'
import type { Paso } from '@/modules/conta/crm/modelo'
import {
  cifras, columnas, conPunto, EMBUDO, gastosPrevistos, leerCapital, nombreDe, PASO_NUEVO, PASOS, PASOS_BASE, pendientes, type Constitucion,
} from '@/modules/conta/crm/constituciones/modelo'

const pasos: Paso[] = PASOS.map((p, i) => ({ id: `p-${p.clave}`, embudo_id: 'e', clave: p.clave, nombre: p.nombre, orden: (i + 1) * 10, color: p.color, dias_max: p.dias_max ?? null, cierre: p.cierre ?? null }))
const AHORA = new Date('2026-12-22T12:00:00Z')
const ficha = (id: string, paso: string, desde: string, mas: Partial<Constitucion> = {}): Constitucion => ({
  id, titulo: `Constitución de Prueba ${id}`, paso_id: `p-${paso}`, paso_desde: desde, creado_at: desde, actualizado_at: desde, responsable_id: null, party_id: null, telefono: null, correo: null, datos: {}, ...mas,
})

describe('los pasos', () => {
  it('ocho de trabajo con sus días y dos que cierran; claves que la base admite y puntos sin repetir', () => {
    expect(PASOS.filter((p) => !p.cierre)).toHaveLength(8)
    expect(PASOS.filter((p) => !p.cierre).every((p) => p.dias_max && p.puntos.length > 0)).toBe(true)
    for (const c of [EMBUDO, ...PASOS.map((p) => p.clave)]) expect(c).toMatch(/^[a-z][a-z0-9_]{0,39}$/)
    const puntos = PASOS.flatMap((p) => p.puntos.map((x) => x.clave))
    expect(new Set(puntos).size).toBe(puntos.length)
    expect(PASOS_BASE.at(-1)).toEqual({ clave: 'cancelada', nombre: 'Cancelada', color: '#B91C1C', cierre: 'perdido' })
  })
  it('lo del embudo anterior va a un paso que existe', () => {
    for (const a of Object.values(PASO_NUEVO)) expect(PASOS.some((p) => p.clave === a)).toBe(true)
  })
})

describe('gastos previstos (estudio del 22/12)', () => {
  it('las dos tarifas fijas', () => {
    expect(gastosPrevistos({ estatutos: 'tipo', capital: 3_100 })).toEqual({ cent: 22_484, provisionCent: 40_000 })
    expect(gastosPrevistos({ estatutos: 'tipo', capital: 3_101 })).toEqual({ cent: 40_634, provisionCent: 60_000 })
    expect(gastosPrevistos({ estatutos: 'medida', capital: 3_000 })?.cent).toBe(40_634)
  })
  it('sin tarifa fija: socio empresa, más de 30.000 € o sin capital', () => {
    expect(gastosPrevistos({ estatutos: 'tipo', capital: 3_000, socio_empresa: true })).toBeNull()
    expect(gastosPrevistos({ estatutos: 'tipo', capital: 30_001 })).toBeNull()
    expect(gastosPrevistos({ estatutos: 'tipo', capital: null })).toBeNull()
  })
  it('lee el capital como se escribe aquí', () => {
    expect([leerCapital('3.000'), leerCapital('3000'), leerCapital('3.000,50 €'), leerCapital('1'), leerCapital('')]).toEqual([3000, 3000, 3000.5, 1, null])
    expect([leerCapital('tres mil'), leerCapital('0'), leerCapital('-5')].every(Number.isNaN)).toBe(true)
  })
})

describe('el tablero', () => {
  it('marca y desmarca puntos sin tocar lo demás', () => {
    const d = conPunto({ capital: 3000, hechos: ['dni'] }, 'nombres', true)
    expect(d).toEqual({ capital: 3000, hechos: ['dni', 'nombres'] })
    expect(conPunto(d, 'dni', false).hechos).toEqual(['nombres'])
    expect(pendientes(d, 'datos')).toHaveLength(4)
  })
  it('parada solo si pasa de los días del paso; las cerradas, nunca', () => {
    const cols = columnas(pasos, [
      ficha('a', 'nombre', '2026-12-19T12:00:00Z', { datos: { hechos: ['nombre_pedido'] } }), ficha('b', 'nombre', '2026-12-18T12:00:00Z'),
      ficha('c', 'terminada', '2026-12-10T12:00:00Z', { creado_at: '2026-11-30T12:00:00Z' }), ficha('d', 'cancelada', '2026-01-01T12:00:00Z'),
    ], AHORA)
    const nombre = cols.find((c) => c.paso.clave === 'nombre')!
    expect(nombre.tarjetas.map((t) => [t.id, t.dias, t.parada, t.hechos, t.puntos])).toEqual([['b', 4, true, 0, 2], ['a', 3, false, 1, 2]])
    expect(cifras(cols)).toEqual({ abiertas: 2, paradas: 1, terminadas: 1, mediaDias: 10 })
    expect(cifras(columnas(pasos, [], AHORA)).mediaDias).toBeNull()
  })
  it('el nombre, sin el trámite delante', () => {
    expect([nombreDe('Constitución de Talleres Inventados SL'), nombreDe('Otra')]).toEqual(['Talleres Inventados SL', 'Otra'])
  })
})
