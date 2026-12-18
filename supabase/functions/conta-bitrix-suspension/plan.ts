// supabase/functions/conta-bitrix-suspension/plan.ts
//
// SUS3 · Reflejar en Bitrix24 al cliente suspendido. Lo que se decide sin llamar a nadie (lo prueban las unitarias:
// tests/unit/conta/sus3/plan.test.ts). Excepción a «Bitrix24 solo lectura», aprobada por Julio (14 y 18/12/2026) SOLO para
// esto y con las 9 reglas: nunca se borra, primero en seco, con interruptor.
//
//   · puedeEscribir: la guarda. Solo salen CUATRO escrituras: poner o quitar el campo «Suspendido» de la empresa (ese campo y
//     ningún otro), un comentario en su línea de tiempo, crear el chat «Cobros · …» y escribir en un chat que creó Sumied.
//     Ningún método de borrar existe aquí. Y solo en el portal de QBO.
//   · quienVaEnElChat: los que llevan a ese cliente; si no se sabe, todos los activos (con actividad en los últimos 60 días).
//   · los textos, en frases de oficina.

export const PORTAL_QBO = 'crm.asesoriaqbo.es'
/** Un usuario sin actividad en más de estos días no entra en el chat de «todos». */
export const DIAS_ACTIVO = 60
export const PREFIJO_CHAT = 'Cobros · '
/** El chat común (Julio, 18/12): uno solo, con todos los activos, donde cae el aviso de cada suspensión y reactivación. */
export const TITULO_CHAT_COMUN = 'Cobros'

/** Lo que solo lee. */
export const METODOS_DE_LECTURA = ['crm.company.get', 'user.get', 'crm.company.userfield.list'] as const

export interface Permisos { campoUf: string | null; empresas: string[]; chats: string[]; chatComun?: string | null }

const entero = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : typeof v === 'string' && /^[0-9]{1,18}$/.test(v) ? v : null)

/** ¿Puede salir esta llamada? Todo pasa por aquí antes de fetch. */
export function puedeEscribir(metodo: string, cuerpo: Record<string, unknown>, p: Permisos): { ok: true } | { ok: false; porque: string } {
  const f = (cuerpo.fields && typeof cuerpo.fields === 'object' ? cuerpo.fields : {}) as Record<string, unknown>
  switch (metodo) {
    case 'crm.company.update': {
      const id = entero(cuerpo.id)
      if (!id || !p.empresas.includes(id)) return { ok: false, porque: 'la empresa no es la del cliente suspendido' }
      const claves = Object.keys(f)
      if (!p.campoUf || claves.length !== 1 || claves[0] !== p.campoUf) return { ok: false, porque: 'solo se escribe el campo «Suspendido»' }
      if (f[p.campoUf] !== '1' && f[p.campoUf] !== '0') return { ok: false, porque: 'el campo solo vale 1 o 0' }
      return { ok: true }
    }
    case 'crm.timeline.comment.add': {
      const id = entero(f.ENTITY_ID)
      if (String(f.ENTITY_TYPE ?? '').toLowerCase() !== 'company' || !id || !p.empresas.includes(id)) return { ok: false, porque: 'el comentario no es de la empresa del cliente' }
      return { ok: true }
    }
    case 'im.chat.add':
      if (typeof cuerpo.TITLE !== 'string' || (cuerpo.TITLE !== TITULO_CHAT_COMUN && !cuerpo.TITLE.startsWith(PREFIJO_CHAT))) return { ok: false, porque: 'el chat tiene que llamarse «Cobros»' }
      return { ok: true }
    case 'im.chat.user.add': {
      // Solo se añade gente al chat común (nunca a otro) y solo a quien Bitrix24 da como activo (ids numéricos).
      const id = entero(cuerpo.CHAT_ID)
      if (!id || !p.chatComun || id !== p.chatComun) return { ok: false, porque: 'solo se añade gente al chat común «Cobros»' }
      if (!Array.isArray(cuerpo.USERS) || cuerpo.USERS.length === 0 || cuerpo.USERS.some((x) => !entero(x))) return { ok: false, porque: 'la lista de personas no es válida' }
      return { ok: true }
    }
    case 'im.message.add': {
      const id = entero(cuerpo.CHAT_ID)
      if (!id || !(p.chats.includes(id) || id === p.chatComun)) return { ok: false, porque: 'ese chat no lo creó Sumied' }
      return { ok: true }
    }
    default:
      return { ok: false, porque: `${metodo} no está permitido` }
  }
}

export interface UsuarioBitrix { ID?: unknown; ACTIVE?: unknown; LAST_ACTIVITY_DATE?: unknown; LAST_LOGIN?: unknown; USER_TYPE?: unknown; EXTERNAL_AUTH_ID?: unknown }

