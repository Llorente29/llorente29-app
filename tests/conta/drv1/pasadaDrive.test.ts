// tests/conta/drv1/pasadaDrive.test.ts
//
// DRV1 · La carpeta de Drive de cada empresa: la pasada (sin red ni base, con un puerto doble) y las piezas puras
// del lector de Drive. Los nombres y los ficheros son inventados.
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { MAX_INTENTOS, pasarCarpeta, repartir, textoResumen, tipoLeible, type PuertoDrive, type Visto } from '../../../supabase/functions/conta-drive-gastos/pasada'
import { accesoDrive, carpetaDelEnlace, claveDeServicio, listarCarpeta, PERMISO_DRIVE, reclamos, type FicheroDrive } from '../../../supabase/functions/_shared/drive/lector'

const F = (id: string, x: Partial<FicheroDrive> = {}): FicheroDrive => ({
  id, nombre: `${id}.pdf`, tipo: 'application/pdf', md5: `md5-${id}`, bytes: 1000, creado: '2026-11-20T10:00:00Z', ruta: 'NOVIEMBRE', ...x,
})
const CARPETA = { id: 'carpeta-1', accountId: 'cuenta-1', folderId: 'carpetaDriveInventada01', desde: '2026-11-01' }

function doble(lista: FicheroDrive[], o: { vistos?: Visto[]; lectura?: Record<string, string>; hashes?: Record<string, string>; yaEstaba?: Record<string, string>; reloj?: number[] } = {}) {
  const apuntes: { driveId: string; estado: string; inboxId: string | null }[] = []
  const subidos: string[] = []
  const leidos: string[] = []
  let n = 0
  const p: PuertoDrive = {
    listar: async () => lista,
    vistos: async () => o.vistos ?? [],
    bajar: async (id) => new TextEncoder().encode(o.hashes?.[id] ?? id),
    sha256: async (b) => new TextDecoder().decode(b),
    subir: async (ruta) => { subidos.push(ruta) },
    llegada: async (_c, x) => {
      const ya = o.yaEstaba?.[x.sha256]
      return ya ? { id: `inbox-previo-${x.sha256}`, yaEstaba: true, estado: ya } : { id: `inbox-${x.driveId}`, yaEstaba: false }
    },
    leer: async (_c, inboxId) => { leidos.push(inboxId); const id = inboxId.replace(/^inbox-(previo-)?/, ''); return { estado: o.lectura?.[id] ?? 'factura', texto: 'leída' } },
    apuntar: async (_c, x) => { apuntes.push({ driveId: x.driveId, estado: x.estado, inboxId: x.inboxId }) },
    ahora: () => (o.reloj ? o.reloj[Math.min(n++, o.reloj.length - 1)] : 0),
  }
  return { p, apuntes, subidos, leidos }
}

describe('DRV1 · repartir lo que hay en la carpeta', () => {
  it('lo ya visto no se vuelve a mirar; un fallo, hasta 3 intentos y después de lo nuevo; un fichero cambiado (otro md5) sí', () => {
    const lista = [F('a'), F('b'), F('c'), F('d', { md5: 'md5-nuevo' })]
    const vistos: Visto[] = [
      { clave: 'a:md5-a', estado: 'factura', intentos: 1 },
      { clave: 'b:md5-b', estado: 'error', intentos: 1 },
      { clave: 'c:md5-c', estado: 'error', intentos: MAX_INTENTOS },
      { clave: 'd:md5-d', estado: 'factura', intentos: 1 },
    ]
    expect(repartir(lista, vistos, '2026-11-01').leer.map((f) => f.id)).toEqual(['d', 'b'])
  })

  it('lo que no es PDF ni foto, lo de más de 10 MB y lo subido antes del «desde» se aparta sin bajar', () => {
    const r = repartir([
      F('hoja', { tipo: 'application/vnd.google-apps.spreadsheet', md5: null }),
      F('grande', { bytes: 11 * 1024 * 1024 }),
      F('octubre', { creado: '2026-10-15T09:00:00Z' }),
      F('foto', { tipo: 'image/jpeg', nombre: 'ticket.jpg' }),
      F('pdf-raro', { tipo: 'application/octet-stream', nombre: 'Factura.PDF' }),
    ], [], '2026-11-01')
    expect(r.apartar.map((a) => [a.f.id, a.estado])).toEqual([['hoja', 'no_se_lee'], ['grande', 'no_se_lee'], ['octubre', 'antiguo']])
    expect(r.leer.map((f) => [f.id, f.tipoLeido])).toEqual([['foto', 'image/jpeg'], ['pdf-raro', 'application/pdf']])
  })

  it('se lee del más antiguo al más nuevo', () => {
    const r = repartir([F('z', { creado: '2026-12-10T00:00:00Z' }), F('y', { creado: '2026-11-05T00:00:00Z' })], [], '2026-11-01')
    expect(r.leer.map((f) => f.id)).toEqual(['y', 'z'])
  })

  it('tipoLeible', () => {
    expect(tipoLeible({ tipo: 'image/jpg', nombre: 'x.jpg' })).toBe('image/jpeg')
    expect(tipoLeible({ tipo: 'text/plain', nombre: 'x.txt' })).toBeNull()
  })
})

