// supabase/functions/conta-bitrix-suspension/index.ts
//
// SUS3 · Refleja en Bitrix24 al cliente suspendido (opción A de Julio, 14/12/2026): campo «Suspendido» de la empresa, un
// comentario en su línea de tiempo y un aviso en UN SOLO chat de grupo «Cobros» con todos los usuarios activos (Julio,
// 18/12: que no exista la opción de «no me he enterado»), con el nombre del cliente y @ al responsable. La función crea el chat
// la primera vez y añade a los activos nuevos. Los chats «Cobros · cliente» que ya existen se quedan (no se borra nada) y
// siguen recibiendo el aviso de reactivación de su cliente. Al pagar (o al levantarse a mano) se quita la marca y se avisa. verify_jwt = false; solo con x-cron-secret
// (lo despierta pg_cron cada 5 minutos, y solo si el ajuste de la cuenta está encendido).
//
// LAS 9 REGLAS: nunca borra nada (no hay ningún método de borrar: plan.ts · puedeEscribir); primero en seco (el ajuste nace
// «en seco»: lee Bitrix24 y apunta qué haría, sin escribir); con interruptor (hace falta el ajuste «encendido» y fuera de
// «en seco», MÁS el interruptor general «Actualizar Bitrix24» y su clave de escritura, R18); solo en el portal de QBO.
// NUNCA toca el WhatsApp de QBO: no usa ningún método de mensajería externa.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { idsActivos, mencionDelResponsable, METODOS_DE_LECTURA, PORTAL_QBO, puedeEscribir, resumenDeUsuarios, textoDeMarcar, textoDeQuitar, textoDelChatComun, TITULO_CHAT_COMUN, type Permisos, type UsuarioBitrix } from './plan.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

