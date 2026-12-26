// BTAR · Traer una tarea de Bitrix24: lo que se lee, cómo se ordena y qué se deja bajar. Todo inventado.
import { describe, expect, it } from 'vitest'
import { contarAbiertas, dondeSeBaja, embudoDe, leerTarea, mensajesDe, pasosDe, rutaDe, sinMarcas, tareasSinTerminar, tipoDe } from '../../../../../supabase/functions/conta-bitrix-leer/traerTarea'
import { contar, lineas, lote, traer } from '../../../../../scripts/conta/crm/traer-tarea.mjs'
import { conAutorDeBitrix } from '@/modules/conta/crm/tareas/api'
import { esTramite } from '@/modules/conta/crm/clientes/ficha/modeloTramites'

const URL_B = 'https://portal.example/rest/1/clave/'
const nada = async () => {}
const falso = (r: (metodo: string, cuerpo: Record<string, unknown>) => unknown) => {
  const llamadas: string[] = []
  const pedir = (async (u: string, o: { body: string }) => {
    const metodo = /rest\/1\/clave\/(.+)\.json$/.exec(u)![1]
    llamadas.push(metodo)
    const d = r(metodo, JSON.parse(o.body))
    return { ok: true, status: 200, json: async () => d }
  }) as never
  return { pedir, llamadas }
}

describe('leer la tarea', () => {
  it('las marcas de Bitrix24 se van y los nombres y enlaces se quedan', () => {
    expect(sinMarcas('[B]Hola[/B] [USER=5]Uno[/USER][br]mira [URL=https://a.example]esto[/URL][DISK FILE ID=n12]')).toBe('Hola Uno\nmira esto (https://a.example)')
    expect(sinMarcas('[URL]https://a.example[/URL] &amp; [1] nota')).toBe('https://a.example & [1] nota')
  })

  it('los pasos salen en su orden, con el nombre de su lista y sin la raíz', () => {
    const p = pasosDe([
      { ID: '3', PARENT_ID: '1', TITLE: 'Segundo', SORT_INDEX: '2', IS_COMPLETE: 'N' },
      { ID: '1', PARENT_ID: 0, TITLE: 'BX_CHECKLIST_1', SORT_INDEX: '0' },
      { ID: '2', PARENT_ID: '1', TITLE: 'Primero', SORT_INDEX: '1', IS_COMPLETE: 'Y', TOGGLED_BY: '5', TOGGLED_DATE: '2026-11-06T10:00:00+01:00' },
      { ID: '4', PARENT_ID: '2', TITLE: 'De dentro', SORT_INDEX: '0', IS_COMPLETE: 'N' },
    ])
    expect(p.map((x) => x.texto)).toEqual(['Primero', 'De dentro', 'Segundo'])
    expect(p[0]).toMatchObject({ lista: 'Pasos', hecho: true, hecho_por: '5', hecho_at: '2026-11-06T10:00:00+01:00' })
    expect(p[2]).toMatchObject({ hecho: false, hecho_at: null, hecho_por: null })
  })

  it('los mensajes van del más viejo al más nuevo; el borrado no entra y el que solo trae archivo sí', () => {
    const r = mensajesDe([
      { id: 3, author_id: 5, date: 'c', text: '', params: { FILE_ID: [70] } },
      { id: 2, author_id: 0, date: 'b', text: 'Entró alguien', params: [] },
      { id: 1, author_id: 5, date: 'a', text: 'Hola', params: [] },
      { id: 4, author_id: 5, date: 'd', text: 'x', params: { IS_DELETED: 'Y' } },
    ], new Map([['5', 'Uno']]))
    expect(r.mensajes.map((m) => [m.id, m.texto, m.sistema, m.nombre])).toEqual([['1', 'Hola', false, 'Uno'], ['2', 'Entró alguien', true, null], ['3', 'Archivo adjunto', false, 'Uno']])
    expect(r.archivos).toEqual([{ id: '70', mensaje: '3', autor: '5' }])
  })

  it('lee el chat entero hacia atrás y no repite el archivo que está en la tarea y en el chat; no escribe en Bitrix24', async () => {
    const todos = Array.from({ length: 70 }, (_, i) => ({ id: i + 1, author_id: 5, date: '2026-11-05T10:00:00+01:00', text: `m${i + 1}`, params: i === 0 ? { FILE_ID: [70] } : [] }))
    const { pedir, llamadas } = falso((m, c) => {
      if (m === 'tasks.task.get') return { result: { task: { id: '77', title: 'INVENTADA, ALTA', status: '2', createdBy: '6', responsibleId: '5', chatId: '9', accomplices: ['7'], auditors: ['8'], ufCrmTask: ['CO_12'], ufTaskWebdavFiles: [40], priority: '1' } } }
      if (m === 'task.checklistitem.getlist') return { result: [] }
      if (m === 'disk.attachedObject.get') return { result: { OBJECT_ID: '70', CREATED_BY: '6' } }
      const hasta = Number(c.LAST_ID ?? 999)
      return { result: { messages: todos.filter((x) => x.id < hasta).slice(-50).reverse(), users: [{ id: 5, name: 'Uno' }] } }
    })
    const r = await leerTarea(pedir, URL_B, nada, 77)
    expect((r.tarea.mensajes as unknown[]).length).toBe(70)
    expect(r.archivos).toEqual([{ id: '70', mensaje: null, autor: '6' }])
    expect(r.tarea).toMatchObject({ externo_id: '77', estado: 'pendiente', fichas: ['company:12'], responsable: '5', gente: [{ id: '7', papel: 'colaborador' }, { id: '8', papel: 'observador' }] })
    expect(llamadas.every((m) => /\.(get|getlist)$/.test(m))).toBe(true)
  })

  it('una tarea vieja, con el chat vacío, trae sus comentarios de antes', async () => {
    const { pedir } = falso((m) => {
      if (m === 'tasks.task.get') return { result: { task: { id: '7', title: 'Vieja', status: '5', closedDate: '2025-01-02T10:00:00+01:00', chatId: '9' } } }
      if (m === 'im.dialog.messages.get') return { result: { messages: [], users: [] } }
      if (m === 'task.commentitem.getlist') return { result: [{ ID: '4', AUTHOR_ID: '5', AUTHOR_NAME: 'Uno', POST_MESSAGE: '[B]Hecho[/B]', POST_DATE: '2025-01-01T10:00:00+01:00', ATTACHED_OBJECTS: { 1: { FILE_ID: '88' } } }] }
      return { result: [] }
    })
    const r = await leerTarea(pedir, URL_B, nada, 7)
    expect(r.tarea).toMatchObject({ estado: 'hecha', hecha_at: '2025-01-02T10:00:00+01:00', mensajes: [{ id: 'c4', texto: 'Hecho', nombre: 'Uno' }] })
    expect(r.archivos).toEqual([{ id: '88', mensaje: 'c4', autor: '5' }])
  })

  it('una tarea que el webhook no ve se dice, no se inventa', async () => {
    const { pedir } = falso(() => ({ result: [] }))
    await expect(leerTarea(pedir, URL_B, nada, 77)).rejects.toThrow('no está en Bitrix24')
  })
})

