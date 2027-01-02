// tests/unit/modules/conta/conector/facturas.test.ts
//
// IAN5 · Las facturas de un cliente para la IA: qué se tapa, qué suma, que solo lee y que no confunde «no hay» con «no puedo verlo».
import { describe, expect, it } from 'vitest'
import { consultarSumied, type ClienteBd } from '../../../../../supabase/functions/_shared/conector/consultar.ts'
import { pedidoDe } from '../../../../../supabase/functions/_shared/conector/facturas.ts'
import { conceptoTapado, esEmpresa, esGenerico, numeroTapado, sinElNombre } from '../../../../../supabase/functions/_shared/conector/tapar.ts'

const CUENTA = 'c0000000-0000-4000-8000-000000000001', PARTY = 'a0000000-0000-4000-8000-000000000001', EMPRESA = 'e0000000-0000-4000-8000-000000000001'
type Fila = Record<string, unknown>

/** Una base de mentira que filtra de verdad por lo que se le pide y no deja hacer nada más que leer. */
function base(tablas: Record<string, Fila[]>, falla: Record<string, { code: string; message: string }> = {}) {
  const pedidas: string[] = []
  const from = (t: string) => {
    pedidas.push(t)
    let filas = tablas[t] ?? [], columnas = ''
    const q = {
      select: (c: string) => { columnas = c; return q },
      eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
      in: (c: string, v: string[]) => { filas = filas.filter((f) => v.includes(String(f[c]))); return q },
      is: (c: string) => { filas = filas.filter((f) => f[c] == null); return q },
      gte: (c: string, v: string) => { filas = filas.filter((f) => String(f[c] ?? '') >= v); return q },
      lte: (c: string, v: string) => { filas = filas.filter((f) => f[c] != null && String(f[c]) <= v); return q },
      order: () => q,
      range: (a: number, b: number) => { filas = filas.slice(a, b + 1); return q },
      then: (bien: (r: unknown) => unknown) => Promise.resolve(falla[t] ? { data: null, error: falla[t] }
        : { data: filas.map((f) => Object.fromEntries(columnas.split(', ').map((c) => [c, f[c] ?? null]))), error: null }).then(bien),
    }
    return q
  }
  return { bd: { from, rpc: () => { throw new Error('no toca') } } as unknown as ClienteBd, pedidas }
}
const de = { account_id: CUENTA, company_id: EMPRESA }
const enlazado = {
  party: [{ id: PARTY, account_id: CUENTA, name: 'Viajes Inventados SL' }],
  conta_despacho_empresa: [{ account_id: CUENTA, party_id: PARTY, company_id: EMPRESA }],
  company: [{ id: EMPRESA, account_id: CUENTA }],
}
const venta = (m: Fila): Fila => ({ ...de, status: 'emitida', doc_type: 'factura', issue_date: '2026-11-10', customer: {}, base: 100, tax: 21, total: 121, ...m })
const compra = (m: Fila): Fila => ({ ...de, doc_kind: 'invoice', status: 'aprobada', invoice_date: '2026-11-05', tax_base_total: 200, tax_total: 42, grand_total: 242, ...m })
const libro = (m: Fila): Fila => ({ ...de, invoice_type: 'F1', documents_count: 1, issue_date: '2026-11-03', tax_base: 10, tax_amount: 1, source_type: 'migrated', ...m })
const pide = (bd: ClienteBd, args: Fila) => consultarSumied(bd, { cuenta: CUENTA, despacho: 'Asesoría Ejemplo' }, 'ver_facturas', PARTY, { cliente_id: PARTY, desde: '2026-11-01', hasta: '2026-11-30', ...args })

