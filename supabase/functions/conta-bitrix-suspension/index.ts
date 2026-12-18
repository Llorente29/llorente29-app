// supabase/functions/conta-bitrix-suspension/index.ts
//
// SUS3 · Refleja en Bitrix24 al cliente suspendido (opción A de Julio, 14/12/2026): campo «Suspendido» de la empresa, un
// comentario en su línea de tiempo y un aviso en un chat de grupo «Cobros · cliente» con quien lleva al cliente (o todos los
// activos). Al pagar (o al levantarse a mano) se quita la marca y se avisa. verify_jwt = false; solo con x-cron-secret
// (lo despierta pg_cron cada 5 minutos, y solo si el ajuste de la cuenta está encendido).
//
// LAS 9 REGLAS: nunca borra nada (no hay ningún método de borrar: plan.ts · puedeEscribir); primero en seco (el ajuste nace
// «en seco»: lee Bitrix24 y apunta qué haría, sin escribir); con interruptor (hace falta el ajuste «encendido» y fuera de
// «en seco», MÁS el interruptor general «Actualizar Bitrix24» y su clave de escritura, R18); solo en el portal de QBO.
// NUNCA toca el WhatsApp de QBO: no usa ningún método de mensajería externa.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { METODOS_DE_LECTURA, PORTAL_QBO, puedeEscribir, quienVaEnElChat, textoDeMarcar, textoDeQuitar, tituloDelChat, type Permisos, type UsuarioBitrix } from './plan.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

interface Trabajo {
  cola_id: string; account_id: string; suspension_id: string; accion: 'marcar' | 'quitar'; cliente: string; deuda_cent: number
  desde_at: string; levantada_como: string | null; levantada_motivo: string | null; empresas: string[]; chat_externo: string | null
  encendido: boolean; en_seco: boolean; campo_uf: string | null
}
type Resp = { result?: unknown; next?: number; error?: string; error_description?: string } | null

