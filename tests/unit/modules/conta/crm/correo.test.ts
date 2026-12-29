// tests/unit/modules/conta/crm/correo.test.ts
//
// CW2 · CRM · El Gmail de cada persona: los permisos, la lectura de un mensaje de Gmail (con la forma de
// users.messages.get, format=metadata), las direcciones, el asunto de la respuesta, el correo entero en su hilo y
// qué se repite. Direcciones inventadas (T11: example.com / example.org). El correo entero se comprueba
// decodificándolo con Buffer de Node, otra implementación que la nuestra.

import { describe, expect, it } from 'vitest'
import {
  acceso, asuntoRespuesta, cambiarCodigo, correoEntero, direcciones, listaDirecciones, leerMensaje, nombreDe, paginaDeGoogle, PERMISO_ENVIAR, PERMISO_LEER,
  otraCuenta, permisosBastan, proximoIntento, sePuedeRepetir, type MensajeGmail,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/correo'

const CRED = { clientId: 'id-inventado.apps.googleusercontent.com', clave: 'clave-inventada' }
const YO = 'asesora@despacho.example.com'

function mensaje(cab: Record<string, string>, extra: Partial<MensajeGmail> = {}): MensajeGmail {
  return {
    id: '18c0000000000001', threadId: '18c0000000000000', snippet: 'Hola, os mando la documentaci&oacute;n &amp; el DNI', internalDate: '1765440000000',
    labelIds: ['INBOX', 'UNREAD'],
    payload: { headers: Object.entries(cab).map(([name, value]) => ({ name, value })) },
    ...extra,
  }
}

describe('los permisos de Google', () => {
  it('la página pide leer y enviar, sin conexión y con el correo de la persona', () => {
    const u = new URL(paginaDeGoogle(CRED, 'https://x.supabase.co/functions/v1/conta-crm-correo-gmail', 'a'.repeat(64), YO))
    expect(u.searchParams.get('scope')).toBe(`${PERMISO_LEER} ${PERMISO_ENVIAR}`)
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('login_hint')).toBe(YO)
  })
  it('sin leer o sin enviar no vale, y lo dice', () => {
    expect(permisosBastan(`${PERMISO_LEER} ${PERMISO_ENVIAR}`)).toBeNull()
    expect(permisosBastan(PERMISO_ENVIAR)).toMatch(/Ver tus mensajes/)
    expect(permisosBastan(PERMISO_LEER)).toMatch(/Enviar correo/)
    expect(permisosBastan('')).toMatch(/Ver tus mensajes/)
  })
  it('cambiar el código: sin los dos permisos o sin el que dura, fallo de permiso', async () => {
    const f = (r: unknown, status = 200) => async () => new Response(JSON.stringify(r), { status })
    await expect(cambiarCodigo(f({ access_token: 'a', refresh_token: 'r', scope: PERMISO_ENVIAR }), CRED, 'c', 'v')).rejects.toMatchObject({ tipo: 'permiso' })
    await expect(cambiarCodigo(f({ access_token: 'a', scope: `${PERMISO_LEER} ${PERMISO_ENVIAR}` }), CRED, 'c', 'v')).rejects.toMatchObject({ tipo: 'permiso' })
    await expect(cambiarCodigo(f({ error: 'invalid_client' }, 401), CRED, 'c', 'v')).rejects.toMatchObject({ tipo: 'otro' })
    expect(await cambiarCodigo(f({ access_token: 'a', refresh_token: 'r', scope: `${PERMISO_ENVIAR} ${PERMISO_LEER}` }), CRED, 'c', 'v'))
      .toEqual({ renovacion: 'r', acceso: 'a', borradores: false })
  })
  it('un permiso retirado es «permiso» (hay que reconectar); otro fallo, no', async () => {
    const f = (r: unknown, status: number) => async () => new Response(JSON.stringify(r), { status })
    await expect(acceso(f({ error: 'invalid_grant' }, 400), CRED, 'r')).rejects.toMatchObject({ tipo: 'permiso' })
    await expect(acceso(f({ error: 'internal_failure' }, 500), CRED, 'r')).rejects.toMatchObject({ tipo: 'otro' })
    expect(await acceso(f({ access_token: 'nuevo' }, 200), CRED, 'r')).toBe('nuevo')
  })
})

describe('volver a autorizar un buzón compartido', () => {
  it('solo con su misma cuenta', () => {
    expect(otraCuenta(true, 'comun@example.org', 'Comun@example.org')).toBeNull()
    expect(otraCuenta(true, null, 'x@example.org')).toBeNull()
    expect(otraCuenta(false, 'yo@example.org', 'x@example.org')).toBeNull()
    expect(otraCuenta(true, 'comun@example.org', 'x@example.org')).toMatch(/No se ha cambiado nada/)
  })
})

