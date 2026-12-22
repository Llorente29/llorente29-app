// supabase/functions/_shared/conector/respuestas.ts
//
// IAN1 · Lo que Sumied le contesta a la IA, en texto. Las cifras salen ya hechas del motor de siempre (desgloseCarta.ts, el
// mismo de «Te deben» y de la carta): la IA no suma. DNI, NIF, IBAN y NAF, tapados (taparIdentificadores, el de FD17).

import { desgloseDeLaBase, euros, SIN_EXTRAS, type ExtrasDesglose } from '../cobros/desgloseCarta.ts'
import { SECCIONES, taparIdentificadores, type MaterialFicha, type SeccionResumen } from '../crm/resumenFicha.ts'

export const limpio = (x: unknown) => taparIdentificadores(String(x ?? '')).replace(/\s+/g, ' ').trim()
export const fecha = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

export interface Busqueda { clientes: { id: string; nombre: string; ciudad: string | null; estado: string | null }[]; total: number }

export function textoBusqueda(b: Busqueda, pedido: string): string {
  if (!b.clientes.length) return `No hay ningún cliente con «${limpio(pedido)}» en el nombre.`
  const filas = b.clientes.map((c) => `- ${[limpio(c.nombre), limpio(c.ciudad), c.estado ? `estado: ${limpio(c.estado)}` : ''].filter(Boolean).join(' · ')} · id: ${c.id}`)
  const cuantos = b.total === 1 ? '1 cliente' : `${b.total} clientes`
  return `${cuantos} con «${limpio(pedido)}»${b.total > b.clientes.length ? `; aquí van los ${b.clientes.length} primeros, afina el nombre para ver los demás` : ''}:\n${filas.join('\n')}`
}

export function textoFicha(m: MaterialFicha, hoy: string): string {
  const orden = Object.keys(SECCIONES) as SeccionResumen[]
  const bloques = orden.map((s) => {
    const filas = m.filas.filter((f) => f.seccion === s)
    return filas.length ? `## ${SECCIONES[s]}\n${filas.map((f) => `- ${limpio(f.etiqueta)}: ${limpio(f.valor)}`).join('\n')}` : ''
  }).filter(Boolean)
  return `# ${limpio(m.cliente)}\nFicha en Sumied a ${fecha(hoy)}.\n\n${bloques.length ? bloques.join('\n\n') : 'La ficha solo tiene el nombre.'}`
}

export interface EmpresaQueCobra {
  company_id: string; empresa: string | null; hoy: string; desde: string
  cuotas: Record<string, unknown>[]; cobros_sin_cuota: Record<string, unknown>[]; ajustes?: { recargo_cent?: number | null } | null
}

export function textoDeuda(cliente: string, partyId: string, empresas: { e: EmpresaQueCobra; extras?: ExtrasDesglose }[], hoy: string): string {
  const alcance = 'Cuenta lo mismo que «Te deben» en Sumied: los recibos devueltos o que no se llegaron a cargar desde el 01/11/2026 y la deuda anterior que se haya apuntado. Un recibo que aún no se ha pasado al cobro no sale aquí.'
  if (!empresas.length) return `# ${limpio(cliente)}\nSumied no tiene recibos ni deuda apuntada de este cliente a ${fecha(hoy)}.\n\n${alcance}`
  let total = 0
  const bloques = empresas.map(({ e, extras }) => {
    const d = desgloseDeLaBase(e, partyId, extras ?? SIN_EXTRAS)
    total += d.totalCent
    const lineas = d.lineas.map((l) => {
      const dias = [l.cargado ? `cargado el ${fecha(l.cargado)}` : '', l.devuelto ? `devuelto el ${fecha(l.devuelto)}` : ''].filter(Boolean)
      const pagado = l.pagado ? ` (${limpio(l.pagado)})` : ''
      return `- ${[limpio(l.concepto), ...dias].join(', ')}: ${euros(l.importeCent)}; ${l.pendienteCent > 0 ? `pendiente ${euros(l.pendienteCent)}` : 'pagado'}${pagado}`
    })
    if (!lineas.length) lineas.push('- Nada pendiente ni devuelto.')
    if (d.recargoCent > 0) lineas.push(`- Recargo por devolución (${d.devueltosConRecargo} ${d.devueltosConRecargo === 1 ? 'recibo' : 'recibos'}): ${euros(d.recargoCent)}`)
    return `## Le cobra ${limpio(e.empresa) || 'una empresa del despacho'}\n${lineas.join('\n')}\nDebe: ${euros(d.totalCent)}`
  })
  return `# ${limpio(cliente)}\nLo que debe a ${fecha(hoy)}: ${euros(total)}\n\n${bloques.join('\n\n')}\n\n${alcance}`
}

export interface Deudores { persona: string | null; cartera?: number | null; varias?: boolean; candidatos?: string[]; empresas: EmpresaQueCobra[] }
export interface Deudor { party: string; cliente: string; cent: number; partidas: number; desde: string }

