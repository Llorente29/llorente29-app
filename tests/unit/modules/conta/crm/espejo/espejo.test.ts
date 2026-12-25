// ESPJ · La copia de una tarea entre Sumied y Bitrix24: en los dos sentidos, sin repetir y sin rebotes. Todo inventado.
import { beforeEach, describe, expect, it } from 'vitest'
import { bitrix, ESCRIBEN, porQueNo, type Permitido } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/bitrix'
import { copiar, pasosConId } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/espejo'
import { BitrixFalso, URL_B } from './bitrixFalso'
import { ANA, BETO, SumiedFalso } from './sumiedFalso'

let b: BitrixFalso
let s: SumiedFalso
const nada = async () => {}
const vuelta = async (hayTiempo = () => true) => {
  b.reloj += 60_000; b.llamadas = []
  return copiar(s, bitrix(b.pedir, URL_B, nada, { gente: new Set(s.d.espejo.gente), tarea: null, chat: null, carpeta: null, mensajes: new Set() }), () => b.reloj, hayTiempo)
}
/** Después de cada caso: una vuelta más no escribe nada en ningún lado. */
const quieto = async () => {
  // `leido_hasta` solo dice hasta dónde se ha leído el chat: puede avanzar.
  const foto = () => structuredClone([{ ...s.d, espejo: { ...s.d.espejo, leido_hasta: 0 } }, s.notas, b.tareas, b.pasos, b.mensajes])
  const antes = foto()
  const h = await vuelta()
  expect(h).toEqual({ aBitrix: 0, aSumied: 0, fallos: [], aMedias: false })
  expect(b.escrituras()).toEqual([])
  expect(foto()).toEqual(antes)
}
const limpia = async () => { const h = await vuelta(); expect(h.fallos).toEqual([]); return h }
const textosB = () => b.mensajes.filter((m) => m.author_id > 0 && !m.params.IS_DELETED).map((m) => m.text)
const pasosB = () => pasosConId(b.pasos).pasos.map((p) => `${p.lista}/${p.texto}/${p.hecho}`)
const pasosS = () => s.d.puntos.map((p) => `${p.lista}/${p.texto}/${p.hecho}`)

beforeEach(async () => {
  b = new BitrixFalso(); s = new SumiedFalso(() => b.reloj)
  s.punto('Uno'); s.punto('Dos', 'Banco', true); s.punto('Tres', 'Papeles')
  s.comenta(ANA, 'Hola'); s.comenta(BETO, 'Buenas')
  await limpia()
})

describe('al ponerla', () => {
  it('nace igual en los dos sitios, solo con su gente, y después no se mueve', async () => {
    expect(b.tareas).toHaveLength(1)
    expect(b.tarea).toMatchObject({ title: 'Tarea inventada', description: 'Lo que hay que hacer', priority: '2', responsibleId: '27', deadline: '2027-01-30T17:00:00.000Z', accomplices: [] })
    expect(pasosB()).toEqual(['Banco/Uno/false', 'Banco/Dos/true', 'Papeles/Tres/false'])
    // La clave es de Ana: lo suyo sale tal cual; lo de Beto dice de quién es.
    expect(textosB()).toEqual(['Hola', '[b]Beto Inventado, desde Sumied[/b]\nBuenas'])
    await quieto()
  })
  it('si se corta al crearla, la vuelta siguiente la encuentra y no crea otra', async () => {
    for (const corte of ['pierde', 'cae'] as const) {
      b = new BitrixFalso(); s = new SumiedFalso(() => b.reloj)
      if (corte === 'pierde') b.pierde = 'tasks.task.add'; else s.seCae = 'espejo'
      await expect(vuelta()).rejects.toThrow()
      await limpia()
      expect(b.tareas).toHaveLength(1)
      await quieto()
    }
  })
  it('no crea nada si la clave es de alguien de fuera o la lleva alguien de fuera', async () => {
    b = new BitrixFalso(); s = new SumiedFalso(() => b.reloj); b.yo = 50
    await expect(vuelta()).rejects.toThrow(/no participa/)
    b.yo = 3; s.d.tarea.responsable_id = 'otro'
    await expect(vuelta()).rejects.toThrow(/no está entre la gente/)
    expect(b.tareas).toHaveLength(0)
  })
})

