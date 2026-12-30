// tests/conta/drv4/ficheroReal.test.ts
//
// DRV4 (30/12) · Lo que es un fichero por dentro, los PDF que llegan con otro tipo y la marca en las carpetas de los clientes. Todo inventado.
import { describe, expect, it } from 'vitest'
import { enBase64, ficheroReal } from '../../../supabase/functions/_shared/ficheroReal'
import { pistas, sinCliente } from '../../../supabase/functions/_shared/drive/rastreo'
import type { FicheroDrive } from '../../../supabase/functions/_shared/drive/lector'
import { marcasDeLaCarpeta, type FicheroVisto } from '../../../supabase/functions/conta-drive-gastos/marca'
import { pasarCarpeta, repartir, tipoLeible, type PuertoDrive } from '../../../supabase/functions/conta-drive-gastos/pasada'

const B = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'))
const texto = (b: Uint8Array) => Buffer.from(b).toString('latin1')

describe('DRV4 · lo que es por dentro', () => {
  it('cada tipo, por sus primeros bytes', () => {
    expect(ficheroReal(B('\xff\xd8\xff\xe0foto'))?.tipo).toBe('image/jpeg')
    expect(ficheroReal(B('\x89PNG\r\n'))?.tipo).toBe('image/png')
    expect(ficheroReal(B('RIFF0000WEBPVP8'))?.tipo).toBe('image/webp')
    expect(ficheroReal(B('%PDF-1.7 hola'))?.tipo).toBe('application/pdf')
    expect(ficheroReal(B('<html>no</html>'))).toBeNull()
    expect(ficheroReal(new Uint8Array())).toBeNull()
  })
  it('un PDF con algo delante se lee desde donde empieza; más allá del primer kilobyte, no lo es', () => {
    expect(texto(ficheroReal(B('\r\n\r\n%PDF-1.4 x'))!.bytes)).toBe('%PDF-1.4 x')
    expect(ficheroReal(B(' '.repeat(2000) + '%PDF-1.4'))).toBeNull()
  })
  it('un PDF sin descodificar, tal como viaja en el correo', () => {
    const b64 = Buffer.from('%PDF-1.4 una factura inventada').toString('base64').replace(/(.{20})/g, '$1\r\n')
    expect(texto(ficheroReal(B(b64))!.bytes)).toBe('%PDF-1.4 una factura inventada')
  })
  it('un trozo de otro búfer no arrastra lo de alrededor', () => {
    expect(enBase64(B('xxholaxx').subarray(2, 6))).toBe(Buffer.from('hola').toString('base64'))
  })
  it('un fichero de 10 MB se pasa a base64 al momento', () => {
    const b = new Uint8Array(10 * 1024 * 1024).fill(65)
    const t = performance.now()
    expect(enBase64(b)).toHaveLength(Math.ceil(b.length / 3) * 4)
    expect(performance.now() - t).toBeLessThan(500)
  })
})

const F = (id: string, x: Partial<FicheroDrive> = {}): FicheroDrive => ({ id, nombre: `${id}.pdf`, tipo: 'text/plain', md5: `md5-${id}`, bytes: 1000, creado: '2026-12-20T10:00:00Z', ruta: '', ...x })
const CARPETA = { id: 'c1', accountId: 'cuenta-1', folderId: 'carpetaInventada01', desde: '2026-10-01' }

describe('DRV4 · un PDF que Drive cree que es texto', () => {
  it('el nombre basta para bajarlo; un documento de Google o un texto, no', () => {
    expect(tipoLeible(F('a'))).toBe('application/pdf')
    expect(tipoLeible(F('a', { nombre: 'foto.JPG', tipo: 'application/octet-stream' }))).toBe('image/jpeg')
    expect(tipoLeible(F('a', { tipo: 'application/vnd.google-apps.document' }))).toBeNull()
    expect(tipoLeible(F('a', { nombre: 'nota.txt' }))).toBeNull()
    expect(tipoLeible(F('a', { nombre: 'foto.heic', tipo: 'image/heic' }))).toBeNull()
  })
  it('el que se apartó sin bajarlo tiene otra oportunidad, y solo una', () => {
    const v = (intentos: number) => [{ clave: 'a:md5-a', estado: 'no_se_lee' as const, intentos }]
    expect(repartir([F('a')], v(1), CARPETA.desde).leer).toHaveLength(1)
    expect(repartir([F('a')], v(2), CARPETA.desde).leer).toHaveLength(0)
    // Lo que se apartó por otra cosa (el nombre, el tamaño) sigue apartado.
    expect(repartir([F('a', { tipo: 'application/pdf' })], v(1), CARPETA.desde)).toEqual({ leer: [], apartar: [] })
    expect(repartir([F('a', { nombre: 'nota.txt' })], v(1), CARPETA.desde)).toEqual({ leer: [], apartar: [] })
  })
  it('por dentro es un PDF: se guarda como tal y se lee. No lo es: se aparta, sin gastar la lectura', async () => {
    const apuntes: string[] = [], tipos: string[] = []
    const p: PuertoDrive = {
      listar: async () => [F('bueno'), F('malo')], vistos: async () => [], bajar: async (id) => B(id === 'bueno' ? '%PDF-1.4' : 'no soy un pdf'), sha256: async () => 'x',
      subir: async (_r, _b, tipo) => { tipos.push(tipo) }, llegada: async () => ({ id: 'i', yaEstaba: false }), leer: async () => ({ estado: 'factura', texto: 'leída' }),
      apuntar: async (_c, x) => { apuntes.push(`${x.driveId} ${x.estado}`) }, ahora: () => 0,
    }
    await pasarCarpeta(CARPETA, p, { limite: 10, hastaMs: 100 })
    expect(apuntes).toEqual(['bueno factura', 'malo no_se_lee'])
    expect(tipos).toEqual(['application/pdf'])
  })
})

