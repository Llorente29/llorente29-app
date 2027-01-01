// CRML1 · Columnas a elegir, Excel, cambios repetidos de la ficha y nombres de las etiquetas de la bandeja.
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { aGuardar, alternar, aplicar, leer, llevar, type Columna } from '@/modules/conta/crm/listas/columnas'
import { hoja, nombreDeFichero, numeroDeFecha } from '@/modules/conta/crm/listas/excel'
import { anchos, COLUMNAS_TAREAS, excelDeTareas } from '@/modules/conta/crm/tareas/columnasTareas'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { juntarRepetidos } from '@/modules/conta/crm/clientes/ficha/modeloActividad'
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import { nombresDeEtiqueta } from '@/modules/conta/crm/bandejaModelo'

const DEFS: Columna[] = [{ clave: 'a', nombre: 'A' }, { clave: 'b', nombre: 'B' }, { clave: 'c', nombre: 'C', apagada: true }]
const claves = (cs: { clave: string; visible: boolean }[]) => cs.filter((c) => c.visible).map((c) => c.clave).join('')

describe('columnas', () => {
  it('sin elegir nada, como vienen', () => expect(claves(aplicar(DEFS, null))).toBe('ab'))
  it('se mueven, se apagan y se recuerdan', () => {
    const cols = alternar(alternar(llevar(aplicar(DEFS, null), 'c', 0), 'c'), 'a')
    expect(claves(aplicar(DEFS, leer(JSON.stringify(aGuardar(cols)))))).toBe('cb')
  })
  it('una columna nueva sale al final y una que ya no existe se olvida', () =>
    expect(aplicar([...DEFS, { clave: 'd', nombre: 'D' }], { orden: ['b', 'vieja', 'a', 'c'], ocultas: ['a'] }).map((c) => `${c.clave}${c.visible ? '+' : ''}`)).toEqual(['b+', 'a', 'c+', 'd+']))
  it('lo guardado roto no rompe nada', () => { expect(leer('{')).toBeNull(); expect(leer('{"orden":1}')).toBeNull(); expect(leer(null)).toBeNull() })
  it('llevar fuera de la lista se queda en el borde', () => expect(llevar(aplicar(DEFS, null), 'a', 99).map((c) => c.clave)).toEqual(['b', 'c', 'a']))
})

describe('Excel', () => {
  it('las fechas son fechas en hora de Madrid y los importes, números', () => {
    const ws = hoja({ columnas: ['Qué', 'Cuándo', 'Cuánto'], filas: [['=1+1', { fecha: '2026-12-24T23:30:00Z' }, { cent: 121050 }], [null, null, 3]] })
    expect(ws.A2).toEqual({ t: 's', v: '=1+1' })
    expect(XLSX.SSF.format('dd/mm/yyyy hh:mm', ws.B2.v as number)).toBe('25/12/2026 00:30')
    expect(ws.C2).toMatchObject({ t: 'n', v: 1210.5 })
    expect(ws['!ref']).toBe('A1:C3')
  })
  it('en verano también', () => expect(XLSX.SSF.format('dd/mm/yyyy hh:mm', numeroDeFecha('2026-07-01T10:00:00Z'))).toBe('01/07/2026 12:00'))
  it('el nombre del fichero lleva el día', () => expect(nombreDeFichero('Tareas: hoy/mañana', new Date('2026-12-24T10:00:00Z'))).toBe('Tareas hoy mañana 2026-12-24.xlsx'))
  it('de tareas: la tarea y su cliente, y detrás las columnas que se ven, en su orden', () => {
    const t = { titulo: 'Llamar', registro_titulo: 'Bar Imaginario', estado: 'en_curso', vence_at: null, responsable_id: 'u1', minutos: 30, estimado_min: 60 } as TareaFila
    const cols = aplicar(COLUMNAS_TAREAS, { orden: ['persona', 'tiempo', 'estado', 'cliente'], ocultas: [] }).filter((c) => ['persona', 'tiempo', 'estado', 'cliente'].includes(c.clave))
    expect(excelDeTareas('Tareas', [t], cols, () => 'Ana Ejemplo')).toEqual({ nombre: 'Tareas', columnas: ['Tarea', 'Cliente', 'La lleva', 'Minutos hechos', 'Minutos previstos', 'Estado'], filas: [['Llamar', 'Bar Imaginario', 'Ana Ejemplo', 30, 60, 'En curso']] })
  })
  it('cada columna de tareas tiene su ancho, y las de más se van cuando no cabe', () => {
    const a = anchos(aplicar(COLUMNAS_TAREAS, null).filter((c) => c.visible))
    expect(a['--tl-cols'].match(/px/g)).toHaveLength(11)
    expect(a['--tl-cols-media']).toBe('20px 24px minmax(0, 1fr) 190px 220px 92px 104px 150px')
    expect(a['--tl-cols-corta']).toBe('20px 24px minmax(0, 1fr) 92px auto')
  })
})

describe('cambios repetidos de la ficha', () => {
  const m = (id: string, titulo: string, at = '2026-12-24T08:16:00Z', x: Partial<Momento> = {}): Momento => ({ id, at, clase: 'crm', titulo, texto: null, de: `Ficha ${id}`, ...x })
  it('los iguales y seguidos del mismo día van en una línea, y no se pierde ninguno', () => {
    const r = juntarRepetidos([m('1', 'Cambio: x'), m('2', 'Cambio: x'), m('3', 'Cambio: x'), m('4', 'Cambio: y'), m('5', 'Cambio: x')])
    expect(r.map((x) => [x.id, x.repetidos?.map((y) => y.id)])).toEqual([['1', ['1', '2', '3']], ['4', undefined], ['5', undefined]])
  })
  it('los de otro día y lo que escribe una persona no se juntan', () => {
    expect(juntarRepetidos([m('1', 'x'), m('2', 'x', '2026-12-23T08:00:00Z')])).toHaveLength(2)
    expect(juntarRepetidos([m('1', 'Nota', undefined, { clase: 'nota' }), m('2', 'Nota', undefined, { clase: 'nota' })])).toHaveLength(2)
  })
})

it('las direcciones del despacho se leen por su nombre; las demás, enteras', () => {
  const n = nombresDeEtiqueta(['laboral@despacho.example', 'altas@despacho.example', 'hola@otra.example', 'Urgente'])
  expect([...n.values()]).toEqual(['laboral', 'altas', 'hola@otra.example', 'Urgente'])
  expect(nombresDeEtiqueta(['solo@una.example']).get('solo@una.example')).toBe('solo@una.example')
})
