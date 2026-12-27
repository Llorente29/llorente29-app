// src/modules/conta/crm/listas/excel.ts
//
// CRML1 · Una lista del CRM en Excel: las fechas salen como fechas y los importes como números, para poder ordenar y sumar.
// Se carga solo al pulsar «Excel» (la librería pesa).
import * as XLSX from 'xlsx'

export type CeldaExcel = string | number | null | { fecha: string } | { dia: string } | { cent: number }
export interface ListaExcel { /** «Tareas de hoy»: da nombre al fichero y a la hoja. */ nombre: string; columnas: readonly string[]; filas: readonly (readonly CeldaExcel[])[] }

/** El día y la hora de Madrid como número de Excel (días desde el 30/12/1899), sin depender de dónde esté el ordenador. */
export function numeroDeFecha(iso: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 86_400_000 + 25_569
}

export function hoja({ columnas, filas }: Pick<ListaExcel, 'columnas' | 'filas'>): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {}
  const anchos = columnas.map((c) => c.length)
  const poner = (f: number, c: number, celda: XLSX.CellObject, largo: number) => { ws[XLSX.utils.encode_cell({ r: f, c })] = celda; anchos[c] = Math.max(anchos[c], largo) }
  columnas.forEach((t, c) => poner(0, c, { t: 's', v: t }, t.length))
  filas.forEach((fila, f) => fila.forEach((v, c) => {
    if (v === null || v === '') return
    if (typeof v === 'string') poner(f + 1, c, { t: 's', v }, v.length)
    else if (typeof v === 'number') poner(f + 1, c, { t: 'n', v }, 8)
    else if ('cent' in v) poner(f + 1, c, { t: 'n', v: v.cent / 100, z: '#,##0.00 "€"' }, 12)
    // Un día sin hora ('YYYY-MM-DD'): el mismo número de día en cualquier ordenador.
    else if ('dia' in v) poner(f + 1, c, { t: 'n', v: Date.parse(`${v.dia.slice(0, 10)}T00:00:00Z`) / 86_400_000 + 25_569, z: 'dd/mm/yyyy' }, 10)
    else poner(f + 1, c, { t: 'n', v: numeroDeFecha(v.fecha), z: 'dd/mm/yyyy hh:mm' }, 16)
  }))
  const fin = { r: filas.length, c: Math.max(0, columnas.length - 1) }
  ws['!ref'] = XLSX.utils.encode_range({ r: 0, c: 0 }, fin)
  ws['!cols'] = anchos.map((n) => ({ wch: Math.min(60, n + 2) }))
  ws['!autofilter'] = { ref: ws['!ref'] }
  return ws
}

export const nombreDeFichero = (nombre: string, hoy: Date): string =>
  `${nombre.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()} ${hoy.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })}.xlsx`

/** Baja el fichero y devuelve su nombre. */
export function bajarExcel(l: ListaExcel): string {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, hoja(l), l.nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
  const fichero = nombreDeFichero(l.nombre, new Date())
  XLSX.writeFile(wb, fichero)
  return fichero
}
