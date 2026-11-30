// supabase/functions/conta-cp-buscar/cartociudad.ts
//
// R23h · Las piezas puras de la búsqueda del código postal en el callejero de CartoCiudad (IGN): qué se pregunta por cada
// cliente y qué se saca de la respuesta. Sin red: así se prueban con respuestas inventadas (tests/unit).

export const CARTOCIUDAD = 'https://www.cartociudad.es/geocoder/api/geocoder/find'

/** Un dato de «Datos de los clientes» (conta_clientes_datos), lo que hace falta aquí. */
export interface Dato { campo: string; estado: string; propuesta: string | null; ficha: string | null; fuentes: Record<string, string | null> }
export interface Cliente { partyId: string; datos: Dato[] }

/**
 * La calle que se pregunta: el nombre de la vía con su número, sin piso, puerta ni lo de detrás. «CALLE INVENTADA NUM 4,
 * 3º B» → «CALLE INVENTADA 4». Sin número, la calle tal cual (CartoCiudad contesta con la vía). Vacía si no hay calle.
 */
export function calleParaBuscar(calle: string | null): string {
  const t = (calle ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  const sinNum = t.replace(/\b(N[ÚU]M(ERO)?\.?|N[º°o]\.?|NO\.)\s*(?=\d)/gi, '')
  const m = sinNum.match(/^(.*?\D)(\d+)(?!\d)/)
  const base = m ? `${m[1]}${m[2]}` : sinNum
  return base.replace(/[\s,.;:-]+$/g, '').replace(/,\s*(?=\d+$)/, ' ').trim()
}

/** A quién se pregunta: los clientes sin código postal en ninguna fuente y con calle. */
export function aBuscar(clientes: Cliente[]): { partyId: string; consulta: string }[] {
  const out: { partyId: string; consulta: string }[] = []
  for (const c of clientes) {
    const cp = c.datos.find((d) => d.campo === 'cp')
    if (!cp || cp.estado !== 'mirar' || cp.propuesta || cp.ficha) continue
    const calle = c.datos.find((d) => d.campo === 'calle')
    const texto = calle?.propuesta ?? calle?.ficha ?? calle?.fuentes.bitrix ?? calle?.fuentes.cegid ?? null
    const q = calleParaBuscar(texto)
    if (!q) continue
    const ciudad = c.datos.find((d) => d.campo === 'ciudad')
    const muni = ciudad?.ficha ?? ciudad?.fuentes.bitrix ?? ciudad?.fuentes.cegid ?? null
    out.push({ partyId: c.partyId, consulta: muni && !q.toUpperCase().includes(muni.toUpperCase()) ? `${q}, ${muni}` : q })
  }
  return out
}

export const urlDe = (consulta: string) => `${CARTOCIUDAD}?q=${encodeURIComponent(consulta)}`

export interface Encontrado { cp: string | null; municipio: string | null; provincia: string | null; tipo: string | null }

/** Lo que vale de la respuesta: el código postal (cinco cifras), el municipio, la provincia y de qué tipo es (portal, calle…). */
export function leerRespuesta(texto: string): Encontrado {
  let j: Record<string, unknown> | null = null
  const t = texto.trim().replace(/^[\w$]+\((.*)\);?$/s, '$1') // por si contesta como JSONP
  try { j = t ? JSON.parse(t) as Record<string, unknown> : null } catch { j = null }
  if (!j || typeof j !== 'object') return { cp: null, municipio: null, provincia: null, tipo: null }
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null)
  const cp = s(j.postalCode)
  const estado = s(j.state)
  return { cp: cp && /^\d{5}$/.test(cp.padStart(5, '0')) && cp !== '0' ? cp.padStart(5, '0') : null, municipio: s(j.muni), provincia: s(j.province),
    tipo: [s(j.type), estado].filter(Boolean).join('/') || null }
}

export function frase(buscados: number, encontrados: number): string {
  if (!buscados) return 'No hay ningún cliente con calle y sin código postal: no hay nada que buscar.'
  return `Buscados ${buscados} ${buscados === 1 ? 'cliente' : 'clientes'} en el callejero de CartoCiudad: ${encontrados === 0 ? 'no ha encontrado ningún código postal' : `ha encontrado el código postal de ${encontrados}`}. Salen como propuesta: confírmalos uno a uno.`
}
