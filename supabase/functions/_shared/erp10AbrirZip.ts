// supabase/functions/_shared/erp10AbrirZip.ts
//
// IMP3 (14/12) · Abrir el .zip de «Exportación empresa» de ERP10 (fflate) y su .SDB (sql.js), y consultarlo leyendo solo lo que
// se pide: unas columnas, el número de filas o un trozo de filas en el orden de la clave de ERP10 (el trozo N es siempre el
// mismo). Lo usan conta-importar-empresa y supabase/conta/imp3/importar-local.ts; la importación (erp10ImportarEmpresa.ts) lo
// recibe hecho, para que las pruebas le den tablas hechas a mano.

import { strFromU8, unzipSync } from 'npm:fflate@0.8.2'
import { esSqlite, ErrorExportacion, ficherosDelZip, leerCabecera, MENSAJE_INTERBASE, prefijoTablas } from './erp10Exportacion.ts'
import { ORDEN_FILAS } from './erp10Libros.ts'
import type { Abierto, ConsultaSdb } from './erp10ImportarEmpresa.ts'

export const MAX_BYTES = 40 * 1024 * 1024
/** El .SDB descomprimido. Más, no cabe en la memoria de la función. */
export const MAX_SDB = 160 * 1024 * 1024

// ── El .SDB ────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Db = { exec: (s: string, p?: unknown[]) => { columns: string[]; values: unknown[][] }[]; close: () => void }
export function consultaSdb(db: Db): ConsultaSdb {
  const tablas = (db.exec("select name from sqlite_master where type='table'")[0]?.values ?? []).map((v) => String(v[0]))
  const seguro = (t: string) => t.replace(/"/g, '')
  const cols = new Map<string, string[]>()
  const columnas = (t: string) => {
    let c = cols.get(t)
    if (!c) { c = (db.exec(`pragma table_info("${seguro(t)}")`)[0]?.values ?? []).map((v) => String(v[1])); cols.set(t, c) }
    return c
  }
  const filasDe = (sql: string) => {
    const r = db.exec(sql)[0]
    return r ? r.values.map((v) => Object.fromEntries(r.columns.map((k, i) => [k, v[i]]))) : []
  }
  const lista = (t: string, pedidas?: readonly string[]) => {
    if (!pedidas) return '*'
    const hay = new Set(columnas(t))
    const xs = pedidas.filter((c) => hay.has(c))
    return xs.length ? xs.map((c) => `"${seguro(c)}"`).join(', ') : 'rowid'
  }
  return {
    tablas: () => tablas,
    columnas,
    filas: (t, pedidas) => (tablas.includes(t) ? filasDe(`select ${lista(t, pedidas)} from "${seguro(t)}"`) : []),
    cuantas: (t) => (tablas.includes(t) ? Number(db.exec(`select count(*) from "${seguro(t)}"`)[0]?.values?.[0]?.[0] ?? 0) : 0),
    trozo: (t, desde, filas) => {
      if (!tablas.includes(t)) return []
      const orden = [...ORDEN_FILAS.filter((c) => columnas(t).includes(c)).map((c) => `"${c}"`), 'rowid'].join(', ')
      return filasDe(`select * from "${seguro(t)}" order by ${orden} limit ${Math.max(0, Math.trunc(filas))} offset ${Math.max(0, Math.trunc(desde))}`)
    },
  }
}

/** El lector de SQLite (sql.js): un objeto con `Database`. */
export type LectorSqlite = () => Promise<{ Database: new (b: Uint8Array) => unknown }>

export async function abrirZip(bytes: Uint8Array, sqlite: LectorSqlite): Promise<Abierto> {
  if (bytes.length > MAX_BYTES) throw new ErrorExportacion('Pasa de 40 MB: impórtala sola o pide ayuda.')
  let z: Record<string, Uint8Array>
  try { z = unzipSync(bytes) } catch { throw new ErrorExportacion('No es un .zip de exportación de empresa de ERP10.') }
  const { sdm, sdb } = ficherosDelZip(Object.keys(z))
  const cab = leerCabecera(strFromU8(z[sdm]))
  if (!esSqlite(z[sdb])) throw new ErrorExportacion(MENSAJE_INTERBASE)
  if (z[sdb].length > MAX_SDB) throw new ErrorExportacion(`La empresa descomprimida ocupa ${Math.round(z[sdb].length / 1048576)} MB y la función no puede con más de ${MAX_SDB / 1048576}: pide ayuda para importarla.`)
  const Sql = await sqlite()
  const db = new Sql.Database(z[sdb]) as Db
  const c = consultaSdb(db)
  const pre = prefijoTablas(cab)
  return { cab, c, pre, t: (n, columnas) => c.filas(`${pre}${n}`, columnas), cerrar: () => db.close() }
}

