// tests/unit/modules/conta/a16/remitente.test.ts
//
// A16 · El nombre que ve el cliente como remitente de las facturas por correo, editable por empresa. Con Gmail simulado:
// nunca sale un correo de verdad. Se prueba la cabecera From (comillas con comas, RFC 2047 con acentos, trozos de 75
// como mucho, sin saltos de línea que metan otra cabecera), que el envío y el correo de prueba usan el nombre de Ajustes
// (y el de la empresa si está vacío) y que el texto del correo sigue con el de la empresa. Nombres inventados (T11).

import { describe, expect, it } from 'vitest'
import { cabecera, correoEntero, direccion, enviarPorGmail, nombreVisible, PERMISO_ENVIAR } from '../../../../../supabase/functions/_shared/gmail/gmail'
import { mandarPrueba, type FilaGmail, type Piezas } from '../../../../../supabase/functions/_shared/gmail/conexion'
import { enviarFacturaQbo, type Empezado, type Piezas as PiezasEnvio } from '../../../../../supabase/functions/_shared/facturaQboEnviar'
import { NOMBRE_REMITENTE_MAX, revisarNombreRemitente } from '@/modules/conta/empresa/nombreRemitente'

/** Lo que haría un lector de correo con las palabras codificadas (RFC 2047): juntarlas y decodificarlas. */
function leer(valor: string): string {
  return valor.replace(/\?=\r\n =\?/g, '?==?').replace(/=\?UTF-8\?B\?([A-Za-z0-9+/=]*)\?=/g, (_, b: string) =>
    new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))))
}
const deUrl = (s: string) => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/')
  return new TextDecoder().decode(Uint8Array.from(atob(b + '='.repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0)))
}
/** La cabecera From del correo entero, con sus líneas plegadas. */
const from = (raw: string) => /^From: (.*(?:\r\n .*)*)$/m.exec(raw)?.[1].replace(/\r$/, '') ?? ''

describe('A16 · la cabecera From', () => {
  it('sin acentos y con coma: entre comillas, si no la coma partiría el nombre en dos direcciones', () => {
    expect(direccion('APELLIDO INVENTADO, NOMBRE', 'contacto@ejemplo.test')).toBe('"APELLIDO INVENTADO, NOMBRE" <contacto@ejemplo.test>')
    expect(direccion('Gestoria de Prueba', 'a@ejemplo.test')).toBe('"Gestoria de Prueba" <a@ejemplo.test>')
  })
  it('comillas y barras dentro del nombre van escapadas', () => {
    expect(direccion('La "Buena" \\ Gestoria', 'a@ejemplo.test')).toBe('"La \\"Buena\\" \\\\ Gestoria" <a@ejemplo.test>')
  })
  it('con acentos y coma: codificado (RFC 2047), y se lee igual', () => {
    const d = direccion('PÉREZ INVENTADO, ÁNGELA', 'a@ejemplo.test')
    expect(d).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <a@ejemplo\.test>$/)
    expect(leer(d)).toBe('PÉREZ INVENTADO, ÁNGELA <a@ejemplo.test>')
  })
  it('un nombre largo con acentos va en trozos de 75 como mucho, sin partir una letra, y se lee entero', () => {
    const n = 'ñ'.repeat(NOMBRE_REMITENTE_MAX)
    const c = cabecera(n)
    const trozos = c.split('\r\n ')
    expect(trozos.length).toBeGreaterThan(1)
    for (const t of trozos) { expect(t.length).toBeLessThanOrEqual(75); expect(t).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/) }
    expect(leer(c)).toBe(n)
  })
  it('un salto de línea no mete otra cabecera: se queda en una línea', () => {
    const raw = correoEntero({ desde: 'a@ejemplo.test', desdeNombre: 'Uno\r\nBcc: otro@ejemplo.test', para: 'b@ejemplo.test', responderA: null, asunto: 'Hola', texto: 't', html: '<p>t</p>', adjunto: null, clave: 'k' })
    expect(raw).not.toMatch(/^Bcc:/m)
    expect(raw).toContain('From: "Uno Bcc: otro@ejemplo.test" <a@ejemplo.test>')
  })
  it('el nombre visible: sin espacios de más, 70 letras como mucho, vacío es null', () => {
    expect(nombreVisible('  Asesoría   Inventada ')).toBe('Asesoría Inventada')
    expect(nombreVisible('   ')).toBeNull(); expect(nombreVisible(null)).toBeNull()
    expect(Array.from(nombreVisible('é'.repeat(90)) ?? '')).toHaveLength(70)
  })
})

describe('A16 · lo que se puede guardar (las mismas reglas que la base)', () => {
  it('una línea, sin caracteres de control y 70 letras como mucho; vacío, el de la empresa', () => {
    expect(revisarNombreRemitente('  Asesoría   Inventada, S.L. ')).toEqual({ ok: true, nombre: 'Asesoría Inventada, S.L.' })
    expect(revisarNombreRemitente('   ')).toEqual({ ok: true, nombre: null })
    expect(revisarNombreRemitente('ñ'.repeat(70))).toEqual({ ok: true, nombre: 'ñ'.repeat(70) })
    expect(revisarNombreRemitente('a'.repeat(71))).toMatchObject({ ok: false, porque: expect.stringContaining('lleva 71') })
    expect(revisarNombreRemitente('Uno\nDos')).toEqual({ ok: false, porque: 'Va en una sola línea.' })
    expect(revisarNombreRemitente('Uno\u001bDos')).toMatchObject({ ok: false })
  })
})

