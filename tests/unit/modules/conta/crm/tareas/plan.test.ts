import { describe, expect, it } from 'vitest'
import { capacidadDe, diasDelPlan, entenderRapida, filtrarTareas, moverEnPlan, planDe, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const AHORA = new Date('2026-12-09T09:00:00Z') // miércoles 9/12, 10:00 en Madrid
const GENTE = [{ user_id: 'a', nombre: 'Ana Ejemplo' }, { user_id: 'l', nombre: 'Luis Ficticio' }, { user_id: 'm1', nombre: 'Marta Supuesta' }, { user_id: 'm2', nombre: 'Marta Inventada' }]
const lee = (t: string) => { const r = entenderRapida(t, GENTE, AHORA); return [r.titulo, r.dia, r.persona?.user_id ?? null] }
const t = (id: string, x: Partial<TareaFila> = {}): TareaFila => ({
  id, titulo: id, estado: 'pendiente', responsable_id: 'a', vence_at: null, empieza_at: null, minutos: 0, estimado_min: null, etiquetas: [], sin_leer: 0, registro_id: null, registro_titulo: null, ...x,
} as TareaFila)

describe('TAR5 · alta rápida', () => {
  it('entiende el día y la persona al final, en cualquier orden', () => {
    expect(lee('Llamar a Hacienda mañana @Ana')).toEqual(['Llamar a Hacienda', '2026-12-10', 'a'])
    expect(lee('Llamar a Hacienda @luis pasado mañana')).toEqual(['Llamar a Hacienda', '2026-12-11', 'l'])
    expect(lee('Cerrar el mes hoy')).toEqual(['Cerrar el mes', '2026-12-09', null])
  })
  it('un día de la semana es el próximo, nunca hoy', () => {
    expect(lee('Enviar el 303 el viernes')).toEqual(['Enviar el 303', '2026-12-11', null])
    expect(lee('Enviar el 303 Miércoles')).toEqual(['Enviar el 303', '2026-12-16', null])
  })
  it('lo que no está al final, o no está claro, se queda escrito', () => {
    expect(lee('Preparar la reunión del lunes con Ana')).toEqual(['Preparar la reunión del lunes con Ana', null, null])
    expect(lee('Mañana')).toEqual(['Mañana', null, null])
    expect(lee('Revisar la nómina @Marta')).toEqual(['Revisar la nómina @Marta', null, null])
    expect(lee('Escribir a @nadie')).toEqual(['Escribir a @nadie', null, null])
  })
})

describe('TAR5 · el plan del equipo', () => {
  const dias = diasDelPlan(10, AHORA)
  it('son diez días laborables desde hoy, o desde el lunes', () => {
    expect([dias[0], dias[3], dias[9]]).toEqual(['2026-12-09', '2026-12-14', '2026-12-22'])
    expect(diasDelPlan(1, new Date('2026-12-12T10:00:00Z'))).toEqual(['2026-12-14'])
  })
  const uno = (x: Partial<TareaFila>) => { const p = planDe([t('x', x)], dias, AHORA)[0]; const b = p.barras[0]; return b ? [b.desde, b.hasta, b.vencida, b.sigue] : p.fuera.length ? 'fuera' : p.sinFecha.length ? 'sin fecha' : 'nada' }
  it('la barra va de cuándo empieza a cuándo vence', () => {
    expect(uno({ vence_at: '2026-12-11T17:00:00Z' })).toEqual([2, 2, false, false])
    expect(uno({ empieza_at: '2026-12-10T08:00:00Z', vence_at: '2026-12-15T17:00:00Z' })).toEqual([1, 4, false, false])
    expect(uno({ empieza_at: '2026-12-01T08:00:00Z', vence_at: '2027-02-01T17:00:00Z' })).toEqual([0, 9, false, true])
    expect(uno({ vence_at: '2026-12-01T17:00:00Z' })).toEqual([0, 0, true, false])
    expect(uno({ vence_at: '2026-12-12T17:00:00Z' })).toEqual([2, 2, false, false]) // vence en sábado: se ve el viernes
  })
  it('nada se pierde: lo de más adelante y lo que no tiene fecha se cuentan aparte', () => {
    expect(uno({ vence_at: '2027-03-01T17:00:00Z' })).toBe('fuera')
    expect(uno({})).toBe('sin fecha')
    expect(planDe([t('x', { estado: 'hecha' })], dias, AHORA)).toEqual([])
  })
  it('dos barras que se pisan van en filas distintas, y las horas son las que faltan', () => {
    const p = planDe([t('1', { empieza_at: '2026-12-09T08:00:00Z', vence_at: '2026-12-11T17:00:00Z', estimado_min: 120, minutos: 30 }), t('2', { vence_at: '2026-12-10T17:00:00Z' }), t('3', { vence_at: '2026-12-14T17:00:00Z', estimado_min: 60, minutos: 90 })], dias, AHORA)[0]
    expect(Object.fromEntries(p.barras.map((b) => [b.t.id, b.fila]))).toEqual({ 1: 0, 2: 1, 3: 0 })
    expect([p.filas, p.previstos, p.sinPrever]).toEqual([2, 90, 1])
  })
  it('soltarla en otro día mantiene lo que dura', () => {
    expect(moverEnPlan({ empieza_at: '2026-12-10T08:00:00Z', vence_at: '2026-12-11T17:00:00Z' }, '2026-12-14')).toEqual({ empieza_at: '2026-12-14T08:00:00.000Z', vence_at: '2026-12-15T17:00:00.000Z' })
    expect(moverEnPlan({ empieza_at: null, vence_at: '2026-12-11T17:00:00Z' }, '2026-12-14')).toEqual({ vence_at: '2026-12-14T17:00:00.000Z' })
  })
  it('lo que cabe es su horario, menos ausencias y festivos', () => {
    const h = { despacho: [{ dia: 3, desde: '09:00', hasta: '14:00' }, { dia: 4, desde: '09:00', hasta: '14:00' }], propios: { l: [{ dia: 3, desde: '10:00', hasta: '12:00' }] },
      ausencias: [{ id: '1', user_id: 'a', tipo: 'vacaciones' as const, desde: '2026-12-10', hasta: '2026-12-10', suplente: null, nota: null, creado_por: null }] }
    expect(capacidadDe('a', dias.slice(0, 3), h)).toEqual([300, 0, 0])
    expect(capacidadDe('l', dias.slice(0, 3), h)).toEqual([120, 0, 0])
  })
})

it('TAR5 · el filtro por estado', () => {
  const F = { texto: '', ficha: '', persona: '', vencidas: false, sinLeer: false, cerradas: false }
  expect(filtrarTareas([t('1'), t('2', { estado: 'esperando' })], { ...F, estado: 'esperando' }, AHORA).map((x) => x.id)).toEqual(['2'])
})
