// supabase/functions/conta-banco-justificantes/index.ts
//
// A22 · Cada mañana, «Banco sin justificante» de cada empresa con tarea (conta_justificante_tarea), después de la lectura
// del banco. La despierta el cron conta-justificantes-despertar (05:35 UTC) con x-cron-secret = CRON_SECRET y sin sesión
// (verify_jwt = false en config.toml).
//
// Para cada empresa: lee lo que hace falta (conta_banco_justificantes_datos), decide el estado de cada movimiento con el
// MISMO código que la pantalla (_shared/justificantes/clasificar.ts), prepara el parte del día (parte.ts) y:
//   · con las tres llaves —la tarea encendida, «Actualizar Bitrix24» encendido y la clave para escribir— y un responsable,
//     lo escribe en la tarea fija de Bitrix24 (crearla si no existe, un punto por pendiente nuevo, marcar los resueltos y
//     el comentario del día);
//   · si falta alguna, NO llama a Bitrix24: guarda en Sumied exactamente lo que escribiría (el ensayo) y por qué no.
// Todo queda en conta_justificante_parte (conta_justificante_parte_guardar). Una petición a Bitrix24 cada 500 ms.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { clasificar, resumir, type DatosJustificantes, type Documento } from '../_shared/justificantes/clasificar.ts'
import { METODOS_DE_LA_TAREA, parteDelDia, puedeEscribir, type Llamada, type ParteAnterior } from '../_shared/justificantes/parte.ts'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

interface Empresa { company_id: string; account_id: string; responsable_id: string | null; responsable_nombre: string | null; encendido: boolean; bitrix_tarea_id: string | null; actualizar_bitrix: boolean; portal: string | null }

