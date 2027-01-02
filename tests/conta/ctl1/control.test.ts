// CTL1 · Qué se dice de cada adjunto, y abrir los ZIP. Nombres inventados.
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { adjuntosDe, estadoDe, mirarAdjunto, nombreEnDrive, soloMirar, traeEnlace, traer, type Apunte, type Puertas } from '../../../supabase/functions/_shared/drive/control'
import { descodificarSegunLlega } from '../../../supabase/functions/_shared/drive/adjunto'
import { gmail } from '../../../supabase/functions/conta-crm-correo-gmail/correo'
import { subirFichero } from '../../../supabase/functions/_shared/drive/escritor'
import { destino, nombreFichero } from '../../../supabase/functions/_shared/drive/guardar'
import { porQueNoSeLee } from '../../../supabase/functions/_shared/drive/aPunto'
import { leerZip, sacarDelZip } from '../../../supabase/functions/_shared/drive/zip'

const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1 } return ~c >>> 0 }
/** Un ZIP como el que hace cualquier ordenador. */
function zip(fs: { n: string; b?: Uint8Array; clave?: boolean; mentira?: number }[]): Uint8Array {
  const trozos: Buffer[] = [], indice: Buffer[] = []
  let sitio = 0
  for (const f of fs) {
    const b = f.b ?? new Uint8Array(0), d = deflateRawSync(b), n = Buffer.from(f.n)
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(f.clave ? 1 : 0, 6); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(f.clave ? 1 : 0, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc(b), 16)
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(f.mentira ?? b.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(sitio, 42)
    trozos.push(l, n, d); indice.push(c, n); sitio += 30 + n.length + d.length
  }
  const i = Buffer.concat(indice), fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(fs.length, 8); fin.writeUInt16LE(fs.length, 10); fin.writeUInt32LE(i.length, 12); fin.writeUInt32LE(sitio, 16)
  return new Uint8Array(Buffer.concat([...trozos, i, fin]))
}
const pdf = (t: string) => new TextEncoder().encode(`%PDF ${t}`.repeat(50))
const A = (nombre: string, o: Record<string, unknown> = {}) => ({ id: nombre, nombre, tipo: 'application/octet-stream', tamano: 50_000, enLinea: null, ...o })

function mundo(ficheros: Record<string, Uint8Array | null>, o: Partial<Puertas> = {}) {
  const copiados: string[] = [], bajados: string[] = []
  const p: Puertas = {
    bajar: async (a) => { bajados.push(a.nombre); return ficheros[a.id] ?? null },
    copiar: async (f) => { copiados.push(f.nombre); return 'guardado' }, cabe: () => true, hayTiempo: () => true, ...o,
  }
  return { p, copiados, bajados }
}

describe('CTL1 · qué se hace con cada adjunto', () => {
  it('copia facturas, Excel y Word; abre ZIP; lo demás lo dice', () => {
    expect(mirarAdjunto(A('factura.pdf')).que).toBe('copiar')
    for (const n of ['ingresos.xlsx', 'gastos.XLS', 'lista.csv', 'nota.docx']) expect(mirarAdjunto(A(n)).que, n).toBe('copiar')
    expect(mirarAdjunto(A('diciembre.zip')).que).toBe('abrir')
    expect(mirarAdjunto(A('diciembre', { tipo: 'application/x-zip-compressed' })).que).toBe('abrir')
    expect(mirarAdjunto(A('todo.rar')).que).toBe('a_mano')
    expect(mirarAdjunto(A('video.mp4'))).toEqual({ que: 'a_mano', m: 'formato_raro' })
    expect(mirarAdjunto(A('enorme.pdf', { tamano: 50e6 }))).toEqual({ que: 'falta', m: 'grande' })
    expect(mirarAdjunto(A('Nóminas diciembre.xlsx'))).toEqual({ que: 'otro', m: 'otro_documento' })
    expect(mirarAdjunto(A('logo.png', { tipo: 'image/png', tamano: 3000 })).que).toBe('logo')
    expect(mirarAdjunto(A('cita.ics')).que).toBe('logo')
    expect(mirarAdjunto(A('grande.pdf', { tamano: 36e6 })).que).toBe('copiar')
    expect(mirarAdjunto(A('winmail.dat'))).toEqual({ que: 'a_mano', m: 'formato_raro' })
    expect(mirarAdjunto(A('raro.abc'), true)).toEqual({ que: 'falta', m: 'formato' })
    expect(mirarAdjunto(A('ingresos.xlsx'), true)).toEqual({ que: 'falta', m: 'formato' })
  })
  it('una imagen pequeña con nombre de foto o de tique se copia; con nombre de firma, no', () => {
    const im = (n: string, tamano = 60_000) => mirarAdjunto(A(n, { tipo: 'image/jpeg', tamano, enLinea: 'c1' })).que
    for (const n of ['IMG_9246.jpeg', 'ticket gasolina.jpg', 'Factura 12.png', 'WhatsApp Image 1.jpeg', '20261214_101010.jpg']) expect(im(n), n).toBe('copiar')
    for (const n of ['image001.png', 'logo.png', 'Outlook-abc.png', 'facebook.png', 'firma.jpg']) expect(im(n), n).toBe('logo')
  })
  it('si Google no contesta, es un fallo que se dice y no una pasada colgada', async () => {
    const mudo = (async (_u: string, i?: RequestInit) => { if (!i?.signal) throw new Error('sin plazo'); throw new DOMException('fin', 'TimeoutError') }) as never
    await expect(gmail(mudo, 't', '/messages/1')).rejects.toMatchObject({ tipo: 'otro', message: 'Gmail no contesta.' })
    await expect(subirFichero(mudo, 't', 'p', 'a.pdf', new Uint8Array(3), 'application/pdf', 'h')).rejects.toMatchObject({ tipo: 'otro', message: 'Google Drive no contesta.' })
  })
  it('no se salta un fichero que Gmail manda sin nombre o con el contenido dentro', () => {
    const r = adjuntosDe({ id: 'm', payload: { mimeType: 'multipart/mixed', parts: [
      { mimeType: 'text/plain', body: { data: 'aG9sYQ' } },
      { mimeType: 'application/pdf', body: { attachmentId: 'x1', size: 30 } },
      { mimeType: 'text/xml', filename: 'f.xml', body: { data: 'PGEvPg', size: 4 } },
      { mimeType: 'application/pdf', filename: 'normal.pdf', body: { attachmentId: 'x2', size: 30 } },
    ] } })
    expect(r.map((a) => a.nombre).sort()).toEqual(['adjunto sin nombre.pdf', 'f.xml', 'normal.pdf'])
  })
  it('ve un enlace a los documentos, no el de un correo citado', () => {
    const m = (html: string) => ({ id: 'm', payload: { mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } } })
    expect(traeEnlace(m('<a href="https://we.tl/t-abc">aquí</a>'))).toBe(true)
    expect(traeEnlace(m('<p>hola</p><div class="gmail_quote"><a href="https://we.tl/t-abc">x</a></div>'))).toBe(false)
  })
})

