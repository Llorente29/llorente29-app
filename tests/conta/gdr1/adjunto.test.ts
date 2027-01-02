// tests/conta/gdr1/adjunto.test.ts
//
// GDR1e · El adjunto de Gmail se descodifica sobre los mismos bytes de la respuesta. Datos inventados.
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cabeEnLaPasada, descodificarData, fetchDeAdjunto, MAX_BYTES_PASADA } from '../../../supabase/functions/_shared/drive/adjunto'

const json = (o: unknown) => new TextEncoder().encode(JSON.stringify(o, null, 2))

describe('GDR1e · descodificar el adjunto', () => {
  it('da los mismos bytes que el fichero, con cualquier resto y con o sin «=»', () => {
    for (const n of [1, 2, 3, 4, 5, 1000, 3 * 1024 * 1024 + 1]) {
      const original = randomBytes(n)
      for (const data of [original.toString('base64url'), original.toString('base64')]) {
        const bytes = descodificarData(json({ attachmentId: 'data', size: n, data }))
        expect(Buffer.from(bytes!).equals(original), `${n}`).toBe(true)
      }
    }
  })
  it('sin «data» o vacío, null', () => {
    expect(descodificarData(json({ size: 0 }))).toBeNull()
    expect(descodificarData(json({ size: 0, data: '' }))).toBeNull()
  })
  it('no hace otra copia: lo descodificado vive en la misma memoria', () => {
    const entrada = json({ size: 3, data: 'YWJj' })
    expect(descodificarData(entrada)!.buffer).toBe(entrada.buffer)
  })
  it('el fetch de adjunto deja pasar los fallos tal cual', async () => {
    const mal = new Response('{}', { status: 404 })
    expect(await fetchDeAdjunto(async () => mal)('x')).toBe(mal)
    const bien = await fetchDeAdjunto(async () => new Response('{"size":3,"data":"YWJj"}'))('x')
    expect(new TextDecoder().decode((await bien.json()).bytes)).toBe('abc')
  })
  it('una pasada no baja más de su tope, pero el primero siempre entra', () => {
    expect(cabeEnLaPasada(0, MAX_BYTES_PASADA * 2)).toBe(true)
    expect(cabeEnLaPasada(MAX_BYTES_PASADA - 10, 10)).toBe(true)
    expect(cabeEnLaPasada(MAX_BYTES_PASADA - 10, 11)).toBe(false)
    const MB = 1024 * 1024 // CTL4 · uno grande, solo con la pasada casi vacía
    expect(cabeEnLaPasada(3 * MB, 23 * MB)).toBe(true)
    expect(cabeEnLaPasada(6 * MB, 23 * MB)).toBe(false)
    expect(cabeEnLaPasada(23 * MB, 2 * MB)).toBe(false)
  })
})
