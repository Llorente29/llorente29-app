// tests/conta/gdr1/guardarDrive.test.ts
//
// GDR1 · Guardar en Drive lo que mandan los clientes: las reglas puras y la escritura en Drive con un fetch doble.
// Los nombres y los NIF son inventados.
import { describe, expect, it } from 'vitest'
import {
  buscarCarpetaDelCliente, conSufijo, destino, diaMadrid, nombreCarpetaNueva, nombreFichero, normalizarNombre, porQueNoSeGuarda,
} from '../../../supabase/functions/_shared/drive/guardar'
import { asegurarSubcarpeta, comilla, paginaDeGoogle, PERMISO_DRIVE_ESCRIBIR, subirFichero } from '../../../supabase/functions/_shared/drive/escritor'

const A = (nombre: string, o: Partial<{ tipo: string; tamano: number; enLinea: string | null }> = {}) =>
  ({ id: 'a1', nombre, tipo: 'application/pdf', tamano: 50_000, enLinea: null, ...o })

describe('GDR1 · qué adjunto se copia', () => {
  it('una factura en PDF, una foto y un XML sí', () => {
    expect(porQueNoSeGuarda(A('factura 123.pdf'))).toBeNull()
    expect(porQueNoSeGuarda(A('IMG_0001.jpg', { tipo: 'image/jpeg' }))).toBeNull()
    expect(porQueNoSeGuarda(A('f.xml', { tipo: 'text/xml' }))).toBeNull()
  })
  it('no: imágenes en línea, ficheros pequeños, grandes, otros formatos', () => {
    expect(porQueNoSeGuarda(A('logo.png', { tipo: 'image/png', enLinea: 'cid1' }))).toMatch(/en línea/)
    expect(porQueNoSeGuarda(A('firma.png', { tipo: 'image/png', tamano: 4000 }))).toMatch(/pequeña/)
    expect(porQueNoSeGuarda(A('enorme.pdf', { tamano: 30 * 1024 * 1024 }))).toMatch(/grande/)
    expect(porQueNoSeGuarda(A('hoja.docx', { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }))).toMatch(/no es un PDF/)
  })
  it('un XML o un PDF pequeño sí; un PDF «en línea» (Apple Mail) sí; una foto en línea grande sí', () => {
    expect(porQueNoSeGuarda(A('facturae.xml', { tipo: 'text/xml', tamano: 4000 }))).toBeNull()
    expect(porQueNoSeGuarda(A('ticket.pdf', { tamano: 6000 }))).toBeNull()
    expect(porQueNoSeGuarda(A('factura.pdf', { enLinea: 'cid9' }))).toBeNull()
    expect(porQueNoSeGuarda(A('foto.jpg', { tipo: 'image/jpeg', tamano: 900_000, enLinea: 'cid2' }))).toBeNull()
  })
  it('no: nómina, DNI, modelo o contrato por el nombre', () => {
    for (const n of ['Nómina octubre.pdf', 'nomina_10.pdf', 'DNI frontal.pdf', 'modelo 130 T3.pdf', 'Contrato alquiler.pdf']) {
      expect(porQueNoSeGuarda(A(n)), n).toMatch(/nombre dice/)
    }
  })
})

describe('GDR1 · la carpeta del cliente', () => {
  it('normaliza sin tildes, sin SL ni puntuación', () => {
    expect(normalizarNombre('Panadería Ñandú, S.L.')).toBe('PANADERIA NANDU')
    expect(normalizarNombre('panaderia ñandu SLU')).toBe('PANADERIA NANDU')
    expect(normalizarNombre('PANADERIA ÑANDU (B00000000)')).toBe('PANADERIA NANDU')
  })
  const hijas = [{ id: 'c1', name: 'BAR EL INVENTADO' }, { id: 'c2', name: 'FERRETERIA UNO SL - B11111111' }, { id: 'c3', name: 'Ferretería uno (antigua)' }]
  it('primero por NIF en el nombre, aunque el nombre sea otro', () => {
    expect(buscarCarpetaDelCliente(hijas, 'Otro nombre', 'b-11.111.111')).toMatchObject({ id: 'c2', origen: 'nif' })
  })
  it('si no, por nombre normalizado', () => {
    expect(buscarCarpetaDelCliente(hijas, 'Bar El Inventado S.L.', null)).toMatchObject({ id: 'c1', origen: 'nombre' })
    expect(buscarCarpetaDelCliente(hijas, 'Ferretería Uno S.L.', null)).toMatchObject({ id: 'c3', origen: 'nombre' })
  })
  it('con repetidas, se queda con una y las cuenta; sin ninguna, null (entonces se crea)', () => {
    const r = buscarCarpetaDelCliente([{ id: 'x2', name: 'ZETA SL' }, { id: 'x1', name: 'ZETA' }], 'Zeta', null)
    expect(r).toMatchObject({ id: 'x1', repetidas: 1 })
    expect(buscarCarpetaDelCliente(hijas, 'Nadie Conocido', 'B22222222')).toBeNull()
  })
  it('no coge la carpeta de otro cliente: otro NIF en el nombre, o ya apuntada a otro', () => {
    const h = [{ id: 'g1', name: 'GARCIA SL (B11111111)' }, { id: 'g2', name: 'GARCIA' }]
    expect(buscarCarpetaDelCliente(h, 'Garcia SL', 'B22222222')?.id).toBe('g2')
    expect(buscarCarpetaDelCliente(h, 'Garcia SL', 'B22222222', new Set(['g2']))).toBeNull()
    expect(buscarCarpetaDelCliente(h, 'Garcia SL', 'B11111111')).toMatchObject({ id: 'g1', origen: 'nif' })
  })
  it('un nombre muy corto o un NIF corto no encajan por casualidad', () => {
    expect(buscarCarpetaDelCliente([{ id: 'k', name: 'AB' }], 'AB', 'B1')).toBeNull()
  })
  it('nombre de la carpeta nueva: «NOMBRE (NIF)», sin barras', () => {
    expect(nombreCarpetaNueva('Cliente / Nuevo, S.L.', 'b-22.222.222')).toBe('CLIENTE NUEVO, S.L. (B22222222)')
    expect(nombreCarpetaNueva('Sin NIF', null)).toBe('SIN NIF')
  })
})