describe('los datos de la tarea', () => {
  it('cada dato va de Sumied a Bitrix24 y no vuelve', async () => {
    s.cambia({ titulo: 'Otro título', detalle: 'A & B <c>', estado: 'en_curso', prioridad: 1, vence_at: null, responsable_id: ANA })
    await limpia()
    expect(b.tarea).toMatchObject({ title: 'Otro título', description: 'A & B <c>', status: '3', priority: '0', deadline: '', responsibleId: '3' })
    await quieto()
  })
  it('y de Bitrix24 a Sumied, sin las marcas de allí', async () => {
    b.cambia(27, { title: 'Desde allí', description: '[b]Negrita[/b] y &quot;comillas&quot;', status: '5', priority: '1', deadline: '2027-02-01T10:00:00+03:00', responsibleId: '3' })
    await limpia()
    expect(s.d.tarea).toMatchObject({ titulo: 'Desde allí', detalle: 'Negrita y "comillas"', estado: 'hecha', prioridad: 0, vence_at: '2027-02-01T07:00:00.000Z', responsable_id: ANA })
    await quieto()
  })
  it('lo que no se dice igual en los dos no rebota: urgente y cancelada', async () => {
    s.cambia({ prioridad: 4, estado: 'cancelada' })
    await limpia()
    expect(b.tarea).toMatchObject({ priority: '2', status: '5' })
    expect(textosB().at(-1)).toMatch(/cancelado en Sumied/)
    expect(s.d.comentarios).toHaveLength(2)
    await quieto()
    expect(s.d.tarea).toMatchObject({ prioridad: 4, estado: 'cancelada' })
  })
  it('si cambian los dos a la vez vale el último, y lo otro queda escrito', async () => {
    s.cambia({ titulo: 'De Sumied' }); b.reloj += 5_000; b.cambia(27, { title: 'De Bitrix' })
    await limpia()
    expect(s.d.tarea.titulo).toBe('De Bitrix'); expect(s.notas.at(-1)).toContain('«De Sumied»')
    await quieto()
    b.cambia(27, { title: 'Allí' }); b.reloj += 5_000; s.cambia({ titulo: 'Aquí' })
    await limpia()
    expect(b.tarea.title).toBe('Aquí'); expect(s.notas.at(-1)).toContain('«Allí»')
    await quieto()
  })
  it('a nadie de fuera se le mete en la tarea', async () => {
    s.cambia({ responsable_id: 'otro' })
    await limpia()
    expect(b.tarea.responsibleId).toBe('27'); expect(s.notas.at(-1)).toContain('Beto Inventado')
    await quieto()
    b.cambia(27, { responsibleId: '50' })
    await limpia()
    expect(s.d.tarea.responsable_id).toBe('otro')
    await quieto()
  })
  it('si la tarea ya no está allí, en Sumied no se toca nada', async () => {
    b.tareas = []
    const antes = JSON.stringify(s.d)
    await expect(vuelta()).rejects.toThrow(/ya no está en Bitrix24/)
    expect(JSON.stringify(s.d)).toBe(antes)
  })
})