class Bitrix {
  constructor(private leer: string, private escribir: string | null, private permisos: Permisos, private real: boolean) {}
  async llamar(metodo: string, cuerpo: Record<string, unknown>): Promise<Resp> {
    const lee = (METODOS_DE_LECTURA as readonly string[]).includes(metodo)
    if (!lee) {
      const p = puedeEscribir(metodo, cuerpo, this.permisos)
      if (!p.ok) throw new Error(`No se escribe: ${p.porque}`)
      if (!this.real || !this.escribir) throw new Error('No se escribe: en seco o sin clave de escritura')
    }
    const url = (lee ? this.leer : this.escribir!).trim().replace(/\/?$/, '/')
    await esperar(550)
    const r = await fetch(`${url}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000) })
    const d = await r.json().catch(() => null) as Resp
    if (d?.error) throw new Error(`Bitrix24 ${metodo}: ${d.error}`.slice(0, 200))
    return d
  }
}

async function usuariosActivos(b: Bitrix): Promise<UsuarioBitrix[]> {
  const todos: UsuarioBitrix[] = []
  let start = 0
  for (let i = 0; i < 20; i++) {
    const r = await b.llamar('user.get', { FILTER: { ACTIVE: true }, start })
    todos.push(...(Array.isArray(r?.result) ? r!.result as UsuarioBitrix[] : []))
    if (typeof r?.next !== 'number') break
    start = r.next
  }
  return todos
}

async function trabajar(db: ReturnType<typeof createClient>, t: Trabajo, leer: string, escribir: string | null, actualizar: boolean): Promise<string> {
  const resolver = (estado: string, detalle: string, ensayo: string | null = null, empresa: string | null = null, chat: string | null = null) =>
    db.rpc('conta_bitrix_suspension_resolver', { p_cola: t.cola_id, p_estado: estado, p_detalle: detalle, p_ensayo: ensayo, p_empresa: empresa, p_chat: chat })
  const real = t.encendido && !t.en_seco && actualizar && !!escribir && !!t.campo_uf
  const campo = t.campo_uf
  try {
    // Una suspensión que ya está levantada y nunca se marcó: no hay nada que reflejar ni que quitar.
    if (t.accion === 'marcar' && t.levantada_como) { await resolver('omitido', 'Se levantó antes de reflejarse: no se toca Bitrix24.'); return 'omitido' }
    if (t.accion === 'quitar' && !t.chat_externo) { await resolver('omitido', 'Nunca se marcó en Bitrix24: nada que quitar.'); return 'omitido' }
    if (!t.empresas.length) { await resolver('omitido', 'El cliente no tiene ficha de empresa en Bitrix24.'); return 'omitido' }
    const permisos: Permisos = { campoUf: campo, empresas: t.empresas, chats: t.chat_externo ? [t.chat_externo] : [] }
    const b = new Bitrix(leer, escribir, permisos, real)
    const empresa = t.empresas[0]
    const ficha = await b.llamar('crm.company.get', { id: empresa })
    const responsable = (ficha?.result as Record<string, unknown> | undefined)?.ASSIGNED_BY_ID
    const fin = t.accion === 'marcar' ? textoDeMarcar({ cliente: t.cliente, deudaCent: t.deuda_cent, desde: t.desde_at }) : textoDeQuitar({ cliente: t.cliente, como: t.levantada_como, motivo: t.levantada_motivo, cuando: new Date().toISOString() })
    const usuarios = t.accion === 'marcar' ? await usuariosActivos(b) : []
    const quien = t.accion === 'marcar' ? quienVaEnElChat(responsable, usuarios, new Date()) : null

    if (!real) {
      const ensayo = `EN SECO · ${t.accion} ${t.cliente}: campo ${campo ?? '(sin crear)'} = ${t.accion === 'marcar' ? 1 : 0} en la empresa ${t.empresas.join(', ')}; comentario «${fin}»` +
        (quien ? `; chat «${tituloDelChat(t.cliente)}» con ${quien.ids.length} persona(s) (${quien.porque})` : `; aviso en el chat ${t.chat_externo}`)
      await resolver('pendiente', 'Ensayo (no se ha escrito nada).', ensayo)
      return 'ensayo'
    }
    let chat = t.chat_externo
    for (const e of t.empresas) {
      await b.llamar('crm.company.update', { id: e, fields: { [campo!]: t.accion === 'marcar' ? '1' : '0' } })
    }
    if (t.accion === 'marcar' && !chat) {
      const r = await b.llamar('im.chat.add', { TYPE: 'CHAT', TITLE: tituloDelChat(t.cliente), DESCRIPTION: 'Aviso de Sumied: cliente suspendido por impago.', USERS: quien!.ids.map(Number) })
      chat = String(r?.result ?? '')
      if (!/^[0-9]+$/.test(chat)) throw new Error('Bitrix24 no ha devuelto el chat')
      await resolver('pendiente', 'Chat creado.', null, empresa, chat)
      permisos.chats.push(chat)
    }
    await b.llamar('crm.timeline.comment.add', { fields: { ENTITY_ID: Number(empresa), ENTITY_TYPE: 'company', COMMENT: fin } })
    if (chat) await b.llamar('im.message.add', { CHAT_ID: Number(chat), MESSAGE: fin })
    await resolver('hecho', t.accion === 'marcar' ? 'Marcado en Bitrix24.' : 'Marca quitada en Bitrix24.', null, empresa, chat)
    return 'hecho'
  } catch (e) {
    await resolver('error', e instanceof Error ? e.message : String(e))
    return 'error'
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { error: 'No.' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const { data, error } = await db.rpc('conta_bitrix_suspension_pendientes', { p_limite: 10 })
  if (error) return json(500, { error: error.message })
  const trabajos = ((data ?? []) as Trabajo[]).filter((t) => t.encendido)
  const { data: filas } = await db.rpc('conta_crm_escribir_de_portal', { p_portal: PORTAL_QBO })
  const conexiones = (filas ?? []) as { account_id: string; actualizar: boolean; url: string | null }[]
  const salida: Record<string, number> = {}
  for (const t of trabajos) {
    const c = conexiones.find((x) => x.account_id === t.account_id)
    const { data: sec } = await db.rpc('conta_crm_secreto', { p_account: t.account_id, p_crm: 'bitrix24' })
    const leer = ((sec ?? []) as { url?: string }[])[0]?.url
    if (!c || !leer) { salida.sin_conexion = (salida.sin_conexion ?? 0) + 1; continue }
    const r = await trabajar(db, t, leer, c.url, c.actualizar)
    salida[r] = (salida[r] ?? 0) + 1
  }
  return json(200, { estado: 'ok', ...salida })
})
