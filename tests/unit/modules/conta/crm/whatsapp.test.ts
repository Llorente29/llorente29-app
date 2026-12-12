// tests/unit/modules/conta/crm/whatsapp.test.ts
//
// CW1 · CRM · WhatsApp: la firma de Meta, el teléfono, la lectura del aviso, la ventana de 24 h y qué se repite.
// Datos inventados (T11): números 34600000000…, ids de ejemplo y una clave de prueba. Los avisos tienen la forma de la
// documentación de Meta (Cloud API, webhooks «messages»: metadata.phone_number_id, contacts, messages, statuses). La
// firma esperada se calcula con createHmac de Node, otra implementación: si la nuestra se equivoca, no coinciden.

import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  cuerpoDeEnvio, firmaMetaValida, leerAvisoMeta, normalizarTelefono, proximoIntentoEnvio, retoDeAlta, sePuedeRepetir, ventanaAbierta,
} from '../../../../../supabase/functions/conta-crm-wa-webhook/whatsapp'

const SECRETO = 'clave-de-app-de-prueba-inventada'
const firmar = (cuerpo: string, secreto = SECRETO) => 'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex')

const aviso = (value: Record<string, unknown>) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: '100000000000000', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '15550000000', phone_number_id: '200000000000000' }, ...value } }] }],
})

describe('firma de Meta', () => {
  const cuerpo = JSON.stringify(aviso({ messages: [] }))
  it('acepta la firma buena, también con mayúsculas', async () => {
    expect(await firmaMetaValida({ cuerpo, cabecera: firmar(cuerpo), secreto: SECRETO })).toEqual({ ok: true })
    expect(await firmaMetaValida({ cuerpo, cabecera: firmar(cuerpo).toUpperCase().replace('SHA256=', 'sha256='), secreto: SECRETO })).toEqual({ ok: true })
  })
  it('rechaza otro cuerpo, otra clave, sin firma o sin clave', async () => {
    expect(await firmaMetaValida({ cuerpo: cuerpo + ' ', cabecera: firmar(cuerpo), secreto: SECRETO })).toEqual({ ok: false, porque: 'firma_mala' })
    expect(await firmaMetaValida({ cuerpo, cabecera: firmar(cuerpo, 'otra'), secreto: SECRETO })).toEqual({ ok: false, porque: 'firma_mala' })
    expect(await firmaMetaValida({ cuerpo, cabecera: 'sha1=abc', secreto: SECRETO })).toEqual({ ok: false, porque: 'firma_mala' })
    expect(await firmaMetaValida({ cuerpo, cabecera: null, secreto: SECRETO })).toEqual({ ok: false, porque: 'sin_firma' })
    expect(await firmaMetaValida({ cuerpo, cabecera: firmar(cuerpo), secreto: null })).toEqual({ ok: false, porque: 'sin_secreto' })
  })
  it('firma los bytes tal cual (acentos y emojis)', async () => {
    const c = JSON.stringify(aviso({ messages: [{ from: '34600000000', id: 'wamid.A', timestamp: '1765390000', type: 'text', text: { body: 'Hola, ¿qué tal? 👋' } }] }))
    expect(await firmaMetaValida({ cuerpo: new TextEncoder().encode(c), cabecera: firmar(c), secreto: SECRETO })).toEqual({ ok: true })
  })
})

describe('alta del webhook', () => {
  const q = (s: string) => new URLSearchParams(s)
  it('devuelve el reto solo con el código bueno', () => {
    expect(retoDeAlta(q('hub.mode=subscribe&hub.verify_token=codigo&hub.challenge=123'), 'codigo')).toBe('123')
    expect(retoDeAlta(q('hub.mode=subscribe&hub.verify_token=otro&hub.challenge=123'), 'codigo')).toBeNull()
    expect(retoDeAlta(q('hub.mode=unsubscribe&hub.verify_token=codigo&hub.challenge=123'), 'codigo')).toBeNull()
    expect(retoDeAlta(q('hub.mode=subscribe&hub.verify_token=&hub.challenge=123'), null)).toBeNull()
  })
})

describe('normalizarTelefono', () => {
  it.each([
    ['+34 600 00 00 00', '34600000000'],
    ['0034600000000', '34600000000'],
    ['600000000', '34600000000'],
    ['600-00-00-00', '34600000000'],
    ['910000000', '34910000000'],
    ['34600000000', '34600000000'],
    ['+44 7700 900000', '447700900000'],
    ['+1 (555) 000-0000', '15550000000'],
  ])('%s → %s', (de, a) => expect(normalizarTelefono(de)).toBe(a))
  it('lo que no es un teléfono da null', () => {
    expect(normalizarTelefono('')).toBeNull()
    expect(normalizarTelefono(null)).toBeNull()
    expect(normalizarTelefono('12345')).toBeNull()
    expect(normalizarTelefono('1234567890123456')).toBeNull()
  })
})