/** Los clientes que deben, de más a menos. Cada uno, con la misma cuenta que ver_lo_que_debe, sumando las empresas que le cobran. */
export function deudoresDe(empresas: readonly EmpresaQueCobra[]): Deudor[] {
  const out = new Map<string, Deudor>()
  for (const e of empresas) {
    const suyos = new Map<string, { nombre: string; cuotas: Record<string, unknown>[]; sin: Record<string, unknown>[] }>()
    for (const c of e.cuotas) {
      const id = String(c.party_id), x = suyos.get(id) ?? { nombre: String(c.cliente ?? 'Cliente sin nombre'), cuotas: [], sin: [] }
      x.cuotas.push(c); suyos.set(id, x)
    }
    for (const s of e.cobros_sin_cuota) suyos.get(String(s.party_id))?.sin.push(s)
    for (const [party, x] of suyos) {
      const d = desgloseDeLaBase({ ...e, cuotas: x.cuotas, cobros_sin_cuota: x.sin }, party)
      if (d.totalCent <= 0) continue
      const ids = new Set(d.lineas.filter((l) => l.pendienteCent > 0).map((l) => l.id))
      const desde = x.cuotas.filter((c) => ids.has(String(c.gc_id))).map((c) => String(c.fecha)).sort()[0]
      const ya = out.get(party)
      if (ya) { ya.cent += d.totalCent; ya.partidas += ids.size; if (desde < ya.desde) ya.desde = desde } else out.set(party, { party, cliente: x.nombre, cent: d.totalCent, partidas: ids.size, desde })
    }
  }
  return [...out.values()].sort((a, b) => b.cent - a.cent || a.cliente.localeCompare(b.cliente, 'es') || a.party.localeCompare(b.party))
}

const TOPE_DEUDORES = 200

export function textoDeudores(d: Deudores, pedida: string, hoy: string): string {
  if (pedida && !d.persona) {
    const nombres = (d.candidatos ?? []).map((x) => `- ${limpio(x)}`).join('\n')
    return d.varias ? `Hay varias personas con «${limpio(pedida)}». Pregunta cuál es:\n${nombres}`
      : `Nadie del equipo se llama «${limpio(pedida)}» en Sumied.${nombres ? ` Estas son las personas del equipo:\n${nombres}` : ''}`
  }
  const quien = d.persona ? `los clientes que lleva ${limpio(d.persona)}` : 'todo el despacho'
  const ds = deudoresDe(d.empresas)
  const alcance = `Cuenta lo mismo que «Te deben» en Sumied, con el recargo por devolución: los recibos devueltos o que no se llegaron a cargar desde el 01/11/2026 y la deuda anterior que se haya apuntado. Un recibo que aún no se ha pasado al cobro no sale aquí.${d.persona ? ' Un cliente puede llevarlo más de una persona, cada una en su área.' : ''}`
  if (d.persona && !d.cartera) return `En Sumied, ${limpio(d.persona)} no lleva a ningún cliente.`
  if (!ds.length) return `# Deuda de ${quien}\nA ${fecha(hoy)} no debe nada nadie.\n\n${alcance}`
  const filas = ds.slice(0, TOPE_DEUDORES).map((x) => `| ${limpio(x.cliente).replace(/\|/g, '/')} | ${euros(x.cent)} | ${x.partidas} | ${fecha(x.desde)} |`)
  const mas = ds.length > TOPE_DEUDORES ? `\n\nAquí van los ${TOPE_DEUDORES} que más deben, de ${ds.length}. El total los cuenta a todos.` : ''
  return `# Deuda de ${quien}\nA ${fecha(hoy)}: ${euros(ds.reduce((t, x) => t + x.cent, 0))}, de ${ds.length} ${ds.length === 1 ? 'cliente' : 'clientes'}.\n\n| Cliente | Debe | Partidas | La más antigua |\n| --- | ---: | ---: | --- |\n${filas.join('\n')}${mas}\n\n${alcance}`
}

/** Un error de la base, en palabras: los que ya vienen escritos para la persona, sin su marca; los demás, sin detalles. */
export function textoError(e: { code?: string; message?: string }, despacho: string): string {
  const m = (e.message ?? '').replace(/^[A-Z0-9]{2,6}: ([a-zñáéíóú]?)/, (_, l: string) => l.toUpperCase())
  if (/despacho no es el que tienes abierto/i.test(m)) return `En Sumied tienes abierto otro despacho. Abre «${despacho}» en Sumied y vuelve a preguntar, o conecta la IA también en el que tienes abierto.`
  if (e.code && ['42501', 'P0002', '22023'].includes(e.code)) return m || 'No tienes permiso para ver eso en Sumied.'
  return 'Sumied no ha podido contestar ahora mismo. Vuelve a probar en un minuto.'
}