interface Trabajo {
  cola_id: string; account_id: string; suspension_id: string; accion: 'marcar' | 'quitar'; cliente: string; deuda_cent: number
  desde_at: string; levantada_como: string | null; levantada_motivo: string | null; empresas: string[]; chat_externo: string | null
  marcada: boolean; comentado: boolean; mensajeado: boolean; encendido: boolean; en_seco: boolean; campo_uf: string | null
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
  // Un fallo al apuntar el avance se trata como un fallo del trabajo: así no se repite lo que ya salió (un comentario, un chat).
  const resolver = async (estado: string, detalle: string, ensayo: string | null = null, empresa: string | null = null, chat: string | null = null, paso: string | null = null) => {
    const { error } = await db.rpc('conta_bitrix_suspension_resolver', { p_cola: t.cola_id, p_estado: estado, p_detalle: detalle, p_ensayo: ensayo, p_empresa: empresa, p_chat: chat, p_paso: paso })
    if (error) throw new Error(`No se pudo apuntar el avance: ${error.message}`.slice(0, 200))
  }
  const campo = t.campo_uf
  const faltas = [!t.encendido && 'ajuste apagado', t.en_seco && 'ajuste en seco', !actualizar && 'interruptor «Actualizar Bitrix24» apagado', !escribir && 'sin clave de escritura', !campo && 'sin campo «Suspendido» configurado'].filter(Boolean)
  const real = faltas.length === 0
  try {
    // Una suspensión que ya está levantada y nunca se marcó: no hay nada que reflejar ni que quitar.
    if (t.accion === 'marcar' && t.levantada_como) { await resolver('omitido', 'Se levantó antes de reflejarse: no se toca Bitrix24.'); return 'omitido' }
    // «quitar» solo se omite si «marcar» no llegó a tocar nada (ni el campo ni el chat): si puso el campo y falló después, se quita igual.
    if (t.accion === 'quitar' && !t.marcada) { await resolver('omitido', 'Nunca se marcó en Bitrix24: nada que quitar.'); return 'omitido' }
    if (!t.empresas.length) { await resolver('omitido', 'El cliente no tiene ficha de empresa en Bitrix24.'); return 'omitido' }
    const { data: aj, error: eaj } = await db.from('conta_bitrix_suspension_ajuste').select('chat_comun').eq('account_id', t.account_id).maybeSingle()
    // Sin saber si ya hay chat común no se sigue: crearía otro «Cobros».
    if (eaj) throw new Error(`No se pudo leer el chat común: ${eaj.message}`.slice(0, 200))
    let comun: string | null = (aj as { chat_comun?: string | null } | null)?.chat_comun ?? null
    const permisos: Permisos = { campoUf: campo, empresas: t.empresas, chats: t.chat_externo ? [t.chat_externo] : [], chatComun: comun }
    const b = new Bitrix(leer, escribir, permisos, real)
    const empresa = t.empresas[0]
    const ficha = await b.llamar('crm.company.get', { id: empresa })
    const responsable = (ficha?.result as Record<string, unknown> | undefined)?.ASSIGNED_BY_ID
    const fin = t.accion === 'marcar' ? textoDeMarcar({ cliente: t.cliente, deudaCent: t.deuda_cent, desde: t.desde_at }) : textoDeQuitar({ cliente: t.cliente, como: t.levantada_como, motivo: t.levantada_motivo, cuando: new Date().toISOString() })
    const usuarios = await usuariosActivos(b)
    // Una lista vacía es un fallo pasajero de Bitrix24, no «no hay nadie»: se reintenta en vez de dar el aviso por enviado.
    if (!usuarios.length) throw new Error('Bitrix24 no ha devuelto usuarios: se reintenta')
    const ahora = new Date()
    const activos = idsActivos(usuarios, ahora)
    const mencion = mencionDelResponsable(responsable, usuarios, ahora)
    const mensaje = textoDelChatComun(t.cliente, fin, mencion)
    const dato = ` [responsable en Bitrix24: ${String(responsable ?? 'ninguno')}; ${resumenDeUsuarios(usuarios, ahora)}]`

    if (!real) {
      const ensayo = `EN SECO (no escribe: ${faltas.join(', ')}) · ${t.accion} ${t.cliente}: campo ${campo ?? '(sin crear)'} = ${t.accion === 'marcar' ? 1 : 0} en la empresa ${t.empresas.join(', ')}; comentario «${fin}»` +
        `; chat común «${TITULO_CHAT_COMUN}» ${comun ? `(ya existe: ${comun}; se añaden/comprueban ${activos.length} activos)` : `(se crearía con ${activos.length} activos)`}: ${activos.join(',')}; mensaje «${mensaje.replace(/\n/g, ' / ')}»` +
        (t.chat_externo ? `; y el chat antiguo ${t.chat_externo}` : '') + dato
      await resolver('pendiente', 'Ensayo (no se ha escrito nada).', ensayo)
      return 'ensayo'
    }
    const chat = t.chat_externo
    for (const e of t.empresas) await b.llamar('crm.company.update', { id: e, fields: { [campo!]: t.accion === 'marcar' ? '1' : '0' } })
    // Se apunta ya que el campo está puesto: si algo falla después, «quitar» sabrá que hay que quitarlo.
    await resolver('pendiente', 'Campo puesto.', null, empresa)
    if (!t.mensajeado && activos.length) {
      // El chat común: se crea la primera vez y después solo se añade a los activos que falten (los que ya están, no cambian).
      if (!comun) {
        const r = await b.llamar('im.chat.add', { TYPE: 'CHAT', TITLE: TITULO_CHAT_COMUN, DESCRIPTION: 'Avisos de Sumied: clientes suspendidos por impago y reactivados.', USERS: activos.map(Number) })
        const nuevo = String(r?.result ?? '')
        if (!/^[0-9]+$/.test(nuevo)) throw new Error('Bitrix24 no ha devuelto el chat común')
        // El chat ya existe en Bitrix24 (no se borra nada): apuntarlo se intenta dos veces antes de rendirse.
        let puesto: unknown = null; let ep: { message: string } | null = null
        for (let i = 0; i < 2 && (i === 0 || ep); i++) ({ data: puesto, error: ep } = await db.rpc('conta_bitrix_suspension_chat_comun_poner', { p_cuenta: t.account_id, p_chat: nuevo }))
        if (ep) throw new Error(`Chat común creado (${nuevo}) pero sin apuntar: ${ep.message}`.slice(0, 200))
        // Si otra pasada lo creó antes, ese es el bueno (el nuevo queda con los mismos activos y sin uso).
        comun = typeof puesto === 'string' && /^[0-9]+$/.test(puesto) ? puesto : nuevo
      } else {
        // Añadir a los activos que falten. Si Bitrix24 se queja (p. ej. porque ya están todos), no se pierde el aviso.
        try { await b.llamar('im.chat.user.add', { CHAT_ID: Number(comun), USERS: activos.map(Number) }) }
        catch (e) { console.error('[conta-bitrix-suspension] im.chat.user.add:', e instanceof Error ? e.message : String(e)) }
      }
      permisos.chatComun = comun
    }
    if (!t.comentado) {
      await b.llamar('crm.timeline.comment.add', { fields: { ENTITY_ID: Number(empresa), ENTITY_TYPE: 'company', COMMENT: fin } })
      await resolver('pendiente', 'Comentado.', null, null, null, 'comentado')
    }
    if (!t.mensajeado) {
      // Primero el chat antiguo del cliente (si lo hay), después el común. Si falla el común, el reintento repite el aviso en el antiguo (solo los 6 de hoy): mejor repetido que perdido.
      if (chat) await b.llamar('im.message.add', { CHAT_ID: Number(chat), MESSAGE: fin })
      if (comun && activos.length) await b.llamar('im.message.add', { CHAT_ID: Number(comun), MESSAGE: mensaje })
      await resolver('pendiente', 'Mensaje enviado.', null, null, null, 'mensajeado')
    }
    const sinChat = !comun || !activos.length ? ' Sin aviso en el chat: no había nadie activo a quien avisar.' : ''
    await resolver('hecho', (t.accion === 'marcar' ? 'Marcado en Bitrix24.' : 'Marca quitada en Bitrix24.') + sinChat, null, empresa, chat)
    return 'hecho'
  } catch (e) {
    try { await resolver('error', e instanceof Error ? e.message : String(e)) } catch (e2) { console.error('[conta-bitrix-suspension] no se pudo apuntar el error:', e2 instanceof Error ? e2.message : String(e2)) }
    return 'error'
  }
}

const hostDe = (u: string | null | undefined) => { try { return new URL((u ?? '').trim()).host.toLowerCase() } catch { return '' } }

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
    // Las dos direcciones tienen que ser del portal de QBO: ninguna otra se llama.
    if (!c || !leer || hostDe(leer) !== PORTAL_QBO) { salida.sin_conexion = (salida.sin_conexion ?? 0) + 1; continue }
    const r = await trabajar(db, t, leer, hostDe(c.url) === PORTAL_QBO ? c.url : null, c.actualizar)
    salida[r] = (salida[r] ?? 0) + 1
  }
  return json(200, { estado: 'ok', ...salida })
})
