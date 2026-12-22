// tests/unit/modules/conta/crm/parteFiscal.test.ts
//
// JUS1 · El parte fiscal de Justo. Datos inventados.
import { describe, expect, it } from 'vitest'
import { diaDeTrabajo, parteFiscal, tareaDeNotificacion, type BaseFiscal, type ModeloPendiente } from '../../../../../src/modules/conta/crm/agentes/parteFiscal'

const HOY = '2026-12-22'
const m = (clave: string, presentacion: string, x: Partial<ModeloPendiente> = {}): ModeloPendiente => ({ clave, modelo: clave.slice(0, 3), ejercicio: 2026, periodo: '4T', presentacion, domiciliacion: null, confirmado: true, preparada: false, tarea: null, ...x })
const base = (modelos: ModeloPendiente[], x: Partial<BaseFiscal> = {}): BaseFiscal => ({ modelos: [{ party_id: 'p1', cliente: 'Bar Inventado', para: 'u1', para_nombre: 'Ana', modelos }], notificaciones: [], clientes: 3, sin_modelos: [], subiendo: [], ...x })

describe('el parte fiscal de Justo (JUS1)', () => {
  it('una tarea por cliente, y lo atrasado aparte de lo que vence', () => {
    const p = parteFiscal(base([m('303 3T 2026', '2026-10-20'), m('303 4T 2026', '2027-01-20', { confirmado: false }), m('111 4T 2026', '2027-01-20', { domiciliacion: '2027-01-15' })]), HOY)
    expect(p.atrasados.map((t) => [t.titulo, t.vence])).toEqual([['Fiscal · Atrasado 303 3T 2026', '2026-12-23']])
    expect(p.vencen.map((t) => [t.titulo, t.vence])).toEqual([['Fiscal · Presentar 303 4T 2026, 111 4T 2026', '2027-01-12']])
    expect(p.vencen[0].detalle).toBe('303 4T 2026: hasta el 20/01 (fecha calculada con la norma).\n111 4T 2026: hasta el 20/01, o el 15/01 si se domicilia.')
  })
  it('lo que ya tiene tarea no se repite, y lo hecho sin marcar lo decide una persona', () => {
    const p = parteFiscal(base([m('303 4T 2026', '2027-01-20', { tarea: { abierta: true, hecha_el: null } }), m('111 3T 2026', '2026-10-20', { tarea: { abierta: false, hecha_el: '2026-10-19' } })]), HOY)
    expect([p.atrasados, p.vencen, p.enMarcha]).toEqual([[], [], 1])
    expect(p.porMarcar.map((x) => [x.modelo.clave, x.el])).toEqual([['111 3T 2026', '2026-10-19']])
  })
  it('una tarea cancelada no lo da por cubierto', () => {
    expect(parteFiscal(base([m('303 4T 2026', '2027-01-20', { tarea: { abierta: false, hecha_el: null } })]), HOY).vencen).toHaveLength(1)
  })
  it('muchos modelos se reparten en tareas cuyo título cabe', () => {
    const p = parteFiscal(base(Array.from({ length: 19 }, (_, i) => m(`303 mes ${String(i).padStart(2, '0')} 2026`, '2026-10-20'))), HOY)
    expect(p.atrasados.map((t) => t.modelos.length)).toEqual([8, 8, 3]); expect(Math.max(...p.atrasados.map((t) => t.titulo.length))).toBeLessThanOrEqual(200)
    expect(new Set(p.atrasados.map((t) => t.clave)).size).toBe(3)
  })
  it('quien aún se sube de ERP10 se aparta una sola vez, y se cuenta', () => {
    const p = parteFiscal(base([m('303 4T 2026', '2027-01-20')], { subiendo: ['p1', 'p2'], sin_modelos: [{ party_id: 'p2', cliente: 'Dos' }, { party_id: 'p3', cliente: 'Tres' }] }), HOY)
    expect(p.vencen).toEqual([]); expect(p.apartados.map((x) => x.party_id)).toEqual(['p1', 'p2']); expect(p.sinModelos.map((x) => x.party_id)).toEqual(['p3'])
  })
  it('se deja margen, pero nunca para un día pasado', () => {
    expect(diaDeTrabajo('2027-01-20', HOY)).toBe('2027-01-15'); expect(diaDeTrabajo('2026-12-23', HOY)).toBe('2026-12-23')
  })
  it('la tarea de una notificación dice si hay que abrirla o contestarla', () => {
    const n = { id: 'n', party_id: 'p1', cliente: 'Uno', para: null, para_nombre: null, organismo: 'Organismo inventado', asunto: 'Requerimiento', hasta: '2026-12-30' }
    expect(tareaDeNotificacion({ ...n, abierta: false }).detalle).toBe('Está sin abrir. Se puede abrir hasta el 30/12.')
    expect(tareaDeNotificacion({ ...n, abierta: true })).toEqual({ titulo: 'Fiscal · Notificación de Organismo inventado: Requerimiento', detalle: 'Hay que contestarla antes del 30/12.' })
  })
})