describe('lo que se tapa', () => {
  it('del concepto solo salen palabras corrientes, números cortos y fechas', () => {
    expect(conceptoTapado('Viaje a Roma 12/11/2026 Sra. Inventada Supuesta x2 noches')).toBe('Viaje a Roma 12/11/2026 [tapado] x2 noches')
    expect(conceptoTapado('HOTEL 3 NOCHES / FULANITA DE TAL Y MENGANO')).toBe('HOTEL 3 NOCHES / [tapado] DE TAL Y [tapado]'.replace('DE TAL', 'DE [tapado]'))
    expect(conceptoTapado('Expediente 2026-00123, vuelo IB3170')).toBe('Expediente 2026-00123, vuelo IB3170')
    expect(conceptoTapado('')).toBe('')
  })
  it('teléfonos, correos, documentos, localizadores y fechas de nacimiento', () => {
    for (const x of ['612 34 56 78', '+34612345678', 'alguien@ejemplo.invalid', '12345678Z', '12.345.678-Z', 'X1234567L', 'AAA123456', 'AAA 123456', 'X7K2PQ', '12/03/1980', '12-03-80', '1980-03-12', 'ES91 2100 0418 4502 0005 1332'])
      expect(conceptoTapado(`viaje ${x}`), x).toBe('viaje [tapado]')
  })
  it('un nombre que también es un mes, una ciudad o una palabra no se cuela', () => {
    for (const x of ['Julio', 'Abril', 'Domingo', 'Luz', 'Rosa', 'Mar', 'León', 'Santiago', 'Valencia', 'Israel', 'Orlando', 'Plaza', 'Puente', 'Lima'])
      expect(conceptoTapado(`billete de ${x} Supuesto`), x).toBe('billete de [tapado]')
    expect(conceptoTapado('cuota de julio de 2026')).toBe('cuota de julio de 2026')
  })
  it('las marcas internas no se pueden traer escritas', () => {
    expect(conceptoTapado('\uE000\uE100 viaje 12/11/2026')).toBe('viaje 12/11/2026')
  })
  it('empresa o persona: manda el NIF español; sin él, la forma jurídica; ante la duda, persona', () => {
    expect(esEmpresa('Lo que sea', 'B12345678')).toBe(true)
    expect(esEmpresa('Supuesta Inventada SL', '12345678Z')).toBe(false)
    expect(esEmpresa('Fulanita y Mengano CB', 'E12345678')).toBe(false)
    expect(esEmpresa('Aerolínea Inventada DAC', 'IE1234567X')).toBe(true)
    expect(esEmpresa('Hotel Inventado, S.L.', null)).toBe(true)
    expect(esEmpresa('Fulanita Supuesta', null)).toBe(false)
  })
  it('el número, con su prefijo; una palabra larga, no', () => {
    expect(numeroTapado('F-2026/001')).toBe('F-2026/001')
    expect(numeroTapado('SUPUESTA-3')).toBe('[tapado]-3')
  })
})

describe('lo que se repite (IAN6)', () => {
  it('del concepto se quita el nombre que ya se ve, entero o cortado; una sola palabra en común, no', () => {
    const n = ['Hoteles Inventados del Norte SL']
    expect(sinElNombre('H-7-HOTELES INVENTADOS DEL NORTE, S', n)).toBe('H-7')
    expect(sinElNombre('H-7-HOTELES INVENTA', n)).toBe('H-7')
    expect(sinElNombre('Hoteles Inventados del Norte SL - 3 noches', n)).toBe('3 noches')
    expect(sinElNombre('H-7-Hoteles Inventados del Norte, S.L.', n)).toBe('H-7')
    expect(sinElNombre('Hoteles en Roma', n)).toBe('Hoteles en Roma')
    expect(sinElNombre('Hoteles Inventados', [])).toBe('Hoteles Inventados')
  })
  it('la ficha genérica, solo si el nombre entero lo dice', () => {
    for (const x of ['CLIENTES', 'Clientes varios', 'Cliente contado', 'Varios clientes', 'Público general']) expect(esGenerico(x), x).toBe(true)
    for (const x of ['Clientes Supuesta', 'Fulanita', 'Ventas Mengano', '', null]) expect(esGenerico(x), String(x)).toBe(false)
  })
  it('en la tabla: el genérico con su nombre, el concepto repetido vacío y la persona, tapada en los dos sitios', async () => {
    const { bd } = base({
      ...enlazado,
      customer_invoice: [venta({ id: 'v1', number_text: '77', customer: { nombre: 'CLIENTES' } }), venta({ id: 'v2', number_text: '78', customer: { nombre: 'Fulanita Supuesta' } })],
      customer_invoice_line: [{ id: 'l1', account_id: CUENTA, invoice_id: 'v1', position: 1, concept: '77-CLIENTES' }, { id: 'l2', account_id: CUENTA, invoice_id: 'v2', position: 1, concept: '78-Fulanita Supuesta' }],
      supplier: [{ id: 's1', account_id: CUENTA, name: 'Inventos Varios', legal_name: null }, { id: 's2', account_id: CUENTA, name: 'Grupo Dudoso' }],
      supplier_invoice: [compra({ id: 'c1', supplier_id: 's1', issuer_name: 'Inventos Varios SL', invoice_number: '5', entry_concept: '5-INVENTOS VARIOS' }), compra({ id: 'c2', supplier_id: 's2', invoice_number: '6', entry_concept: '6-GRUPO DUDOSO' })],
    })
    const v = (await pide(bd, { tipo: 'venta' })).texto, c = (await pide(bd, { tipo: 'compra' })).texto
    expect(v).toContain('| 77 | Clientes varios | — |')
    expect(v).toMatch(/\| 78 \| Particular o autónomo [0-9a-f]{8} \| 78-\[tapado\] \|/)
    expect(c).toContain('| 5 | Inventos Varios SL | — |')
    expect(c).toMatch(/\| 6 \| Particular o autónomo [0-9a-f]{8} \| 6-GRUPO \[tapado\] \|/)
  })
})