describe('el embudo y los archivos', () => {
  it('el cliente es lo de antes de la coma; un paso o un título que no valen se dicen', () => {
    expect(embudoDe('INVENTADA, CONSTITUCION', 'constitucion', 'registro', '2026-12-09')).toMatchObject({ cliente: 'INVENTADA', titulo: 'Constitución de INVENTADA', paso: 'registro' })
    expect(() => embudoDe('INVENTADA, X', 'constitucion', 'otro', null)).toThrow('no tiene el paso')
    expect(() => embudoDe('Sin coma', 'constitucion', 'registro', null)).toThrow('primera coma')
    expect(() => embudoDe('A, B', 'toString', 'registro', null)).toThrow('No hay un embudo')
  })

  it('solo se baja del propio portal y por https', async () => {
    const con = (u: string) => falso(() => ({ result: { NAME: 'a.pdf', SIZE: '10', DOWNLOAD_URL: u } })).pedir
    expect(await dondeSeBaja(con('https://portal.example/rest/download.json?x=1'), URL_B, nada, '70')).toMatchObject({ nombre: 'a.pdf', bytes: 10 })
    expect(await dondeSeBaja(con('https://otro.example/x'), URL_B, nada, '70')).toBeNull()
    expect(await dondeSeBaja(con('http://portal.example/x'), URL_B, nada, '70')).toBeNull()
    expect(await dondeSeBaja(con('https://portal.example/x'), URL_B, nada, 'adjunto-4')).toBeNull()
  })

  it('la ruta es siempre la misma y un html no se guarda como página', () => {
    expect(rutaDe('c', 't', '70', 'Ñandú (1).pdf')).toBe('c/tarea/t/b24-70-Nandu_1_.pdf')
    expect(tipoDe('a.PDF')).toBe('application/pdf')
    expect(tipoDe('a.html')).toBe('application/octet-stream')
  })
})

describe('el workflow', () => {
  it('repite hasta que no quedan archivos y solo escribe números', async () => {
    const r = [{ nueva: true, archivos_subidos: 3, archivos_pendientes: 2 }, { nueva: false, archivos_subidos: 2, archivos_pendientes: 0, tarea: 'no-sale' }]
    const x = await traer(async () => ({ status: 200, datos: { numeros: r.shift() } }), 'traer')
    expect(x).toEqual({ bien: true, lineas: ['@@ nueva 1', '@@ archivos_subidos 5', '@@ archivos_pendientes 0'] })
    expect(lineas({ a: 'texto', b: 2 })).toEqual(['@@ b 2'])
    expect((await traer(async () => ({ status: 500, datos: { error: 'x' } }), 'traer')).bien).toBe(false)
  })
})

