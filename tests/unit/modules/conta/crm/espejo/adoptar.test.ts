// BTAR · Una tarea que se trajo de Bitrix24 pasa a ir en espejo: empareja lo que ya está en los dos sitios y no manda allí nada
// antiguo. Las parejas de mensajes y archivos las deja puestas conta_crm_tarea_espejo_adoptar; aquí se ponen igual. Todo inventado.
import { beforeEach, describe, expect, it } from 'vitest'
import { bitrix } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/bitrix'
import { copiar, lasQueSeHanMovido } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/espejo'
import { BitrixFalso, URL_B } from './bitrixFalso'
import { ANA, BETO, SumiedFalso } from './sumiedFalso'

let b: BitrixFalso
let s: SumiedFalso
const cliente = () => bitrix(b.pedir, URL_B, async () => {}, { gente: new Set(s.d.espejo.gente), tarea: null, chat: null, carpeta: null, mensajes: new Set() })
const vuelta = async (hayTiempo = () => true) => { b.reloj += 60_000; b.llamadas = []; return copiar(s, cliente(), () => b.reloj, hayTiempo) }
const limpia = async () => { const h = await vuelta(); expect(h.fallos).toEqual([]); return h }
const NADA = { aBitrix: 0, aSumied: 0, fallos: [], aMedias: false }

beforeEach(() => {
  b = new BitrixFalso(); s = new SumiedFalso(() => b.reloj)
  b.tareas.push({ id: '55', title: 'Tarea inventada', description: 'Lo que hay que hacer', status: '3', priority: '2', deadline: '2027-01-30T17:00:00+00:00', responsibleId: '27', createdBy: '3',
    changedBy: '27', changedDate: b.hora(), chatId: 77, ufTaskWebdavFiles: [9] })
  const raiz = b.paso(3, 'BX_CHECKLIST_1', 0)
  for (const t of ['Uno', 'Dos', 'Dos']) b.paso(3, t, Number(raiz.ID))
  Object.assign(b.pasos[2], { IS_COMPLETE: 'Y', TOGGLED_BY: '27' })
  b.escribe(0, 'Tarea creada')
  const m1 = b.escribe(27, 'Hola'); const m2 = b.escribe(3, '', { FILE_ID: [700] }); b.escribe(27, '')
  // Lo mismo, como lo dejó la traída.
  Object.assign(s.d.tarea, { estado: 'en_curso', vence_at: '2027-01-30T17:00:00+00:00' })
  s.punto('Uno', 'Pasos'); s.punto('Dos', 'Pasos', true); s.punto('Dos', 'Pasos')
  const antiguo = s.comenta(ANA, 'De antes de los chats'); const c1 = s.comenta(BETO, 'Hola'); const c2 = s.comenta(ANA, 'Archivo adjunto')
  const deMensaje = s.archivo(ANA, 'foto.pdf'); deMensaje.comentario_id = c2.id
  const deTarea = s.archivo(BETO, 'contrato.pdf')
  s.d.espejo.bitrix_id = '55'
  const par = (tipo: 'comentario' | 'archivo', sumied_id: string, bitrix_id: string, base = {}, estado: 'copiado' | 'borrado' = 'copiado') => s.d.pares.push({ tipo, sumied_id, bitrix_id, base, estado, enviado_at: null })
  par('comentario', antiguo.id, 'c12', { s: antiguo.texto, b: antiguo.texto }, 'borrado')
  par('comentario', c1.id, String(m1.id), { s: 'Hola', b: 'Hola' })
  par('comentario', c2.id, String(m2.id), { s: 'Archivo adjunto', b: 'Archivo adjunto' })
  par('archivo', deMensaje.id, '700'); par('archivo', deTarea.id, '5009')
})