describe('DRV1 · una pasada', () => {
  it('cada fichero nuevo se guarda, entra en la bandeja y se lee; cada resultado queda apuntado', async () => {
    const d = doble([F('a'), F('b'), F('c'), F('d')], { lectura: { b: 'repetida', c: 'fuera', d: 'no_es_factura' } })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })
    expect(r).toMatchObject({ enDrive: 4, nuevos: 4, facturas: 1, repetidas: 1, fuera: 1, otros: 1, fallos: 0, quedan: 0 })
    expect(d.subidos[0]).toBe('cuenta-1/drive/carpeta-1/a/a.pdf')
    expect(d.apuntes.map((a) => a.estado)).toEqual(['factura', 'repetida', 'fuera', 'no_es_factura'])
    expect(r.texto).toBe('1 factura nueva para revisar; 1 ya estaba; 1 anterior a la fecha de carga, sin apuntar; 1 que no es una factura o no se lee.')
  })

  it('el mismo contenido que ya llegó (por correo o en otra subcarpeta) no se lee dos veces', async () => {
    const d = doble([F('a'), F('copia')], { hashes: { a: 'igual', copia: 'igual' }, yaEstaba: { igual: 'factura' } })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })
    expect(d.leidos).toEqual([])
    expect(r.repetidas).toBe(2)
    expect(d.apuntes.every((a) => a.estado === 'repetido' && a.inboxId === 'inbox-previo-igual')).toBe(true)
  })

  it('si la llegada anterior se quedó sin leer (fallo), se vuelve a leer en vez de darla por repetida', async () => {
    const d = doble([F('a')], { yaEstaba: { a: 'error' } })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })
    expect(d.leidos).toEqual(['inbox-previo-a'])
    expect(r.facturas).toBe(1)
  })

  it('con tope de ficheros: lo que no cabe queda para la siguiente pasada, sin apuntarse', async () => {
    const d = doble([F('a'), F('b'), F('c')])
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 2, hastaMs: 1 })
    expect(r.nuevos).toBe(2)
    expect(r.quedan).toBe(1)
    expect(d.apuntes.map((a) => a.driveId)).toEqual(['a', 'b'])
    expect(r.texto).toContain('Quedan 1 para la siguiente pasada')
  })

  it('con tope de tiempo, igual', async () => {
    const d = doble([F('a'), F('b')], { reloj: [0, 999] })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 500 })
    expect(r).toMatchObject({ nuevos: 1, quedan: 1 })
  })

  it('un fallo al bajar un fichero no para la pasada: se apunta «error» y se sigue', async () => {
    const d = doble([F('a'), F('b')])
    d.p.bajar = async (id) => { if (id === 'a') throw new Error('Drive ha contestado 500.'); return new TextEncoder().encode(id) }
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })
    expect(r).toMatchObject({ fallos: 1, facturas: 1 })
    expect(d.apuntes.map((a) => a.estado)).toEqual(['error', 'factura'])
  })

  it('sin nada nuevo lo dice con el número de ficheros', () => {
    expect(textoResumen({ enDrive: 7, nuevos: 0, facturas: 0, repetidas: 0, fuera: 0, otros: 0, fallos: 0, quedan: 0, texto: '' }))
      .toBe('Nada nuevo en la carpeta (7 ficheros en Drive, ya vistos).')
  })
})

