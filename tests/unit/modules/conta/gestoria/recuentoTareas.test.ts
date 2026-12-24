// BTAR · El recuento de las tareas de Bitrix24: solo lee, solo números, y avanza por tramos sin repetir ni saltarse ninguna.
import { describe, expect, it } from 'vitest'
import {
  CAMPOS, METODOS_DEL_RECUENTO_DE_TAREAS, contarCertificados, contarTramo, fichaDeEnlace, permisosDeTareas, porQueNoVale, recuentoVacio, repartidas, sumarTareas,
} from '../../../../../supabase/functions/conta-bitrix-leer/recuentoTareas'
import { recontar, recontarCertificados } from '../../../../../scripts/conta/crm/recuento-tareas.mjs'
import { filtrar } from '../../../../../scripts/conta/lib/salidaSegura.mjs'

const URL_PRUEBA = 'https://prueba.example/rest/1/clave/'
const sinEsperar = async () => {}
const tarea = (id: number, extra: Record<string, unknown> = {}) => ({ id: String(id), status: '2', createdDate: '2026-03-01T10:00:00+02:00', responsibleId: '7', ...extra })

/** Un Bitrix24 de mentira con n tareas. */
function portal(tareas: ReturnType<typeof tarea>[], o: { permisos?: string[]; comentario?: 'tarea' | 'chat' | 'nada' } = {}) {
  const metodos: string[] = []
  const pedir = async (url: string, init: { body: string }) => {
    const metodo = url.slice(URL_PRUEBA.length).replace(/\.json$/, '')
    metodos.push(metodo)
    const c = JSON.parse(init.body)
    const responder = (d: unknown) => ({ ok: true, status: 200, json: async () => d })
    if (metodo === 'scope') return responder({ result: o.permisos ?? ['crm', 'task', 'im'] })
    if (metodo === 'profile') return responder({ result: { ADMIN: true } })
    if (metodo === 'tasks.task.list') {
      const quedan = tareas.filter((t) => Number(t.id) > c.filter['>ID'])
      return responder({ result: { tasks: quedan.slice(0, 50) }, total: quedan.length })
    }
    if (metodo === 'task.checklistitem.getlist') return responder({ result: [{ ID: 1, PARENT_ID: 0 }, { ID: 2, PARENT_ID: 1 }, { ID: 3, PARENT_ID: 1 }] })
    if (metodo === 'tasks.task.get') return responder({ result: { task: { id: c.taskId, chatId: 58 } } })
    if (metodo === 'task.commentitem.getlist') return o.comentario === 'tarea' ? responder({ result: [{ ID: 1 }] }) : { ok: false, status: 400, json: async () => ({ error: 'ERROR_CORE' }) }
    if (metodo === 'im.dialog.messages.get') return responder({ result: { messages: o.comentario === 'chat' ? [{ id: 1 }] : [] } })
    throw new Error(metodo)
  }
  return { pedir, metodos }
}
const opciones = { desde: 0, esperar: sinEsperar, fichasEnSumied: async () => new Set(['company:12']), usuarios: new Set(['7']), conChat: true, hayTiempo: () => true }