function google() {
  const llamadas: { url: string; body: string }[] = []
  const f = async (url: string, init?: RequestInit) => {
    llamadas.push({ url, body: String(init?.body ?? '') })
    const json = url.includes('oauth2') ? { access_token: 'acceso-1', scope: PERMISO_ENVIAR } : { id: 'gmail-msg-1' }
    return new Response(JSON.stringify(json), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return { f, llamadas }
}

describe('A16 · el envío de una factura por Gmail', () => {
  const E: Empezado = {
    envio: 'e1', para: 'uno@ejemplo.test', pdf_path: 'a/ventas/i1/abc.pdf', numero: '2026/3/0001', fecha: '2026-11-30', total: 121, cliente: 'Cliente Uno, S.L.',
    mes: '2026-11', empresa: 'APELLIDO INVENTADO, NOMBRE', empresa_correo: null, asunto: null, cuerpo: null, remitente: null, responder_a: null,
    account_id: 'a', company_id: 'c', via: 'gmail', gmail_desde: 'contacto@ejemplo.test',
  }
  const piezas = (f: (url: string, init?: RequestInit) => Promise<Response>, e: Empezado): PiezasEnvio => ({
    empezar: async () => ({ ok: true, e }), apuntar: async () => {}, esDeVerdad: async () => true, frenoAbierto: () => true,
    bajarPdf: async () => new Uint8Array([1, 2, 3]), mandar: async () => { throw new Error('por Gmail no se toca Resend') },
    gmail: async (_empresa, c, id) => enviarPorGmail(f, 'acceso-1', { ...c, clave: `r23i-${id}` }), buzonDePruebas: null, dominiosVerificados: null,
  })
  it('con nombre en Ajustes, en «De» sale ese nombre; el texto del correo lleva ese nombre como {marca} y el de la empresa como emisor', async () => {
    const g = google()
    const r = await enviarFacturaQbo(piezas(g.f, { ...E, gmail_nombre: 'Asesoría Inventada' }), 'i1', false, null)
    expect(r.enviado).toBe(true)
    const raw = deUrl(JSON.parse(g.llamadas[0].body).raw)
    expect(leer(from(raw))).toBe('Asesoría Inventada <contacto@ejemplo.test>')
    // CB4 · El cuerpo (base64) lleva el nombre de la empresa, el emisor legal, y el de Ajustes como marca (la firma del correo).
    const partes = [...raw.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)].map((m) => new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/\r\n/g, '')), (c) => c.charCodeAt(0))))
    expect(partes[0]).toContain('APELLIDO INVENTADO, NOMBRE')
    expect(partes[0]).toContain('Asesoría Inventada')
  })
  it('sin nombre (null o vacío), sale el de la empresa, entre comillas por la coma', async () => {
    for (const gmail_nombre of [null, undefined, '   ']) {
      const g = google()
      await enviarFacturaQbo(piezas(g.f, { ...E, gmail_nombre }), 'i1', false, null)
      expect(from(deUrl(JSON.parse(g.llamadas[0].body).raw))).toBe('"APELLIDO INVENTADO, NOMBRE" <contacto@ejemplo.test>')
    }
  })
})

describe('A16 · el correo de prueba', () => {
  function base(fila: Partial<FilaGmail>, f: Piezas['f']) {
    const p: Piezas = {
      f, cred: { clientId: 'id-inventado', clave: 'clave-inventada' }, ahora: () => new Date('2026-12-03T10:00:00Z'), aleatorio: () => 'a'.repeat(64), sha256: async (s) => s,
      leer: async () => ({ company_id: 'c', account_id: 'a', estado: 'conectada', desde: null, estado_oauth_at: null, vuelta: null, ...fila }),
      porHuella: async () => null, guardar: async () => {}, secreto: async () => 'renovacion-1', ponerSecreto: async () => {}, quitar: async () => {},
    }
    return p
  }
  it('sale con el nombre de Ajustes, y lo dice', async () => {
    const g = google()
    const r = await mandarPrueba(base({ nombre_remitente: 'Asesoría Inventada' }, g.f), 'c', 'a', 'contacto@ejemplo.test', 'ana@ejemplo.test', 'APELLIDO INVENTADO, NOMBRE')
    expect(r.ok).toBe(true)
    const raw = deUrl(JSON.parse(g.llamadas.find((l) => l.url.includes('/messages/send'))!.body).raw)
    expect(leer(from(raw))).toBe('Asesoría Inventada <contacto@ejemplo.test>')
  })
  it('sin nombre en Ajustes, con el de la empresa', async () => {
    const g = google()
    await mandarPrueba(base({ nombre_remitente: null }, g.f), 'c', 'a', 'contacto@ejemplo.test', null, 'APELLIDO INVENTADO, NOMBRE')
    const raw = deUrl(JSON.parse(g.llamadas.find((l) => l.url.includes('/messages/send'))!.body).raw)
    expect(from(raw)).toBe('"APELLIDO INVENTADO, NOMBRE" <contacto@ejemplo.test>')
  })
})
