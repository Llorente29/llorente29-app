// 25/12 · El logo, al tamaño que se imprime (_shared/factura/logoLigero.ts): un PNG enorme baja a 512 px de alto sin cambiar de aspecto.
import { deflateSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { jsPDF } from 'jspdf'
import { logoLigero } from '../../../../../supabase/functions/_shared/factura/logoLigero'
import { medidasDelLogo } from '../../../../../supabase/functions/_shared/factura/logo'

/** Un PNG RGBA: la mitad de la izquierda roja y opaca; la de la derecha, transparente. (Sin CRC: no se mira.) */
function png(ancho: number, alto: number): string {
  const fila = Buffer.alloc(ancho * 4 + 1)
  for (let x = 0; x < ancho / 2; x++) { fila[1 + x * 4] = 200; fila[4 + x * 4] = 255 }
  const cab = Buffer.alloc(13); cab.writeUInt32BE(ancho, 0); cab.writeUInt32BE(alto, 4); cab[8] = 8; cab[9] = 6
  const trozo = (n: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(n), d, Buffer.alloc(4)]) }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo('IHDR', cab), trozo('IDAT', deflateSync(Buffer.concat(Array(alto).fill(fila)))), trozo('IEND', Buffer.alloc(0))]).toString('base64')
}

describe('logoLigero', () => {
  it('uno enorme baja a 512 px de alto con la misma proporción, y jsPDF lo abre', async () => {
    const r = await logoLigero({ base64: png(2400, 1200), formato: 'PNG' as const })
    expect(medidasDelLogo(r)).toEqual({ ancho: 1024, alto: 512 })
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    doc.addImage(r.base64, 'PNG', 1, 1, 60, 30, undefined, 'FAST')
    // Los colores y la transparencia, los de antes: al reducirlo otra vez desde su salida no cambia nada.
    const otra = await logoLigero({ base64: r.base64, formato: 'PNG' as const })
    expect(otra.base64).toBe(r.base64)
  })
  it('uno alargado no pasa de 2048 px de ancho', async () => {
    expect(medidasDelLogo(await logoLigero({ base64: png(4096, 100), formato: 'PNG' as const }))).toEqual({ ancho: 2048, alto: 50 })
  })
  it('uno pequeño, un JPEG, uno roto o ninguno salen tal cual', async () => {
    const callado = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const chico = { base64: png(300, 200), formato: 'PNG' as const }, jpg = { base64: '/9j/', formato: 'JPEG' as const }
    const roto = { base64: Buffer.from(png(1200, 1200), 'base64').subarray(0, 60).toString('base64'), formato: 'PNG' as const }
    expect(await logoLigero(chico)).toBe(chico)
    expect(await logoLigero(jpg)).toBe(jpg)
    expect(await logoLigero(roto)).toBe(roto)
    expect(await logoLigero(null)).toBeNull()
    callado.mockRestore()
  })
})
