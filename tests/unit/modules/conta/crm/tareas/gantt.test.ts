import { describe, expect, it } from 'vitest'
import { avance, barraDe, choca, colocarDetras, correr, estirar, pegaDelLazo, rangoGantt, renglones, tramo } from '@/modules/conta/crm/tareas/gantt'
import { diaMadrid, instanteMadrid, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const AHORA = new Date('2026-12-09T09:00:00Z') // miércoles
const t = (id: string, desde: string | null, hasta: string | null, x: Partial<TareaFila> = {}): TareaFila => ({
  id, titulo: id, estado: 'pendiente', responsable_id: 'a', empieza_at: desde && instanteMadrid(desde, '09:00'), vence_at: hasta && instanteMadrid(hasta, '18:00'), padre_id: null,
  puntos_total: 0, puntos_hechos: 0, subtareas_total: 0, subtareas_hechas: 0, ...x,
} as TareaFila)
const dias = (x: { empieza_at?: string | null; vence_at?: string | null }) => [x.empieza_at, x.vence_at].map((i) => (i ? diaMadrid(new Date(i)) : null))

describe('GAN1 · lo que se dibuja', () => {
  it('empieza en lunes, deja cinco semanas por delante y no se va más de 60 días atrás ni un año adelante', () => {
    expect(rangoGantt([], AHORA)).toEqual({ inicio: '2026-12-07', dias: 45 })
    const r = rangoGantt([t('vieja', null, '2024-01-01'), t('lejana', null, '2030-01-01')], AHORA)
    expect(r.inicio).toBe('2026-10-05')
    expect(barraDe(t('vieja', null, '2024-01-01'), r)).toEqual({ desde: 0, dias: 1, antes: true, despues: false })
    expect(barraDe(t('lejana', null, '2030-01-01'), r)).toEqual({ desde: r.dias - 1, dias: 1, antes: false, despues: true })
  })
  it('la barra va de cuándo empieza a cuándo vence; con una fecha, un día; sin fechas, ninguna', () => {
    const r = { inicio: '2026-12-07', dias: 45 }
    expect(barraDe(t('a', '2026-12-09', '2026-12-11'), r)).toMatchObject({ desde: 2, dias: 3 })
    expect(barraDe(t('a', null, '2026-12-11'), r)).toMatchObject({ desde: 4, dias: 1 })
    expect(barraDe(t('a', null, null), r)).toBeNull()
    expect(tramo(t('al revés', '2026-12-12', '2026-12-10'))).toEqual({ desde: '2026-12-10', hasta: '2026-12-10' })
  })
  it('salen todas: por orden, la subtarea debajo de la suya, sin fecha al final, y el grupo plegado con su cuenta', () => {
    const tareas = [t('sin', null, null), t('dos', '2026-12-10', '2026-12-12'), t('hija', null, '2026-12-20', { padre_id: 'uno' }), t('uno', '2026-12-09', '2026-12-11'), t('huérfana', null, '2026-12-13', { padre_id: 'otra' })]
    const f = renglones([{ clave: 'g', nombre: 'Grupo', tareas }], rangoGantt(tareas, AHORA), new Set(), AHORA)
    expect(f.map((x) => (x.que === 'tarea' ? `${x.hija ? '  ' : ''}${x.t.id}` : x.nombre))).toEqual(['Grupo', 'uno', '  hija', 'dos', 'huérfana', 'sin'])
    expect(renglones([{ clave: 'g', nombre: 'Grupo', tareas }], rangoGantt(tareas, AHORA), new Set(['g']), AHORA)).toEqual([{ que: 'grupo', clave: 'g', nombre: 'Grupo', cuantas: 5, plegado: true }])
  })
  it('lo hecho sale de los pasos y las subtareas', () => {
    expect(avance(t('a', null, null, { puntos_total: 3, puntos_hechos: 1, subtareas_total: 1, subtareas_hechas: 1 }))).toBe(50)
    expect(avance(t('a', null, null))).toBe(0)
    expect(avance(t('a', null, null, { estado: 'hecha' }))).toBe(100)
  })
})

describe('GAN1 · mover y alargar', () => {
  it('mover conserva la duración y la hora, también al cambiar al horario de verano', () => {
    const c = correr(t('a', '2027-03-26', '2027-03-27'), 3)
    expect(dias(c)).toEqual(['2027-03-29', '2027-03-30'])
    expect(c.vence_at).toBe(instanteMadrid('2027-03-30', '18:00'))
    expect(correr(t('a', null, '2026-12-11'), -1)).toEqual({ vence_at: instanteMadrid('2026-12-10', '18:00') })
  })
  it('alargar no cruza las puntas, y la que solo vencía gana un principio', () => {
    expect(dias(estirar(t('a', '2026-12-09', '2026-12-11'), 'fin', 2))).toEqual([null, '2026-12-13'])
    expect(dias({ empieza_at: null, ...estirar(t('a', '2026-12-09', '2026-12-11'), 'fin', -9) })).toEqual([null, '2026-12-09'])
    expect(dias(estirar(t('a', null, '2026-12-11'), 'fin', 2))).toEqual(['2026-12-11', '2026-12-13'])
    expect(dias(estirar(t('a', null, '2026-12-11'), 'inicio', -2))).toEqual(['2026-12-09', null])
    expect(dias(estirar(t('a', '2026-12-09', '2026-12-11'), 'inicio', 9))).toEqual(['2026-12-11', null])
    const temprano = t('a', null, null, { vence_at: instanteMadrid('2026-12-11', '08:00') })
    expect(estirar(temprano, 'inicio', 0)).toEqual({ empieza_at: instanteMadrid('2026-12-11', '00:00') })
  })
})

describe('GAN1 · las que se esperan', () => {
  const a = t('a', '2026-12-09', '2026-12-11'), b = t('b', '2026-12-10', '2026-12-14'), c = t('c', null, '2026-12-14')
  const lazos = [{ tarea_id: 'b', depende_de: 'a' }, { tarea_id: 'c', depende_de: 'b' }]
  it('choca la que empieza antes de que acabe la otra; el mismo día vale y una cerrada no estorba', () => {
    expect(choca(b, a)).toBe(true)
    expect(choca(c, b)).toBe(false)
    expect(choca(b, { ...a, estado: 'hecha' })).toBe(false)
    expect(choca(b, undefined)).toBe(false)
  })
  it('las coloca el laborable siguiente, con lo que duran, y arrastra a las que cuelgan', () => {
    const n = colocarDetras([a, b, c], lazos)
    expect([...n.keys()].sort()).toEqual(['b', 'c'])
    expect(dias(n.get('b')!)).toEqual(['2026-12-14', '2026-12-18'])
    expect(dias(n.get('c')!)).toEqual([null, '2026-12-21'])
  })
  it('un círculo antiguo no la deja dando vueltas, y uno nuevo no se puede poner', () => {
    expect(colocarDetras([a, b], [lazos[0], { tarea_id: 'a', depende_de: 'b' }]).size).toBe(2)
    expect(pegaDelLazo('a', 'c', lazos)).toContain('la una a la otra')
    expect(pegaDelLazo('a', 'a', lazos)).toContain('sí misma')
    expect(pegaDelLazo('b', 'a', lazos)).toContain('Ya la')
    expect(pegaDelLazo('c', 'a', lazos)).toBeNull()
  })
})
