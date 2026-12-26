// supabase/functions/conta-crm-tarea-espejo/adjuntar.ts
//
// ESPJ2 · Dejar un archivo en una tarea del CRM desde el servidor (Julio, 25/12/2026: en la tarea del cierre van «los
// avances que salen de aquí, incluidos archivos»). Quien lo pide manda las filas y aquí se hace el Excel, o dice qué
// documento de Sumied es y se copia. Queda como cualquier archivo de la tarea, con su mensaje delante; llevarlo a
// Bitrix24 es cosa de la copia (espejo.ts).

import { BYTES_MAX, tipoDe } from '../conta-bitrix-leer/traerTarea.ts'

export type Celda = string | number | null
export interface Hoja { nombre: string; filas: Celda[][] }
export type Peticion = { tarea: string; nombre: string; texto: string | null } & ({ hojas: Hoja[] } | { documento: string })

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const no = (porque: string): never => { throw new Error(porque) }
const esFila = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

/** Lo que se pide, comprobado entero antes de tocar nada. */
export function leerPeticion(x: unknown): Peticion {
  const p = esFila(x) ? x : no('No se entiende qué archivo hay que dejar.')
  const tarea = typeof p.tarea === 'string' && UUID.test(p.tarea) ? p.tarea : no('Falta la tarea.')
  const nombre = typeof p.nombre === 'string' ? p.nombre.trim() : ''
  if (!nombre || nombre.length > 200 || /[\\/]/.test(nombre)) no('El nombre del archivo no vale.')
  const texto = typeof p.texto === 'string' && p.texto.trim() ? p.texto.trim().slice(0, 20_000) : null
  if ((p.hojas === undefined) === (p.documento === undefined)) no('Hay que mandar las filas o un documento, una de las dos cosas.')
  if (p.documento !== undefined) return { tarea, nombre, texto, documento: typeof p.documento === 'string' && UUID.test(p.documento) ? p.documento : no('Ese documento no vale.') }
  if (!/\.xlsx$/i.test(nombre)) no('Un archivo hecho con filas tiene que acabar en .xlsx.')
  const hojas = (Array.isArray(p.hojas) ? p.hojas : []).map((h): Hoja => {
    const filas = esFila(h) && Array.isArray(h.filas) ? h.filas : no('Una hoja no trae sus filas.')
    // Una hoja con solo los títulos se abre y no dice nada: parece que el dato no existe.
    if (filas.length < 2) no('Una hoja no trae ninguna fila debajo de los títulos.')
    for (const f of filas) if (!Array.isArray(f) || f.some((c) => c !== null && typeof c !== 'string' && !(typeof c === 'number' && Number.isFinite(c)))) no('Hay una celda que no es ni texto ni número.')
    return { nombre: String((h as { nombre?: unknown }).nombre ?? '').replace(/[:\\/?*[\]]/g, '-').trim().slice(0, 31) || no('Una hoja no tiene nombre.'), filas: filas as Celda[][] }
  })
  if (!hojas.length) no('No hay ninguna hoja.')
  if (new Set(hojas.map((h) => h.nombre.toLowerCase())).size !== hojas.length) no('Hay dos hojas con el mismo nombre.')
  return { tarea, nombre, texto, hojas }
}

/** Lo que hace falta de la librería de Excel. Se pasa desde fuera: Deno y las pruebas la cogen de sitios distintos. */
export interface LibreriaExcel {
  utils: { aoa_to_sheet: (f: Celda[][]) => Record<string, unknown>; book_new: () => unknown; book_append_sheet: (l: unknown, h: unknown, n: string) => void; encode_cell: (c: { r: number; c: number }) => string }
  write: (l: unknown, o: { type: 'array'; bookType: 'xlsx' }) => ArrayBuffer
}

/** El Excel: la primera fila son los títulos. Un número con decimales sale como importe, y cada columna, a su ancho. */
export function hacerLibro(x: LibreriaExcel, hojas: readonly Hoja[]): Uint8Array {
  const libro = x.utils.book_new()
  for (const h of hojas) {
    const hoja = x.utils.aoa_to_sheet(h.filas)
    const ancho = Math.max(...h.filas.map((f) => f.length))
    hoja['!cols'] = Array.from({ length: ancho }, (_, c) => ({ wch: Math.min(Math.max(...h.filas.map((f) => String(f[c] ?? '').length)) + 3, 60) }))
    for (let c = 0; c < ancho; c++) {
      // Por columnas: si un importe lleva céntimos, los lleva toda la columna.
      if (!h.filas.some((f) => typeof f[c] === 'number' && !Number.isInteger(f[c]))) continue
      h.filas.forEach((f, r) => { if (typeof f[c] === 'number') (hoja[x.utils.encode_cell({ r, c })] as { z?: string }).z = '#,##0.00' })
    }
    x.utils.book_append_sheet(libro, hoja, h.nombre)
  }
  return new Uint8Array(x.write(libro, { type: 'array', bookType: 'xlsx' }))
}

/** El almacén y las tablas, para poder probarlo sin ellos. */
export interface Sitio {
  tarea: (id: string) => Promise<{ cuenta: string } | null>
  /** ¿Hay ya en la tarea un archivo vivo con ese nombre? */
  hay: (tarea: string, nombre: string) => Promise<boolean>
  documento: (id: string) => Promise<Uint8Array>
  subir: (ruta: string, bytes: Uint8Array, tipo: string) => Promise<void>
  mensaje: (cuenta: string, tarea: string, texto: string) => Promise<string>
  apuntar: (a: { cuenta: string; tarea: string; comentario: string | null; ruta: string; nombre: string; tipo: string; bytes: number }) => Promise<string>
}

/** Deja el archivo. Si ya hay uno con ese nombre no lo repite: la misma petición dos veces deja un solo archivo. */
export async function adjuntar(p: Peticion, s: Sitio, libro: (h: readonly Hoja[]) => Promise<Uint8Array>, id: () => string): Promise<{ archivo: string | null; ya_estaba: boolean; bytes: number }> {
  const t = await s.tarea(p.tarea)
  if (!t) throw new Error('Esa tarea no existe.')
  if (await s.hay(p.tarea, p.nombre)) return { archivo: null, ya_estaba: true, bytes: 0 }
  const bytes = 'hojas' in p ? await libro(p.hojas) : await s.documento(p.documento)
  if (!bytes.byteLength) throw new Error('El archivo está vacío.')
  if (bytes.byteLength > BYTES_MAX) throw new Error('El archivo pesa más de 25 MB.')
  const tipo = tipoDe(p.nombre)
  const limpio = p.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100)
  const ruta = `${t.cuenta}/tarea/${p.tarea}/${id()}-${limpio}`
  await s.subir(ruta, bytes, tipo)
  const comentario = p.texto ? await s.mensaje(t.cuenta, p.tarea, p.texto) : null
  return { archivo: await s.apuntar({ cuenta: t.cuenta, tarea: p.tarea, comentario, ruta, nombre: p.nombre, tipo, bytes: bytes.byteLength }), ya_estaba: false, bytes: bytes.byteLength }
}
