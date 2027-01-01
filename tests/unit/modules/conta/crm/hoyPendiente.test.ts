// tests/unit/modules/conta/crm/hoyPendiente.test.ts
//
// HOY4 · La tabla de «Hoy» y sus paneles: el número es el de «Tareas», «Mensajes» y «Notificaciones» (regla 9), y los desgloses suman. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { carga, pendientes } from '@/modules/conta/crm/hoy/pendiente'
import { mesesDeCobro, trabajoDeAgentes, tramoCobros } from '@/modules/conta/crm/hoy/paneles'
import { aGrupos, repartir } from '@/modules/conta/crm/mensajesGrupo'
import { sinPartes, tramoDe, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { enPestana, type Notificacion } from '@/modules/conta/notificaciones/modelo'

const AHORA = new Date('2027-01-04T10:00:00Z')
const hace = (h: number) => new Date(AHORA.getTime() - h * 3_600_000).toISOString()
const tarea = (id: string, x: Partial<TareaFila> = {}) => ({ id, titulo: `Tarea ${id}`, estado: 'pendiente', prioridad: 0, vence_at: hace(-2), creado_at: hace(50), responsable_id: null, padre_id: null, conversacion_id: null, registro_titulo: null, ...x }) as TareaFila
const mensaje = (id: string, x: Partial<FilaBandeja> = {}) => ({ id, canal: 'correo', contacto: `${id}@ejemplo.invalid`, nombre: `Cliente ${id}`, registro_id: null, responsable: null, ficha_responsable: null, estado: 'sin_contestar', ultima_entrada_at: hace(5), ultimo_asunto: 'Duda', ultimo_texto: null, etiquetas: [], ...x }) as FilaBandeja
const noti = (id: string, x: Partial<Notificacion> = {}) => ({ id, asunto: `Carta ${id}`, cliente: 'Cliente Inventado', notificado: null, organismo: 'Hacienda', estado: 'sin_abrir', abrir_hasta: '2027-01-04T22:00:00Z', plazo_hasta: null, responsable_id: null, calculo: null, ...x }) as Notificacion
const carta = (id: string, hasta: string, pasada: boolean) => noti(id, { estado: 'por_revisar', calculo: { que: 'obligacion', hasta, desde: '2026-12-10', segura: false, pasada } })

const tareas = [
  tarea('hoy', { responsable_id: 'ana' }), tarea('tarde', { vence_at: hace(100), cartera_responsable: 'ana' }), tarea('antigua', { vence_at: hace(24 * 90) }), tarea('empezada', { vence_at: hace(24 * 90), estado: 'en_curso' }),
  tarea('lejos', { vence_at: hace(-200) }), tarea('sin-fecha', { vence_at: null }), tarea('hecha', { estado: 'hecha' }), tarea('parte', { padre_id: 'hoy' }), tarea('parte-suelta', { padre_id: 'otra' }),
]
const mensajes = [mensaje('espera', { ficha_responsable: 'luis' }), mensaje('papeles'), mensaje('viejo', { ultima_entrada_at: hace(24 * 500) }), mensaje('contestado', { estado: 'contestada' }), mensaje('bitrix', { externo_crm: 'bitrix24', externo_hasta: hace(1) })]
const grupos = aGrupos([{ id: 'papeles', grupo: 'documentos' }])
const notificaciones = [noti('hoy', { responsable_id: 'luis' }), noti('manana', { abrir_hasta: '2027-01-05T22:00:00Z' }), noti('vencio', { estado: 'abierta', plazo_hasta: '2026-12-17' }),
  carta('calc-hoy', '2027-01-04', false), carta('calc-pasada', '2026-12-18', true), carta('calc-luego', '2027-01-20', false), noti('sin-plazo', { estado: 'por_revisar' }), noti('cerrada', { estado: 'contestada' })]

describe('HOY4 · lo que hay para hoy', () => {
  const filas = pendientes({ tareas, mensajes, grupos, notificaciones }, AHORA)
  it('las notificaciones que acaban hoy, los mensajes que esperan y las tareas para hoy, en ese orden', () => {
    expect(filas.map((f) => f.clave)).toEqual(['n:hoy', 'n:vencio', 'n:calc-hoy', 'n:calc-pasada', 'c:espera', 't:hoy', 't:parte-suelta', 't:tarde', 't:empezada'])
    expect(filas.map((f) => f.grupo)).toEqual(['acaban', 'acaban', 'acaban', 'vencidas', 'mensajes', 'hoy', 'hoy', 'tarde', 'tarde'])
  })
  it('cada número es el de su pantalla', () => {
    const abiertas = tareas.filter((t) => t.estado !== 'hecha')
    expect(filas.filter((f) => f.clase === 'tarea')).toHaveLength(sinPartes(abiertas).filter((t) => tramoDe(t, AHORA) === 'hoy').length)
    expect(filas.filter((f) => f.grupo === 'vencidas')).toHaveLength(notificaciones.filter((n) => enPestana(n, 'vencidas')).length)
    expect(filas.filter((f) => f.clase === 'mensaje')).toHaveLength(repartir(mensajes, grupos, AHORA).espera.length)
  })
  it('sin saber los grupos, no se esconde ningún mensaje', () => {
    expect(pendientes({ tareas: [], mensajes, grupos: null, notificaciones: [] }, AHORA).map((f) => f.id)).toEqual(['espera', 'papeles'])
  })
  it('el equipo suma lo mismo que la tabla, con lo que no lleva nadie primero', () => {
    const c = carga(filas)
    expect(c.map((x) => [x.usuario, x.notificacion, x.mensaje, x.tarea, x.total])).toEqual([[null, 3, 0, 2, 5], ['luis', 1, 1, 0, 2], ['ana', 0, 0, 2, 2]])
    expect(c.reduce((t, x) => t + x.total, 0)).toBe(filas.length)
  })
})

describe('HOY4 · los cobros', () => {
  it('este mes y el anterior, también en enero; cobrado, en camino y devuelto suman el total', () => {
    expect(tramoCobros('2027-01-04')).toEqual({ desde: '2026-12-01', hasta: '2027-02-01' })
    expect(tramoCobros('2026-12-31')).toEqual({ desde: '2026-11-01', hasta: '2027-01-01' })
    const c = (fecha: string, importe: number | string, estado: string) => ({ fecha, importe, estado })
    const [enero, diciembre] = mesesDeCobro([c('2027-01-04', '60.50', 'submitted'), c('2027-01-04', 10, 'pending_submission'), c('2026-12-04', 0.1, 'paid_out'), c('2026-12-04', 0.2, 'confirmed'), c('2026-12-05', 5, 'failed'), c('2026-12-05', 7, 'charged_back'), c('2026-12-05', 99, 'cancelled')], '2027-01-04')
    expect(enero).toEqual({ mes: '2027-01', nombre: 'Enero', cargos: 2, cobrado: 0, en_camino: 7050, devuelto: 0, total: 7050 })
    expect(diciembre).toEqual({ mes: '2026-12', nombre: 'Diciembre', cargos: 4, cobrado: 30, en_camino: 0, devuelto: 1200, total: 1230 })
  })
})

describe('HOY4 · los agentes', () => {
  const x = { notificaciones, tareas, propuestas: 1599, devueltos: 36 as number | null }
  const de = (quien: string | null, y: Partial<typeof x> = {}) => trabajoDeAgentes({ ...x, ...y, quien }).map((a) => [a.agente, a.cuantas])
  it('dirección ve lo del despacho; quien no lleva cobros no ve los devueltos', () => {
    expect(de(null)).toEqual([['fiscal', 7], ['cobros', 36], ['tramites', 1], ['clientes', 1599]])
    expect(de(null, { devueltos: null }).map((a) => a[0])).not.toContain('cobros')
  })
  it('alguien del equipo, solo lo suyo; y sin nada, ninguna fila', () => {
    expect(de('luis', { propuestas: 0, devueltos: null })).toEqual([['fiscal', 1]])
    expect(de('eva', { propuestas: 0, devueltos: null })).toEqual([])
  })
})
