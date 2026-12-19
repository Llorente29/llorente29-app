// tests/unit/modules/conta/r23i/enviar.test.ts
//
// R23i · Mandar una factura (_shared/facturaQboEnviar.ts) con el PROVEEDOR SIMULADO: nunca sale un correo de verdad. Se
// prueba que la puerta de la base manda (apagada, no se toca el proveedor ni el PDF), que el PDF adjunto es el guardado
// (los mismos bytes), el freno, la demo, el remitente sin verificar, y que todo queda apuntado.

import { describe, expect, it } from 'vitest'
import { enviarFacturaQbo, type CorreoAlProveedor, type Empezado, type Piezas } from '../../../../../supabase/functions/_shared/facturaQboEnviar'

const E: Empezado = {
  envio: 'e1', para: 'uno@ejemplo.test', pdf_path: 'a/ventas/i1/abc.pdf', numero: '2026/1/2750', fecha: '2026-11-30', total: 121, cliente: 'Cliente Uno, S.L.',
  mes: '2026-11', empresa: 'Gestoría de Prueba', empresa_correo: 'contacto@ejemplo.test', asunto: null, cuerpo: null, remitente: null, responder_a: null,
  account_id: 'a', company_id: 'c', via: 'resend', gmail_desde: null,
}
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])

function piezas(x: Partial<Piezas> & { empezado?: Empezado | string } = {}) {
  const mandados: CorreoAlProveedor[] = []
  const apuntes: unknown[][] = []
  const pdfs: string[] = []
  const p: Piezas = {
    empezar: async () => typeof x.empezado === 'string' ? { ok: false, porque: x.empezado } : { ok: true, e: x.empezado ?? E },
    apuntar: async (...a) => { apuntes.push(a) },
    esDeVerdad: async () => true,
    frenoAbierto: () => true,
    bajarPdf: async (r) => { pdfs.push(r); return PDF },
    mandar: async (c) => { mandados.push(c); return { ok: true, id: 'prov-1' } },
    gmail: async () => { throw new Error('por Resend no se toca Gmail') },
    buzonDePruebas: null, dominiosVerificados: null,
    ...x,
  }
  return { p, mandados, apuntes, pdfs }
}

describe('R23i · enviar una factura (proveedor simulado)', () => {
  it('con el interruptor apagado (lo dice la base) no se toca el PDF ni el proveedor ni se apunta nada', async () => {
    const s = piezas({ empezado: 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada.' })
    const r = await enviarFacturaQbo(s.p, 'i1', false, 'Ana')
    expect(r).toEqual({ enviado: false, texto: 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada.' })
    expect(s.mandados).toHaveLength(0); expect(s.pdfs).toHaveLength(0); expect(s.apuntes).toHaveLength(0)
  })
  it('encendido: manda el PDF guardado tal cual, al correo que da la base, y lo apunta con el id del proveedor', async () => {
    const s = piezas()
    const r = await enviarFacturaQbo(s.p, 'i1', false, 'Ana')
    expect(r.enviado).toBe(true); expect(r.texto).toBe('Enviada la 2026/1/2750 a uno@ejemplo.test.')
    expect(s.pdfs).toEqual(['a/ventas/i1/abc.pdf'])
    const c = s.mandados[0]
    expect(c.to).toEqual(['uno@ejemplo.test'])
    expect(c.from).toBe('"Gestoría de Prueba vía Sumied" <facturas@sumied.com>')
    expect(c.reply_to).toBe('contacto@ejemplo.test')
    expect(c.subject).toBe('Factura 2026/1/2750 de Gestoría de Prueba · noviembre de 2026')
    expect(c.attachments).toEqual([{ filename: 'Factura 2026-1-2750.pdf', content: btoa(String.fromCharCode(...PDF)) }])
    expect(s.apuntes).toEqual([['e1', true, 'prov-1', null, c.from, c.subject, 'resend']])
  })
  it('el freno cerrado: no se manda, y queda apuntado el porqué', async () => {
    const s = piezas({ frenoAbierto: () => false })
    const r = await enviarFacturaQbo(s.p, 'i1', false, null)
    expect(r.enviado).toBe(false); expect(r.texto).toContain('aún están cerrados')
    expect(s.mandados).toHaveLength(0); expect(s.apuntes[0][1]).toBe(false)
  })
  it('en una demo, solo al buzón de pruebas; sin buzón, nada', async () => {
    const sin = piezas({ esDeVerdad: async () => false })
    expect((await enviarFacturaQbo(sin.p, 'i1', false, null)).enviado).toBe(false)
    expect(sin.mandados).toHaveLength(0)
    const con = piezas({ esDeVerdad: async () => false, buzonDePruebas: 'pruebas@ejemplo.test' })
    const r = await enviarFacturaQbo(con.p, 'i1', false, null)
    expect(r.demo).toBe(true); expect(con.mandados[0].to).toEqual(['pruebas@ejemplo.test'])
  })
  it('un remitente propio sin verificar: no se manda desde otra dirección', async () => {
    const s = piezas({ empezado: { ...E, remitente: 'facturas@ejemplo.test' } })
    const r = await enviarFacturaQbo(s.p, 'i1', false, null)
    expect(r.enviado).toBe(false); expect(r.texto).toContain('no está verificado'); expect(s.mandados).toHaveLength(0)
  })
  it('el proveedor lo rechaza: queda en fallo con su porqué', async () => {
    const s = piezas({ mandar: async () => ({ ok: false, porque: 'dirección no válida' }) })
    const r = await enviarFacturaQbo(s.p, 'i1', false, null)
    expect(r.texto).toBe('No se ha enviado la 2026/1/2750 a uno@ejemplo.test: el servicio de correo lo ha rechazado (dirección no válida).')
    expect(s.apuntes[0].slice(0, 3)).toEqual(['e1', false, null])
  })
  it('sin PDF legible, no se manda; si algo revienta, no se queda «enviando»', async () => {
    const s = piezas({ bajarPdf: async () => null })
    expect((await enviarFacturaQbo(s.p, 'i1', false, null)).texto).toContain('no se ha podido leer su PDF guardado')
    expect(s.mandados).toHaveLength(0)
    const t = piezas({ mandar: async () => { throw new Error('la red se ha cortado') } })
    const r = await enviarFacturaQbo(t.p, 'i1', false, null)
    expect(r.enviado).toBe(false); expect(r.texto).toContain('la red se ha cortado'); expect(t.apuntes[0][1]).toBe(false)
  })
})