describe('los pasos', () => {
  it('marcar, cambiar, añadir y quitar, de aquí a allí', async () => {
    s.d.puntos[0].hecho = true; s.d.puntos[1].texto = 'Dos bis'; s.d.puntos[1].hecho = false; s.d.puntos.splice(2, 1); s.punto('Cuatro', 'Nueva')
    await limpia()
    expect(pasosB()).toEqual(['Banco/Uno/true', 'Banco/Dos bis/false', 'Nueva/Cuatro/false'])
    await quieto()
  })
  it('y de allí a aquí, con una lista nueva y otra que cambia de nombre', async () => {
    const [banco, uno, dos, papeles, tres] = b.pasos
    expect([banco.TITLE, uno.TITLE, dos.TITLE, papeles.TITLE, tres.TITLE]).toEqual(['Banco', 'Uno', 'Dos', 'Papeles', 'Tres'])
    Object.assign(uno, { IS_COMPLETE: 'Y', TOGGLED_BY: '27' }); dos.TITLE = 'Dos [b]bis[/b]'; papeles.TITLE = 'Documentos'
    const raiz = b.paso(27, 'De allí', 0); b.paso(27, 'Cinco', Number(raiz.ID))
    await limpia()
    expect(pasosS()).toEqual(['Banco/Uno/true', 'Banco/Dos bis/true', 'Documentos/Tres/false', 'De allí/Cinco/false'])
    await quieto()
    b.pasos = b.pasos.filter((p) => p !== uno)
    await limpia()
    expect(pasosS()).not.toContain('Banco/Uno/true')
    await quieto()
  })
  it('quitado en un lado y cambiado en el otro: no se pierde lo escrito', async () => {
    const uno = b.pasos[1]; uno.TITLE = 'Uno con más datos'; s.d.puntos = s.d.puntos.filter((p) => p.texto !== 'Uno')
    b.pasos = b.pasos.filter((p) => p.TITLE !== 'Tres'); s.d.puntos.find((p) => p.texto === 'Tres')!.texto = 'Tres con más datos'
    await limpia()
    for (const t of ['Uno con más datos', 'Tres con más datos']) { expect(pasosS().join()).toContain(t); expect(pasosB().join()).toContain(t) }
    await quieto()
  })
  it('si se corta al crear un paso, no sale dos veces', async () => {
    s.punto('Nuevo A'); b.pierde = 'task.checklistitem.add'
    expect((await vuelta()).fallos).toHaveLength(1)
    s.punto('Nuevo B'); s.seCae = 'par'
    expect((await vuelta()).fallos).toHaveLength(1)
    await limpia()
    expect(pasosB().filter((p) => p.includes('Nuevo A'))).toHaveLength(1); expect(pasosB().filter((p) => p.includes('Nuevo B'))).toHaveLength(1)
    await quieto()
  })
  it('si desaparecen todos a la vez, para y no quita ninguno', async () => {
    b.pasos = []
    await expect(vuelta()).rejects.toThrow(/desaparecido todos/)
    expect(s.d.puntos).toHaveLength(3)
  })
})

