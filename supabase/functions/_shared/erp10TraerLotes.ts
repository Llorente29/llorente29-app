// supabase/functions/_shared/erp10TraerLotes.ts
//
// ALT6 (19/12) · conta_estimacion_traer_erp10 trabaja fila a fila (casar, numerar, grupos) y con muchas recibidas de golpe la base
// la corta por tiempo («canceling statement due to statement timeout»: el 78 de ERP10 con todo su histórico). Se manda por LOTES:
// cada lote es una llamada propia (idempotente: lo ya traído lo reconoce por su clave de ERP10), y aquí se suman los recuentos
// y se rehace la frase. Puro: la llamada a la base la pone quien lo usa.

type Fila = Record<string, unknown>
export type LlamarTraer = (p: { recibidas: unknown[]; otros: unknown[] }) => Promise<{ data: unknown; error: { message: string } | null }>

export const TAM_LOTE = 80
/** COM1 · Si la base corta un lote por tiempo (57014: el alta del 1104, tres veces), se parte por la mitad, hasta este tamaño. */
export const TAM_MINIMO = 10
const cortadoPorTiempo = (e: { message: string; code?: string }) => e.code === '57014' || /statement timeout/i.test(e.message)

/** COM1 · Lo que se ha leído de ERP10 y no ha entrado en Sumied (recibidas, otros gastos y lo de actividades sin atar). */
export function cuantasNoEntran(r: Fila | null): number {
  const n = (o: Fila, k: string) => (esNum(o[k]) ? (o[k] as number) : 0)
  return n(objeto(r?.recibidas), 'no_entran') + n(objeto(r?.otros), 'no_entran') + n(objeto(r?.actividades), 'documentos_sin_atar')
}

const esNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const objeto = (x: unknown): Fila => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Fila) : {})

/** Suma los números de dos objetos (a la profundidad que tengan). */
export function sumar(a: unknown, b: unknown): unknown {
  if (esNum(a) && esNum(b)) return a + b
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Fila = { ...(a as Fila) }
    for (const [k, v] of Object.entries(b as Fila)) out[k] = k in out ? sumar(out[k], v) : v
    return out
  }
  return b ?? a
}

/** La frase de la base (conta_estimacion_traer_erp10) rehecha con los recuentos sumados. */
export function frase(r: Fila, ensayo: boolean): string {
  const rec = objeto(r.recibidas); const ot = objeto(r.otros)
  const n = (o: Fila, k: string) => (esNum(o[k]) ? (o[k] as number) : 0)
  const nuevas = n(rec, 'nuevas'), casadas = n(rec, 'casadas'), nya = n(rec, 'ya'), nmal = n(rec, 'no_entran')
  const onue = n(ot, 'nuevos'), ocas = n(ot, 'casados'), oya = n(ot, 'ya'), omal = n(ot, 'no_entran')
  const sin = n(objeto(r.actividades), 'documentos_sin_atar')
  return `${ensayo ? 'Entrarían' : 'Traídas'} ${nuevas + casadas} ${nuevas + casadas === 1 ? 'factura recibida' : 'facturas recibidas'}`
    + (casadas > 0 ? ` (${casadas} ya ${casadas === 1 ? 'estaba' : 'estaban'} en Sumied: ${ensayo ? 'se guardan' : 'guardadas'} con lo de ERP10, sin duplicar)` : '')
    + ` y ${onue + ocas} ${onue + ocas === 1 ? 'otro gasto' : 'otros gastos'}`
    + (ocas > 0 ? ` (${ocas} ya ${ocas === 1 ? 'estaba' : 'estaban'} apuntado${ocas === 1 ? '' : 's'} aquí)` : '')
    + '.'
    + (nya + oya > 0 ? ` Ya traído antes: ${nya + oya}.` : '')
    + (nmal + omal + sin > 0 ? ` No ${nmal + omal + sin === 1 ? 'entra' : 'entran'}: ${nmal + omal + sin} (abajo, por qué).` : '')
}

/**
 * Llama por lotes de `tam` filas (primero las recibidas, luego los otros gastos). Con un solo lote devuelve lo mismo que la base.
 * Un error en un lote para todo y dice cuántos lotes habían entrado (los que entraron se quedan: repetir no duplica). COM1 · Salvo que la base
 * lo corte por tiempo: ese lote no ha dejado nada, y se manda otra vez en dos mitades (y los siguientes, ya de ese tamaño).
 */
export async function traerPorLotes(llamar: LlamarTraer, recibidas: unknown[], otros: unknown[], ensayo: boolean, tam = TAM_LOTE):
  Promise<{ data: Fila; lotes: number }> {
  const trozos: { recibidas: unknown[]; otros: unknown[] }[] = []
  for (let i = 0; i < recibidas.length; i += tam) trozos.push({ recibidas: recibidas.slice(i, i + tam), otros: [] })
  for (let i = 0; i < otros.length; i += tam) trozos.push({ recibidas: [], otros: otros.slice(i, i + tam) })
  if (!trozos.length) trozos.push({ recibidas: [], otros: [] })
  let acc: Fila | null = null
  const avisos: string[] = []
  let tope = tam   // COM1 · lo que cabe: tras un corte, los que quedan ya van a ese tamaño
  for (let i = 0; i < trozos.length; i++) {
    const { recibidas: rs, otros: os } = trozos[i]
    const n = rs.length + os.length
    const { data, error } = n > tope ? { data: null, error: null } : await llamar(trozos[i])
    if (n > tope || (error && cortadoPorTiempo(error) && n > TAM_MINIMO)) {
      const medio = Math.ceil(n / 2)
      tope = Math.min(tope, medio)
      const mitad = (xs: unknown[]) => (xs.length ? [xs.slice(0, medio), xs.slice(medio)] : [[], []])
      const [r1, r2] = mitad(rs), [o1, o2] = mitad(os)
      trozos.splice(i, 1, { recibidas: r1, otros: o1 }, { recibidas: r2, otros: o2 })
      i--
      continue
    }
    if (error) throw Object.assign(new Error(trozos.length > 1 ? `${error.message} (lote ${i + 1} de ${trozos.length}; los anteriores ya han entrado y no se duplican al repetir)` : error.message), { sqlstate: (error as { code?: string }).code })
    const d = objeto(data)
    for (const a of (Array.isArray(d.avisos) ? d.avisos : []) as unknown[]) if (typeof a === 'string' && !avisos.includes(a)) avisos.push(a)
    if (!acc) { acc = { ...d }; continue }
    for (const k of ['recibidas', 'otros', 'por_ejercicio']) if (k in d || k in acc) acc[k] = sumar(acc[k], d[k])
    const a1 = objeto(acc.actividades), a2 = objeto(d.actividades)
    acc.actividades = { ...a1, numeradas: (esNum(a1.numeradas) ? a1.numeradas : 0) + (esNum(a2.numeradas) ? a2.numeradas : 0),
      documentos_sin_atar: (esNum(a1.documentos_sin_atar) ? a1.documentos_sin_atar : 0) + (esNum(a2.documentos_sin_atar) ? a2.documentos_sin_atar : 0) }
  }
  const out = acc ?? {}
  out.avisos = avisos
  if (trozos.length > 1) out.texto = frase(out, ensayo)
  return { data: out, lotes: trozos.length }
}
