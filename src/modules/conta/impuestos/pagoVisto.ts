// src/modules/conta/impuestos/pagoVisto.ts
//
// El 202 pagado y sin justificante. Puro: recibe lo que dice la base y los pagos vistos en los libros
// (services/pagosCuentaService) y devuelve lo mismo sin darlo por atrasado NI por presentado. El despacho y el calendario
// dicen así lo mismo del mismo modelo.

import type { ClienteDespacho, ModeloCliente, TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import type { Calendario, FilaCalendario } from '@/modules/conta/impuestos/calendario'

export interface PagoVisto { empresa: string; mes: string; fecha: string; importe: number }

export const mesDe = (iso: string) => iso.slice(0, 7)
export const finDeMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10)

export interface LineaDeAsiento { entry_id: string; debit: number | string; credit: number | string; company_account: { code: string } }

/** De estos asientos, los que son solo un pago a cuenta (473 al debe contra 57x al haber, por lo mismo) y su importe. */
export function soloPagosACuenta(lineas: readonly LineaDeAsiento[]): Map<string, number> {
  const porAsiento = new Map<string, LineaDeAsiento[]>()
  for (const l of lineas) porAsiento.set(l.entry_id, [...(porAsiento.get(l.entry_id) ?? []), l])
  const r = new Map<string, number>()
  const cent = (n: number | string) => Math.round(Number(n) * 100)
  for (const [id, suyas] of porAsiento) {
    let debe = 0
    let haber = 0
    const limpio = suyas.every((l) => {
      const d = cent(l.debit)
      const h = cent(l.credit)
      if (l.company_account.code.startsWith('473') && h === 0) { debe += d; return true }
      if (l.company_account.code.startsWith('57') && d === 0) { haber += h; return true }
      return false
    })
    if (limpio && debe > 0 && debe === haber) r.set(id, debe / 100)
  }
  return r
}

/** Lo que se dice: «Pagado el 21/12 · falta el justificante». */
export const fraseDelPago = (p: { fecha: string }) => `Pagado el ${p.fecha.slice(8, 10)}/${p.fecha.slice(5, 7)} · falta el justificante`

/** El pago de un plazo: los del mes del plazo, sumados; la fecha, la del último. */
function pagoDe(pagos: readonly PagoVisto[], empresa: string, plazo: string | null, declarado: number | null): { fecha: string; importe: number } | null {
  if (!plazo) return null
  const suyos = pagos.filter((p) => p.empresa === empresa && p.mes === mesDe(plazo))
  if (suyos.length === 0) return null
  const cent = suyos.reduce((t, p) => t + Math.round(p.importe * 100), 0)
  // Con la declaración calculada, lo pagado tiene que ser lo que sale a pagar.
  if (declarado && Math.round(declarado * 100) !== cent) return null
  return { fecha: suyos.map((p) => p.fecha).sort().pop()!, importe: cent / 100 }
}

// Solo lo ya vencido, igual que en el calendario.
const porMirar = (m: ModeloCliente) => m.modelo === '202' && !['presentado', 'no_hace_falta'].includes(m.estado) && m.atrasado === true

/** Los meses de plazo de los 202 que habría que mirar, con sus empresas. */
export function pagosPorMirar(t: TrimestreDespacho): Map<string, string[]> {
  const r = new Map<string, string[]>()
  for (const c of t.clientes) {
    for (const m of c.modelos) {
      const plazo = m.plazo_suyo ?? m.plazo
      if (porMirar(m) && plazo) r.set(mesDe(plazo), [...(r.get(mesDe(plazo)) ?? []), c.empresa])
    }
  }
  return r
}

export function conPagosVistos(t: TrimestreDespacho, pagos: readonly PagoVisto[]): TrimestreDespacho {
  let atrasados = 0
  const clientes = t.clientes.map((c): ClienteDespacho => {
    let suyo: { fecha: string } | null = null
    let urgentesMenos = 0
    const modelos = c.modelos.map((m) => {
      const pago = porMirar(m) ? pagoDe(pagos, c.empresa, m.plazo_suyo ?? m.plazo, m.importe) : null
      if (!pago) return m
      suyo = pago
      atrasados += 1
      // La base no cuenta lo «listo» entre los urgentes del cliente.
      if (m.urgente && m.estado !== 'listo') urgentesMenos += 1
      return { ...m, atrasado: false, urgente: false, pago_visto: pago }
    })
    if (!suyo) return c
    const sobreEl202 = /\b202\b/.test(c.siguiente_paso)
    return {
      ...c, modelos, urgentes: Math.max(0, c.urgentes - urgentesMenos),
      siguiente_paso: sobreEl202 ? `202: ${fraseDelPago(suyo).toLowerCase()}` : c.siguiente_paso,
    }
  })
  if (atrasados === 0) return t
  return {
    ...t, clientes,
    resumen: { ...t.resumen, atrasados: t.resumen.atrasados - atrasados, pagados_sin_justificante: atrasados },
  }
}

const filaPorMirar = (f: FilaCalendario) => f.modelo === '202' && f.atrasado
  && (!f.declaracion || ['pending', 'draft', 'reviewed'].includes(f.declaracion.estado))

export const mesesPorMirar = (c: Calendario): string[] => [...new Set(c.filas.filter(filaPorMirar).map((f) => mesDe(f.presentacion)))]

export function calendarioConPagosVistos(c: Calendario, empresa: string, pagos: readonly PagoVisto[]): Calendario {
  return {
    ...c,
    filas: c.filas.map((f) => {
      const pago = filaPorMirar(f) ? pagoDe(pagos, empresa, f.presentacion, f.declaracion?.importe ?? null) : null
      return pago ? { ...f, atrasado: false, pago_visto: pago } : f
    }),
  }
}