describe('la conversación', () => {
  it('lo escrito allí llega una vez, con su autor, y la respuesta con su mensaje', async () => {
    const m = b.escribe(27, '[USER=3]Ana[/USER] mira esto'); b.escribe(3, 'Visto', { REPLY_ID: String(m.id) }); b.escribe(50, 'Paso por aquí'); b.escribe(0, 'Beto ha cambiado algo')
    await limpia()
    expect(s.d.comentarios.slice(2).map((c) => [c.autor_id, c.texto])).toEqual([[BETO, 'Ana mira esto'], [ANA, 'Visto'], [null, 'Paso por aquí']])
    expect(s.d.comentarios[3].respuesta_a).toBe(s.d.comentarios[2].id)
    await quieto()
    s.comenta(BETO, 'Gracias', s.d.comentarios[2].id)
    await limpia()
    expect(b.mensajes.at(-1)!.params).toEqual({ REPLY_ID: String(m.id) })
    await quieto()
  })
  it('cambiar y borrar, en los dos sentidos; el nombre de delante no se cuela', async () => {
    const buenas = b.mensajes.find((m) => m.text.includes('Buenas'))!
    buenas.text = '[b]Beto Inventado, desde Sumied[/b]\nBuenas tardes'; s.d.comentarios[0].texto = 'Hola a todos'
    await limpia()
    expect(s.d.comentarios[1].texto).toBe('Buenas tardes'); expect(textosB()[0]).toBe('Hola a todos')
    await quieto()
    s.d.comentarios[1].texto = 'Buenas noches'
    await limpia()
    expect(textosB()[1]).toBe('[b]Beto Inventado, desde Sumied[/b]\nBuenas noches')
    s.d.comentarios[1].borrado = true; b.mensajes = b.mensajes.filter((m) => m.text !== 'Hola a todos')
    await limpia()
    expect(textosB()).toEqual([]); expect(s.d.comentarios[0].borrado).toBe(true)
    await quieto()
  })
  it('lo que Bitrix24 no deja cambiar ni borrar se cuenta allí, y no vuelve como mensaje', async () => {
    b.escribe(27, 'Mío'); b.escribe(27, 'También mío'); await limpia()
    s.d.comentarios[2].texto = 'Mío, corregido'; s.d.comentarios[3].borrado = true
    await limpia()
    expect(textosB().slice(-2)).toEqual(['Beto Inventado ha cambiado en Sumied un mensaje. Ahora dice:\nMío, corregido', 'Beto Inventado ha borrado en Sumied el mensaje: «También mío»'])
    await quieto()
    expect(s.d.comentarios).toHaveLength(4)
  })
  it('un fallo pasajero no se da por «no deja»: se repite en la vuelta siguiente', async () => {
    s.d.comentarios[0].texto = 'Hola otra vez'; b.niega = { 'im.message.update': 'INTERNAL_SERVER_ERROR' }
    expect((await vuelta()).fallos[0]).toMatch(/INTERNAL/)
    b.niega = {}
    await limpia()
    expect(textosB()).toHaveLength(2); expect(textosB()[0]).toBe('Hola otra vez')
    await quieto()
  })
  it('si se corta al mandar un mensaje, se busca allí antes de repetirlo', async () => {
    s.comenta(BETO, 'Una vez'); b.pierde = 'im.message.add'
    expect((await vuelta()).fallos).toEqual(['Bitrix24 no contesta.'])
    s.comenta(ANA, 'Dos veces no'); s.seCae = 'par'
    // El corte cae al adoptar el primero; el segundo sale.
    await vuelta(); await limpia()
    expect(textosB().filter((t) => t.includes('Una vez'))).toHaveLength(1); expect(textosB().filter((t) => t === 'Dos veces no')).toHaveLength(1)
    expect(s.d.comentarios).toHaveLength(4)
    await quieto()
  })
  it('si no llegó a salir, se manda pasados dos minutos', async () => {
    s.comenta(ANA, 'Insisto'); b.niega = { 'im.message.add': 'QUERY_ROTO' }
    await vuelta(); b.niega = {}
    await vuelta(); expect(textosB()).not.toContain('Insisto')
    await limpia(); expect(textosB().filter((t) => t === 'Insisto')).toHaveLength(1)
    await quieto()
  })
  it('más de cien mensajes de golpe: llegan todos, una vez y en orden', async () => {
    for (let i = 0; i < 230; i++) b.escribe(27, `Mensaje ${i}`)
    await limpia()
    expect(s.d.comentarios.slice(2).map((c) => c.texto)).toEqual(Array.from({ length: 230 }, (_, i) => `Mensaje ${i}`))
    await quieto()
    // Los viejos que ya no se repasan no se dan por borrados.
    expect(s.d.comentarios.filter((c) => c.borrado)).toHaveLength(0)
  })
  it('si no da tiempo, sigue en la vuelta siguiente donde lo dejó', async () => {
    for (let i = 0; i < 20; i++) b.escribe(27, `Mensaje ${i}`)
    let n = 0
    const h = await vuelta(() => n++ < 22)
    expect(h.aMedias).toBe(true)
    await limpia()
    expect(s.d.comentarios).toHaveLength(22)
    await quieto()
  })
})

