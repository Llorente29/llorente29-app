// tests/unit/modules/conta/crm/correoAbrir.test.ts
//
// CW6 · CRM · Abrir un correo y sacar reglas de las etiquetas: las etiquetas por su nombre, si trae adjuntos, el cuerpo
// de un mensaje completo de Gmail (users.messages.get, format=full: html, texto, adjuntos e imágenes en línea) y la
// dirección del despacho de cada etiqueta. Direcciones inventadas (T11: example.com / example.org). El base64url se
// hace con Buffer de Node, otra implementación que la nuestra.

import { describe, expect, it } from 'vitest'
import {
  abrirMensaje, deBase64url, etiquetasDe, leerMensaje, proponerReglas, type MensajeGmail,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/correo'

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url')
const YO = 'contacto@despacho.example.com'

describe('etiquetas y adjuntos al leer', () => {
  const m: MensajeGmail = {
    id: 'g1', threadId: 't1', internalDate: '1765440000000', labelIds: ['INBOX', 'Label_7', 'Label_3', 'Label_99', 'CATEGORY_PERSONAL'],
    payload: { mimeType: 'multipart/mixed', headers: [
      { name: 'From', value: 'Ana <ana@example.org>' }, { name: 'To', value: 'altas@despacho.example.com' },
      { name: 'Subject', value: 'Alta' }, { name: 'Message-ID', value: '<a1@example.org>' }] },
  }
  const nombres = new Map([['Label_7', 'altas@'], ['Label_3', 'Urgente']])
  it('las del usuario por su nombre, ordenadas; las de sistema y las que no se conocen, fuera', () => {
    expect(etiquetasDe(m.labelIds!, nombres)).toEqual(['Urgente', 'altas@'])
    expect(leerMensaje(m, YO, [], nombres)?.etiquetas).toEqual(['Urgente', 'altas@'])
  })
  it('multipart/mixed trae adjuntos; alternative no; y si Gmail no da el tipo, vale la cabecera', () => {
    expect(leerMensaje(m, YO)?.adjuntos).toBe(true)
    expect(leerMensaje({ ...m, payload: { ...m.payload, mimeType: 'multipart/alternative' } }, YO)?.adjuntos).toBe(false)
    const sinTipo = { ...m, payload: { headers: [...m.payload!.headers!, { name: 'Content-Type', value: 'multipart/mixed; boundary="x"' }] } }
    expect(leerMensaje(sinTipo, YO)?.adjuntos).toBe(true)
  })
})

describe('abrir un mensaje completo', () => {
  const full: MensajeGmail = {
    id: 'g1', payload: {
      mimeType: 'multipart/mixed', headers: [{ name: 'From', value: 'Ana <ana@example.org>' }, { name: 'Subject', value: 'Mi DNI' },
        { name: 'To', value: YO }, { name: 'Date', value: 'Thu, 11 Dec 2026 18:00:00 +0100' }],
      parts: [
        { mimeType: 'multipart/related', parts: [
          { mimeType: 'multipart/alternative', parts: [
            { mimeType: 'text/plain', body: { data: b64('Hola, te mando el DNI: ñ €') } },
            { mimeType: 'text/html', body: { data: b64('<p>Hola, te mando el <b>DNI</b>: ñ €</p><img src="cid:logo1">') } }] },
          { mimeType: 'image/png', filename: '', headers: [{ name: 'Content-ID', value: '<logo1>' }, { name: 'Content-Disposition', value: 'inline' }],
            body: { attachmentId: 'ATT-logo', size: 1200 } }] },
        { mimeType: 'application/pdf', filename: 'dni.pdf', headers: [{ name: 'Content-Disposition', value: 'attachment; filename="dni.pdf"' }],
          body: { attachmentId: 'ATT-dni', size: 250000 } },
      ],
    },
  }
  it('el html y el texto, con sus tildes y símbolos', () => {
    const c = abrirMensaje(full)
    expect(c.html).toBe('<p>Hola, te mando el <b>DNI</b>: ñ €</p><img src="cid:logo1">')
    expect(c.texto).toBe('Hola, te mando el DNI: ñ €')
    expect(c.asunto).toBe('Mi DNI')
  })
  it('los adjuntos, con la imagen en línea marcada por su cid', () => {
    expect(abrirMensaje(full).adjuntos).toEqual([
      { id: 'ATT-logo', nombre: 'logo1', tipo: 'image/png', tamano: 1200, enLinea: 'logo1' },
      { id: 'ATT-dni', nombre: 'dni.pdf', tipo: 'application/pdf', tamano: 250000, enLinea: null },
    ])
  })
  it('un mensaje de solo texto, sin html', () => {
    const c = abrirMensaje({ id: 'g2', payload: { mimeType: 'text/plain', body: { data: b64('Solo texto') } } })
    expect(c).toMatchObject({ html: null, texto: 'Solo texto', adjuntos: [] })
  })
  it('deBase64url aguanta el relleno y los saltos', () => {
    expect(deBase64url(Buffer.from('ñandú', 'utf8').toString('base64'))).toBe('ñandú')
  })
})

describe('reglas desde las etiquetas', () => {
  const dom = ['despacho.example.com']
  const n = (k: number, ds: string[]) => Array.from({ length: k }, () => ds)
  it('la dirección del despacho de la mayoría (≥ 60 %)', () => {
    expect(proponerReglas([{ etiqueta: 'Altas', direcciones: [...n(7, ['altas@despacho.example.com']), ...n(3, ['contacto@despacho.example.com'])] }], dom))
      .toEqual([{ etiqueta: 'Altas', direccion: 'altas@despacho.example.com', mensajes: 7, de: 10 }])
  })
  it('sin mayoría clara, nada', () => {
    expect(proponerReglas([{ etiqueta: 'Varios', direcciones: [...n(5, ['a@despacho.example.com']), ...n(5, ['b@despacho.example.com'])] }], dom)).toEqual([])
  })
  it('si la etiqueta se llama como la dirección (cesar@), gana esa aunque no sea la mayoría', () => {
    const r = proponerReglas([{ etiqueta: 'cesar@', direcciones: [...n(2, ['cesar@despacho.example.com']), ...n(8, ['contacto@despacho.example.com'])] }], dom)
    expect(r[0].direccion).toBe('cesar@despacho.example.com')
  })
  it('las direcciones de fuera del despacho no cuentan', () => {
    expect(proponerReglas([{ etiqueta: 'Clientes', direcciones: n(6, ['cliente@example.org']) }], dom)).toEqual([])
  })
})
