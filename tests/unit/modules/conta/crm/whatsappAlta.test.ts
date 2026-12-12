// tests/unit/modules/conta/crm/whatsappAlta.test.ts
//
// CW7 · CRM · El alta guiada de WhatsApp: lo que cuenta la ventana de Meta (postMessage del registro integrado) y lo
// que llega con coexistencia (smb_message_echoes, history, account_update). Datos inventados (T11): números
// 34600000000…, ids de ejemplo. Las formas siguen la documentación de Meta (Embedded Signup v4 y «Onboard WhatsApp
// Business app users»).

import { describe, expect, it } from 'vitest'
import { leerAvisoAlta } from '@/modules/conta/crm/whatsappAlta'
import { leerAvisoApp } from '../../../../../supabase/functions/conta-crm-wa-webhook/whatsapp'

const FB = 'https://www.facebook.com'

describe('leerAvisoAlta (la ventana de Meta)', () => {
  it('fin con coexistencia: cuenta, número, negocio y que sigue en el móvil', () => {
    const d = JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
      data: { waba_id: '111', phone_number_id: '222', business_id: '333' } })
    expect(leerAvisoAlta(FB, d)).toEqual({ tipo: 'fin', wabaId: '111', phoneNumberId: '222', businessId: '333', coexistencia: true })
  })
  it('fin de un número nuevo, como objeto', () => {
    expect(leerAvisoAlta('https://web.facebook.com', { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '1', phone_number_id: '2' } }))
      .toEqual({ tipo: 'fin', wabaId: '1', phoneNumberId: '2', businessId: null, coexistencia: false })
  })
  it('fin sin número: error en palabras', () => {
    expect(leerAvisoAlta(FB, { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '1' } })?.tipo).toBe('error')
  })
  it('cancelado, con el paso; y con error de Meta', () => {
    expect(leerAvisoAlta(FB, { type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'PHONE_NUMBER_SETUP' } }))
      .toEqual({ tipo: 'cancelado', paso: 'PHONE_NUMBER_SETUP' })
    expect(leerAvisoAlta(FB, { type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { error_message: 'Número no válido' } }))
      .toEqual({ tipo: 'error', texto: 'Meta: Número no válido' })
  })
  it('lo que no viene de facebook.com, o no es del alta, no cuenta', () => {
    const d = { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '1', phone_number_id: '2' } }
    expect(leerAvisoAlta('https://facebook.com.ejemplo.test', d)).toBeNull()
    expect(leerAvisoAlta('https://app.sumied.com', d)).toBeNull()
    expect(leerAvisoAlta(FB, 'no es json')).toBeNull()
    expect(leerAvisoAlta(FB, { type: 'OTRA_COSA' })).toBeNull()
  })
})

const aviso = (field: string, value: unknown) => ({ object: 'whatsapp_business_account', entry: [{ id: '999', changes: [{ field, value }] }] })
const meta = { display_phone_number: '34 600 00 00 01', phone_number_id: '222' }

describe('leerAvisoApp (coexistencia)', () => {
  it('lo escrito desde el móvil: salida al contacto', () => {
    const r = leerAvisoApp(aviso('smb_message_echoes', { messaging_product: 'whatsapp', metadata: meta,
      message_echoes: [{ from: '34600000001', to: '34600000002', id: 'wamid.A', timestamp: '1700000000', type: 'text', text: { body: 'Hola desde el móvil' } }] }))
    expect(r.quitados).toEqual([])
    expect(r.mensajes).toEqual([{ phoneNumberId: '222', contacto: '34600000002', nombre: null, wamid: 'wamid.A', ts: new Date(1700000000_000).toISOString(),
      tipo: 'text', texto: 'Hola desde el móvil', direccion: 'salida', historial: false }])
  })
  it('el historial: entra lo del cliente, sale lo del despacho, siempre marcado como historial', () => {
    const r = leerAvisoApp(aviso('history', { messaging_product: 'whatsapp', metadata: meta, history: [{ metadata: { phase: 0, chunk_order: 1, progress: 100 },
      threads: [{ id: '34600000003', messages: [
        { from: '34600000003', id: 'wamid.B', timestamp: '1700000100', type: 'text', text: { body: '¿Me hacéis la renta?' } },
        { from: '34600000001', to: '34600000003', id: 'wamid.C', timestamp: '1700000200', type: 'image', image: { caption: 'Precio' } },
      ] }] }] }))
    expect(r.mensajes.map((m) => [m.wamid, m.contacto, m.direccion, m.historial, m.texto])).toEqual([
      ['wamid.B', '34600000003', 'entrada', true, '¿Me hacéis la renta?'],
      ['wamid.C', '34600000003', 'salida', true, '[Imagen] Precio'],
    ])
  })
  it('desconectado desde el móvil: la cuenta de WhatsApp queda para apagar', () => {
    expect(leerAvisoApp(aviso('account_update', { event: 'PARTNER_REMOVED', waba_info: { waba_id: '111' } })).quitados).toEqual(['111'])
    expect(leerAvisoApp(aviso('account_update', { event: 'VERIFIED_ACCOUNT' })).quitados).toEqual([])
  })
  it('un aviso «messages» normal no es de la app', () => {
    expect(leerAvisoApp(aviso('messages', { metadata: meta, messages: [{ from: '34600000002', id: 'x', timestamp: '1', type: 'text', text: { body: 'a' } }] })))
      .toEqual({ mensajes: [], quitados: [] })
  })
})