describe('cuando algo falla a medias', () => {
  it('un paso cambiado en los dos lados a la vez no pierde lo de Bitrix24 si Sumied se cae', async () => {
    b.pasos[1].TITLE = 'Uno, de allí'; s.d.puntos[0].hecho = true
    const aplicar = s.aplicar
    s.aplicar = async () => { throw new Error('Sumied no contesta.') }
    expect((await vuelta()).fallos).toEqual(['Sumied no contesta.'])
    s.aplicar = aplicar
    await limpia()
    expect(pasosS()[0]).toBe('Banco/Uno, de allí/true'); expect(pasosB()[0]).toBe('Banco/Uno, de allí/true')
    await quieto()
  })
  it('una mención escrita a mano no llama a nadie de fuera', async () => {
    s.comenta(ANA, 'Lo ve [USER=50]Carla[/USER] y [b]ya[/b]'); s.cambia({ detalle: 'Que lo mire [user=50]Carla[/user]' }); s.punto('Para [USER=50]Carla[/USER]')
    await limpia()
    for (const x of [textosB().at(-1)!, String(b.tarea.description), String(b.pasos.at(-1)!.TITLE)]) expect(x).not.toMatch(/\[\/?user/i)
    await quieto()
  })
})

describe('los archivos', () => {
  it('van y vienen una vez, y al quitarlos se quitan', async () => {
    const a = s.archivo(BETO, 'extracto.pdf'); b.escribe(27, '', { FILE_ID: [501, 502] }); b.tarea.ufTaskWebdavFiles = [9]
    await limpia()
    expect([...b.ficheros.values()]).toEqual([{ nombre: 'extracto.pdf', base64: 'AQID' }])
    expect(s.d.archivos.map((x) => x.nombre)).toEqual(['extracto.pdf', 'f501.pdf', 'f502.pdf', 'f5009.pdf'])
    expect(s.d.archivos[1].comentario_id).toBe(s.d.comentarios[2].id)
    await quieto()
    a.borrado = true; b.tarea.ufTaskWebdavFiles = false
    b.mensajes.find((m) => Array.isArray(m.params.FILE_ID) && m.params.FILE_ID.includes(501))!.params = { IS_DELETED: 'Y' }
    await limpia()
    expect(s.d.archivos.every((x) => x.borrado)).toBe(true); expect(textosB()).toHaveLength(2)
    await quieto()
  })
  it('si se corta al mandarlo, no sale dos veces; y el que no se puede traer se dice una vez', async () => {
    s.archivo(ANA, 'uno.pdf'); b.pierde = 'im.disk.file.commit'; b.escribe(27, 'Pesa mucho', { FILE_ID: [666] })
    expect((await vuelta()).fallos).toHaveLength(1)
    await limpia()
    expect(b.ficheros.size).toBe(1); expect(b.mensajes.filter((m) => Array.isArray(m.params.FILE_ID))).toHaveLength(2)
    expect(s.notas.filter((n) => n.includes('25 MB'))).toHaveLength(1)
    await quieto()
  })
})

describe('lo que se puede tocar en Bitrix24', () => {
  const p: Permitido = { gente: new Set(['3', '27']), tarea: '10', chat: '77', carpeta: '900', mensajes: new Set(['5']) }
  it('solo la tarea de la copia, su chat y nuestras parejas', () => {
    expect(porQueNo('tasks.task.update', { taskId: 10, fields: { TITLE: 'x' } }, p)).toBeNull()
    for (const [m, c] of [
      ['tasks.task.update', { taskId: 11, fields: { TITLE: 'x' } }], ['tasks.task.update', { taskId: 10, fields: { AUDITORS: [50] } }], ['tasks.task.update', { taskId: 10, fields: { RESPONSIBLE_ID: 50 } }],
      ['tasks.task.add', { fields: { TITLE: 'x', RESPONSIBLE_ID: 3 } }], ['task.checklistitem.delete', { TASKID: 11, ITEMID: 1 }], ['task.checklistitem.add', { TASKID: 10, FIELDS: { TITLE: 'x', MEMBERS: { 50: {} } } }],
      ['im.message.add', { DIALOG_ID: 'chat78', MESSAGE: 'x' }], ['im.message.add', { DIALOG_ID: '50', MESSAGE: 'x' }], ['im.message.add', { DIALOG_ID: 'chat78', CHAT_ID: 77, MESSAGE: 'x' }],
      ['im.message.delete', { MESSAGE_ID: 6 }], ['disk.folder.uploadfile', { id: 901 }], ['im.disk.file.commit', { CHAT_ID: 78, UPLOAD_ID: 1 }],
      ['tasks.task.delete', { taskId: 10 }], ['im.chat.user.add', { CHAT_ID: 77 }], ['imopenlines.session.finish', {}], ['imconnector.deactivate', {}], ['crm.company.update', {}],
    ] as const) expect(porQueNo(m, c as never, p), m).not.toBeNull()
    expect(porQueNo('tasks.task.add', { fields: { TITLE: 'x', RESPONSIBLE_ID: 3, ACCOMPLICES: [50] } }, { ...p, tarea: null })).not.toBeNull()
  })
  it('sin tarea ni chat conocidos no se escribe nada', () => {
    const vacio: Permitido = { gente: new Set(['3']), tarea: null, chat: null, carpeta: null, mensajes: new Set() }
    for (const m of ESCRIBEN.filter((x) => x !== 'tasks.task.add')) expect(porQueNo(m, { taskId: null, TASKID: null, DIALOG_ID: 'chatnull', CHAT_ID: null, id: null, MESSAGE_ID: null }, vacio), m).not.toBeNull()
  })
})
