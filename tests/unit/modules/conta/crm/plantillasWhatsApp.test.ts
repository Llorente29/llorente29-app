// tests/unit/modules/conta/crm/plantillasWhatsApp.test.ts
//
// WAPL · Las plantillas de WhatsApp: lo que se manda a Meta, lo que contesta y lo que enseña la pantalla. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { cuerpoDeEnvio, leerAvisoPlantillas } from '../../../../../supabase/functions/conta-crm-wa-webhook/whatsapp'
import { deMeta, paraMeta } from '../../../../../supabase/functions/conta-crm-wa-plantillas/plantillas'
import { faltan, huecosDe, nombreHueco, pegaDelTexto, precioDe, rellenar, SUGERIDAS, trozos } from '@/modules/conta/crm/whatsapp/modelo'

const TEXTO = 'Hola, {{nombre}}. Nos falta: {{que_falta}}. Gracias.'
const HUECOS = [{ clave: 'nombre', ejemplo: 'Ana' }, { clave: 'que_falta', ejemplo: 'el DNI' }]

describe('lo que se manda a Meta', () => {
  it('una nueva va entera, con el ejemplo de cada hueco; una que ya tiene, sin nombre ni idioma', () => {
    const p = { nombre: 'pedir_1a2b3c', idioma: 'es', categoria: 'utilidad' as const, texto: TEXTO, huecos: HUECOS }
    expect(paraMeta(p, true)).toEqual({ name: 'pedir_1a2b3c', language: 'es', category: 'UTILITY', parameter_format: 'NAMED', components: [{ type: 'BODY', text: TEXTO,
      example: { body_text_named_params: [{ param_name: 'nombre', example: 'Ana' }, { param_name: 'que_falta', example: 'el DNI' }] } }] })
    expect(paraMeta(p, false)).not.toHaveProperty('name')
    expect(paraMeta({ ...p, texto: 'Hola.', huecos: [] }, true).components).toEqual([{ type: 'BODY', text: 'Hola.' }])
  })
  it('el mensaje lleva el nombre de cada hueco, o solo el orden si la plantilla va numerada', () => {
    const cuerpo = (claves?: string[]) => { const c = cuerpoDeEnvio({ para: '34600000000', plantilla: { nombre: 'x', idioma: 'es', variables: ['Ana', 'el DNI'], claves }, ventana: false }); return c.ok ? (c.cuerpo.template as { components: { parameters: unknown[] }[] }).components[0].parameters : null }
    expect(cuerpo(['nombre', 'que_falta'])).toEqual([{ type: 'text', parameter_name: 'nombre', text: 'Ana' }, { type: 'text', parameter_name: 'que_falta', text: 'el DNI' }])
    expect(cuerpo()).toEqual([{ type: 'text', text: 'Ana' }, { type: 'text', text: 'el DNI' }])
  })
})

