// supabase/functions/_shared/variasFacturas.ts
//
// PDF CON VARIAS FACTURAS (Julio, 30/12) · Un PDF de Drive puede traer varias facturas seguidas (un proveedor que manda el mes entero en un fichero). La
// lectura saca una factura por fichero, así que solo se leía la primera. Aquí, sin red: qué se le pide a la IA para ver dónde empieza y acaba cada una,
// y cómo se comprueba lo que contesta. Ante la duda NO se parte: un fichero partido mal es peor que uno leído por la mitad.

export const PROMPT_PARTIR =
  `Te paso un PDF de {N} páginas. Dime si trae VARIAS FACTURAS distintas (cada una con su propio número de factura, aunque sean del mismo proveedor) y qué páginas ocupa cada una.\n` +
  `Reglas: una factura de varias páginas es UNA sola (sus páginas van juntas; "página 2 de 3" o el cuadro de totales al final no son otra factura). ` +
  `Un albarán, un justificante de pago o una carta de portada no son facturas aparte: van con la factura a la que acompañan. ` +
  `Cada página del PDF tiene que estar en exactamente una factura.\n` +
  `Contesta SOLO este JSON, sin más texto: {"facturas":[{"numero":"<número de factura o null>","paginas":[1,2]},{"numero":"...","paginas":[3]}]}`

export type Parte = { numero: string | null; paginas: number[] }

/** Las partes que vale la pena partir, o null si es una sola factura, si no se entiende o si algo no cuadra. */
export function comprobarPartes(x: unknown, paginas: number): Parte[] | null {
  const lista = (x as { facturas?: unknown } | null)?.facturas
  if (!Array.isArray(lista) || lista.length < 2 || lista.length > 60 || !Number.isInteger(paginas) || paginas < 2) return null
  const vistas = new Set<number>()
  const out: Parte[] = []
  for (const f of lista as Record<string, unknown>[]) {
    const p = f?.paginas
    if (!Array.isArray(p) || !p.length || !p.every((n) => Number.isInteger(n) && n >= 1 && n <= paginas)) return null
    const orden = [...(p as number[])].sort((a, b) => a - b)
    for (const n of orden) { if (vistas.has(n)) return null; vistas.add(n) }
    const numero = typeof f.numero === 'string' && f.numero.trim() ? f.numero.trim().slice(0, 60) : null
    out.push({ numero, paginas: orden })
  }
  if (vistas.size !== paginas) return null // alguna página sin dueño: se deja como está y se revisa a mano
  // Dos «facturas» con el mismo número son la misma, partida por la mitad.
  const numeros = out.map((o) => o.numero).filter((n): n is string => !!n)
  if (new Set(numeros.map((n) => n.toUpperCase())).size !== numeros.length) return null
  return out.sort((a, b) => a.paginas[0] - b.paginas[0])
}
