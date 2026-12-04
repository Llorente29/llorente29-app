// supabase/functions/_shared/justificantes/parte.ts
//
// A22 · El parte de cada mañana para la tarea fija de Bitrix24 «Banco: movimientos sin justificante» (una por empresa):
// su lista de comprobación, con un punto por movimiento pendiente (fecha · concepto · importe), que se marca sola cuando
// aparece el justificante, y un comentario del día («Hoy: 3 nuevos, 2 resueltos, quedan 49 · 5.120,30 €» o «Todo al día»).
// Sin red ni base (lo prueban las unitarias): lo que se escribiría, tal cual, en `llamadas`. Con el interruptor apagado,
// eso es el ensayo que se guarda en Sumied y se ve en la pantalla; no se llama a Bitrix24.

import { esPendiente, euros, type FilaJustificante, type Resumen } from './clasificar.ts'

export const TITULO_TAREA = 'Banco: movimientos sin justificante'

export interface Pendiente { id: string; texto: string; importe: number }

export interface ParteAnterior {
  dia?: string | null
  pendientes?: Pendiente[] | null
  /** Movimiento → número del punto en la lista de Bitrix24 (solo si ya se escribió). */
  checklist?: Record<string, string> | null
}

export interface Llamada { metodo: string; cuerpo: Record<string, unknown>; para?: string }

export interface Parte {
  dia: string
  pendientes: Pendiente[]
  nuevos: Pendiente[]
  resueltos: Pendiente[]
  comentario: string
  /** Lo que se escribiría en Bitrix24, en orden. «#TAREA» y «#PUNTO:<mov>» se cambian por los números de verdad al escribir. */
  llamadas: Llamada[]
  resumen: Pick<Resumen, 'pendientes' | 'importe' | 'iva' | 'viejos' | 'documentos' | 'alDia' | 'linea'>
}

const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

/** El texto de un punto de la lista: «17/11/2026 · ANTHROPIC CLAUDE · −152,79 €». */
export const textoDelPunto = (f: Pick<FilaJustificante, 'fecha' | 'concepto' | 'importe'>) =>
  `${fechaCorta(f.fecha)} · ${f.concepto.replace(/\s+/g, ' ').trim().slice(0, 80)} · ${euros(f.importe)}`

/** El comentario del día. */
export function comentarioDelDia(o: { nuevos: number; resueltos: number; quedan: number; importe: number; alDia: boolean }): string {
  if (o.quedan === 0) return 'Todo al día'
  const al = o.alDia ? ' Todo al día (lo que queda es de esta semana).' : ''
  return `Hoy: ${o.nuevos} ${o.nuevos === 1 ? 'nuevo' : 'nuevos'}, ${o.resueltos} ${o.resueltos === 1 ? 'resuelto' : 'resueltos'}, quedan ${o.quedan} · ${euros(o.importe)}${al}`
}

/**
 * El parte del día a partir de lo clasificado hoy y el parte anterior. Las llamadas son las de la API de tareas de
 * Bitrix24: crear la tarea si aún no existe (tasks.task.add), un punto por cada pendiente nuevo (task.checklistitem.add),
 * marcar los resueltos (task.checklistitem.complete) y el comentario (task.commentitem.add).
 */
export function parteDelDia(o: {
  dia: string
  filas: readonly FilaJustificante[]
  resumen: Resumen
  anterior: ParteAnterior | null
  tarea: { bitrixId: string | null; responsableId: string | null; empresa: string }
}): Parte {
  const pendientes = o.filas.filter((f) => esPendiente(f.estado)).map((f) => ({ id: f.id, texto: textoDelPunto(f), importe: f.importe }))
  const antes = new Map((o.anterior?.pendientes ?? []).map((p) => [p.id, p]))
  const hoy = new Set(pendientes.map((p) => p.id))
  const nuevos = pendientes.filter((p) => !antes.has(p.id))
  const resueltos = [...antes.values()].filter((p) => !hoy.has(p.id))
  const comentario = comentarioDelDia({ nuevos: nuevos.length, resueltos: resueltos.length, quedan: pendientes.length, importe: o.resumen.importe, alDia: o.resumen.alDia })
  const tarea = o.tarea.bitrixId ?? '#TAREA'
  const llamadas: Llamada[] = []
  if (!o.tarea.bitrixId) {
    llamadas.push({ metodo: 'tasks.task.add', cuerpo: { fields: {
      TITLE: TITULO_TAREA, RESPONSIBLE_ID: o.tarea.responsableId ?? '#RESPONSABLE',
      DESCRIPTION: `${o.tarea.empresa}: los movimientos del banco que aún no tienen su factura o un documento que los justifique. Sumied la pone al día cada mañana: un punto por movimiento, que se marca solo cuando aparece el justificante.`,
    } } })
  }
  // Un punto por cada pendiente que no estaba (o que estaba pero aún no tiene su punto en Bitrix24).
  const conPunto = o.anterior?.checklist ?? {}
  for (const p of pendientes) {
    if (antes.has(p.id) && conPunto[p.id]) continue
    llamadas.push({ metodo: 'task.checklistitem.add', cuerpo: { TASKID: tarea, FIELDS: { TITLE: p.texto, IS_COMPLETE: 'N' } }, para: p.id })
  }
  for (const p of resueltos) {
    const punto = conPunto[p.id]
    llamadas.push({ metodo: 'task.checklistitem.complete', cuerpo: { TASKID: tarea, ITEMID: punto ?? `#PUNTO:${p.id}` }, para: p.id })
  }
  llamadas.push({ metodo: 'task.commentitem.add', cuerpo: { TASKID: tarea, FIELDS: { POST_MESSAGE: comentario } } })
  const r = o.resumen
  return { dia: o.dia, pendientes, nuevos, resueltos, comentario, llamadas,
    resumen: { pendientes: r.pendientes, importe: r.importe, iva: r.iva, viejos: r.viejos, documentos: r.documentos, alDia: r.alDia, linea: r.linea } }
}

/** Los métodos que la tarea puede llamar. Cualquier otro, no sale. */
export const METODOS_DE_LA_TAREA = new Set(['tasks.task.add', 'task.checklistitem.add', 'task.checklistitem.complete', 'task.commentitem.add'])

/**
 * ¿Se escribe en Bitrix24? Hacen falta las tres llaves: la tarea encendida (solo Julio), «Actualizar Bitrix24» encendido
 * en la conexión (solo Julio) y la clave para escribir. Y un responsable. Si no, se guarda el ensayo y se dice por qué.
 */
export function puedeEscribir(o: { encendido: boolean; actualizarBitrix: boolean; hayClave: boolean; responsableId: string | null }):
  { ok: true } | { ok: false; porque: string } {
  if (!o.encendido) return { ok: false, porque: 'La tarea de Bitrix24 está apagada: es un ensayo. La enciende Julio.' }
  if (!o.actualizarBitrix) return { ok: false, porque: '«Actualizar Bitrix24» está apagado: es un ensayo. Lo enciende Julio en Ajustes.' }
  if (!o.hayClave) return { ok: false, porque: 'Falta la clave para escribir en Bitrix24: es un ensayo.' }
  if (!o.responsableId) return { ok: false, porque: 'Falta el responsable en Bitrix24: es un ensayo.' }
  return { ok: true }
}