describe('lo que contesta Meta', () => {
  const m = (x: Record<string, unknown> = {}) => ({ id: '71', name: 'pedir', language: 'es', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: TEXTO }], ...x })
  it('una con nombres y una numerada, con sus huecos en orden', () => {
    expect(deMeta(m())).toMatchObject({ estado: 'aprobada', posicional: false, no_sirve: null, huecos: [{ clave: 'nombre' }, { clave: 'que_falta' }] })
    expect(deMeta(m({ components: [{ type: 'BODY', text: 'El {{2}} te esperamos, {{1}}, en la oficina.', example: { body_text: [['Ana', 'lunes']] } }] })))
      .toMatchObject({ posicional: true, huecos: [{ clave: '1', ejemplo: 'Ana' }, { clave: '2', ejemplo: 'lunes' }] })
  })
  it('las que Nexo no sabe rellenar dicen por qué; las de texto y botón de respuesta, sí valen', () => {
    const con = (c: unknown) => deMeta(m({ components: [{ type: 'BODY', text: 'Hola, mira esto.' }, c] }))?.no_sirve
    expect(con({ type: 'HEADER', format: 'IMAGE' })).toMatch(/foto/)
    expect(con({ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://ejemplo.com/{{1}}' }] })).toMatch(/enlace/)
    expect(con({ type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Sí' }] })).toBeNull()
    expect(con({ type: 'CAROUSEL' })).toMatch(/no sabe/)
  })
  it('un rechazo, con el motivo en palabras; sin texto o con un estado que no se conoce, fuera', () => {
    expect(deMeta(m({ status: 'REJECTED', rejected_reason: 'INCORRECT_CATEGORY' }))).toMatchObject({ estado: 'rechazada', motivo: expect.stringMatching(/marketing/) })
    expect(deMeta(m({ components: [] }))).toBeNull()
    expect(deMeta(m({ status: 'LO_QUE_SEA' }))).toBeNull()
  })
  it('el aviso de que una ha cambiado de estado', () => {
    const aviso = (value: unknown, field = 'message_template_status_update') => ({ object: 'whatsapp_business_account', entry: [{ id: '70', changes: [{ field, value }] }] })
    expect(leerAvisoPlantillas(aviso({ event: 'APPROVED', message_template_id: 71, reason: 'NONE' }))).toEqual([{ waba: '70', meta_id: '71', estado: 'aprobada', motivo: null }])
    expect(leerAvisoPlantillas(aviso({ event: 'REJECTED', message_template_id: 71, reason: 'SCAM' }))[0].motivo).toMatch(/engaño/)
    expect(leerAvisoPlantillas(aviso({ event: 'FLAGGED', message_template_id: 71 }))).toEqual([])
    expect(leerAvisoPlantillas(aviso({ event: 'APPROVED', message_template_id: 71 }, 'messages'))).toEqual([])
  })
})

describe('la pantalla', () => {
  it('rellena lo que sabe, dice lo que falta y enseña lo que saldrá', () => {
    const v = rellenar([...HUECOS, { clave: 'quien', ejemplo: '' }], { nombre: 'Ana', quien: 'Luis' })
    expect(v).toEqual({ nombre: 'Ana', que_falta: '', quien: 'Luis' })
    expect(faltan(HUECOS, v)).toEqual(['que_falta'])
    expect(trozos(TEXTO, { ...v, que_falta: 'el DNI\ny la  nómina' }).map((t) => t.texto).join('')).toBe('Hola, Ana. Nos falta: el DNI y la nómina. Gracias.')
    expect(nombreHueco('que_falta')).toBe('Qué falta'); expect(nombreHueco('2')).toBe('Hueco 2')
  })
  it('lo que Meta rechazaría', () => {
    for (const t of ['{{nombre}}, hola', 'Hola, soy {{quien}}.', 'Hola {{nombre}} {{quien}} de aquí', 'Hola {{Nombre}}, sigue', 'a'.repeat(1025)]) expect(pegaDelTexto(t), t).not.toBeNull()
    expect(pegaDelTexto(TEXTO)).toBeNull()
  })
  it('las hechas valen tal cual: sin pegas y con un ejemplo de cada hueco', () => {
    for (const s of SUGERIDAS) { expect(pegaDelTexto(s.texto), s.titulo).toBeNull(); expect(huecosDe(s.texto).filter((h) => !s.ejemplos[h]), s.titulo).toEqual([]) }
  })
  it('lo que cobra Meta, y sin cifra si no es de España', () => {
    expect(precioDe('utilidad', '34600000000')).toBe('Meta cobra 0,0166 € sin IVA por este mensaje.')
    expect(precioDe('utilidad', '600 00 01 99')).toBe('Meta cobra 0,0166 € sin IVA por este mensaje.')
    expect(precioDe('marketing', null)).toContain('0,0585 €')
    expect(precioDe('utilidad', '+351 910 000 000')).not.toMatch(/€/)
  })
})