describe('CTL1 · los ficheros grandes', () => {
  it('descodifica según llega, aunque el JSON venga en trozos y «size» no diga la verdad', async () => {
    const datos = new Uint8Array(200_000).map((_, i) => (i * 7) % 251)
    for (const size of [200_000, 10, null]) {
      const json = new TextEncoder().encode(`{${size == null ? '' : `"size": ${size}, `}"data": "${Buffer.from(datos).toString('base64url')}"}`)
      let i = 0
      const cuerpo = new ReadableStream<Uint8Array>({ pull(c) { if (i >= json.length) c.close(); else { c.enqueue(json.subarray(i, i + (i < 40 ? 7 : 33_333))); i += i < 40 ? 7 : 33_333 } } })
      expect(Buffer.from((await descodificarSegunLlega(cuerpo))!).equals(Buffer.from(datos)), String(size)).toBe(true)
    }
    expect(await descodificarSegunLlega(new Response('{"size": 0}').body!)).toBeNull()
  })
  it('lo que pasa de 5 MB se sube en dos pasos', async () => {
    const pedidos: string[] = []
    const f = (async (u: string, i: RequestInit) => {
      pedidos.push(`${i.method} ${new URL(u).searchParams.get('uploadType') ?? 'sitio'}`)
      return i.method === 'POST' ? new Response('', { headers: { location: 'https://subida.example/x' } }) : new Response('{"id":"f1","md5Checksum":"m"}')
    }) as never
    expect(await subirFichero(f, 't', 'padre', 'a.zip', new Uint8Array(6 * 1024 * 1024), 'application/zip', 'h')).toEqual({ id: 'f1', md5: 'm' })
    expect(pedidos).toEqual(['POST resumable', 'PUT sitio'])
  })
})