describe('el lote', () => {
  it('la lista son solo las sin terminar, de la más vieja a la más nueva', async () => {
    const todas = Array.from({ length: 60 }, (_, i) => ({ id: String(i + 1), status: i % 10 === 9 ? '5' : '2' }))
    const { pedir } = falso((_m, c) => ({ result: { tasks: todas.filter((t) => Number(t.id) > Number((c.filter as Record<string, unknown>)['>ID'])).slice(0, 50) } }))
    const ids = await tareasSinTerminar(pedir, URL_B, nada, () => true)
    expect(ids).toHaveLength(54)
    expect(ids).not.toContain(10)
    expect(ids[0]).toBe(1)
  })
  it('cuenta las muy vencidas y las que saldrían sin responsable, y el lote se las puede saltar', async () => {
    const c = contarAbiertas(Date.parse('2026-12-26T10:00:00Z'), new Set(['7']))
    const t = (id: number, deadline: string | null, responsibleId: string, activityDate = '2026-12-20T10:00:00Z') => c.ver({ id: String(id), deadline, responsibleId, activityDate })
    t(1, '2024-08-08T10:00:00Z', '1', '2024-08-01T10:00:00Z'); t(2, '2026-05-01T10:00:00Z', '7'); t(3, '2026-11-12T10:00:00Z', '1'); t(4, null, '7'); t(5, '2027-01-12T10:00:00Z', '38')
    expect(c.viejas).toEqual([1, 2])
    expect(c.numeros).toEqual({ sin_terminar: 5, sin_fecha: 1, en_plazo: 1, vencidas_hasta_6_meses: 1, vencidas_mas_de_6_meses: 2, vencidas_mas_de_1_ano: 1, sin_tocar_en_6_meses: 1,
      sin_responsable_en_sumied: 3, vencidas_mas_de_6_meses_sin_responsable: 1, sin_usuario_bitrix_1: 2, sin_usuario_bitrix_38: 1 })
    const datos = { ids: [1, 2, 3, 4, 5], viejas: c.viejas, numeros: c.numeros }
    expect((await contar(async () => ({ status: 200, datos }))).lineas).toContain('@@ vencidas_mas_de_6_meses 2')
    const traidas: number[] = []
    const r = await lote(async (d: { modo: string; tarea?: number }) => { if (d.modo !== 'lista') traidas.push(d.tarea!); return { status: 200, datos: d.modo === 'lista' ? datos : { numeros: { nueva: true } } } }, { sinViejas: true })
    expect(traidas).toEqual([3, 4, 5])
    expect(r.lineas).toContain('@@ viejas_sin_traer 2')
    expect(r.bien).toBe(true)
  })
  it('sigue si una falla, lo dice, y suma lo hecho', async () => {
    const pedir = async (d: { modo: string; tarea?: number }) => d.modo === 'lista' ? { status: 200, datos: { ids: [1, 2, 3, 4] } }
      : d.tarea === 2 ? { status: 500, datos: null } : { status: 200, datos: { numeros: { nueva: d.tarea === 1, mensajes: 2, con_responsable: true } } }
    const r = await lote(pedir, { max: 3 })
    expect(r.bien).toBe(false)
    expect(r.lineas).toEqual(expect.arrayContaining(['@@ sin_terminar 4', '@@ traidas 1', '@@ ya_estaban 1', '@@ fallan 1', '@@ sin_mirar 1', '@@ mensajes 4', '@@ con_responsable 2']))
  })
  it('dice cuántas quedan en espejo y a qué usuario de Bitrix24 le falta el suyo aquí', async () => {
    const pedir = async (d: { modo: string; tarea?: number }) => d.modo === 'lista' ? { status: 200, datos: { ids: [1, 2, 3] } }
      : { status: 200, datos: { numeros: d.tarea === 3 ? { nueva: false, de_sumied: 1, en_espejo: 1 } : { nueva: true, en_espejo: 1, con_responsable: false, responsable_sin_usuario: 40 } } }
    const r = await lote(pedir)
    expect(r.bien).toBe(true)
    expect(r.lineas).toEqual(expect.arrayContaining(['@@ en_espejo 3', '@@ de_sumied 1', '@@ sin_usuario_bitrix_40 2']))
  })
})

describe('en pantalla', () => {
  it('quien no tiene usuario en Sumied sale con su nombre de Bitrix24', () => {
    expect(conAutorDeBitrix({ autor: 'Sumied', autor_id: null, datos: { bitrix_autor: 'Uno' } }).autor).toBe('Uno')
    expect(conAutorDeBitrix({ autor: 'Dos', autor_id: 'u', datos: { bitrix_autor: 'Uno' } }).autor).toBe('Dos')
    expect(conAutorDeBitrix({ autor: 'Sumied', autor_id: null, datos: {} }).autor).toBe('Sumied')
  })
  it('un trámite propio de Sumied es un trámite; un cobro o un prospecto, no', () => {
    expect(esTramite({ externo_id: null, objeto: { clave: 'tramite' } })).toBe(true)
    expect(esTramite({ externo_id: null, objeto: { clave: 'cobro' } })).toBe(false)
    expect(esTramite({ externo_id: 't1032:5' })).toBe(true)
    expect(esTramite({ externo_id: 'deal:5', objeto: { clave: 'tramite' } })).toBe(false)
  })
})
