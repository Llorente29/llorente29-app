// src/modules/conta/administracion/progreso.ts
//
// A01b · Cómo va «Importación empresa» (Julio, 05/12 22:09): una barra por fichero y otra para todo («Importando 3 de
// 12…»), y el estado de cada fila: en cola, leyendo, dando de alta, hecho o error. La función conta-importar-empresa
// cuenta cada paso según pasa (eventos «data: {…}»); aquí, sin red, se convierten en lo que se pinta. Puro: se prueba
// solo (tests/conta/a01/progreso.test.ts).

export type EstadoFila = 'en_cola' | 'leyendo' | 'dando_de_alta' | 'hecho' | 'error'

export type ResultadoFichero = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string }

/** Lo que manda la función por cada paso (el mismo tipo que «Paso» en conta-importar-empresa). */
export type Paso =
  | { fichero: string; fase: 'leyendo' }
  | { fichero: string; fase: 'dando_de_alta'; empresa: string; nif?: string; tipo: string; asientos: number }
  | { fichero: string; fase: 'asientos'; hechos: number; total: number }
  | { fichero: string; fase: 'terceros' }
  | { fichero: string; fase: 'fin'; resultado: ResultadoFichero }

export interface FilaImportacion {
  fichero: string
  estado: EstadoFila
  /** De 0 a 100. */
  pct: number
  empresa?: string
  nif?: string
  tipo?: string
  company_id?: string
  /** Asientos metidos de cuántos (mientras se da de alta). */
  asientos?: { hechos: number; total: number }
  /** El resultado, al acabar. */
  texto: string
  ok: boolean
}

export const filaEnCola = (fichero: string): FilaImportacion => ({ fichero, estado: 'en_cola', pct: 0, texto: '', ok: false })

/** Un paso, en la fila de su fichero. Leer es lo primero (5 %); dar de alta, lo que más tarda (de 20 a 90 %, por asientos). */
export function aplicarPaso(f: FilaImportacion, p: Paso): FilaImportacion {
  if (p.fichero !== f.fichero) return f
  switch (p.fase) {
    case 'leyendo': return { ...f, estado: 'leyendo', pct: Math.max(f.pct, 5) }
    case 'dando_de_alta': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, 20), empresa: p.empresa, nif: p.nif, tipo: p.tipo }
    case 'asientos': {
      const pct = p.total > 0 ? 20 + Math.round((70 * Math.min(p.hechos, p.total)) / p.total) : 90
      return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, pct), asientos: { hechos: p.hechos, total: p.total } }
    }
    case 'terceros': return { ...f, estado: 'dando_de_alta', pct: Math.max(f.pct, 92) }
    case 'fin': {
      const r = p.resultado
      return {
        ...f, estado: r.ok ? 'hecho' : 'error', pct: 100, ok: r.ok, texto: r.texto, asientos: undefined,
        empresa: r.empresa ?? f.empresa, nif: r.nif ?? f.nif, tipo: r.tipo ?? f.tipo, company_id: r.company_id,
      }
    }
  }
}

const miles = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Lo que dice la fila: «En cola», «Leyendo…», «Dando de alta · 400 de 1.200 asientos…» o el resultado. */
export function textoFila(f: FilaImportacion): string {
  switch (f.estado) {
    case 'en_cola': return 'En cola'
    case 'leyendo': return 'Leyendo…'
    case 'dando_de_alta':
      return f.asientos && f.asientos.total > 0 ? `Dando de alta · ${miles(f.asientos.hechos)} de ${miles(f.asientos.total)} asientos…` : 'Dando de alta…'
    default: return f.texto || (f.estado === 'hecho' ? 'Hecho' : 'Error')
  }
}

export interface Resumen { hechas: number; total: number; altas: number; errores: number; pct: number; frase: string }

/** La barra de todo: la media de las barras; «Importando 3 de 12…» mientras va, y al acabar, cuántas y cuántos errores. */
export function resumen(filas: readonly FilaImportacion[], trabajando: boolean): Resumen {
  const total = filas.length
  const hechas = filas.filter((f) => f.estado === 'hecho' || f.estado === 'error').length
  const altas = filas.filter((f) => f.estado === 'hecho').length
  const errores = filas.filter((f) => f.estado === 'error').length
  const pct = total ? Math.round(filas.reduce((s, f) => s + f.pct, 0) / total) : 0
  const ficheros = `${total} ${total === 1 ? 'fichero' : 'ficheros'}`
  const cuentas = `${altas} ${altas === 1 ? 'dada' : 'dadas'} de alta · ${errores} con error`
  const frase = !total ? ''
    : trabajando ? `Importando ${Math.min(hechas + 1, total)} de ${total}… · ${cuentas}`
    : hechas === 0 ? `${ficheros} por importar`
    : hechas < total ? `${ficheros} · ${cuentas} · ${total - hechas} sin importar`
    : `${ficheros} · ${cuentas}`
  return { hechas, total, altas, errores, pct, frase }
}

/**
 * Los eventos que han llegado enteros (separados por una línea en blanco, «data: {…}»); lo que queda a medias se
 * devuelve para juntarlo con lo siguiente. Una línea que no se entiende se salta.
 */
export function leerEventos(texto: string): { pasos: Paso[]; resto: string } {
  const trozos = texto.split(/\r?\n\r?\n/)
  const resto = trozos.pop() ?? ''
  const pasos: Paso[] = []
  for (const t of trozos) {
    const datos = t.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('')
    if (!datos) continue
    try {
      const p = JSON.parse(datos) as Paso
      if (p && typeof p.fichero === 'string' && typeof p.fase === 'string') pasos.push(p)
    } catch { /* se salta */ }
  }
  return { pasos, resto }
}

/**
 * Los ficheros en lotes, para que ninguna llamada pase del tiempo de la función: como mucho `porLote` ficheros y
 * `maxBytes` por lote (uno más grande va solo). Con 200 empresas, 200 llamadas de una (porLote 1): cada una contesta
 * su barra y un fallo no para las demás.
 */
export function enLotes<T extends { size: number }>(ficheros: readonly T[], porLote = 1, maxBytes = 20 * 1024 * 1024): T[][] {
  const lotes: T[][] = []
  let lote: T[] = [], bytes = 0
  for (const f of ficheros) {
    if (lote.length && (lote.length >= porLote || bytes + f.size > maxBytes)) { lotes.push(lote); lote = []; bytes = 0 }
    lote.push(f); bytes += f.size
  }
  if (lote.length) lotes.push(lote)
  return lotes
}

/** Los .zip elegidos, sin repetir el mismo nombre (el segundo se quita: sería la misma empresa dos veces). */
export function ficherosParaImportar<T extends { name: string }>(fs: readonly T[]): T[] {
  const vistos = new Set<string>()
  return fs.filter((f) => /\.zip$/i.test(f.name) && !vistos.has(f.name.toLowerCase()) && (vistos.add(f.name.toLowerCase()), true))
}
