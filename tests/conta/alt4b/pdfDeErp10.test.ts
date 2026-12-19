// tests/conta/alt4b/pdfDeErp10.test.ts
// ALT4b · Los PDF de lo traído de ERP10: bajar el PDF en bruto (getfile), la cola y lo que dice la pantalla. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { ClienteErp10, type AlmacenToken, type TokenGuardado } from '../../../supabase/functions/_shared/erp10Cliente'
import { pasadaPdfErp10, rutaPdfErp10, type BajadaPdf, type DocPdf, type PuertoPdfErp10 } from '../../../supabase/functions/_shared/erp10PdfCola'
import { fraseSinPdfErp10 } from '@/modules/conta/estimacion/pdfDeErp10'

const NIF = 'B00000000'
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0xff, 0xfe, 0x80, 0x00, 0x81]) // «%PDF-1.4» + bytes que el texto UTF-8 estropea

function cliente(getfile: () => Response, vistas: string[] = []) {
  let g: TokenGuardado | null = null
  const almacen: AlmacenToken = { leer: async () => g, guardar: async (token, expiresAt) => { g = { token, expiresAt } }, caida: async () => { g = null } }
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    vistas.push(`${init?.method ?? 'GET'} ${new URL(u).pathname}`)
    if (u.endsWith('/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }), { status: 200 })
    if (u.includes('/api/parametros')) return new Response(JSON.stringify({ CIF: NIF }), { status: 200 })
    if (u.includes('getfile')) return getfile()
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  return new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'BASE_INVENTADA', codEmpresa: '22', almacen, fetch: f,
    claves: { client_id: 'c', client_secret: 'x', username: 'u', password: 'p' }, lista: [{ companyId: 's', codEmpresa: '22', nif: NIF }], pausaMs: 0,
  })
}

describe('ALT4b · bajarPdfEstimacion', () => {
  it('baja el PDF en bruto: los bytes llegan intactos (no pasan por texto)', async () => {
    const vistas: string[] = []
    const r = await cliente(() => new Response(PDF, { status: 200 }), vistas).bajarPdfEstimacion('emitida', { ejercicio: 2026, actividad: 1, numero: 7, empresa: 22 })
    expect(r.resultado).toBe('pdf')
    expect([...(r.pdf ?? [])]).toEqual([...PDF])
    expect(vistas.at(-1)).toBe('GET /api/facturasestimaciones/emitida/getfile/2026/7/1')
    expect(vistas.every((v) => v.startsWith('GET ') || v === 'POST /token')).toBe(true) // nada escribe en ERP10
  })
  it('la recibida lleva la empresa en su ruta', async () => {
    const vistas: string[] = []
    await cliente(() => new Response(PDF, { status: 200 }), vistas).bajarPdfEstimacion('recibida', { ejercicio: 2026, actividad: 2, numero: 9, empresa: 22 })
    expect(vistas.at(-1)).toBe('GET /api/facturasestimaciones/recibida/getfile/2026/22/9/2')
  })
  it('404 y 200 vacío o que no es un PDF = ERP10 no lo tiene (no es un fallo)', async () => {
    const o = { ejercicio: 2026, actividad: 1, numero: 7, empresa: 22 }
    expect((await cliente(() => new Response('', { status: 404 })).bajarPdfEstimacion('emitida', o)).resultado).toBe('sin_pdf')
    expect((await cliente(() => new Response('', { status: 200 })).bajarPdfEstimacion('emitida', o)).resultado).toBe('sin_pdf')
    expect((await cliente(() => new Response('<html>no</html>', { status: 200 })).bajarPdfEstimacion('emitida', o)).resultado).toBe('sin_pdf')
  })
  it('un 500 que no pasa (tras sus reintentos) = a reintentar más tarde', async () => {
    const r = await cliente(() => new Response('{"Message":"error"}', { status: 500 })).bajarPdfEstimacion('emitida', { ejercicio: 2026, actividad: 1, numero: 7, empresa: 22 })
    expect(r.resultado).toBe('reintentar')
    expect(r.status).toBe(500)
  }, 30_000)
})

