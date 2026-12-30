// supabase/functions/conta-drive-gastos/marca.ts
//
// MIG1b (Julio, 30/12) · CÓMO ESTÁ CADA FICHERO DE DRIVE EN LA CONTABILIDAD, para decirlo en su nombre. Solo en las carpetas que puso una persona
// (QBO, Anny). «Leída» no dice si está contabilizada: aquí la marca sale de su factura, y cambia sola cuando cambia su estado.
// Sin red ni base. Ante la duda, POR REVISAR: nunca se dice CONTABILIZADA sin su asiento, su apunte en los libros o el motivo escrito de que ya estaba.

import type { EstadoFichero } from './pasada.ts'

export type Marca = '[CONTABILIZADA]' | '[REPETIDA]' | '[POR REVISAR]' | '[NO ES FACTURA]' | '[ANTERIOR]' | '[SIN LEER]'
export type FacturaDelFichero = {
  /** supplier_invoice.status */ estado: string
  /** Con asiento validado, o apuntada en los libros de un autónomo. */ enLibros: boolean
  /** supplier_invoice.discard_reason */ motivo: string | null
}

/** Se apartó porque su compra ya estaba en los libros por otra vía (Cegid, el pago del banco, la cuenta de suplidos de su cliente). */
const YA_ESTABA = [/^Ya está en Cegid: el asiento /u, /^Ya está contabilizada con su pago /u, /^Es un suplido, .*: su pago del .* está en la cuenta de su cliente/u, /^Va a nombre de otra sociedad y ya está en su contabilidad/u]
const NO_ES = [/^Es un recibo o un justificante/u, /^Es una nómina/u, /^Es el justificante del pago/u, /^Es un presupuesto/u, /^Es un extracto/u, /^La emite la propia empresa y no es una factura/u]

/** La marca de un fichero ya visto, o null si no se sabe nada de él. */
export function marcaContable(estado: EstadoFichero, f: FacturaDelFichero | null): Marca | null {
  if (f) {
    const copia = estado === 'repetida' || estado === 'repetido'
    const m = f.motivo ?? ''
    if (!f.enLibros && f.estado === 'descartada' && NO_ES.some((r) => r.test(m))) return '[NO ES FACTURA]' // también su copia: un extracto no es una factura repetida
    if (copia) return '[REPETIDA]'
    if (f.enLibros) return '[CONTABILIZADA]'
    if (f.estado === 'descartada' && YA_ESTABA.some((r) => r.test(m))) return '[CONTABILIZADA]'
    if (f.estado === 'descartada' && /^(Está repetida|Repetida: )/u.test(m)) return '[REPETIDA]'
    return '[POR REVISAR]'
  }
  switch (estado) {
    case 'repetida': case 'repetido': return '[REPETIDA]'
    case 'fuera': case 'antiguo': return '[ANTERIOR]'
    case 'no_es_factura': return '[NO ES FACTURA]'
    case 'no_se_lee': case 'error': return '[SIN LEER]'
    default: return null
  }
}

const CUALQUIERA = /\s*\[(LEÍDA|CONTABILIZADA|REPETIDA|POR REVISAR|NO ES FACTURA|ANTERIOR|SIN LEER)\]/gu

/** El nombre con esa marca en lugar de la que tuviera, delante de la extensión; null si ya la lleva. */
export function ponerMarca(nombre: string, marca: Marca): string | null {
  const antes = nombre.normalize('NFC')
  const limpio = antes.replace(CUALQUIERA, '')
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(limpio)?.[0] ?? ''
  const nuevo = `${limpio.slice(0, limpio.length - ext.length)} ${marca}${ext}`
  return nuevo === antes ? null : nuevo
}
