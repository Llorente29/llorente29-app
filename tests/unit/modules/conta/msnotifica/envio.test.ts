// MSN1 · Leer un envío de MsNotifica sin saber cómo se llaman sus campos. Los nombres de aquí son inventados a propósito y
// distintos en cada caso: nada puede depender de ellos.
import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { leerEnvio, MARCA_ZIP, nombreVisible, rutaDocumento, tipoMime } from '../../../../../supabase/functions/conta-msnotifica/envio'

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const ZIP = b64(zipSync({ 'notificacion.pdf': strToU8('inventado') }))

describe('MSN1 · leerEnvio', () => {
  it('encuentra el ZIP se llame como se llame y lo saca del cuerpo', () => {
    for (const datos of [{ a: 1, x: ZIP }, { fuera: { dentro: [{ y: ZIP }] } }, { z: `data:application/zip;base64,${ZIP}` }]) {
      const e = leerEnvio(datos)
      expect(e.zips).toEqual([ZIP])
      expect(JSON.stringify(e.cuerpo)).not.toContain(ZIP)
      expect(JSON.stringify(e.cuerpo)).toContain(MARCA_ZIP)
    }
  })
  it('un base64 partido en líneas sigue siendo el mismo ZIP', () => {
    expect(leerEnvio({ x: ZIP.replace(/(.{20})/g, '$1\n') }).zips).toEqual([ZIP])
  })
  it('sin ZIP deja el cuerpo igual', () => {
    const datos = { a: 'hola', b: [1, null, true], c: { d: 'PK' } }
    expect(leerEnvio(datos)).toEqual({ cuerpo: datos, zips: [], nifs: [] })
  })
  it('recoge los NIF por su forma, sin repetir, y no confunde textos ni números', () => {
    const e = leerEnvio({ p: 'B-00.000.000', q: 'b00000000', r: 'ES00000000T', s: '123456789', t: 'El NIF B00000000 va en un texto largo', u: 12345678 })
    expect(e.nifs).toEqual(['B00000000', '00000000T'])
  })
  it('aguanta lo que no es un objeto', () => {
    expect(leerEnvio(null)).toEqual({ cuerpo: null, zips: [], nifs: [] })
    expect(leerEnvio('hola').cuerpo).toBe('hola')
  })
})

describe('MSN1 · los documentos', () => {
  it('el nombre visible no lleva carpetas, ni las que intentan salirse', () => {
    expect(nombreVisible('a/b/Resolución nº 1.pdf')).toBe('Resolución nº 1.pdf')
    expect(nombreVisible('..\\..\\x.xml')).toBe('x.xml')
    expect(nombreVisible('')).toBe('documento')
  })
  it('la ruta empieza por la cuenta, es estable y no lleva acentos ni barras de más', () => {
    const r = rutaDocumento('cuenta', 'huella', 1, 'Resolución nº 1.pdf')
    expect(r).toBe('cuenta/msnotifica/huella/1-Resolucion-n-1.pdf')
    expect(rutaDocumento('cuenta', 'huella', 1, '../../otra/x.pdf').split('/')).toHaveLength(4)
  })
  it('el tipo sale de la extensión', () => {
    expect(tipoMime('A.PDF')).toBe('application/pdf')
    expect(tipoMime('sin')).toBe('application/octet-stream')
  })
})
