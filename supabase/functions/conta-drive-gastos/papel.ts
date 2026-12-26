// supabase/functions/conta-drive-gastos/papel.ts
//
// PAP1 · EL PAPEL DE UNA FACTURA QUE YA ESTÁ EN SUMIED, cuando en Drive viene dentro de un PDF con varias (26/12). La lectura de siempre saca una factura
// por fichero; aquí las facturas ya están contabilizadas y solo les falta su documento: se baja el PDF, se sacan sus páginas y se guardan como suyas.
// Sin red ni base: todo entra por el puerto (index.ts pone Drive, el almacén y la base). Probado en tests/conta/drv1/papel.test.ts.
//
//   · Solo a una factura SIN documento: nunca cambia uno que ya está.
//   · El fichero tiene que estar en la carpeta de Drive apuntada a la empresa de esa factura.
//   · No crea facturas, no lee nada con IA y no toca importes ni asientos.

import type { FicheroDrive } from '../_shared/drive/lector.ts'

export type Pieza = { factura: string; fichero: string; paginas: number[] }
export type FacturaSinPapel = { id: string; accountId: string; folderId: string | null; documento: string | null }
export type Puesta = { factura: string; ok: boolean; texto: string }

export interface PuertoPapel {
  factura(id: string): Promise<FacturaSinPapel | null>
  listar(folderId: string): Promise<FicheroDrive[]>
  bajar(driveId: string): Promise<Uint8Array>
  /** Un PDF nuevo solo con esas páginas (desde 1), o null si alguna no existe. */
  recortar(pdf: Uint8Array, paginas: number[]): Promise<Uint8Array | null>
  subir(ruta: string, bytes: Uint8Array): Promise<void>
  /** false: mientras tanto, alguien le ha puesto otro. */
  poner(f: FacturaSinPapel, ruta: string, fichero: string, paginas: number[]): Promise<boolean>
}

export const TOPE_PIEZAS = 60
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Lo pedido, o null si algo no está bien escrito: entonces no se hace nada. */
export function piezasDe(x: unknown): Pieza[] | null {
  if (!Array.isArray(x) || !x.length || x.length > TOPE_PIEZAS) return null
  const out: Pieza[] = []
  for (const p of x as Record<string, unknown>[]) {
    const paginas = p?.paginas
    if (typeof p?.factura !== 'string' || !UUID.test(p.factura) || typeof p.fichero !== 'string' || !p.fichero) return null
    if (!Array.isArray(paginas) || !paginas.length || !paginas.every((n) => Number.isInteger(n) && n > 0)) return null
    out.push({ factura: p.factura, fichero: p.fichero, paginas: paginas as number[] })
  }
  return new Set(out.map((p) => p.factura)).size === out.length ? out : null
}

export async function ponerPapeles(piezas: Pieza[], p: PuertoPapel): Promise<Puesta[]> {
  const listas = new Map<string, FicheroDrive[]>(), pdfs = new Map<string, Uint8Array>()
  const una = async (x: Pieza): Promise<Puesta> => {
    const no = (texto: string): Puesta => ({ factura: x.factura, ok: false, texto })
    const f = await p.factura(x.factura)
    if (!f) return no('Esa factura no está.')
    if (f.documento) return no('Ya tiene su documento: no se cambia.')
    if (!f.folderId) return no('Su empresa no tiene carpeta de Drive apuntada.')
    if (!listas.has(f.folderId)) listas.set(f.folderId, await p.listar(f.folderId))
    const d = listas.get(f.folderId)!.find((y) => y.id === x.fichero)
    if (!d) return no('Ese fichero no está en la carpeta de Drive de su empresa.')
    if (d.tipo !== 'application/pdf') return no('Ese fichero no es un PDF.')
    if (!pdfs.has(d.id)) pdfs.set(d.id, await p.bajar(d.id))
    const hoja = await p.recortar(pdfs.get(d.id)!, x.paginas)
    if (!hoja) return no('El PDF no tiene esa página.')
    const ruta = `${f.accountId}/_papel/${f.id}.pdf`
    await p.subir(ruta, hoja)
    return await p.poner(f, ruta, d.nombre, x.paginas) ? { factura: x.factura, ok: true, texto: 'Puesto.' } : no('Le han puesto otro documento mientras tanto: no se cambia.')
  }
  const out: Puesta[] = []
  for (const x of piezas) {
    try { out.push(await una(x)) } catch (e) { out.push({ factura: x.factura, ok: false, texto: (e as Error).message }) }
  }
  return out
}