describe('el pedido', () => {
  it('sin fechas, los últimos doce meses; con una sola, un año desde ella', () => {
    expect(pedidoDe({ tipo: 'venta' }, '2027-01-02')).toEqual({ tipo: 'venta', desde: '2026-01-03', hasta: '2027-01-02', buscar: '' })
    expect(pedidoDe({ tipo: 'venta', desde: '2026-10-01' }, '2027-01-02')).toMatchObject({ desde: '2026-10-01', hasta: '2027-01-02' })
  })
  it('lo que no vale se dice', () => {
    for (const x of [{}, { tipo: 'otra' }, { tipo: 'venta', desde: '2026-02-30' }, { tipo: 'venta', desde: '2026-12-01', hasta: '2026-11-01' }, { tipo: 'venta', desde: '2024-01-01', hasta: '2026-01-01' }])
      expect(typeof pedidoDe(x, '2027-01-02'), JSON.stringify(x)).toBe('string')
  })
})

describe('las facturas', () => {
  it('venta: ninguna persona sale, la anulada no suma y lo del libro no se repite', async () => {
    const { bd } = base({
      ...enlazado,
      customer_invoice: [
        venta({ id: 'v1', entry_id: 'a1', number_text: 'F-1', party_id: 'p1', customer: { nombre: 'Fulanita Supuesta', nif: '12345678Z' } }),
        venta({ id: 'v2', entry_id: 'a2', number_text: 'F-2', party_id: 'p1', customer: { nombre: 'Fulanita Supuesta', nif: '12345678Z' }, issue_date: '2026-11-11' }),
        venta({ id: 'v3', entry_id: 'a3', number_text: 'F-3', customer: { nombre: 'Empresa Inventada SL', nif: 'B12345678' }, status: 'anulada' }),
        venta({ id: 'v4', number_text: null, status: 'borrador' }),
        venta({ id: 'v5', number_text: 'X-9', company_id: 'otra' }),
      ],
      customer_invoice_line: [{ id: 'l1', account_id: CUENTA, invoice_id: 'v1', position: 1, concept: 'Viaje a Roma de Fulanita Supuesta y Mengano' }],
      vat_book_entry: [libro({ id: 'b1', book: 'issued', entry_id: 'a1', number: 'F-1' }),
        libro({ id: 'b2', book: 'issued', entry_id: 'a9', number: 'T-1', counterpart_name: 'Zutano Supuesto' }), libro({ id: 'b3', book: 'issued', entry_id: 'a9', number: 'T-1', counterpart_name: 'Zutano Supuesto', tax_base: 5, tax_amount: 0 })],
      journal_entry: [{ id: 'a9', account_id: CUENTA, concept: 'Factura T-1 Zutano Supuesto' }],
    })
    const r = await pide(bd, { tipo: 'venta' })
    expect(r.error).toBeUndefined()
    expect(r.texto).not.toMatch(/Fulanita|Supuest|Mengano|Zutano|12345678|X-9/i)
    expect(r.texto).toContain('3 facturas: base 215,00 €, IVA 43,00 €, total 258,00 €.')
    expect(r.texto).toContain('Viaje a Roma de [tapado] y [tapado]')
    expect(r.texto).toMatch(/Empresa Inventada SL .* anulada, no suma/)
    const codigos = [...r.texto.matchAll(/\| F-[12] \| Particular o autónomo ([0-9a-f]{8}) /g)].map((m) => m[1])
    expect(codigos).toHaveLength(2)
    expect(codigos[0]).toBe(codigos[1])
  })
  it('compra: con las que están sin contabilizar; el abono resta; la descartada no sale; la que no tiene fecha se cuenta', async () => {
    const { bd, pedidas } = base({
      ...enlazado,
      supplier: [{ id: 's1', account_id: CUENTA, name: 'Hotel Inventado', legal_name: 'Hoteles Inventados SL', tax_id: 'B12345678' }, { id: 's2', account_id: CUENTA, name: 'Guía Supuesta', tax_id: '12345678Z' }],
      supplier_invoice: [compra({ id: 'c1', supplier_id: 's1', journal_entry_id: 'a1', invoice_number: 'H-7' }), compra({ id: 'c2', supplier_id: 's2', invoice_number: '8', withholding_amount: 30 }),
        compra({ id: 'c3', supplier_id: 's1', doc_kind: 'credit_note', tax_base_total: 50, tax_total: 10.5, grand_total: 60.5 }), compra({ id: 'c4', status: 'descartada' }), compra({ id: 'c5', invoice_date: null })],
      supplier_invoice_line: [{ id: 'l1', supplier_invoice_id: 'c1', position: 1, raw_text: 'Alojamiento 3 noches Fulanita Supuesta' }],
      vat_book_entry: [libro({ id: 'b1', book: 'received', entry_id: 'a1', source_id: 'c1', source_type: 'supplier_invoice' })],
    })
    const t = (await pide(bd, { tipo: 'compra' })).texto
    expect(t).toContain('3 facturas: base 350,00 €, IVA 73,50 €, retención 30,00 €, total 423,50 €.')
    expect(t).toContain('| 05/11/2026 | H-7 | Hoteles Inventados SL | Alojamiento 3 noches [tapado] | 200,00 € | 42,00 € | 0,00 € | 242,00 € | contabilizada |')
    expect(t).toContain('sin contabilizar, abono')
    expect(t).toContain('1 factura recibida sin fecha')
    expect(t).not.toMatch(/Supuesta|12345678/)
    // Primero el enlace con su empresa: es el que dice si la persona puede con ella.
    expect(pedidas.slice(0, 3)).toEqual(['party', 'conta_despacho_empresa', 'company'])
  })
  it('se busca en lo que se ve: el nombre de un viajero no dice si está', async () => {
    const t = { ...enlazado, customer_invoice: [venta({ id: 'v1', number_text: 'F-1', customer: { nombre: 'Fulanita Supuesta' } })], customer_invoice_line: [{ id: 'l1', account_id: CUENTA, invoice_id: 'v1', position: 1, concept: 'Viaje a Roma Fulanita' }] }
    expect((await pide(base(t).bd, { tipo: 'venta', buscar: 'fulanita' })).texto).toContain('No hay ninguna en Sumied.')
    expect((await pide(base(t).bd, { tipo: 'venta', buscar: 'roma' })).texto).toContain('1 factura:')
  })
  it('más de 1.000 se leen todas y se dice cuántas no salen', async () => {
    const t = (await pide(base({ ...enlazado, customer_invoice: Array.from({ length: 1200 }, (_, i) => venta({ id: `v${i}`, number_text: `F-${i}` })) }).bd, { tipo: 'venta' })).texto
    expect(t).toContain('1200 facturas: base 120.000,00 €')
    expect(t).toContain('Aquí van las 150 más recientes, de 1200.')
  })
  it('«no puedo verlo» no es «no hay»; y un fallo de la base no enseña su detalle', async () => {
    expect((await pide(base({}).bd, { tipo: 'venta' })).texto).toContain('No encuentro a ese cliente')
    expect((await pide(base({ party: enlazado.party }).bd, { tipo: 'venta' })).texto).toContain('o tu usuario no puede verla')
    expect((await pide(base({ ...enlazado, company: [] }).bd, { tipo: 'venta' })).texto).toContain('está en otra cuenta')
    const mal = await pide(base(enlazado, { customer_invoice: { code: '42P01', message: 'relation "x" does not exist' } }).bd, { tipo: 'venta' })
    expect(mal).toMatchObject({ error: true })
    expect(mal.texto).not.toContain('relation')
    expect((await pide(base(enlazado, { vat_book_entry: { code: '42501', message: 'No tienes permiso para esto.' } }).bd, { tipo: 'venta' })).texto).toContain('No tienes permiso')
  })
})