describe('recuento de tareas de Bitrix24', () => {
  it('casa el enlace de la tarea con la ficha copiada', () => {
    expect(['CO_12', 'C_3', 'D_4', 'L_5', 'T8a_6', 'raro', null].map(fichaDeEnlace)).toEqual(['company:12', 'contact:3', 'deal:4', 'lead:5', 't138:6', null, null])
  })

  it('cuenta por estado, año, cliente, archivos y comentarios', () => {
    const r = recuentoVacio()
    sumarTareas(r, [
      tarea(1, { ufCrmTask: ['CO_12'], ufTaskWebdavFiles: [4, 5], commentsCount: '3', parentId: '9' }),
      tarea(2, { status: '5', ufCrmTask: ['CO_99'], ufTaskWebdavFiles: false, responsibleId: '8', createdDate: '2025-01-01T00:00:00+01:00' }),
      tarea(3, { ufCrmTask: false, parentId: '0', deadline: null }),
    ], new Set(['company:12']), new Set(['7']))
    expect(r).toMatchObject({
      tareas: 3, porEstado: { pendiente: 2, hecha: 1 }, porAnio: { 2025: 1, 2026: 2 }, abiertasPorAnio: { 2026: 2 }, subtareas: 1,
      conFicha: 2, conFichaEnSumied: 1, conArchivos: 1, archivos: 2, conComentarios: 1, comentarios: 3, sinResponsableEnSumied: 1,
    })
  })

  it('sigue donde se quedó: dos tramos suman todas, sin repetir', async () => {
    const { pedir } = portal(Array.from({ length: 120 }, (_, i) => tarea(i * 3 + 1)))
    const uno = await contarTramo(pedir, URL_PRUEBA, { ...opciones, hayTiempo: () => false })
    expect(uno).toMatchObject({ tareas: 50, fin: false, total: 120 })
    const dos = await contarTramo(pedir, URL_PRUEBA, { ...opciones, desde: uno.hasta })
    expect(dos).toMatchObject({ tareas: 70, fin: true })
  })

  it('la muestra cuenta los pasos sin el nombre de la lista y dice por dónde se leen los comentarios', async () => {
    const filas = [tarea(1, { commentsCount: 2 })]
    const mirar = async (comentario: 'tarea' | 'chat' | 'nada') => (await contarTramo(portal(filas, { comentario }).pedir, URL_PRUEBA, opciones)).muestra
    expect(await mirar('tarea')).toMatchObject({ tareas: 1, conPasos: 1, pasos: 2, conChat: 1, comentariosPorTarea: 1, sinPoderLeer: 0 })
    expect(await mirar('chat')).toMatchObject({ comentariosPorTarea: 0, comentariosPorChat: 1, sinPoderLeer: 0 })
    expect(await mirar('nada')).toMatchObject({ comentariosPorChat: 0, sinPoderLeer: 1 })
  })

  it('para si Bitrix24 no avanza', async () => {
    const pedir = async () => ({ ok: true, status: 200, json: async () => ({ result: { tasks: [tarea(1)] }, total: 1 }) })
    await expect(contarTramo(pedir, URL_PRUEBA, { ...opciones, desde: 5 })).rejects.toThrow(/repite/)
  })

  it('dice qué permisos faltan', async () => {
    expect(await permisosDeTareas(portal([], { permisos: ['crm'] }).pedir, URL_PRUEBA, sinEsperar)).toEqual({ permisos: ['crm'], administrador: true, faltan: ['task', 'im', 'disk'] })
  })

  it('no pide textos ni usa métodos que escriban', async () => {
    expect(CAMPOS).not.toContain('TITLE')
    expect(CAMPOS).not.toContain('DESCRIPTION')
    expect(METODOS_DEL_RECUENTO_DE_TAREAS.filter((m) => /add|update|delete|complete|read|send/i.test(m))).toEqual([])
    const p = portal([tarea(1)])
    await contarTramo(p.pedir, URL_PRUEBA, opciones)
    expect(p.metodos.every((m) => (METODOS_DEL_RECUENTO_DE_TAREAS as readonly string[]).includes(m))).toBe(true)
  })

  it('la muestra se reparte por el tramo', () => {
    expect(repartidas([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 2)).toEqual([2, 7])
  })

  it('el script suma los tramos y todo lo que escribe pasa la puerta de salida', async () => {
    const { pedir } = portal(Array.from({ length: 70 }, (_, i) => tarea(i + 1, { status: i < 10 ? '3' : '5' })))
    const permisos = { permisos: ['task'], administrador: true, faltan: ['im', 'disk'] }
    const r = await recontar(async (desde: number) => ({ status: 200, datos: { permisos, tramo: await contarTramo(pedir, URL_PRUEBA, { ...opciones, desde, hayTiempo: () => false }) } }))
    expect(r.bien).toBe(true)
    expect(r.lineas).toEqual(expect.arrayContaining(['@@ permiso_im 0', '@@ completo 1', '@@ total_segun_bitrix 70', '@@ tareas 70', '@@ porestado_en_curso 10', '@@ poranio_2026 70']))
    expect(filtrar(r.lineas.join('\n')).retenidas).toBe(0)
  })

  it('sin el permiso de tareas, el script lo dice y acaba mal', async () => {
    const r = await recontar(async () => ({ status: 200, datos: { permisos: { permisos: [], administrador: null, faltan: ['task', 'im', 'disk'] }, tramo: null } }))
    expect(r).toEqual({ bien: false, lineas: ['@@ permiso_task 0', '@@ permiso_im 0', '@@ permiso_disk 0'] })
  })

  it('el webhook de tareas solo vale con los tres permisos y de un administrador, y dice qué falta', () => {
    const todos = ['task', 'im', 'disk']
    expect(porQueNoVale({ permisos: todos, administrador: true, faltan: [] })).toBeNull()
    expect(porQueNoVale({ permisos: ['task'], administrador: true, faltan: ['im', 'disk'] })).toMatch(/Chat y notificaciones \(im\), Drive \(disk\)/)
    expect(porQueNoVale({ permisos: todos, administrador: false, faltan: [] })).toMatch(/administrador/)
    // Si Bitrix24 no dice si lo es, no se da por bueno.
    expect(porQueNoVale({ permisos: todos, administrador: null, faltan: [] })).toMatch(/administrador/)
  })
})

describe('recuento de las tareas de certificados (NOT3)', () => {
  const tareas = [
    tarea(1, { title: 'Renovar certificado digital · Cliente Inventado', description: 'Caduca el 12/03/2027. Clave: secreta', ufCrmTask: ['CO_12'], ufTaskWebdavFiles: [4] }),
    tarea(2, { title: 'Certificado de retenciones · Otro Inventado', status: '5', groupId: '8', ufCrmTask: ['CO_12', 'C_3'] }),
  ]
  const o = { esperar: sinEsperar, fichasEnSumied: async () => new Set(['company:12']), hayTiempo: () => true }

  it('pide solo las del título y las separa por lo que dicen', async () => {
    const r = await contarCertificados(portal(tareas).pedir as never, URL_PRUEBA, o)
    expect(r).toMatchObject({ tareas: 2, abiertas: 1, hechas: 1, conFicha: 2, conFichaEnSumied: 2, fichasDistintas: 2, conArchivos: 1, fin: true,
      porProyecto: { ninguno: 1, 8: 1 }, titulo: { digital: 1, renovar: 1, otro_papel: 1 }, descripcion: { caduca: 1, fecha: 1, clave: 1 } })
  })

  it('fuera solo salen números: ni un nombre ni una clave', async () => {
    const certificados = await contarCertificados(portal(tareas).pedir as never, URL_PRUEBA, o)
    const { lineas, bien } = await recontarCertificados(async () => ({ status: 200, datos: { permisos: { permisos: [], administrador: true, faltan: [] }, certificados } }))
    expect(bien).toBe(true)
    expect(lineas).toContain('@@ titulo_renovar 1')
    expect(lineas.every((l) => /^@@ [a-z0-9_]+ \d+$/.test(l))).toBe(true)
    expect(JSON.stringify(certificados)).not.toMatch(/inventado|secreta/i)
    expect(filtrar(lineas.join('\n'))).toBeTruthy()
  })
})
