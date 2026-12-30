// tests/conta/drv1/variasFacturas.test.ts
//
// VAR1 · Un PDF de Drive con varias facturas: cada una entra como un papel propio. Sin red ni base; ficheros inventados.
import { describe, expect, it } from 'vitest'
import { comprobarPartes } from '../../../supabase/functions/_shared/variasFacturas'
import { pasarCarpeta, type Pieza, type PuertoDrive } from '../../../supabase/functions/conta-drive-gastos/pasada'
import { esDeVarias, marcaDeVarias } from '../../../supabase/functions/conta-drive-gastos/marca'

const F = { id: 'pdf1', nombre: 'noviembre.pdf', tipo: 'application/pdf', md5: 'm1', bytes: 1000, creado: '2026-11-20T10:00:00Z', ruta: 'NOV' }
const CARPETA = { id: 'c1', accountId: 'a1', folderId: 'dr', desde: '2026-11-01' }
const piezas = (n: number): Pieza[] => Array.from({ length: n }, (_, i) => ({ bytes: new Uint8Array([i + 1]), numero: `F${i + 1}`, paginas: [i + 1] }))

function doble(o: { partes: Pieza[] | null; lectura?: Record<string, string>; anterior?: { numero: string | null } | null; reloj?: number[] }) {
  let n = 0
  const apuntes: { driveId: string; estado: string; inboxId: string | null; texto: string }[] = []
  const leidos: string[] = []
  const p: PuertoDrive = {
    listar: async () => [F], vistos: async () => [],
    bajar: async () => new Uint8Array([9, 9]),
    sha256: async (b) => `sha-${[...b].join('')}`,
    subir: async () => {},
    llegada: async (_c, x) => ({ id: `in-${x.driveId}`, yaEstaba: false }),
    leer: async (_c, inbox) => { leidos.push(inbox); return { estado: o.lectura?.[inbox] ?? 'factura', texto: 'leída' } },
    apuntar: async (_c, x) => { apuntes.push({ driveId: x.driveId, estado: x.estado, inboxId: x.inboxId, texto: x.texto }) },
    partir: async () => o.partes,
    anterior: async () => o.anterior ?? null,
    ahora: () => (o.reloj ? o.reloj[Math.min(n++, o.reloj.length - 1)] : 0),
  }
  return { p, apuntes, leidos }
}

describe('VAR1 · comprobar lo que dice la IA', () => {
  const buena = { facturas: [{ numero: 'A-1', paginas: [1, 2] }, { numero: 'A-2', paginas: [3] }] }
  it('acepta páginas completas y sin repetir', () => expect(comprobarPartes(buena, 3)?.map((x) => x.paginas)).toEqual([[1, 2], [3]]))
  it('una sola factura no se parte', () => expect(comprobarPartes({ facturas: [{ numero: 'A', paginas: [1, 2, 3] }] }, 3)).toBeNull())
  it('una página sin dueño, repetida o fuera del PDF: no se parte', () => {
    expect(comprobarPartes({ facturas: [{ numero: 'A', paginas: [1] }, { numero: 'B', paginas: [3] }] }, 3)).toBeNull()
    expect(comprobarPartes({ facturas: [{ numero: 'A', paginas: [1, 2] }, { numero: 'B', paginas: [2, 3] }] }, 3)).toBeNull()
    expect(comprobarPartes({ facturas: [{ numero: 'A', paginas: [1, 2] }, { numero: 'B', paginas: [3, 4] }] }, 3)).toBeNull()
  })
  it('el mismo número dos veces es la misma factura: no se parte', () =>
    expect(comprobarPartes({ facturas: [{ numero: 'a-1', paginas: [1] }, { numero: 'A-1', paginas: [2] }] }, 2)).toBeNull())
  it('basura: null', () => { expect(comprobarPartes(null, 3)).toBeNull(); expect(comprobarPartes({ facturas: 'x' }, 3)).toBeNull() })
})