describe('CTL1 · los ZIP', () => {
  it('copia lo de dentro, también en carpetas y en un ZIP dentro de otro, sin lo que mete el ordenador', async () => {
    const z = zip([{ n: 'facturas/' }, { n: 'facturas/uno.pdf', b: pdf('1') }, { n: '__MACOSX/._uno.pdf', b: pdf('x') }, { n: 'mas.zip', b: zip([{ n: 'dos.pdf', b: pdf('2') }]) }, { n: 'raro.mp4', b: pdf('3') }])
    const m = mundo({ 'd.zip': z })
    const r = await traer([A('d.zip')], [], m.p)
    expect(m.copiados).toEqual(['d.zip › facturas/uno.pdf', 'd.zip › mas.zip › dos.pdf', 'd.zip › raro.mp4'])
    expect(r.apuntes.filter((x) => x.e === 'a_mano')).toEqual([{ n: 'd.zip › raro.mp4', e: 'a_mano', m: 'formato_raro' }])
    expect(estadoDe(r.apuntes)).toBe('falta')
  })
  it('con clave o roto: se copia el propio ZIP y queda para abrirlo a mano', async () => {
    const m = mundo({ 'c.zip': zip([{ n: 'a.pdf', b: pdf('1'), clave: true }]), 'r.zip': pdf('no soy un zip') })
    const r = await traer([A('c.zip'), A('r.zip')], [], m.p)
    expect(r.apuntes).toEqual([{ n: 'c.zip', e: 'a_mano', m: 'zip_clave' }, { n: 'r.zip', e: 'a_mano', m: 'zip_roto' }])
    expect(m.copiados).toEqual(['c.zip', 'r.zip'])
  })
  it('en Drive se llama por su ZIP y su carpeta, sin perder la extensión', () => {
    expect(nombreEnDrive('gastos.zip › dic/uno.pdf')).toBe('gastos - dic - uno.pdf')
    expect(nombreEnDrive('a/b.pdf')).toBe('a/b.pdf')
    expect(nombreFichero(`${'x'.repeat(200)}.pdf`)).toMatch(/^x+\.pdf$/)
  })
  it('no se fía del tamaño que dice el ZIP', async () => {
    const z = zip([{ n: 'a.pdf', b: pdf('1'), mentira: 10 }])
    await expect(sacarDelZip(z, leerZip(z)[0], 1e6)).rejects.toThrow()
  })
  it('a medias: sigue donde estaba, y un ZIP ya mirado entero no se baja otra vez', async () => {
    const uno = zip([{ n: '1.pdf', b: pdf('1') }, { n: '2.pdf', b: pdf('2') }]), dos = zip([{ n: '3.pdf', b: pdf('3') }])
    let previos: Apunte[] = []
    const copiados: string[] = []
    let vueltas = 0
    for (let acabado = false; !acabado && vueltas < 9; vueltas++) {
      let bajados = 0, mirados = 0
      // Solo cabe un ZIP por pasada, y tiempo para un fichero de dentro.
      const m = mundo({ 'u.zip': uno, 'd.zip': dos }, { cabe: () => bajados++ === 0, hayTiempo: () => mirados++ < 2 })
      const r = await traer([A('u.zip'), A('d.zip')], previos, m.p)
      previos = r.apuntes; copiados.push(...m.copiados); acabado = !r.aMedias
    }
    expect(copiados).toEqual(['u.zip › 1.pdf', 'u.zip › 2.pdf', 'd.zip › 3.pdf'])
    expect(estadoDe(previos)).toBe('completo')
  })
})

describe('CTL1 · lo ya copiado y lo que no se sabe de quién es', () => {
  it('dos adjuntos con el mismo nombre no son uno', async () => {
    const m = mundo({ a: pdf('a'), b: pdf('b') })
    await traer([A('f.pdf', { id: 'a' }), A('f.pdf', { id: 'b' })], [{ n: 'f.pdf', e: 'copiado' }], m.p)
    expect(m.bajados).toEqual(['f.pdf'])
  })
  it('un adjunto vacío o que Gmail no da, se dice', async () => {
    expect((await traer([A('f.pdf')], [], mundo({}).p)).apuntes).toEqual([{ n: 'f.pdf', e: 'falta', m: 'vacio' }])
  })
  it('sin cliente: cada documento queda apuntado; solo con firmas, está completo', () => {
    const firma = A('image001.png', { tipo: 'image/png', tamano: 3000, enLinea: 'c' })
    expect(estadoDe(soloMirar([firma, A('f.pdf')], 'sin_cliente'))).toBe('falta')
    expect(estadoDe(soloMirar([firma], 'sin_cliente'))).toBe('completo')
    expect(estadoDe(soloMirar([A('DNI.pdf')], 'sin_cliente'))).toBe('otros')
  })
})

describe('CTL1 · las ventas que vienen en un ZIP no se leen como compras', () => {
  const lee = (original: string) => {
    const d = destino('2026-12-06T10:00:00Z', 'correo', nombreEnDrive(original))
    return porQueNoSeLee({ nombre: d.nombre, ruta: d.carpetas.join('/') }) === null
  }
  it('la carpeta de dentro del ZIP, o el ZIP, dice que son ventas', () => {
    expect(lee('docs.zip › VENTAS/F-12.pdf')).toBe(false)
    expect(lee('ventas noviembre.zip › 12.pdf')).toBe(false)
    expect(lee('docs.zip › Emitidas/1.pdf')).toBe(false)
  })
  it('las compras se leen, también si el fichero lleva «ventas» en su nombre', () => {
    expect(lee('docs.zip › COMPRAS/1.pdf')).toBe(true)
    expect(lee('Ventas Online Inventada SL.pdf')).toBe(true)
  })
})