describe('poner en espejo una tarea traída', () => {
  it('no escribe nada en Bitrix24 ni repite nada en Sumied, ni ahora ni después', async () => {
    const antes = structuredClone([s.d.tarea, s.d.puntos, s.d.comentarios, s.d.archivos])
    expect(await limpia()).toEqual(NADA)
    expect(b.escrituras()).toEqual([])
    expect([s.d.tarea, s.d.puntos, s.d.comentarios, s.d.archivos]).toEqual(antes)
    expect(s.notas).toEqual([])
    expect(await limpia()).toEqual(NADA)
    expect(b.escrituras()).toEqual([])
    expect(b.tareas).toHaveLength(1)
  })
  it('después va en los dos sentidos', async () => {
    await limpia()
    b.cambia(27, { status: '5' }); b.escribe(27, 'Listo'); Object.assign(b.pasos[1], { IS_COMPLETE: 'Y', TOGGLED_BY: '27' })
    s.comenta(ANA, 'Gracias'); s.d.puntos[2].hecho = true
    await limpia()
    expect(s.d.tarea.estado).toBe('hecha')
    expect(s.d.puntos.map((p) => p.hecho)).toEqual([true, true, true])
    expect(s.d.comentarios.map((c) => c.texto)).toContain('Listo')
    expect(b.mensajes.map((m) => m.text)).toContain('Gracias')
    expect(b.pasos.slice(1).map((p) => p.IS_COMPLETE)).toEqual(['Y', 'Y', 'Y'])
    expect(await limpia()).toEqual(NADA)
  })
  it('lo que cambió entre traerla y ponerla vale como está en Bitrix24, y se dice', async () => {
    b.cambia(27, { title: 'Título nuevo', status: '4' }); Object.assign(b.pasos[1], { TITLE: 'Uno, corregido', IS_COMPLETE: 'Y', TOGGLED_BY: '27' }); b.escribe(27, 'Otro más')
    await limpia()
    expect(b.escrituras()).toEqual([])
    expect(s.d.tarea).toMatchObject({ titulo: 'Título nuevo', estado: 'revision' })
    expect(s.d.puntos.map((p) => `${p.texto}/${p.hecho}`)).toEqual(['Uno, corregido/true', 'Dos/true', 'Dos/false'])
    expect(s.d.comentarios.filter((c) => c.texto === 'Otro más')).toHaveLength(1)
    expect(s.notas).toEqual(['Al poner la copia no coincidían el título (aquí decía: «Tarea inventada»), el estado. Vale lo de Bitrix24.'])
    expect(await limpia()).toEqual(NADA)
  })
  it('lo que se escribió en Sumied después de traerla sí sale', async () => {
    s.comenta(BETO, 'Escrito aquí'); s.punto('Paso de aquí', 'Pasos')
    await limpia()
    expect(b.escrituras()).toEqual(['task.checklistitem.add', 'im.message.add'])
    expect(await limpia()).toEqual(NADA)
  })
  it('sin responsable con usuario no se queja, y en cuanto lo tiene, entra', async () => {
    s.d.tarea.responsable_id = null; s.d.personas[1].user_id = null
    expect(await limpia()).toEqual(NADA)
    expect(s.notas).toEqual([])
    s.d.personas[1].user_id = BETO
    await limpia()
    expect(s.d.tarea.responsable_id).toBe(BETO)
    expect(b.escrituras()).toEqual([])
    expect(await limpia()).toEqual(NADA)
  })
  it('si se corta emparejando, la vuelta siguiente acaba sin repetir', async () => {
    s.seCae = 'par'
    await expect(vuelta()).rejects.toThrow('Se ha cortado.')
    expect(s.d.espejo.base).toEqual({})
    expect(await limpia()).toEqual(NADA)
    expect(b.escrituras()).toEqual([])
    expect(await limpia()).toEqual(NADA)
  })
})

it('pregunta qué tareas se han movido', async () => {
  expect(await lasQueSeHanMovido(cliente(), b.reloj)).toMatchObject([{ id: '55', abierta: true, creador: '3', at: b.tareas[0].changedDate }])
  expect(b.escrituras()).toEqual([])
})
