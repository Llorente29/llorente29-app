// tests/unit/modules/conta/crm/tareas/tramos.test.ts
//
// TAR6 · Lo que cuenta «Tareas» y comparte con «Hoy»: los tramos suman la pestaña, qué es antiguo, de quién es cada tarea (por su
// responsable o por la cartera) y las partes, que van dentro de su tarea.
import { describe, expect, it } from 'vitest'
import { deLaVista, esAntigua, filtrarTareas, gruposDe, NADIE, sinPartes, TRAMOS, tramoDe, type FiltroLista, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { quienTarea } from '@/modules/conta/crm/hoy/modelo'

const AHORA = new Date('2027-01-01T19:00:00Z')
const T = (id: string, x: Partial<TareaFila> = {}) => ({
  id, titulo: id, estado: 'pendiente', vence_at: null, creado_at: '2026-12-28T10:00:00Z', responsable_id: null, registro_id: null, registro_titulo: null, padre_id: null, etiquetas: [], sin_leer: 0, ...x,
}) as unknown as TareaFila
const dia = (d: string) => `${d}T11:00:00Z`

describe('los tramos', () => {
  it('cada una en el suyo: hoy entran las vencidas; 60 días justos aún no es antigua', () => {
    const casos: [Partial<TareaFila>, string][] = [
      [{ vence_at: dia('2027-01-01') }, 'hoy'], [{ vence_at: dia('2026-11-02') }, 'hoy'], [{ vence_at: dia('2026-11-01') }, 'antiguas'],
      [{ vence_at: dia('2027-01-08') }, 'siete'], [{ vence_at: dia('2027-01-09') }, 'despues'], [{}, 'sin_fecha'], [{ creado_at: dia('2026-10-01') }, 'antiguas'],
    ]
    for (const [x, tramo] of casos) expect([x, tramoDe(T('a', x), AHORA)]).toEqual([x, tramo])
  })
  it('lo empezado nunca es antiguo, por viejo que sea', () => {
    expect(esAntigua(T('a', { estado: 'en_curso', vence_at: dia('2024-01-01') }), AHORA)).toBe(false)
    expect(tramoDe(T('a', { estado: 'esperando', vence_at: dia('2024-01-01') }), AHORA)).toBe('hoy')
    expect(tramoDe(T('a', { estado: 'en_curso', creado_at: dia('2024-01-01') }), AHORA)).toBe('sin_fecha')
  })
  it('sumados dan el total, y la lista no pierde ninguna al agruparlas', () => {
    const ts = Array.from({ length: 200 }, (_, i) => T(`t${i}`, { titulo: i % 3 ? `t${i}` : 'Repetida', vence_at: i % 7 ? new Date(AHORA.getTime() + (i - 150) * 864e5).toISOString() : null }))
    const suma = TRAMOS.filter((x) => x.clave !== 'todas').reduce((s, x) => s + ts.filter((t) => tramoDe(t, AHORA) === x.clave).length, 0)
    expect(suma).toBe(200)
    expect(gruposDe(ts, 'plazo', () => '').flatMap((g) => g.tareas)).toHaveLength(200)
  })
  it('dentro de un grupo, por fecha', () => {
    const g = gruposDe([T('diez', { vence_at: '2999-01-10T10:00:00Z' }), T('cinco', { vence_at: '2999-01-05T10:00:00Z' })], 'plazo', () => '')
    expect(g.map((x) => x.tareas.map((t) => t.id))).toEqual([['cinco', 'diez']])
  })
})

describe('de quién es', () => {
  const cartera = new Map([['suelta-mia', 'yo'], ['suelta-ana', 'ana'], ['puesta', 'ana']])
  const mias = [T('puesta', { responsable_id: 'yo' })]
  const sueltas = [T('suelta-mia'), T('suelta-ana'), T('de-nadie')]
  it('Mías y Sin responsable se reparten las sueltas como Hoy, sin repetir ni perder ninguna', () => {
    expect(deLaVista('hago', mias, sueltas, cartera, 'yo').map((t) => t.id)).toEqual(['puesta', 'suelta-mia'])
    expect(deLaVista('sin_asignar', sueltas, [], cartera, 'yo').map((t) => t.id)).toEqual(['de-nadie'])
    const todas = deLaVista('todas', [...mias, ...sueltas], [], cartera, 'yo')
    expect(todas.map((t) => [t.id, quienTarea(t)])).toEqual([['puesta', 'yo'], ['suelta-mia', 'yo'], ['suelta-ana', 'ana'], ['de-nadie', null]])
    // El responsable puesto manda sobre la cartera, y no se cambia ninguno.
    expect(todas.map((t) => t.responsable_id)).toEqual(['yo', null, null, null])
  })
  it('sin nadie identificado, las sueltas no son de nadie', () => {
    expect(deLaVista('hago', [], sueltas, cartera, null)).toEqual([])
  })
  it('el filtro y los grupos por persona cuentan también la cartera', () => {
    const F: FiltroLista = { texto: '', ficha: '', persona: '', vencidas: false, sinLeer: false, cerradas: false }
    const todas = deLaVista('todas', [...mias, ...sueltas], [], cartera, 'yo')
    expect(filtrarTareas(todas, { ...F, persona: 'ana' }).map((t) => t.id)).toEqual(['suelta-ana'])
    expect(filtrarTareas(todas, { ...F, persona: NADIE }).map((t) => t.id)).toEqual(['de-nadie'])
    expect(gruposDe(todas, 'persona', (u) => u ?? 'Sin responsable').map((g) => [g.nombre, g.tareas.length])).toEqual([['Sin responsable', 1], ['ana', 1], ['yo', 2]])
  })
})

it('una parte va dentro de su tarea; si su tarea no está en la lista, se ve suelta', () => {
  expect(sinPartes([T('madre'), T('parte', { padre_id: 'madre' }), T('huerfana', { padre_id: 'de-otro' })]).map((t) => t.id)).toEqual(['madre', 'huerfana'])
})