describe('leerAvisoMeta', () => {
  it('lee un texto entrante con el nombre del perfil', () => {
    const r = leerAvisoMeta(aviso({
      contacts: [{ profile: { name: 'Cliente de Prueba' }, wa_id: '34600000000' }],
      messages: [{ from: '34600000000', id: 'wamid.ENTRA1', timestamp: '1765390000', type: 'text', text: { body: 'Quiero hacer la renta' } }],
    }))
    expect(r.estados).toEqual([])
    expect(r.mensajes).toEqual([{ phoneNumberId: '200000000000000', de: '34600000000', nombre: 'Cliente de Prueba', wamid: 'wamid.ENTRA1',
      ts: new Date(1765390000 * 1000).toISOString(), tipo: 'text', texto: 'Quiero hacer la renta' }])
  })
  it('pone en palabras lo que no es texto', () => {
    const r = leerAvisoMeta(aviso({ messages: [
      { from: '34600000000', id: 'wamid.D', timestamp: '1', type: 'document', document: { filename: 'dni.pdf', caption: 'mi DNI' } },
      { from: '34600000000', id: 'wamid.I', timestamp: '1', type: 'image', image: {} },
      { from: '34600000000', id: 'wamid.B', timestamp: '1', type: 'interactive', interactive: { button_reply: { title: 'Sí, quiero' } } },
    ] }))
    expect(r.mensajes.map((m) => m.texto)).toEqual(['[Documento: dni.pdf] mi DNI', '[Imagen]', 'Sí, quiero'])
  })
  it('lee los estados y el error de un fallido', () => {
    const r = leerAvisoMeta(aviso({ statuses: [
      { id: 'wamid.SALE1', status: 'delivered', timestamp: '1765390100', recipient_id: '34600000000' },
      { id: 'wamid.SALE2', status: 'failed', timestamp: '1765390200', recipient_id: '34600000000', errors: [{ code: 131047, title: 'Re-engagement message', error_data: { details: 'Más de 24 horas' } }] },
      { id: 'wamid.SALE3', status: 'desconocido', timestamp: '1' },
    ] }))
    expect(r.estados).toEqual([
      { phoneNumberId: '200000000000000', wamid: 'wamid.SALE1', estado: 'entregado', ts: new Date(1765390100 * 1000).toISOString(), error: null },
      { phoneNumberId: '200000000000000', wamid: 'wamid.SALE2', estado: 'fallido', ts: new Date(1765390200 * 1000).toISOString(), error: '131047 · Re-engagement message · Más de 24 horas' },
    ])
  })
  it('lo que no es de WhatsApp o no trae número, fuera', () => {
    expect(leerAvisoMeta({ object: 'page', entry: [] })).toEqual({ mensajes: [], estados: [] })
    expect(leerAvisoMeta(null)).toEqual({ mensajes: [], estados: [] })
    expect(leerAvisoMeta({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: '1', id: 'x' }] } }] }] }))
      .toEqual({ mensajes: [], estados: [] })
  })
})

describe('ventana y envío', () => {
  const ahora = Date.parse('2026-12-10T12:00:00Z')
  it('la ventana dura 24 h desde el último mensaje del cliente', () => {
    expect(ventanaAbierta('2026-12-09T12:00:01Z', ahora)).toBe(true)
    expect(ventanaAbierta('2026-12-09T12:00:00Z', ahora)).toBe(false)
    expect(ventanaAbierta(null, ahora)).toBe(false)
  })
  it('texto libre solo con la ventana abierta; plantilla siempre', () => {
    expect(cuerpoDeEnvio({ para: '34600000000', texto: 'Hola', ventana: true })).toEqual({ ok: true, cuerpo: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '34600000000', type: 'text', text: { preview_url: false, body: 'Hola' } } })
    const fuera = cuerpoDeEnvio({ para: '34600000000', texto: 'Hola', ventana: false })
    expect(fuera.ok).toBe(false)
    expect(cuerpoDeEnvio({ para: '34600000000', plantilla: { nombre: 'recordatorio_renta', variables: ['Ana'] }, ventana: false })).toEqual({ ok: true, cuerpo: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '34600000000', type: 'template',
      template: { name: 'recordatorio_renta', language: { code: 'es' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }] } } })
    expect(cuerpoDeEnvio({ para: '34600000000', texto: '   ', ventana: true }).ok).toBe(false)
  })
  it('se repite si no hay respuesta, 5xx, 429 o límite de Meta; lo demás no', () => {
    expect(sePuedeRepetir(null, null)).toBe(true)
    expect(sePuedeRepetir(503, null)).toBe(true)
    expect(sePuedeRepetir(429, null)).toBe(true)
    expect(sePuedeRepetir(400, 131056)).toBe(true)
    expect(sePuedeRepetir(400, 131047)).toBe(false)
    expect(sePuedeRepetir(401, 190)).toBe(false)
  })
  it('esperas crecientes y, después de la última, nada', () => {
    expect(proximoIntentoEnvio(1, ahora)).toBe(ahora + 60_000)
    expect(proximoIntentoEnvio(6, ahora)).toBe(ahora + 60 * 60_000)
    expect(proximoIntentoEnvio(7, ahora)).toBeNull()
  })
})
