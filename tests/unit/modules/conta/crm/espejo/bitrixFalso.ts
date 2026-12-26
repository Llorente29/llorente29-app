// ESPJ · Un Bitrix24 de mentira para probar la copia: guarda la tarea, sus pasos, su chat y sus archivos, y contesta como dice
// su documentación (mirada el 25/12/2026). Todo inventado.
type Fila = Record<string, unknown>
export interface MensajeFalso { id: number; author_id: number; text: string; date: string; params: Fila }
export const URL_B = 'https://portal.example/rest/3/clave/'

export class BitrixFalso {
  reloj = Date.parse('2026-12-25T12:00:00Z')
  yo = 3
  n = 100
  tareas: Fila[] = []
  pasos: Fila[] = []
  mensajes: MensajeFalso[] = []
  ficheros = new Map<number, { nombre: string; base64: string }>()
  llamadas: { metodo: string; cuerpo: Fila }[] = []
  /** Lo hace, pero la respuesta se pierde por el camino. */
  pierde: string | null = null
  /** Contesta ese error sin hacer nada. */
  niega: Record<string, string> = {}

  hora = () => new Date(this.reloj).toISOString()
  get tarea() { return this.tareas[0] }
  escrituras = () => this.llamadas.filter((l) => /\.(add|update|delete|complete|renew|uploadfile|commit)$/.test(l.metodo)).map((l) => l.metodo)

  // Lo que hace una persona allí.
  cambia(quien: number, c: Fila) { Object.assign(this.tarea, c, { changedBy: String(quien), changedDate: this.hora() }) }
  escribe(quien: number, text: string, params: Fila = {}) { const m = { id: ++this.n, author_id: quien, text, date: this.hora(), params }; this.mensajes.push(m); return m }
  paso(quien: number, TITLE: string, PARENT_ID: number) { const p: Fila = { ID: String(++this.n), PARENT_ID, TITLE, SORT_INDEX: '9', IS_COMPLETE: 'N', CREATED_BY: String(quien) }; this.pasos.push(p); return p }

  private responde(metodo: string, c: Fila): unknown {
    const f = (c.fields ?? c.FIELDS ?? {}) as Fila
    const paso = () => { const p = this.pasos.find((x) => Number(x.ID) === c.ITEMID); if (!p) throw new Error('NO_PASO'); return p }
    const mensaje = () => { const m = this.mensajes.find((x) => x.id === c.MESSAGE_ID); if (!m || m.author_id !== this.yo || m.params.IS_DELETED) throw new Error('CANT_EDIT_MESSAGE'); return m }
    switch (metodo) {
      case 'profile': return { ID: String(this.yo), ADMIN: true }
      case 'tasks.task.add': {
        const t: Fila = { id: String(++this.n), title: f.TITLE, description: f.DESCRIPTION, status: '2', priority: String(f.PRIORITY), deadline: f.DEADLINE ?? null, responsibleId: String(f.RESPONSIBLE_ID),
          createdBy: String(this.yo), changedBy: String(this.yo), changedDate: this.hora(), createdDate: this.hora(), chatId: 77, ufTaskWebdavFiles: false, accomplices: f.ACCOMPLICES }
        this.tareas.push(t); this.escribe(0, 'Tarea creada'); return { task: t }
      }
      case 'tasks.task.list': if ((c.filter as Fila)['>=ACTIVITY_DATE']) return { tasks: this.tareas.map((t) => ({ id: t.id, activityDate: t.changedDate, status: t.status, createdBy: t.createdBy })) }
        return { tasks: this.tareas.filter((t) => t.title === (c.filter as Fila)['=TITLE']) }
      case 'tasks.task.get': return { task: this.tareas.find((t) => t.id === String(c.taskId)) }
      case 'tasks.task.update': {
        const nombres: Record<string, string> = { TITLE: 'title', DESCRIPTION: 'description', STATUS: 'status', PRIORITY: 'priority', DEADLINE: 'deadline', RESPONSIBLE_ID: 'responsibleId' }
        this.cambia(this.yo, Object.fromEntries(Object.entries(f).map(([k, v]) => [nombres[k], String(v)]))); return { task: this.tarea }
      }
      case 'task.checklistitem.getlist': return this.pasos.map((p) => ({ ...p }))
      case 'task.checklistitem.add': return Number(Object.assign(this.paso(this.yo, String(f.TITLE), Number(f.PARENT_ID)), { SORT_INDEX: String(f.SORT_INDEX), IS_COMPLETE: f.IS_COMPLETE ?? 'N' }).ID)
      case 'task.checklistitem.update': Object.assign(paso(), f); return true
      case 'task.checklistitem.delete': paso(); this.pasos = this.pasos.filter((x) => Number(x.ID) !== c.ITEMID); return true
      case 'task.checklistitem.complete': Object.assign(paso(), { IS_COMPLETE: 'Y', TOGGLED_BY: String(this.yo) }); return true
      case 'task.checklistitem.renew': Object.assign(paso(), { IS_COMPLETE: 'N', TOGGLED_BY: String(this.yo) }); return true
      case 'im.dialog.messages.get': {
        const orden = [...this.mensajes].sort((a, b) => b.id - a.id).filter((m) => !c.LAST_ID || m.id < Number(c.LAST_ID)).slice(0, 50)
        return { messages: orden.map((m) => ({ ...m, params: Object.keys(m.params).length ? { ...m.params } : [] })), users: [{ id: 3, name: 'Ana Inventada' }, { id: 27, name: 'Beto Inventado' }, { id: 50, name: 'Carla de Fuera' }] }
      }
      case 'im.message.add': return this.escribe(this.yo, String(c.MESSAGE), c.REPLY_ID ? { REPLY_ID: String(c.REPLY_ID) } : {}).id
      case 'im.message.update': mensaje().text = String(c.MESSAGE); return true
      case 'im.message.delete': Object.assign(mensaje(), { text: 'Este mensaje se ha borrado.', params: { IS_DELETED: 'Y' } }); return true
      case 'im.disk.folder.get': return { ID: 900 }
      case 'disk.folder.uploadfile': { const id = ++this.n; const [nombre, base64] = c.fileContent as [string, string]; this.ficheros.set(id, { nombre, base64 }); return { ID: id } }
      case 'im.disk.file.commit': return { MESSAGE_ID: this.escribe(this.yo, String(c.MESSAGE ?? ''), { FILE_ID: [Number(c.UPLOAD_ID)] }).id }
      case 'disk.attachedObject.get': return { OBJECT_ID: String(Number(c.id) + 5000), CREATED_BY: '27' }
      default: throw new Error(`SIN_${metodo}`)
    }
  }

  pedir = (async (u: string, o: { body: string }) => {
    const metodo = /rest\/3\/clave\/(.+)\.json$/.exec(u)![1]
    const cuerpo = JSON.parse(o.body) as Fila
    this.llamadas.push({ metodo, cuerpo })
    if (this.niega[metodo]) return { ok: false, status: 400, json: async () => ({ error: this.niega[metodo] }) }
    let result: unknown
    try { result = this.responde(metodo, cuerpo) } catch (e) { return { ok: false, status: 400, json: async () => ({ error: (e as Error).message }) } }
    if (this.pierde === metodo) { this.pierde = null; throw new Error('Bitrix24 no contesta.') }
    return { ok: true, status: 200, json: async () => ({ result }) }
  }) as never
}
