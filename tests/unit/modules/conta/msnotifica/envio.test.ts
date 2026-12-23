// MSN1 · Leer un envío de MsNotifica: con la forma de su ejemplo público y también si los campos se llaman de otra manera.
import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { identidad, leerEnvio, MARCA_ZIP, nombreVisible, rutaDocumento, tipoMime } from '../../../../../supabase/functions/conta-msnotifica/envio'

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
    expect(leerEnvio(datos)).toEqual({ cuerpo: datos, zips: [], nifs: [], sueltos: [] })
  })
  it('recoge los NIF por su forma, sin repetir, y no confunde textos ni números', () => {
    const e = leerEnvio({ p: 'B-00.000.000', q: 'b00000000', r: 'ES00000000T', s: '123456789', t: 'El NIF B00000000 va en un texto largo', u: 12345678 })
    expect(e.nifs).toEqual(['B00000000', '00000000T'])
  })
  it('aguanta lo que no es un objeto', () => {
    expect(leerEnvio(null)).toEqual({ cuerpo: null, zips: [], nifs: [], sueltos: [] })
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

describe('MSN1 · el ejemplo de la web de MsNotifica', () => {
  const ejemplo = (zip: string, estado = 'ACEPTADA') => ({
    mensaje: { ID: 5318, Emisor: 'Agencia Tributaria', Notificado: 'NOMBRE PERSONA NOTIFICADA', Asunto: 'Notificacion administrativa (SIMULACION MSNOTIFICA)',
      Cuerpo: '', Fecha: '05/05/2024 10:56:28', Estado: estado, Plataforma: 5 },
    adjunto: { Base64: zip, Extension: 'zip' },
  })
  it('separa el ZIP y deja el mensaje como llegó', () => {
    const e = leerEnvio(ejemplo(ZIP))
    expect(e.zips).toEqual([ZIP])
    expect(e.sueltos).toEqual([])
    expect(e.cuerpo).toEqual(ejemplo(MARCA_ZIP))
  })
  it('reenviado con el ZIP hecho otra vez es el mismo; con otro estado, no', () => {
    const otro = b64(zipSync({ 'otro.pdf': strToU8('x') }))
    const id = (d: unknown) => identidad(leerEnvio(d).cuerpo)
    expect(id(ejemplo(ZIP))).toBe(id(ejemplo(otro)))
    expect(id(ejemplo(ZIP))).not.toBe(id(ejemplo(ZIP, 'RECHAZADA')))
  })
  it('sin ID no hay identidad: cuenta el envío entero', () => {
    for (const d of [null, 'x', {}, { mensaje: {} }, { mensaje: { ID: ' ' } }]) expect(identidad(d)).toBeNull()
  })
  it('un adjunto que no es un ZIP es el documento mismo y no se queda en el cuerpo', () => {
    const e = leerEnvio({ mensaje: { ID: 1 }, adjunto: { Base64: b64(strToU8('%PDF inventado')), Extension: 'pdf' } })
    expect(e.sueltos).toEqual([{ nombre: 'documento.pdf', base64: b64(strToU8('%PDF inventado')) }])
    expect(JSON.stringify(e.cuerpo)).not.toContain(e.sueltos[0].base64)
  })
})