async function b24(url: string, metodo: string, cuerpo: Record<string, unknown>): Promise<{ result?: unknown; error?: string; error_description?: string } | null> {
  if (!METODOS_DE_LA_TAREA.has(metodo)) return { error: `${metodo} no es de la tarea: no sale` }
  await esperar(500)
  const r = await fetch(`${url.replace(/\/?$/, '/')}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
  return await r.json().catch(() => null)
}
const porqueDe = (r: { error?: string; error_description?: string } | null) => String(r?.error_description || r?.error || 'sin respuesta').slice(0, 160)

/** Cambia #TAREA, #RESPONSABLE y #PUNTO:<mov> por los números de verdad. */
function poner(x: unknown, tarea: string, responsable: string, puntos: Record<string, string>): unknown {
  if (typeof x === 'string') {
    if (x === '#TAREA') return tarea
    if (x === '#RESPONSABLE') return responsable
    if (x.startsWith('#PUNTO:')) return puntos[x.slice(7)] ?? x
    return x
  }
  if (Array.isArray(x)) return x.map((y) => poner(y, tarea, responsable, puntos))
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, poner(v, tarea, responsable, puntos)]))
  return x
}

/** Escribe las llamadas en orden. Para en el primer fallo y dice cuál. */
async function escribir(url: string, llamadas: Llamada[], tareaAntes: string | null, responsable: string, puntosAntes: Record<string, string>) {
  let tarea = tareaAntes ?? ''
  const puntos = { ...puntosAntes }
  for (const l of llamadas) {
    const cuerpo = poner(l.cuerpo, tarea, responsable, puntos) as Record<string, unknown>
    // Un resuelto que nunca tuvo su punto en Bitrix24 (era del ensayo): no hay nada que marcar.
    if (l.metodo === 'task.checklistitem.complete' && String(cuerpo.ITEMID ?? '').startsWith('#PUNTO:')) continue
    if (JSON.stringify(cuerpo).includes('"#')) return { ok: false as const, tarea, puntos, porque: `Falta un número para ${l.metodo}.` }
    const r = await b24(url, l.metodo, cuerpo)
    if (!r || r.error) return { ok: false as const, tarea, puntos, porque: `Bitrix24 no ha dejado ${l.metodo}: ${porqueDe(r)}.` }
    if (l.metodo === 'tasks.task.add') {
      const id = (r.result as { task?: { id?: unknown } } | undefined)?.task?.id
      if (!id) return { ok: false as const, tarea, puntos, porque: 'Bitrix24 no ha devuelto el número de la tarea.' }
      tarea = String(id)
    }
    if (l.metodo === 'task.checklistitem.add' && l.para) puntos[l.para] = String(r.result)
    if (l.metodo === 'task.checklistitem.complete' && l.para) delete puntos[l.para]
  }
  return { ok: true as const, tarea, puntos, porque: null }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  if (!secreto || req.headers.get('x-cron-secret') !== secreto) return json(401, { error: 'Solo el cron.' })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const dia = hoyEnMadrid()

  const { data: empresas, error } = await db.rpc('conta_justificantes_empresas')
  if (error) return json(500, { error: `No se han podido leer las empresas: ${error.message}` })
  const hecho: Record<string, unknown>[] = []
  for (const e of (empresas ?? []) as Empresa[]) {
    try {
      const { data, error: err } = await db.rpc('conta_banco_justificantes_datos', { p_company: e.company_id })
      if (err) throw new Error(err.message)
      const d = data as DatosJustificantes & { ultimo_parte?: ParteAnterior | null; hoy_escrito?: boolean; empresa?: { nombre: string } }
      if (d.hoy_escrito) { hecho.push({ empresa: e.company_id, hecho: 'ya escrito hoy' }); continue }
      const filas = clasificar(d, dia)
      const documentos = (d.documentos ?? []) as Documento[]
      const resumen = resumir(filas, documentos, dia)
      const anterior = d.ultimo_parte ?? null
      const parte = parteDelDia({ dia, filas, resumen, anterior, tarea: { bitrixId: e.bitrix_tarea_id, responsableId: e.responsable_id, empresa: d.empresa?.nombre ?? '' } })

      let url: string | null = null
      if (e.encendido && e.actualizar_bitrix && e.portal) {
        const { data: w } = await db.rpc('conta_crm_escribir_de_portal', { p_portal: e.portal })
        const fila = (Array.isArray(w) ? w : [w]).find((x: { account_id?: string }) => x?.account_id === e.account_id) as { actualizar?: boolean; url?: string | null } | undefined
        url = fila?.actualizar && fila.url && new URL(fila.url).host.toLowerCase() === e.portal.toLowerCase() ? fila.url : null
      }
      const puede = puedeEscribir({ encendido: e.encendido, actualizarBitrix: e.actualizar_bitrix, hayClave: !!url, responsableId: e.responsable_id })
      let escrito = false; let porque: string | null = puede.ok ? null : puede.porque
      let checklist: Record<string, string> | null = anterior?.checklist ?? null
      let tareaId: string | null = e.bitrix_tarea_id
      if (puede.ok && url) {
        const r = await escribir(url, parte.llamadas, e.bitrix_tarea_id, e.responsable_id!, anterior?.checklist ?? {})
        escrito = r.ok; porque = r.porque; checklist = r.puntos; tareaId = r.tarea || tareaId
      }
      const { error: errG } = await db.rpc('conta_justificante_parte_guardar', { p_company: e.company_id, p_dia: dia, p_parte: {
        resumen: parte.resumen, pendientes: parte.pendientes, comentario: parte.comentario, llamadas: parte.llamadas,
        escrito, porque, checklist, bitrix_tarea_id: tareaId,
      } })
      if (errG) throw new Error(errG.message)
      hecho.push({ empresa: e.company_id, pendientes: parte.pendientes.length, nuevos: parte.nuevos.length, resueltos: parte.resueltos.length, escrito })
    } catch (x) {
      console.warn(JSON.stringify({ a22: 'parte', empresa: e.company_id, porque: x instanceof Error ? x.message.slice(0, 200) : 'error' }))
      hecho.push({ empresa: e.company_id, error: x instanceof Error ? x.message.slice(0, 200) : 'error' })
    }
  }
  console.log(JSON.stringify({ a22: 'parte', dia, hecho }))
  return json(200, { dia, hecho })
})
