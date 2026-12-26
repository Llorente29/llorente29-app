// tests/conta/drv1/papel.test.ts
//
// PAP1 · El papel de una factura que ya está, sacado de un PDF de Drive con varias. Sin red ni base; todo inventado.
import { describe, expect, it } from 'vitest'
import { piezasDe, ponerPapeles, type FacturaSinPapel, type PuertoPapel } from '../../../supabase/functions/conta-drive-gastos/papel'

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
const fichero = (id: string, tipo = 'application/pdf') => ({ id, nombre: `${id}.pdf`, tipo, md5: null, bytes: 10, creado: null, ruta: '' })

function doble(facturas: FacturaSinPapel[], o: { poner?: boolean; fallaBajar?: boolean } = {}) {
  const subidos: string[] = [], puestos: string[] = [], bajados: string[] = []
  const p: PuertoPapel = {
    factura: async (id) => facturas.find((f) => f.id === id) ?? null,
    listar: async () => [fichero('mes'), fichero('foto', 'image/jpeg')],
    bajar: async (id) => { if (o.fallaBajar) throw new Error('Drive no contesta.'); bajados.push(id); return new Uint8Array([1]) },
    recortar: async (_b, pag) => pag.every((n) => n <= 3) ? new Uint8Array(pag) : null,
    subir: async (ruta) => { subidos.push(ruta) },
    poner: async (f) => { if (o.poner === false) return false; puestos.push(f.id); return true },
  }
  return { p, subidos, puestos, bajados }
}
const F = (id: string, x: Partial<FacturaSinPapel> = {}): FacturaSinPapel => ({ id, accountId: 'cuenta', folderId: 'carpeta', documento: null, ...x })

describe('piezasDe', () => {
  it('admite lo bien escrito y rechaza entero lo que no', () => {
    expect(piezasDe([{ factura: A, fichero: 'mes', paginas: [2] }])).toEqual([{ factura: A, fichero: 'mes', paginas: [2] }])
    for (const mal of [null, [], [{ factura: 'x', fichero: 'mes', paginas: [1] }], [{ factura: A, fichero: 'mes', paginas: [0] }], [{ factura: A, fichero: 'mes', paginas: [] }], [{ factura: A, paginas: [1] }], [null]]) expect(piezasDe(mal)).toBeNull()
  })
  it('no admite la misma factura dos veces', () => {
    expect(piezasDe([{ factura: A, fichero: 'mes', paginas: [1] }, { factura: A, fichero: 'mes', paginas: [2] }])).toBeNull()
  })
})

describe('ponerPapeles', () => {
  it('da a cada factura su página y baja el PDF una sola vez', async () => {
    const d = doble([F(A), F(B)])
    const r = await ponerPapeles([{ factura: A, fichero: 'mes', paginas: [1] }, { factura: B, fichero: 'mes', paginas: [3] }], d.p)
    expect(r.every((x) => x.ok)).toBe(true)
    expect(d.bajados).toEqual(['mes'])
    expect(d.subidos).toEqual([`cuenta/_papel/${A}.pdf`, `cuenta/_papel/${B}.pdf`])
    expect(d.puestos).toEqual([A, B])
  })
  it.each([
    ['ya tiene documento', F(A, { documento: 'otro.pdf' }), 'mes', [1]],
    ['su empresa no tiene carpeta', F(A, { folderId: null }), 'mes', [1]],
    ['el fichero no es de esa carpeta', F(A), 'de-otra', [1]],
    ['no es un PDF', F(A), 'foto', [1]],
    ['no hay esa página', F(A), 'mes', [9]],
  ])('no guarda nada si %s', async (_q, f, fic, paginas) => {
    const d = doble([f])
    const [r] = await ponerPapeles([{ factura: A, fichero: fic, paginas }], d.p)
    expect(r.ok).toBe(false)
    expect(d.subidos).toEqual([])
    expect(d.puestos).toEqual([])
  })
  it('una que falla no para a las demás, y dice por qué', async () => {
    const d = doble([F(A)], { fallaBajar: true })
    const r = await ponerPapeles([{ factura: A, fichero: 'mes', paginas: [1] }, { factura: B, fichero: 'mes', paginas: [1] }], d.p)
    expect(r.map((x) => x.texto)).toEqual(['Drive no contesta.', 'Esa factura no está.'])
  })
  it('si le ponen otro mientras tanto, lo dice', async () => {
    const [r] = await ponerPapeles([{ factura: A, fichero: 'mes', paginas: [1] }], doble([F(A)], { poner: false }).p)
    expect(r.ok).toBe(false)
  })
})
