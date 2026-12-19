// FD7 · Actividad de la ficha: el modelo de filtros. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import { cuentas, filtrar, filtrosActivos, mesMadrid, porMeses, quitar, SIN_FILTRO, TIPOS_ACTIVIDAD, tituloMes } from '@/modules/conta/crm/clientes/ficha/modeloActividad'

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
  it('agrupa por mes los días ya agrupados', () => {
    const g = porMeses([{ dia: '2026-12-14', titulo: 'Hoy', momentos: [MS[0]] }, { dia: '2026-12-01', titulo: '1 de diciembre', momentos: [MS[1], MS[2]] }, { dia: '2026-11-10', titulo: '10 de noviembre', momentos: [MS[3]] }])
    expect(g.map((x) => [x.mes, x.n, x.dias.length])).toEqual([['2026-12', 3, 2], ['2026-11', 1, 1]])
  })
  it('un tipo nuevo entra con una fila del registro: los números ya lo cuentan', () => {
    expect(TIPOS_ACTIVIDAD.map((t) => t.id)).toEqual(['conversacion', 'nota', 'tarea', 'cobro', 'documento', 'crm', 'cambio'])
    expect(Object.keys(cuentas([], SIN_FILTRO).tipos)).toEqual(['todo', ...TIPOS_ACTIVIDAD.map((t) => t.id)])
  })
})
