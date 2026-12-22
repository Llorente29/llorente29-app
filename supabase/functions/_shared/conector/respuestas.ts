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

/** Un error de la base, en palabras: los que ya vienen escritos para la persona, sin su marca; los demás, sin detalles. */
export function textoError(e: { code?: string; message?: string }, despacho: string): string {
  const m = (e.message ?? '').replace(/^[A-Z0-9]{2,6}: ([a-zñáéíóú]?)/, (_, l: string) => l.toUpperCase())
  if (/despacho no es el que tienes abierto/i.test(m)) return `En Sumied tienes abierto otro despacho. Abre «${despacho}» en Sumied y vuelve a preguntar, o conecta la IA también en el que tienes abierto.`
  if (e.code && ['42501', 'P0002', '22023'].includes(e.code)) return m || 'No tienes permiso para ver eso en Sumied.'
  return 'Sumied no ha podido contestar ahora mismo. Vuelve a probar en un minuto.'
}
