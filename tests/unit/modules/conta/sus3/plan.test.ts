import { describe, expect, it } from 'vitest'
import { idsActivos, mencionDelResponsable, puedeEscribir, quienVaEnElChat, textoDelChatComun, TITULO_CHAT_COMUN, resumenDeUsuarios, textoDeMarcar, textoDeQuitar, tituloDelChat } from '../../../../../supabase/functions/conta-bitrix-suspension/plan'

const permisos = { campoUf: 'UF_CRM_SUSPENDIDO', empresas: ['1495'], chats: ['77'] }
const hoy = new Date('2026-12-18T12:00:00Z')

describe('SUS3 · la guarda de lo que se escribe en Bitrix24', () => {
  it('deja poner y quitar el campo, y nada más en la empresa', () => {
    expect(puedeEscribir('crm.company.update', { id: '1495', fields: { UF_CRM_SUSPENDIDO: '1' } }, permisos).ok).toBe(true)
    expect(puedeEscribir('crm.company.update', { id: 1495, fields: { UF_CRM_SUSPENDIDO: '0' } }, permisos).ok).toBe(true)
    expect(puedeEscribir('crm.company.update', { id: '1495', fields: { UF_CRM_SUSPENDIDO: '1', TITLE: 'x' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('crm.company.update', { id: '1495', fields: { TITLE: 'x' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('crm.company.update', { id: '1495', fields: { UF_CRM_SUSPENDIDO: 'Y' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('crm.company.update', { id: '999', fields: { UF_CRM_SUSPENDIDO: '1' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('crm.company.update', { id: '1495', fields: { UF_CRM_SUSPENDIDO: '1' } }, { ...permisos, campoUf: null }).ok).toBe(false)
  })
  it('solo comenta en la empresa del cliente y solo escribe en chats de Sumied', () => {
    expect(puedeEscribir('crm.timeline.comment.add', { fields: { ENTITY_ID: 1495, ENTITY_TYPE: 'company', COMMENT: 'x' } }, permisos).ok).toBe(true)
    expect(puedeEscribir('crm.timeline.comment.add', { fields: { ENTITY_ID: 1, ENTITY_TYPE: 'company', COMMENT: 'x' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('crm.timeline.comment.add', { fields: { ENTITY_ID: 1495, ENTITY_TYPE: 'deal', COMMENT: 'x' } }, permisos).ok).toBe(false)
    expect(puedeEscribir('im.chat.add', { TITLE: tituloDelChat('Ana'), USERS: [1] }, permisos).ok).toBe(true)
    expect(puedeEscribir('im.chat.add', { TITLE: 'Otro', USERS: [1] }, permisos).ok).toBe(false)
    expect(puedeEscribir('im.message.add', { CHAT_ID: 77, MESSAGE: 'x' }, permisos).ok).toBe(true)
    expect(puedeEscribir('im.message.add', { CHAT_ID: 78, MESSAGE: 'x' }, permisos).ok).toBe(false)
  })
  it('no existe ningún método de borrar ni de otra cosa', () => {
    for (const m of ['crm.company.delete', 'crm.timeline.comment.delete', 'im.chat.delete', 'im.chat.leave', 'imopenlines.session.finish', 'crm.contact.update', 'user.update'])
      expect(puedeEscribir(m, { id: '1495' }, permisos).ok).toBe(false)
  })
})

describe('SUS3 · quién va en el chat', () => {
  const u = (id: number, activo = true, dias = 1) => ({ ID: String(id), ACTIVE: activo, LAST_ACTIVITY_DATE: new Date(hoy.getTime() - dias * 86_400_000).toISOString() })
  it('con responsable activo, solo él', () => {
    expect(quienVaEnElChat('5', [u(5), u(6)], hoy)).toEqual({ ids: ['5'], porque: 'responsable' })
  })
  it('sin responsable, todos los activos y no los que llevan meses sin entrar', () => {
    expect(quienVaEnElChat(null, [u(1), u(2, true, 200), u(3, false), u(4, true, 59)], hoy)).toEqual({ ids: ['1', '4'], porque: 'todos' })
  })
  it('nunca entran los que no son empleados (extranet, bots, correo, líneas abiertas)', () => {
    const e = (id: number, tipo: string, ext?: string) => ({ ...u(id), USER_TYPE: tipo, EXTERNAL_AUTH_ID: ext })
    expect(quienVaEnElChat(null, [e(1, 'employee'), e(2, 'extranet'), e(3, 'email'), e(4, 'employee', 'imconnector'), e(5, 'bot')], hoy)).toEqual({ ids: ['1'], porque: 'todos' })
  })
  it('sin última actividad usa el último acceso; sin ninguno de los dos, no entra', () => {
    const l = (id: number, dias: number) => ({ ID: String(id), ACTIVE: true, LAST_LOGIN: new Date(hoy.getTime() - dias * 86_400_000).toISOString() })
    expect(quienVaEnElChat(null, [l(1, 3), l(2, 300), { ID: '3', ACTIVE: true }], hoy)).toEqual({ ids: ['1'], porque: 'todos' })
    expect(resumenDeUsuarios([l(1, 3), { ID: '3', ACTIVE: true, USER_TYPE: 'employee' }], hoy)).toContain('2 usuarios')
  })
  it('con responsable inactivo, pasa a todos los activos', () => {
    expect(quienVaEnElChat('2', [u(1), u(2, true, 400)], hoy)).toEqual({ ids: ['1'], porque: 'todos' })
  })
})

describe('SUS3 · los textos', () => {
  it('dicen deuda y fecha en español', () => {
    expect(textoDeMarcar({ cliente: 'Ana', deudaCent: 12345, desde: '2026-12-19T09:00:00Z' })).toContain('123,45 €')
    expect(textoDeQuitar({ cliente: 'Ana', como: 'pago', motivo: null, cuando: '2026-12-20T09:00:00Z' })).toContain('REACTIVADO')
    expect(textoDeQuitar({ cliente: 'Ana', como: 'a_mano', motivo: 'Promesa firmada', cuando: '2026-12-20T09:00:00Z' })).toContain('Promesa firmada')
  })
})

describe('SUS4 · el chat común «Cobros»', () => {
  const comun = { campoUf: 'UF_CRM_SUSPENDIDO', empresas: ['1495'], chats: [], chatComun: '90' }
  const u = (id: number, nombre: string, dias = 1) => ({ ID: String(id), NAME: nombre, LAST_NAME: 'Prueba', ACTIVE: true, USER_TYPE: 'employee', LAST_ACTIVITY_DATE: new Date(hoy.getTime() - dias * 86_400_000).toISOString() })
  it('se crea con el título «Cobros» y solo se añade gente a ese chat', () => {
    expect(puedeEscribir('im.chat.add', { TITLE: TITULO_CHAT_COMUN, USERS: [1] }, permisos).ok).toBe(true)
    expect(puedeEscribir('im.chat.user.add', { CHAT_ID: 90, USERS: [1, 2] }, comun).ok).toBe(true)
    expect(puedeEscribir('im.chat.user.add', { CHAT_ID: 91, USERS: [1] }, comun).ok).toBe(false)
    expect(puedeEscribir('im.chat.user.add', { CHAT_ID: 90, USERS: [] }, comun).ok).toBe(false)
    expect(puedeEscribir('im.chat.user.add', { CHAT_ID: 90, USERS: ['x'] }, comun).ok).toBe(false)
    expect(puedeEscribir('im.chat.user.add', { CHAT_ID: 90, USERS: [1] }, permisos).ok).toBe(false)
    expect(puedeEscribir('im.chat.user.delete', { CHAT_ID: 90, USER_ID: 1 }, comun).ok).toBe(false)
    expect(puedeEscribir('im.message.add', { CHAT_ID: 90, MESSAGE: 'x' }, comun).ok).toBe(true)
  })
  it('entran todos los activos en 60 días, sin repetir y sin externos', () => {
    expect(idsActivos([u(1, 'A'), u(2, 'B', 200), { ...u(3, 'C'), USER_TYPE: 'extranet' }, u(1, 'A')], hoy)).toEqual(['1'])
  })
  it('el aviso lleva el cliente y @ al responsable activo', () => {
    const m = mencionDelResponsable('5', [u(5, 'Marta'), u(6, 'Luis')], hoy)
    expect(m?.texto).toBe('[USER=5]Marta Prueba[/USER]')
    const t = textoDelChatComun('Ana [X]', '🔴 SUSPENDIDO', m)
    expect(t).toContain('[B]Ana X[/B]')
    expect(t).toContain('[USER=5]')
    expect(textoDelChatComun('Ana', 'x', mencionDelResponsable('9', [u(5, 'Marta')], hoy))).not.toContain('Responsable')
    expect(mencionDelResponsable('5', [u(5, 'Marta', 400)], hoy)).toBeNull()
  })
})
