// tests/unit/modules/conta/crm/hoyCartera.test.ts
//
// HOY3 · Lo que no tiene responsable propio y es de un cliente de una cartera, es de quien la lleva: en Hoy, en su número y en Mensajes.
import { describe, expect, it } from 'vitest'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { enVista, quienLleva } from '@/modules/conta/crm/bandejaModelo'
import { carga, pendientes } from '@/modules/conta/crm/hoy/pendiente'
import { quienTarea, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const ahora = new Date('2027-01-04T10:00:00Z')
const mensaje = (x: Partial<FilaBandeja>) => ({
  id: 'c1', canal: 'correo', contacto: 'a@ejemplo.test', nombre: null, registro_id: 'r1', responsable: null, ficha_responsable: null,
  cartera_responsable: null, estado: 'sin_contestar', ultima_entrada_at: '2027-01-04T08:00:00Z', etiquetas: [], ...x,
}) as FilaBandeja
const tarea = (x: Partial<TareaFila>) => ({ id: 't1', titulo: 'Pedir facturas', estado: 'pendiente', vence_at: '2027-01-04T12:00:00Z', prioridad: 0, responsable_id: null, conversacion_id: null, ...x }) as TareaFila

describe('Hoy · lo de cada cartera', () => {
  it('el responsable propio y el de la ficha mandan sobre la cartera', () => {
    expect(quienLleva(mensaje({ responsable: 'a', ficha_responsable: 'b', cartera_responsable: 'c' }))).toBe('a')
    expect(quienLleva(mensaje({ ficha_responsable: 'b', cartera_responsable: 'c' }))).toBe('b')
    expect(quienLleva(mensaje({ cartera_responsable: 'c' }))).toBe('c')
    expect(quienTarea(tarea({ responsable_id: 'a', cartera_responsable: 'c' }))).toBe('a')
    expect(quienTarea(tarea({ cartera_responsable: 'c' }))).toBe('c')
  })

  it('es mío en Mensajes, y deja de estar sin asignar', () => {
    const m = mensaje({ cartera_responsable: 'yo' })
    expect(enVista(m, 'mias', 'yo')).toBe(true)
    expect(enVista(m, 'sin_asignar', 'yo')).toBe(false)
    expect(enVista(mensaje({}), 'sin_asignar', 'yo')).toBe(true)
  })

  it('el equipo cuenta cada cosa a su cartera y deja sin nadie solo lo que no tiene', () => {
    const filas = pendientes({ tareas: [tarea({ cartera_responsable: 'a' }), tarea({ id: 't2' })], mensajes: [mensaje({ cartera_responsable: 'a' }), mensaje({ id: 'c2' })], grupos: null, notificaciones: [] }, ahora)
    expect(carga(filas).map((c) => [c.usuario, c.mensaje, c.tarea])).toEqual([[null, 1, 1], ['a', 1, 1]])
  })
})
