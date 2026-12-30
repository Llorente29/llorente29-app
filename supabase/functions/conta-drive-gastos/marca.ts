// supabase/functions/conta-drive-gastos/marca.ts
//
// MIG1b (Julio, 30/12) · CÓMO ESTÁ CADA FICHERO DE DRIVE EN LA CONTABILIDAD, para decirlo en su nombre. DRV4 (30/12): en todas las carpetas, también
// las de los clientes que encontró Sumied. «Leída» no dice si está contabilizada: aquí la marca sale de su factura, y cambia sola cuando cambia su estado.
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
    default: return null // «varias»: la dice marcaDeVarias
  }
}

export type FicheroVisto = {
  /** driveId:md5 */ clave: string; md5: string; estado: EstadoFichero; texto: string | null; /** creado_en_drive */ creado: string | null
  /** La suya, o la que repite. */ facturaId: string | null; factura: FacturaDelFichero | null
}

/** Está en los libros aunque no tenga factura en Sumied: lo ha dejado escrito quien lo comprobó. */
const EN_LOS_LIBROS = /^Su (gasto|venta) ya está en los libros/u
const esCopia = (f: FicheroVisto) => f.estado === 'repetida' || f.estado === 'repetido'

/**
 * DRV4 · En las carpetas de los clientes nadie ha repasado lo que la lectura dejó sin factura: puede ser una venta suya, o un PDF con varias facturas del
 * que no se sacó ninguna. Decir «no es factura» sería dar por cerrado lo que no lo está.
 */
const sinRepasar = (f: FicheroVisto, m: Marca | null): Marca | null => (m === '[NO ES FACTURA]' && f.estado === 'no_es_factura' && !f.factura ? '[POR REVISAR]' : m)

/**
 * La marca de cada fichero que sigue en la carpeta. «Repetida» es que hay otro fichero de lo mismo a la vista: si la factura llegó antes por otra vía (Cegid,
 * el correo) y en la carpeta no está su original, el más antiguo lleva la marca de la factura.
 */
export function marcasDeLaCarpeta(vistos: readonly FicheroVisto[], presentes: ReadonlySet<string>, repasada = true): Map<string, Marca> {
  const grupos = new Map<string, FicheroVisto[]>()
  for (const f of vistos) {
    if (!presentes.has(f.clave)) continue
    const de = f.facturaId ?? (f.md5 ? `md5:${f.md5}` : f.clave)
    grupos.set(de, [...(grupos.get(de) ?? []), f])
  }
  const out = new Map<string, Marca>()
  for (const g of grupos.values()) {
    const enLibros = (f: FicheroVisto) => EN_LOS_LIBROS.test(f.texto ?? '')
    const primero = g.some((f) => !esCopia(f) || enLibros(f)) ? null
      : [...g].sort((a, b) => (a.creado ?? '9').localeCompare(b.creado ?? '9') || a.clave.localeCompare(b.clave))[0]
    for (const f of g) {
      // Sin factura detrás no hay marca que heredar: la que alguien dio por repetida lo es; de una copia sin su original no se sabe nada.
      const m = enLibros(f) ? '[CONTABILIZADA]'
        : f !== primero ? marcaContable(f.estado, f.factura)
        : f.factura ? marcaContable('factura', f.factura)
        : f.estado === 'repetida' ? '[REPETIDA]' : '[POR REVISAR]'
      const cual = repasada ? m : sinRepasar(f, m)
      if (cual) out.set(f.clave, cual)
    }
  }
  return out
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

/**
 * VAR1 · Cómo está una de las facturas de un PDF, con la marca que le tocaría como papel suelto. Aquí importa la factura y no si hay otro papel suyo: una repetida de
 * otra que está en revisión no está contabilizada. Y lo que se apartó sin factura (una venta del cliente, por ejemplo) no está resuelto hasta que conste.
 */
export function marcaDePieza(f: Pick<FicheroVisto, 'estado' | 'texto' | 'factura'>, comoPapel: Marca | null): Marca | null {
  if (EN_LOS_LIBROS.test(f.texto ?? '')) return '[CONTABILIZADA]'
  if (f.factura) return marcaContable('factura', f.factura)
  if (f.estado === 'repetido') return '[POR REVISAR]' // una copia de la que no salió ninguna factura
  return comoPapel === '[NO ES FACTURA]' ? '[POR REVISAR]' : comoPapel
}

/**
 * VAR1 · La marca de un PDF que trae varias facturas, por cómo está cada una (null: de esa no se sabe nada todavía). Son todas las que trae, también las que no
 * se han leído: CONTABILIZADA solo si están todas y alguna lo está de verdad. Si a una le falta algo, POR REVISAR.
 */
export function marcaDeVarias(piezas: readonly (Marca | null)[]): Marca {
  const hay = (m: Marca) => piezas.includes(m)
  if (!piezas.length || piezas.some((m) => m === null) || hay('[POR REVISAR]') || hay('[SIN LEER]')) return '[POR REVISAR]'
  if (hay('[ANTERIOR]')) return piezas.every((m) => m === '[ANTERIOR]') ? '[ANTERIOR]' : '[POR REVISAR]'
  return hay('[CONTABILIZADA]') ? '[CONTABILIZADA]' : hay('[REPETIDA]') ? '[REPETIDA]' : '[NO ES FACTURA]'
}