describe('VAR1 · la pasada con un PDF de varias facturas', () => {
  it('lee cada factura por su lado y apunta el fichero con lo que trae', async () => {
    const d = doble({ partes: piezas(3) })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual(['in-pdf1#1', 'in-pdf1#2', 'in-pdf1#3'])
    expect(r.facturas).toBe(3)
    const original = d.apuntes.find((a) => a.driveId === 'pdf1')!
    expect(original.estado).toBe('factura')
    expect(original.inboxId).toBe('in-pdf1#1')
    expect(esDeVarias(original.texto)).toBe(true)
    expect(original.texto).toContain('Trae 3 facturas')
  })
  it('una pieza que repite otra ya leída no se vuelve a leer', async () => {
    const d = doble({ partes: piezas(2) })
    d.p.llegada = async (_c, x) => (x.driveId.endsWith('#1') ? { id: 'previo', yaEstaba: true, estado: 'leida' } : { id: `in-${x.driveId}`, yaEstaba: false })
    await pasarCarpeta(CARPETA, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual(['in-pdf1#2'])
    expect(d.apuntes.find((a) => a.driveId === 'pdf1#1')?.estado).toBe('repetido')
  })
  it('si no trae varias, se lee entero como siempre', async () => {
    const d = doble({ partes: null })
    await pasarCarpeta(CARPETA, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual(['in-pdf1'])
  })
  it('un repaso no toca lo que no trae varias', async () => {
    const d = doble({ partes: null })
    await pasarCarpeta({ ...CARPETA, repaso: new Set(['pdf1']) }, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual([])
    expect(d.apuntes).toEqual([])
  })
  it('un repaso parte y lee las piezas de un fichero ya leído', async () => {
    const d = doble({ partes: piezas(2) })
    await pasarCarpeta({ ...CARPETA, repaso: new Set(['pdf1']) }, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toHaveLength(2)
  })
})

describe('VAR1 · fallos, tiempo y repaso', () => {
  it('si una pieza falla al leer, el fichero queda en error para repetirlo', async () => {
    const d = doble({ partes: piezas(2), lectura: { 'in-pdf1#2': 'error' } })
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.apuntes.find((a) => a.driveId === 'pdf1')?.estado).toBe('error')
    expect(r.fallos).toBe(1)
  })
  it('si se acaba el tiempo a mitad, lo que falta queda dicho y el fichero en error', async () => {
    const d = doble({ partes: piezas(3), reloj: [0, 0, 0, 0, 500, 500, 500] })
    await pasarCarpeta(CARPETA, d.p, { limite: 5, hastaMs: 100 })
    const o = d.apuntes.find((a) => a.driveId === 'pdf1')!
    expect(o.estado).toBe('error')
    expect(o.texto).toContain('sin leer aún')
  })
  it('en repaso, no se vuelve a leer la factura que ya salió del PDF entero', async () => {
    const d = doble({ partes: piezas(3), anterior: { numero: 'f-1' } })
    await pasarCarpeta({ ...CARPETA, repaso: new Set(['pdf1']) }, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual(['in-pdf1#2', 'in-pdf1#3'])
  })
  it('en repaso, si no se sabe cuál era la ya leída, no se lee nada', async () => {
    const d = doble({ partes: piezas(3), anterior: { numero: 'otra' } })
    await pasarCarpeta({ ...CARPETA, repaso: new Set(['pdf1']) }, d.p, { limite: 5, hastaMs: 1e9 })
    expect(d.leidos).toEqual([])
    expect(d.apuntes.find((a) => a.driveId === 'pdf1')?.texto).toContain('revísalo a mano')
  })
})

describe('VAR1 · la marca de un PDF con varias', () => {
  it('contabilizada solo si lo están todas', () => {
    expect(marcaDeVarias(['[CONTABILIZADA]', '[CONTABILIZADA]'])).toBe('[CONTABILIZADA]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[REPETIDA]'])).toBe('[CONTABILIZADA]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[POR REVISAR]'])).toBe('[POR REVISAR]')
    expect(marcaDeVarias(['[CONTABILIZADA]', null])).toBe('[POR REVISAR]')
    expect(marcaDeVarias([])).toBe('[POR REVISAR]')
  })
})