describe('DRV4 · la marca en la carpeta de un cliente', () => {
  const V = (o: Partial<FicheroVisto>): FicheroVisto => ({ clave: 'a', md5: 'm', estado: 'no_es_factura', texto: null, creado: null, facturaId: null, factura: null, ...o })
  const m = (f: FicheroVisto, repasada: boolean) => marcasDeLaCarpeta([f], new Set(['a']), repasada).get('a')
  it('lo que la lectura dejó sin factura está por revisar mientras nadie lo mire', () => {
    expect(m(V({}), false)).toBe('[POR REVISAR]')
    expect(m(V({}), true)).toBe('[NO ES FACTURA]')
  })
  it('si alguien la apartó por no serlo, no es factura', () => {
    expect(m(V({ estado: 'factura', facturaId: 'F', factura: { estado: 'descartada', motivo: 'Es un presupuesto', enLibros: false } }), false)).toBe('[NO ES FACTURA]')
  })
})

describe('DRV4 y DRV6 · los papeles que no son de ningún cliente conocido', () => {
  const H = (id: string, nombre: string, padre: string | null, dueno: string | null = null) => ({ id, nombre, padre, unidad: null, dueno })
  const G = (padre: string | null, dueno: string | null = null) => ({ nombre: 'x.pdf', padre, bytes: 1, dueno })
  it('cuántos, en qué carpeta y de quién es, sin los de las carpetas conocidas ni los de dentro', () => {
    const carpetas = [H('M', 'CLIENTES', null, 'despacho@ejemplo.test'), H('1', 'Conocido', 'M'), H('2', 'GASTOS', '1'), H('3', 'Otro inventado', 'M'), H('4', 'Interno', 'no-se-ve', 'cliente@ejemplo.test')]
    const r = sinCliente({ carpetas, madre: 'M', conocidas: new Set(['1']), ficheros: { completa: true, filas: [G('2'), G('1'), G('3'), G('3'), G('4'), G('no-se-ve-2', 'suelto@ejemplo.test')] } })
    expect(r.ficheros).toBe(4)
    expect(r.donde).toEqual([
      { id: 'M', carpeta: 'CLIENTES', dueno: 'despacho@ejemplo.test', en_clientes: true, ficheros: 2, quizas: [], dentro: [{ ruta: 'Otro inventado', ficheros: 2, quizas: [] }] },
      { id: null, carpeta: '(sin carpeta a la vista)', dueno: 'suelto@ejemplo.test', en_clientes: false, ficheros: 1, quizas: [], dentro: [{ ruta: '', ficheros: 1, quizas: [] }] },
      { id: '4', carpeta: 'Interno', dueno: 'cliente@ejemplo.test', en_clientes: false, ficheros: 1, quizas: [], dentro: [{ ruta: '', ficheros: 1, quizas: [] }] }])
    expect(r.donde.reduce((n, d) => n + d.ficheros, 0)).toBe(r.ficheros)
  })
  it('una palabra que solo lleva un cliente, o dos suyas, son una pista; una común, no', () => {
    const C = (company_id: string, nombre: string) => ({ company_id, nombres: [nombre], comercial: null, nif: null, codigo: null })
    const p = pistas([C('a', 'LUMBREX SL'), C('b', 'PRUEBA INVENTADA, FULGENCIO'), C('c', 'OTRA INVENTADA, FULGENCIA')])
    expect(p('FACTURAS LUMBREX 2026')).toEqual(['a'])
    expect(p('Fulgencio Prueba (autónomo) - Gastos 2026')).toEqual(['b'])
    expect(p('Inventada')).toEqual([])
    expect(p('Facturas 2026')).toEqual([])
  })
})