function puerto(lote: DocPdf[], bajar: (d: DocPdf) => BajadaPdf | null | Error, reloj = { t: 0, paso: 0 }) {
  const apuntado: { d: DocPdf; estado: string; x: Record<string, unknown> }[] = []
  const subidos: string[] = []
  const p: PuertoPdfErp10 = {
    reclamar: async () => lote,
    bajar: async (d) => { const r = bajar(d); if (r instanceof Error) throw r; return r },
    subir: async (ruta) => { subidos.push(ruta) },
    sha256: async () => 'a'.repeat(64),
    apuntar: async (d, estado, x) => { apuntado.push({ d, estado, x }) },
    ahora: () => (reloj.t += reloj.paso),
  }
  return { p, apuntado, subidos }
}
const doc = (numero: number, libro: 'emitida' | 'recibida' = 'emitida'): DocPdf => ({ companyId: 'c1', accountId: 'a1', libro, ejercicio: 2026, actividad: 1, numero })

describe('ALT4b · la pasada de la cola', () => {
  it('guarda el que tiene, apunta «sin PDF» el que ERP10 no tiene y «fallo» el que falla; la ruta es la de la especificación', async () => {
    const { p, apuntado, subidos } = puerto([doc(1), doc(2, 'recibida'), doc(3), doc(4)], (d) =>
      d.numero === 1 ? { resultado: 'pdf', status: 200, pdf: PDF }
      : d.numero === 2 ? { resultado: 'sin_pdf', status: 404, motivo: 'ERP10 no tiene este PDF' }
      : d.numero === 3 ? { resultado: 'reintentar', status: 500, motivo: 'ERP10 contesta 500' }
      : new Error('red caída'))
    const r = await pasadaPdfErp10(p)
    expect(r).toEqual({ reclamados: 4, guardados: 1, sin_pdf: 1, fallos: 2, cortado: false })
    expect(subidos).toEqual(['a1/c1/erp10/emitida/2026/1/1.pdf'])
    expect(apuntado.map((a) => a.estado)).toEqual(['guardado', 'sin_pdf', 'fallo', 'fallo'])
    expect(apuntado[0].x).toMatchObject({ ruta: 'a1/c1/erp10/emitida/2026/1/1.pdf', bytes: PDF.length })
    expect(apuntado[3].x.motivo).toBe('red caída')
    expect(rutaPdfErp10(doc(2, 'recibida'))).toBe('a1/c1/erp10/recibida/2026/1/2.pdf')
  })
  it('una empresa que no se abre en ERP10 queda en fallo con su motivo', async () => {
    const { p, apuntado } = puerto([doc(1)], () => null)
    const r = await pasadaPdfErp10(p)
    expect(r.fallos).toBe(1)
    expect(apuntado[0].x.motivo).toMatch(/no se puede abrir en ERP10/)
  })
  it('al acercarse el tope de tiempo para y deja el resto para la pasada siguiente', async () => {
    const { p, apuntado } = puerto([doc(1), doc(2), doc(3)], () => ({ resultado: 'pdf', status: 200, pdf: PDF }), { t: 0, paso: 60_000 })
    const r = await pasadaPdfErp10(p, { topeMs: 100_000 })
    expect(r.cortado).toBe(true)
    expect(apuntado.length).toBeLessThan(3)
  })
})

describe('ALT4b · lo que dice la pantalla', () => {
  it('cada estado dice algo con contenido', () => {
    expect(fraseSinPdfErp10(null)).toMatch(/Bajando el PDF de ERP10/)
    expect(fraseSinPdfErp10({ estado: 'pendiente', ruta: null, motivo: null })).toMatch(/Bajando/)
    expect(fraseSinPdfErp10({ estado: 'sin_pdf', ruta: null, motivo: null })).toBe('ERP10 no tiene PDF de este documento.')
    expect(fraseSinPdfErp10({ estado: 'fallo', ruta: null, motivo: 'ERP10 contesta 500' })).toMatch(/No se ha podido bajar.*ERP10 contesta 500/)
  })
})
