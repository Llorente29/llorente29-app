// El correo con firma: el PDF adjunto y el logo incrustado a la vez (multipart/mixed › alternative › related).
import { describe, expect, it } from 'vitest'
import { correoEntero } from '../../../../../supabase/functions/_shared/gmail/gmail'

const base = { desde: 'a@b.es', desdeNombre: 'Empresa', para: 'c@d.es', responderA: null, asunto: 'Factura', texto: 'hola', html: '<p>hola</p><img src="cid:firma-logo">', clave: 'r23i-abc' }
const pdf = { nombre: 'Factura 1.pdf', bytes: new Uint8Array([1, 2, 3]) }
const img = [{ cid: 'firma-logo', tipo: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) }]

describe('correoEntero con imágenes y adjunto', () => {
  it('lleva las tres cosas, bien anidadas', () => {
    const m = correoEntero({ ...base, adjunto: pdf, imagenes: img })
    expect(m).toMatch(/Content-Type: multipart\/mixed; boundary=/)
    expect(m).toContain('multipart/alternative')
    expect(m).toContain('multipart/related')
    expect(m).toContain('Content-ID: <firma-logo>')
    expect(m).toContain('Content-Type: application/pdf; name="Factura 1.pdf"')
    expect(m.indexOf('multipart/mixed')).toBeLessThan(m.indexOf('multipart/alternative'))
    expect(m.indexOf('multipart/alternative')).toBeLessThan(m.indexOf('multipart/related'))
    expect(m.indexOf('multipart/related')).toBeLessThan(m.indexOf('application/pdf'))
  })
  it('sin imágenes, como antes (sin related)', () => {
    const m = correoEntero({ ...base, adjunto: pdf })
    expect(m).not.toContain('multipart/related')
    expect(m).toContain('application/pdf')
  })
  it('imágenes sin adjunto: alternative › related, sin mixed', () => {
    const m = correoEntero({ ...base, adjunto: null, imagenes: img })
    expect(m).not.toContain('multipart/mixed')
    expect(m).toContain('multipart/related')
  })
})
