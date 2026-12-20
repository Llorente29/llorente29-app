// FD7 · Actividad de la ficha: el modelo de filtros. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import { cuentas, fechaDeFila, filtrar, filtrosActivos, gruposTiempo, mesMadrid, quitar, SIN_FILTRO, TIPOS_ACTIVIDAD, tituloMes } from '@/modules/conta/crm/clientes/ficha/modeloActividad'

const m = (x: Partial<Momento> & { id: string; at: string }): Momento => ({ clase: 'nota', titulo: 'Nota', texto: null, de: null, ...x })
const MS: Momento[] = [
  m({ id: 'a', at: '2026-12-14T09:00:00Z', clase: 'conversacion', titulo: 'WhatsApp recibido', texto: 'Mándame el modelo 303' }),
  m({ id: 'b', at: '2026-12-01T10:00:00Z', titulo: 'Nota de Ana', texto: 'Llamar a la socia', nota: { id: 'b', tipo: 'nota', fijada: true, autorId: 'u1' } }),
  m({ id: 'c', at: '2026-11-30T23:30:00Z', clase: 'tarea', titulo: 'Tarea creada: Declaración' }), // 00:30 del 1 dic en Madrid
  m({ id: 'd', at: '2026-11-10T10:00:00Z', clase: 'crm', titulo: 'Creada en Bitrix24', de: 'Rentas · Renta 2025' }),
]

describe('FD7 · filtros de la actividad', () => {
  it('sin filtro no esconde nada', () => { expect(filtrar(MS, SIN_FILTRO)).toHaveLength(4); expect(filtrosActivos(SIN_FILTRO)).toEqual([]) })
  it('el mes es de Madrid (regla 4)', () => {
    expect(mesMadrid('2026-11-30T23:30:00Z')).toBe('2026-12')
    expect(filtrar(MS, { ...SIN_FILTRO, mes: '2026-12' }).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(tituloMes('2026-12')).toBe('diciembre de 2026')
  })
  it('cada número es lo que daría elegir esa opción con los demás filtros puestos', () => {
    const c = cuentas(MS, { ...SIN_FILTRO, mes: '2026-12' })
    expect(c.tipos).toMatchObject({ todo: 3, conversacion: 1, nota: 1, tarea: 1, crm: 0, cambio: 0 })
    expect(c.meses.map((x) => [x.mes, x.n])).toEqual([['2026-12', 3], ['2026-11', 1]])
    expect(c.fijadas).toBe(1)
    expect(cuentas(MS, { ...SIN_FILTRO, tipo: 'tarea' }).meses.map((x) => [x.mes, x.n])).toEqual([['2026-12', 1]])
  })
  it('fijadas y texto (sin tildes ni mayúsculas, en título, texto y origen)', () => {
    expect(filtrar(MS, { ...SIN_FILTRO, soloFijadas: true }).map((x) => x.id)).toEqual(['b'])
    expect(filtrar(MS, { ...SIN_FILTRO, texto: 'MODELO' }).map((x) => x.id)).toEqual(['a'])
    expect(filtrar(MS, { ...SIN_FILTRO, texto: 'renta 2025' }).map((x) => x.id)).toEqual(['d'])
  })
  it('lo activo se lista y se quita de uno en uno', () => {
    const f = { tipo: 'nota' as const, mes: '2026-12', soloFijadas: true, texto: ' hola ' }
    expect(filtrosActivos(f).map((a) => a.clave)).toEqual(['tipo', 'mes', 'fijadas', 'texto'])
    expect(quitar(quitar(f, 'tipo'), 'texto')).toEqual({ tipo: 'todo', mes: '2026-12', soloFijadas: true, texto: '' })
  })
  // Revisión 4 (20/12) · La línea de tiempo como la maqueta C · v4.2: «Esta semana» (los últimos 7 días de Madrid) y los meses.
  describe('gruposTiempo y fechaDeFila', () => {
    const m = (id: string, at: string) => ({ id, at, clase: 'nota' as const, titulo: id, texto: null, de: null })
    const ahora = new Date('2026-12-20T10:00:00Z')
    it('el límite de los 7 días: el 14 entra en «Esta semana»; el 13, en su mes', () => {
      const g = gruposTiempo([m('a', '2026-12-20T08:00:00Z'), m('b', '2026-12-14T08:00:00Z'), m('c', '2026-12-13T21:00:00Z'), m('d', '2026-11-30T10:00:00Z')], ahora)
      expect(g.map((x) => [x.titulo, x.momentos.map((y) => y.id).join('')])).toEqual([['Esta semana', 'ab'], ['Diciembre', 'c'], ['Noviembre', 'd']])
    })
    it('el día es el de Madrid: 22:30 UTC del 13 es el 13 (fuera); 23:30 UTC del 13 ya es el 14 (dentro)', () => {
      expect(gruposTiempo([m('x', '2026-12-13T22:30:00Z')], ahora)[0].titulo).toBe('Diciembre')
      expect(gruposTiempo([m('y', '2026-12-13T23:30:00Z')], ahora)[0].titulo).toBe('Esta semana')
    })
    it('el cambio de año: un mes de otro año lleva su año', () => {
      const g = gruposTiempo([m('a', '2027-01-02T10:00:00Z'), m('b', '2026-12-01T10:00:00Z')], new Date('2027-01-03T10:00:00Z'))
      expect(g.map((x) => x.titulo)).toEqual(['Esta semana', 'Diciembre de 2026'])
      expect(fechaDeFila('2026-12-01T10:00:00Z', new Date('2027-01-03T10:00:00Z'))).toBe('1 dic 2026')
    })
    it('hoy, con su hora de Madrid; otro día del año, «13 dic»', () => {
      expect(fechaDeFila('2026-12-20T08:05:00Z', ahora)).toBe('09:05')
      expect(fechaDeFila('2026-12-13T10:00:00Z', ahora)).toBe('13 dic')
    })
  })
  it('un tipo nuevo entra con una fila del registro: los números ya lo cuentan', () => {
    expect(TIPOS_ACTIVIDAD.map((t) => t.id)).toEqual(['conversacion', 'nota', 'tarea', 'cobro', 'documento', 'crm', 'cambio'])
    expect(Object.keys(cuentas([], SIN_FILTRO).tipos)).toEqual(['todo', ...TIPOS_ACTIVIDAD.map((t) => t.id)])
  })
})