describe('leer un mensaje de Gmail', () => {
  it('las direcciones de una cabecera, en minúsculas y sin repetir', () => {
    expect(direcciones('"Cliente, Uno" <Uno@Example.org>, dos@example.org, uno@example.org')).toEqual(['uno@example.org', 'dos@example.org'])
    expect(direcciones(null)).toEqual([])
  })
  it('lo que entra: quien escribe es el contacto; el Message-ID es la clave', () => {
    const m = leerMensaje(mensaje({ From: 'Cliente Uno <uno@example.org>', To: YO, Subject: 'Renta 2026', 'Message-ID': '<abc@example.org>' }), YO)!
    expect(m).toMatchObject({ id: 'abc@example.org', gmail_id: '18c0000000000001', hilo: '18c0000000000000', direccion: 'entrada',
      de: 'uno@example.org', contactos: ['uno@example.org'], asunto: 'Renta 2026', referencias: '<abc@example.org>' })
    expect(m.texto).toBe('Hola, os mando la documentaci&oacute;n & el DNI')
    expect(m.ts).toBe(new Date(1765440000000).toISOString())
  })
  it('lo que sale: los destinatarios (To y Cc) son los contactos, sin el propio buzón', () => {
    const m = leerMensaje(mensaje({ From: `Asesora <${YO.toUpperCase()}>`, To: 'uno@example.org', Cc: `${YO}, dos@example.org`, 'Message-ID': '<x@mail.gmail.com>' },
      { labelIds: ['SENT'] }), YO)!
    expect(m.direccion).toBe('salida')
    expect(m.contactos).toEqual(['uno@example.org', 'dos@example.org'])
  })
  it('borradores, spam, papelera y chats no entran', () => {
    for (const l of ['DRAFT', 'SPAM', 'TRASH', 'CHAT']) expect(leerMensaje(mensaje({ From: 'uno@example.org' }, { labelIds: [l] }), YO)).toBeNull()
  })
  it('sin Message-ID, una clave propia de ese buzón; un correo de uno mismo a uno mismo no tiene contacto', () => {
    expect(leerMensaje(mensaje({ From: 'uno@example.org' }), YO)!.id).toBe(`gmail:${YO}:18c0000000000001`)
    expect(leerMensaje(mensaje({ From: YO, To: YO }), YO)!.contactos).toEqual([])
  })
  it('las referencias siguen la cadena del hilo', () => {
    const m = leerMensaje(mensaje({ From: 'uno@example.org', References: '<a@example.org>', 'Message-ID': '<b@example.org>' }), YO)!
    expect(m.referencias).toBe('<a@example.org> <b@example.org>')
  })
})

describe('CW4 · buzón compartido: por dónde llega, quién firma y lo masivo', () => {
  const COMUN = 'contacto@despacho.example.com'
  const ALTAS = 'altas@despacho.example.com'
  it('lo que entra por un alias del despacho: «nuestras» empieza por el alias (con regla), luego Delivered-To', () => {
    const m = leerMensaje(mensaje({ From: '"Pérez, Ana" <ana@example.org>', To: `Altas <${ALTAS}>, otro@example.org`, 'Delivered-To': COMUN }), COMUN, [ALTAS])!
    expect(m.direccion).toBe('entrada')
    expect(m.contactos).toEqual(['ana@example.org'])
    expect(m.nuestras).toEqual([ALTAS, COMUN, 'otro@example.org'])
    expect(m.nombre).toBe('Pérez, Ana')
    expect(m.masivo).toBe(false)
  })
  it('lo que sale desde un alias del despacho: es salida, sin el alias como contacto, y «nuestras» es el alias', () => {
    const m = leerMensaje(mensaje({ From: ALTAS, To: 'ana@example.org', Cc: ALTAS }), COMUN, [ALTAS])!
    expect(m).toMatchObject({ direccion: 'salida', contactos: ['ana@example.org'], nuestras: [ALTAS], nombre: null })
  })
  it('el nombre de la cabecera From', () => {
    expect(nombreDe('Ana Pérez <ana@example.org>')).toBe('Ana Pérez')
    expect(nombreDe('ana@example.org')).toBeNull()
    expect(nombreDe('<ana@example.org>')).toBeNull()
  })
  it('masivo: listas, boletines, avisos automáticos, remitentes que no contestan y promociones', () => {
    const masivo = (cab: Record<string, string>, labelIds?: string[]) =>
      leerMensaje(mensaje({ From: 'tienda@example.org', To: COMUN, ...cab }, labelIds ? { labelIds } : {}), COMUN)!.masivo
    expect(masivo({ 'List-Unsubscribe': '<mailto:baja@example.org>' })).toBe(true)
    expect(masivo({ 'List-Id': 'ofertas.example.org' })).toBe(true)
    expect(masivo({ Precedence: 'bulk' })).toBe(true)
    expect(masivo({ 'Auto-Submitted': 'auto-generated' })).toBe(true)
    expect(masivo({ 'Auto-Submitted': 'no' })).toBe(false)
    expect(masivo({ From: 'no-reply@example.org' })).toBe(true)
    expect(masivo({ From: 'Notificaciones <notificaciones@example.org>' })).toBe(true)
    expect(masivo({}, ['INBOX', 'CATEGORY_PROMOTIONS'])).toBe(true)
    expect(masivo({}, ['INBOX', 'CATEGORY_PERSONAL'])).toBe(false)
    expect(masivo({ From: 'noelia@example.org' })).toBe(false)
  })
  it('CW5 · «noreply» en cualquier sitio antes de la @, y no en el dominio', () => {
    const masivo = (from: string) => leerMensaje(mensaje({ From: from, To: COMUN }), COMUN)!.masivo
    expect(masivo('The Workspace Team <workspace-noreply@example.com>')).toBe(true)
    expect(masivo('avisos.do-not-reply@example.com')).toBe(true)
    expect(masivo('ana@noreply.example.com')).toBe(false)
    expect(masivo('reynoso@example.com')).toBe(false)
  })
})

