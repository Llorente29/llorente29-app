// supabase/functions/conta-crm-tarea-espejo/bitrix.ts
//
// ESPJ · Lo único que esta función puede pedirle a Bitrix24. Es la excepción que aprobó Julio el 25/12/2026 («Anny y yo») a
// «Bitrix24, solo lectura», y vale SOLO para las tareas que tienen la copia puesta:
//   · la lista de métodos está cerrada: ninguno invita, cambia participantes, ni toca otra cosa que una tarea y su chat;
//   · cada escritura tiene que ser sobre ESA tarea o ESE chat; un mensaje solo se cambia o se borra si es una pareja nuestra;
//   · la única tarea que se crea es la copia, y solo con la gente permitida;
//   · un error nunca lleva la dirección: el webhook es una llave.

import type { Pedir } from '../conta-bitrix-leer/lectura.ts'

export type Fila = Record<string, unknown>
export const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v))

export const LEEN = ['profile', 'tasks.task.get', 'tasks.task.list', 'task.checklistitem.getlist', 'im.dialog.messages.get', 'im.disk.folder.get', 'disk.attachedObject.get', 'disk.file.get'] as const
export const ESCRIBEN = ['tasks.task.add', 'tasks.task.update', 'task.checklistitem.add', 'task.checklistitem.update', 'task.checklistitem.delete',
  'task.checklistitem.complete', 'task.checklistitem.renew', 'im.message.add', 'im.message.update', 'im.message.delete', 'disk.folder.uploadfile', 'im.disk.file.commit'] as const
export type Metodo = typeof LEEN[number] | typeof ESCRIBEN[number]

/** Lo que se puede tocar en esta vuelta. Se va rellenando: la tarea y el chat, al saberlos; los mensajes, con las parejas. */
export interface Permitido { gente: ReadonlySet<string>; tarea: string | null; chat: string | null; carpeta: string | null; mensajes: Set<string> }

const CAMPOS_QUE_CAMBIAN = ['TITLE', 'DESCRIPTION', 'STATUS', 'PRIORITY', 'DEADLINE', 'RESPONSIBLE_ID']
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Null si se puede; si no, por qué no. */
export function porQueNo(metodo: string, c: Fila, p: Permitido): string | null {
  if ((LEEN as readonly string[]).includes(metodo)) return null
  if (!(ESCRIBEN as readonly string[]).includes(metodo)) return 'ese método no está en la lista'
  const campos = (c.fields ?? {}) as Fila
  const esTarea = (v: unknown) => p.tarea !== null && texto(v) === p.tarea
  const esChat = () => p.chat !== null && (texto(c.DIALOG_ID) === `chat${p.chat}` || (c.DIALOG_ID === undefined && texto(c.CHAT_ID) === p.chat))
  if (metodo === 'tasks.task.add') {
    if (p.tarea) return 'la copia ya existe'
    const gente = [campos.RESPONSIBLE_ID, ...lista(campos.ACCOMPLICES), ...lista(campos.AUDITORS)].map(texto)
    if (campos.CREATED_BY !== undefined) gente.push(texto(campos.CREATED_BY))
    return gente.every((g) => p.gente.has(g)) ? null : 'hay alguien que no puede estar en la tarea'
  }
  if (metodo === 'tasks.task.update') {
    if (!esTarea(c.taskId)) return 'no es la tarea de la copia'
    if (Object.keys(campos).some((k) => !CAMPOS_QUE_CAMBIAN.includes(k))) return 'ese dato no se copia'
    return campos.RESPONSIBLE_ID === undefined || p.gente.has(texto(campos.RESPONSIBLE_ID)) ? null : 'ese responsable no puede estar en la tarea'
  }
  if (metodo.startsWith('task.checklistitem.')) {
    if (!esTarea(c.TASKID)) return 'no es la tarea de la copia'
    // MEMBERS metería gente en la tarea.
    return ((c.FIELDS ?? {}) as Fila).MEMBERS === undefined ? null : 'un paso no lleva gente'
  }
  if (metodo === 'im.message.add' || metodo === 'im.disk.file.commit') return esChat() ? null : 'no es el chat de la copia'
  if (metodo === 'disk.folder.uploadfile') return p.carpeta !== null && texto(c.id) === p.carpeta ? null : 'no es la carpeta del chat de la copia'
  return p.mensajes.has(texto(c.MESSAGE_ID)) ? null : 'ese mensaje no es de la copia'
}

/** Bitrix24 no deja cambiar o borrar ese mensaje: no es nuestro, o ha pasado el plazo. No es un fallo pasajero. */
export class NoDeja extends Error {}
type Respuesta = { result?: unknown; error?: string; error_description?: string } | null

export interface Bitrix {
  permitido: Permitido
  pedir: (metodo: Metodo, cuerpo?: Fila) => Promise<unknown>
}

export function bitrix(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, permitido: Permitido): Bitrix {
  let primera = true
  const una = async (metodo: Metodo, cuerpo: Fila, intento: number): Promise<unknown> => {
    const no = porQueNo(metodo, cuerpo, permitido)
    if (no) throw new Error(`No se escribe en Bitrix24 (${metodo}): ${no}.`)
    if (!primera) await esperar(500)
    primera = false
    const r = await pedir(`${url.trim().replace(/\/?$/, '/')}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    const d = await r.json().catch(() => null) as Respuesta
    // Solo se repite lo que Bitrix24 dice que NO ha hecho por ir deprisa.
    if (d?.error === 'QUERY_LIMIT_EXCEEDED' && intento < 3) { await esperar(2000); return una(metodo, cuerpo, intento + 1) }
    if (d?.error || !d || !r.ok) {
      const dicho = `Bitrix24 ha contestado a ${metodo}: ${d?.error || `HTTP ${r.status}`}${d?.error_description ? ` (${d.error_description.replace(/<[^>]*>/g, ' ').trim().slice(0, 200)})` : ''}`
      throw /CANT_EDIT|ACCESS_ERROR/.test(d?.error ?? '') ? new NoDeja(dicho) : new Error(dicho)
    }
    return d.result
  }
  return { permitido, pedir: (metodo, cuerpo = {}) => una(metodo, cuerpo, 0) }
}
