// Sumied (26/12) · Lo de Nexo en el Inicio de la empresa. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { nexoCliente } from '@/modules/conta/cinta360/nexoCliente'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import type { DatosFicha360 } from '@/modules/conta/crm/clientes/ficha/api'

const AHORA = new Date('2026-12-26T09:00:00Z')
const tarea = (id: string, vence_at: string | null, extra = {}) => ({ id, registro_id: null, titulo: `Tarea ${id}`, vence_at, estado: 'pendiente', hecha_at: null, ...extra })
const registro = (id: string, cierre: string | null) => ({ id, externo_id: null, externo_url: null, titulo: 'Ficha', importe: null, paso_desde: null, creado_at: '2026-12-01T09:00:00Z', archivado_at: null, embudo: { nombre: `Embudo ${id}` }, paso: { nombre: 'Datos', orden: 1, cierre } })
const datos = { party: null, estado: null, fuentes: [], duplicados: [], notas: [], nombres: new Map(), actividad: [], actividadTotal: 0,
  registros: [registro('r1', null), registro('r2', 'ganado')],
  tareas: [tarea('sin', null), tarea('tarde', '2026-12-30T09:00:00Z'), tarea('vencida', '2026-12-20T09:00:00Z'), tarea('hecha', null, { hecha_at: '2026-12-21T09:00:00Z' })] } as unknown as DatosFicha360
const conv = (id: string, registro_id: string | null, estado = 'sin_contestar') => ({ id, registro_id, estado, contacto: 'prueba@ejemplo.test', nombre: null, ultima_entrada_at: '2026-12-26T05:00:00Z' }) as unknown as FilaBandeja

describe('Inicio de la empresa · lo de Nexo', () => {
  const n = nexoCliente(datos, [conv('c1', 'r1'), conv('c2', 'de-otro'), conv('c3', 'r1', 'contestada'), conv('c4', null)], '/su-ficha', AHORA)
  it('las tareas abiertas, la vencida primero y la que no tiene fecha al final', () => {
    expect(n.tareas.map((t) => [t.id, t.apoyo, t.urgente])).toEqual([['vencida', 'Venció el 20 dic', true], ['tarde', 'Vence el 30 dic', false], ['sin', 'Sin fecha', false]])
  })
  it('las conversaciones sin contestar, solo las suyas', () => {
    expect(n.mensajes).toEqual([{ id: 'c1', texto: 'prueba@ejemplo.test', apoyo: 'Espera desde hace 4 h', urgente: true, ruta: '/conta/crm?conversacion=c1' }])
  })
  it('los embudos abiertos, con su paso', () => { expect(n.embudos.map((e) => [e.texto, e.apoyo])).toEqual([['Embudo r1', 'Datos']]) })
  it('con más de cinco tareas, dice cuántas faltan', () => {
    const r = nexoCliente({ ...datos, tareas: Array.from({ length: 7 }, (_, i) => tarea(String(i), null)) } as unknown as DatosFicha360, [], '/f', AHORA)
    expect([r.tareas.length, r.masTareas]).toEqual([5, 2])
  })
})