describe('contestar', () => {
  it('el asunto lleva «Re:» una sola vez', () => {
    expect(asuntoRespuesta('Renta 2026')).toBe('Re: Renta 2026')
    expect(asuntoRespuesta('RE: Renta 2026')).toBe('RE: Renta 2026')
    expect(asuntoRespuesta('')).toBe('(sin asunto)')
  })
  it('el correo entero va en el hilo y el texto llega igual (UTF-8)', () => {
    const raw = correoEntero({
      desde: YO, desdeNombre: null, para: 'uno@example.org', asunto: 'Re: Declaración', texto: 'Hola,\n\nYa está: ñ, €, <b>.',
      enRespuestaA: 'abc@example.org', referencias: '<abc@example.org>', clave: '00000000-0000-0000-0000-000000000001',
    })
    expect(raw).toContain('In-Reply-To: <abc@example.org>')
    expect(raw).toContain('References: <abc@example.org>')
    expect(raw).toContain('Message-ID: <crm-00000000-0000-0000-0000-000000000001@sumied.com>')
    expect(raw).toMatch(/^Subject: =\?UTF-8\?B\?/m)
    const partes = raw.split(/\r\n\r\n/)
    const texto = Buffer.from(partes[2].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8')
    expect(texto).toBe('Hola,\n\nYa está: ñ, €, <b>.')
    const html = Buffer.from(partes[3].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8')
    expect(html).toContain('&lt;b&gt;')
  })
  it('CRM P4 · con copias: Cc y Bcc limpios; sin copias, ninguna de las dos cabeceras', () => {
    const base = { desde: YO, desdeNombre: null, para: 'uno@example.org', asunto: 'Hola', texto: 'x', enRespuestaA: null, referencias: null, clave: 'k' }
    const raw = correoEntero({ ...base, cc: ['Dos@Example.org', 'dos@example.org', 'no es correo'], cco: ['oculta@example.org'] })
    expect(raw).toMatch(/^Cc: dos@example\.org$/m)
    expect(raw).toMatch(/^Bcc: oculta@example\.org$/m)
    expect(raw.indexOf('Cc: ')).toBeLessThan(raw.indexOf('Subject: '))
    const sin = correoEntero({ ...base, cc: [], cco: null })
    expect(sin).not.toMatch(/^(Cc|Bcc): /m)
    expect(listaDirecciones([' a@b.es ', 'c@d.es', 'A@B.ES'])).toBe('a@b.es, c@d.es')
    expect(listaDirecciones(null)).toBe('')
  })
  it('sin nada a lo que contestar, sin In-Reply-To', () => {
    const raw = correoEntero({ desde: YO, desdeNombre: null, para: 'uno@example.org', asunto: 'Hola', texto: 'x', enRespuestaA: null, referencias: null, clave: 'k' })
    expect(raw).not.toContain('In-Reply-To')
    expect(raw).not.toContain('References')
  })
  it('se repite un límite o un fallo de Gmail; un permiso retirado no; y hay un último intento', () => {
    expect(sePuedeRepetir('limite')).toBe(true)
    expect(sePuedeRepetir('otro')).toBe(true)
    expect(sePuedeRepetir('permiso')).toBe(false)
    const t0 = new Date('2026-12-11T10:00:00Z')
    expect(proximoIntento(0, t0)?.toISOString()).toBe('2026-12-11T10:01:00.000Z')
    expect(proximoIntento(5, t0)).toBeNull()
  })
})
