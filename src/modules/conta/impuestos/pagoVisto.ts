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

/** Lo que se dice: «Pagado el 21/12 · falta el justificante». */
export const fraseDelPago = (p: { fecha: string }) => `Pagado el ${p.fecha.slice(8, 10)}/${p.fecha.slice(5, 7)} · falta el justificante`

/** El pago de un plazo: los del mes del plazo, sumados; la fecha, la del último. */
function pagoDe(pagos: readonly PagoVisto[], empresa: string, plazo: string | null): { fecha: string; importe: number } | null {
  if (!plazo) return null
  const suyos = pagos.filter((p) => p.empresa === empresa && p.mes === mesDe(plazo))
  if (suyos.length === 0) return null
  return { fecha: suyos.map((p) => p.fecha).sort().pop()!, importe: suyos.reduce((t, p) => t + Math.round(p.importe * 100), 0) / 100 }
}

const porMirar = (m: ModeloCliente) => m.modelo === '202' && !['presentado', 'no_hace_falta', 'listo'].includes(m.estado) && (m.atrasado || m.urgente)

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
  let vencen = 0
  let vistos = 0
  const clientes = t.clientes.map((c): ClienteDespacho => {
    let suyo: { fecha: string } | null = null
    let urgentesMenos = 0
    const modelos = c.modelos.map((m) => {
      const pago = porMirar(m) ? pagoDe(pagos, c.empresa, m.plazo_suyo ?? m.plazo) : null
      if (!pago) return m
      suyo = pago
      vistos += 1
      if (m.atrasado) atrasados += 1
      else if (m.urgente) vencen += 1
      if (m.urgente) urgentesMenos += 1
      return { ...m, atrasado: false, urgente: false, pago_visto: pago }
    })
    if (!suyo) return c
    const sobreEl202 = c.siguiente_paso.includes('202')
    return {
      ...c, modelos, urgentes: Math.max(0, c.urgentes - urgentesMenos),
      siguiente_paso: sobreEl202 ? `202: ${fraseDelPago(suyo).toLowerCase()}` : c.siguiente_paso,
    }
  })
  if (vistos === 0) return t
  return {
    ...t, clientes,
    resumen: { ...t.resumen, atrasados: t.resumen.atrasados - atrasados, vencen: t.resumen.vencen - vencen, pagados_sin_justificante: vistos },
  }
}

const filaPorMirar = (f: FilaCalendario) => f.modelo === '202' && f.atrasado
  && (!f.declaracion || ['pending', 'draft', 'reviewed'].includes(f.declaracion.estado))

export const mesesPorMirar = (c: Calendario): string[] => [...new Set(c.filas.filter(filaPorMirar).map((f) => mesDe(f.presentacion)))]

export function calendarioConPagosVistos(c: Calendario, empresa: string, pagos: readonly PagoVisto[]): Calendario {
  return {
    ...c,
    filas: c.filas.map((f) => {
      const pago = filaPorMirar(f) ? pagoDe(pagos, empresa, f.presentacion) : null
      return pago ? { ...f, atrasado: false, pago_visto: pago } : f
    }),
  }
}
