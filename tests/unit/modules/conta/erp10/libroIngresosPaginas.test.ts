// tests/unit/modules/conta/erp10/libroIngresosPaginas.test.ts
//
// SAL1 (16/12) · Las lecturas de la salida del libro de ingresos van por páginas (leerTodas): la API de la base devuelve
// como mucho 1.000 filas por petición y no avisa. Con 1.500 facturas en el mes y 2.400 líneas, se leen todas, y lo que
// ya salió y lo que ERP10 ya tiene también. Una base de mentira con el tope de la API. Datos inventados (T11).

import { describe, expect, it, vi } from 'vitest'

type Fila = Record<string, unknown>
const TOPE = 1000
const datos: Record<string, Fila[]> = {}

/** Una consulta de mentira: filtra eq/neq/gte/lte/in, y devuelve como mucho 1.000 filas (o su .range). */
function consulta(nombre: string) {
  let filas = [...(datos[nombre] ?? [])]
  let tramo: [number, number] | null = null
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
    neq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] !== v); return q },
    gte: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) >= v); return q },
    lte: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) <= v); return q },
    in: (c: string, vs: unknown[]) => { filas = filas.filter((f) => vs.includes(f[c])); return q },
    order: () => q,
    range: (a: number, b: number) => { tramo = [a, b]; return q },
    then: (ok: (r: { data: Fila[]; error: null }) => unknown) => {
      const [a, b] = tramo ?? [0, TOPE - 1]
      return Promise.resolve(ok({ data: filas.slice(a, Math.min(b + 1, a + TOPE)), error: null }))
    },
  }
  return q
}
vi.mock('@/modules/conta/services/bd', () => ({ tabla: (n: string) => consulta(n), rpc: vi.fn(), mensaje: (p: string) => p }))

const { leerFacturasLibroEntre, leerSalidasLibro } = await import('@/modules/conta/services/libroIngresosService')

const A = 'cuenta', E = 'empresa'
datos.customer_invoice = Array.from({ length: 1500 }, (_, i) => ({
  id: `f${i}`, account_id: A, company_id: E, status: 'emitida', doc_type: 'factura', fiscal_year: 2026, series_code: '1', number: i + 1,
  number_text: `2026/1/${i + 1}`, issue_date: '2026-12-01', customer: { nif: 'B00000000', nombre: 'Cliente Inventado' },
  base: 100, tax: 21, surcharge_amount: 0, withholding_amount: 0, suplidos: 0, total: 121, pdf_path: 'p.pdf',
}))
datos.customer_invoice_line = datos.customer_invoice.flatMap((f, i) => Array.from({ length: i < 900 ? 2 : 1 }, (_, p) => ({
  id: `${f.id}-${p}`, account_id: A, invoice_id: f.id, position: p, concept: 'Inventado', amount: p ? 0 : 100, tax_pct: 21, tax_amount: p ? 0 : 21, withholding_rate_id: null,
})))
datos.conta_erp10_libro_salida_factura = datos.customer_invoice.slice(0, 1200).map((f) => ({
  id: `v${f.id}`, account_id: A, company_id: E, estado: 'salida', salida_id: 's1', invoice_id: f.id, numero: f.number_text, huella: 'h',
}))
datos.conta_estimacion_erp10 = datos.customer_invoice.slice(0, 1100).map((f) => ({ id: `k${f.id}`, account_id: A, company_id: E, tipo: 'emitida', documento_id: f.id }))
datos.conta_erp10_libro_salida = [{ id: 's1', account_id: A, company_id: E, mes: '2026-12-01', via: 'excel', facturas: 1200, total: 145200, creado_en: '2026-12-16T08:00:00Z' }]

describe('SAL1 · por páginas, sin el tope de 1.000 filas', () => {
  it('las 1.500 facturas del mes y sus 2.400 líneas', async () => {
    const fs = await leerFacturasLibroEntre(A, E, '2026-12-01', '2026-12-31')
    expect(fs).toHaveLength(1500)
    expect(fs.reduce((t, f) => t + f.lineas.length, 0)).toBe(2400)
  })
  it('lo que ya salió (1.200) y lo que ERP10 ya tiene (1.100)', async () => {
    const r = await leerSalidasLibro(A, E, '2026-12-01', datos.customer_invoice.map((f) => String(f.id)))
    expect(r.vivas).toHaveLength(1200)
    expect(r.enErp10.size).toBe(1100)
    expect(r.salidas).toHaveLength(1)
  })
})