describe('GDR1 · dónde cae el fichero', () => {
  it('RECIBIDO DEL CLIENTE/AAAA-MM/AAAA-MM-DD correo - original, con la fecha de Madrid', () => {
    expect(destino('2026-12-17T10:00:00Z', 'correo', 'factura:1.pdf')).toEqual({ carpetas: ['RECIBIDO DEL CLIENTE', '2026-12'], nombre: '2026-12-17 correo - factura_1.pdf' })
    // 31/12 23:30 UTC ya es 1/1 en Madrid
    expect(diaMadrid('2026-12-31T23:30:00Z')).toBe('2027-01-01')
    expect(destino('2026-12-31T23:30:00Z', 'whatsapp', 'a.jpg').carpetas[1]).toBe('2027-01')
  })
  it('nombres de fichero sin caracteres prohibidos', () => {
    expect(nombreFichero('a/b\\c?.pdf')).toBe('a_b_c_.pdf')
    expect(nombreFichero('   ')).toBe('adjunto')
  })
})

describe('GDR1 · nombres repetidos', () => {
  it('sufijo antes de la extensión', () => { expect(conSufijo('2026-12-17 correo - factura.pdf', 2)).toBe('2026-12-17 correo - factura (2).pdf'); expect(conSufijo('sinext', 3)).toBe('sinext (3)') })
})

describe('GDR1 · escribir en Drive', () => {
  it('la página de Google pide el permiso de Drive y el que dura', () => {
    const u = new URL(paginaDeGoogle({ clientId: 'id', clave: 'k' }, 'https://x/f', 'st', 'contacto@ejemplo.test'))
    expect(u.searchParams.get('scope')).toBe(PERMISO_DRIVE_ESCRIBIR)
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('login_hint')).toBe('contacto@ejemplo.test')
  })
  it('una comilla no rompe la consulta', () => { expect(comilla("O'Brien\\x")).toBe("O\\'Brien\\\\x") })
  it('asegurar subcarpeta: si existe la usa; si no, la crea', async () => {
    const llamadas: string[] = []
    const f = (existe: boolean) => async (url: string, init?: RequestInit) => {
      llamadas.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`)
      const cuerpo = init?.method === 'POST' ? { id: 'nueva' } : { files: existe ? [{ id: 'vieja' }] : [] }
      return new Response(JSON.stringify(cuerpo), { status: 200 })
    }
    expect(await asegurarSubcarpeta(f(true), 't', 'padre', 'RECIBIDO DEL CLIENTE')).toBe('vieja')
    expect(await asegurarSubcarpeta(f(false), 't', 'padre', 'RECIBIDO DEL CLIENTE')).toBe('nueva')
    expect(llamadas.filter((l) => l.startsWith('POST'))).toHaveLength(1)
  })
  it('subir: multipart con el nombre, la carpeta y los bytes', async () => {
    let cuerpo = new Uint8Array(), tipo = ''
    const f = async (_u: string, init?: RequestInit) => { cuerpo = init!.body as Uint8Array; tipo = (init!.headers as Record<string, string>)['Content-Type']; return new Response(JSON.stringify({ id: 'f1', md5Checksum: 'm' }), { status: 200 }) }
    const r = await subirFichero(f, 't', 'padre', '2026-12-17 correo - a.pdf', new TextEncoder().encode('%PDF-inventado'), 'application/pdf')
    expect(r).toEqual({ id: 'f1', md5: 'm' })
    expect(tipo).toMatch(/^multipart\/related; boundary=/)
    const t = new TextDecoder().decode(cuerpo)
    expect(t).toContain('"parents":["padre"]'); expect(t).toContain('2026-12-17 correo - a.pdf'); expect(t).toContain('%PDF-inventado')
  })
})