describe('DRV1 · el lector de Drive', () => {
  it('saca el id de la carpeta del enlace que se copia del navegador', () => {
    expect(carpetaDelEnlace('https://drive.google.com/drive/u/7/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing')).toBe('1AbCdEfGhIjKlMnOpQrStUv')
    expect(carpetaDelEnlace('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv')).toBe('1AbCdEfGhIjKlMnOpQrStUv')
    expect(carpetaDelEnlace('1AbCdEfGhIjKlMnOpQrStUv')).toBe('1AbCdEfGhIjKlMnOpQrStUv')
    expect(carpetaDelEnlace('https://example.com/no')).toBeNull()
  })

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const json = JSON.stringify({ type: 'service_account', client_email: 'lector@proyecto-inventado.iam.gserviceaccount.com', private_key: pem, token_uri: 'https://oauth2.googleapis.com/token' })

  it('lee la clave de la cuenta de servicio y no acepta otra cosa', () => {
    expect(claveDeServicio(json)?.correo).toBe('lector@proyecto-inventado.iam.gserviceaccount.com')
    expect(claveDeServicio('{}')).toBeNull()
    expect(claveDeServicio('no es json')).toBeNull()
    expect(claveDeServicio(null)).toBeNull()
  })

  it('pide solo lectura de Drive, por una hora', () => {
    expect(reclamos(claveDeServicio(json)!, 1000)).toEqual({
      iss: 'lector@proyecto-inventado.iam.gserviceaccount.com', scope: PERMISO_DRIVE, aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 4600,
    })
    expect(PERMISO_DRIVE).toBe('https://www.googleapis.com/auth/drive.readonly')
  })

  it('firma el JWT con RS256 y lo cambia por un token de acceso', async () => {
    let cuerpo = ''
    const f = async (_u: string, i?: RequestInit) => { cuerpo = String(i?.body); return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 }) }
    expect(await accesoDrive(f, claveDeServicio(json)!, 1000)).toBe('tok')
    const asercion = new URLSearchParams(cuerpo).get('assertion')!
    expect(asercion.split('.')).toHaveLength(3)
    expect(JSON.parse(Buffer.from(asercion.split('.')[0], 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
  })

  it('recorre las subcarpetas y las páginas, y dice qué falla si no se ha compartido', async () => {
    const respuestas: Record<string, unknown> = {
      raiz1: { nextPageToken: 'p2', files: [{ id: 'sub', name: 'NOVIEMBRE', mimeType: 'application/vnd.google-apps.folder' }, { id: 'f1', name: 'a.pdf', mimeType: 'application/pdf', md5Checksum: 'm1', size: '10', createdTime: '2026-11-02T00:00:00Z' }] },
      raiz2: { files: [{ id: 'f2', name: 'b.pdf', mimeType: 'application/pdf' }] },
      sub: { files: [{ id: 'f3', name: 'c.pdf', mimeType: 'application/pdf' }] },
    }
    const f = async (u: string) => {
      const q = new URL(u).searchParams
      const clave = q.get('q')!.includes("'sub'") ? 'sub' : q.get('pageToken') ? 'raiz2' : 'raiz1'
      return new Response(JSON.stringify(respuestas[clave]), { status: 200 })
    }
    const lista = await listarCarpeta(f, 'tok', 'raiz')
    expect(lista.map((x) => [x.id, x.ruta])).toEqual([['f1', ''], ['f2', ''], ['f3', 'NOVIEMBRE']])
    const no = async () => new Response('{}', { status: 404 })
    await expect(listarCarpeta(no, 'tok', 'raiz')).rejects.toThrow('no se ha compartido con el lector de Sumied')
  })
})