const esActivo = (u: UsuarioBitrix, hoy: Date) => {
  // Solo empleados: nunca extranet, bots, usuarios de correo ni de líneas abiertas (los clientes).
  if (u.USER_TYPE !== undefined && u.USER_TYPE !== 'employee') return false
  if (typeof u.EXTERNAL_AUTH_ID === 'string' && u.EXTERNAL_AUTH_ID !== '') return false
  if (u.ACTIVE !== true && u.ACTIVE !== 'Y' && u.ACTIVE !== 'true' && u.ACTIVE !== 1) return false
  // La última actividad; si Bitrix24 no la da, el último acceso. Sin ninguna de las dos, no se sabe y no entra.
  const f = typeof u.LAST_ACTIVITY_DATE === 'string' && u.LAST_ACTIVITY_DATE ? u.LAST_ACTIVITY_DATE : typeof u.LAST_LOGIN === 'string' ? u.LAST_LOGIN : ''
  const t = f ? Date.parse(f) : NaN
  return Number.isFinite(t) && hoy.getTime() - t <= DIAS_ACTIVO * 86_400_000
}

/**
 * Quién entra en el chat (Julio, 18/12): los que llevan a ese cliente (hoy, el responsable de la empresa en Bitrix24, si está
 * activo); si no se sabe, todos los activos. Ids de Bitrix24, sin repetir.
 */
/** Para el ensayo: qué ha devuelto Bitrix24, en cifras (sin nombres), para entender por qué entra quien entra. */
export function resumenDeUsuarios(usuarios: UsuarioBitrix[], hoy: Date): string {
  const conActividad = usuarios.filter((u) => (typeof u.LAST_ACTIVITY_DATE === 'string' && u.LAST_ACTIVITY_DATE) || (typeof u.LAST_LOGIN === 'string' && u.LAST_LOGIN)).length
  const tipos = [...new Set(usuarios.map((u) => String(u.USER_TYPE ?? '(sin tipo)')))].join('/')
  return `Bitrix24 devolvió ${usuarios.length} usuarios (tipos ${tipos}), ${conActividad} con fecha de actividad, ${usuarios.filter((u) => esActivo(u, hoy)).length} activos en ${DIAS_ACTIVO} días`
}

/** Todos los activos (empleados con actividad en 60 días): los del chat común. */
export function idsActivos(usuarios: UsuarioBitrix[], hoy: Date): string[] {
  return [...new Set(usuarios.filter((u) => esActivo(u, hoy)).map((u) => entero(u.ID)).filter((x): x is string => !!x))]
}

/** El @ al responsable de la empresa, si es uno de los activos (formato de mención de Bitrix24). null si no se sabe. */
export function mencionDelResponsable(responsableId: unknown, usuarios: UsuarioBitrix[], hoy: Date): { id: string; texto: string } | null {
  const r = entero(responsableId)
  if (!r || r === '0') return null
  const u = usuarios.find((x) => entero(x.ID) === r) as (UsuarioBitrix & { NAME?: unknown; LAST_NAME?: unknown }) | undefined
  if (!u || !esActivo(u, hoy)) return null
  const nombre = [u.NAME, u.LAST_NAME].filter((x): x is string => typeof x === 'string' && x !== '').join(' ').replace(/[\[\]]/g, '').trim() || `usuario ${r}`
  return { id: r, texto: `[USER=${r}]${nombre}[/USER]` }
}

/** El mensaje del chat común: el cliente, lo ocurrido y @ al responsable. */
export function textoDelChatComun(cliente: string, aviso: string, mencion: { texto: string } | null): string {
  return `[B]${cliente.replace(/[\[\]]/g, '')}[/B]\n${aviso}${mencion ? `\nResponsable: ${mencion.texto}` : ''}`
}

export function quienVaEnElChat(responsableId: unknown, usuarios: UsuarioBitrix[], hoy: Date): { ids: string[]; porque: 'responsable' | 'todos' } {
  const r = entero(responsableId)
  if (r && r !== '0') {
    const u = usuarios.find((x) => entero(x.ID) === r)
    // Si Bitrix24 no lo devuelve en la lista de activos (o no se sabe su actividad), se cuenta como no activo.
    if (u && esActivo(u, hoy)) return { ids: [r], porque: 'responsable' }
  }
  const ids = [...new Set(usuarios.filter((u) => esActivo(u, hoy)).map((u) => entero(u.ID)).filter((x): x is string => !!x))]
  return { ids, porque: 'todos' }
}

const euros = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`
const dia = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' })

export const tituloDelChat = (cliente: string) => `${PREFIJO_CHAT}${cliente}`.slice(0, 100)

export function textoDeMarcar(d: { cliente: string; deudaCent: number; desde: string }): string {
  return `🔴 SUSPENDIDO por impago desde el ${dia(d.desde)}. Debe ${euros(d.deudaCent)}. Lo lleva Sumied: al pagar, esta marca se quita sola.`
}

export function textoDeQuitar(d: { cliente: string; como: string | null; motivo: string | null; cuando: string }): string {
  if (d.como === 'a_mano') return `🟢 Suspensión levantada a mano el ${dia(d.cuando)}${d.motivo ? `. Motivo: ${d.motivo.slice(0, 300)}` : ''}.`
  return `✅ REACTIVADO el ${dia(d.cuando)}: ha pagado todo lo vencido. Ya no está suspendido.`
}
