// src/modules/conta/laboral/cno/cno.ts
//
// CNO1 · «CNO de la plantilla» (lógica pura): quién tiene código, qué se propone por su puesto y el recuento que suma.
// Una propuesta NUNCA se guarda sola: la confirma una persona (lab_cno_confirmar).

export interface FilaCno {
  employee_id: string
  persona: string
  documento: string | null
  naf: string | null
  company_id: string | null
  empresa: string | null
  cuenta_cotizacion: string | null
  centro: string | null
  puesto: string | null
  categoria: string | null
  alta: string | null
  cno: string | null
  cno_nombre: string | null
  cno_valido: boolean
  confirmado: { por: string | null; en: string } | null
}
export interface ListaCno {
  hoy: string
  puede_cambiar: boolean
  autonomos: number
  /** De alta en la ficha y sin contrato en Sumied. */
  sin_contrato?: number
  filas: FilaCno[]
  /** [código, nombre] de la tabla oficial T-90. */
  ocupaciones: [string, string][]
}

export interface Propuesta {
  /** 'clara': un solo código. 'varias': hay que elegir. 'ninguna': no se sabe por el puesto. */
  clase: 'clara' | 'varias' | 'ninguna'
  codigos: string[]
  /** De dónde sale: «por su puesto», «igual que 2 compañeros con el mismo puesto»… */
  porque: string
}

export const limpio = (t: string | null | undefined): string =>
  (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** [patrón, códigos, segura]. «Segura»: el texto ENTERO no admite otra lectura; solo esas salen marcadas. */
type Regla = [RegExp, string[], boolean?]
// En orden: la primera que casa manda.
const REGLAS: Regla[] = [
  [/\bcamarer[oa]( a)? (de )?pisos?\b/, ['9210']],
  [/^((ayudantes?|ayte|aux|auxiliar) (de )?cocina|pinche( de cocina)?|friegaplatos)$/, ['9310'], true],
  [/^cociner[oa]( a)?$/, ['5110'], true],
  [/^((ayudante|ayte|aux|auxiliar) (de )?)?camarer[oa]( a)?$/, ['5120'], true],
  [/^dependient[ea]( a)?$/, ['5220'], true],
  [/\bjef[ea] (de )?cocina\b|\bchef\b/, ['3734', '5110']],
  [/^(jef[ea]|encargad[oa]|responsable|supervisor[a]?)\b/, []],
  [/\b(ayudantes?|ayte|aux|auxiliar) (de )?cocina\b|\bpinche\b|\bfriegaplatos\b/, ['9310']],
  [/\brecepcionista\b/, ['4422', '4412']],
  [/\b(administrativ[oa]|aux(iliar)? admin\w*)\b/, ['4309', '4500']],
  [/\b(administrador[a]?|gerente|director[a]?)\b/, ['1120', '1421', '1432']],
  [/\brepartidor[a]?\b/, ['8440', '8412', '9433']],
  [/\b(conductor[a]?|chofer)\b/, ['8412', '8432', '8440']],
  [/\blimpiador[a]?\b|\blimpieza\b/, ['9210', '9229', '9222']],
  [/\bdependient[ea]\b|\bvendedor[a]?\b/, ['5220']],
  [/\bpeon\b/, ['9700', '9602', '9811']],
]

function porTexto(texto: string): { codigos: string[]; segura: boolean } {
  const t = limpio(texto)
  const r = t ? REGLAS.find(([patron]) => patron.test(t)) : undefined
  return { codigos: r?.[1] ?? [], segura: !!r?.[2] }
}

/** El código que ya tienen los compañeros de la misma empresa con el mismo puesto, del más repetido al menos. */
function deCompaneros(f: FilaCno, filas: readonly FilaCno[]): { codigo: string; n: number; confirmado: boolean }[] {
  const puesto = limpio(f.puesto)
  if (!puesto) return []
  const veces = new Map<string, { n: number; confirmado: boolean }>()
  for (const x of filas) {
    if (x.employee_id !== f.employee_id && x.company_id === f.company_id && x.cno && x.cno_valido && limpio(x.puesto) === puesto) {
      const v = veces.get(x.cno) ?? { n: 0, confirmado: false }
      veces.set(x.cno, { n: v.n + 1, confirmado: v.confirmado || !!x.confirmado })
    }
  }
  return [...veces].map(([codigo, v]) => ({ codigo, ...v })).sort((a, b) => b.n - a.n)
}

export function proponer(f: FilaCno, filas: readonly FilaCno[]): Propuesta {
  const iguales = deCompaneros(f, filas)
  // La categoría solo cuenta si no hay puesto, y nunca sale marcada.
  const hayPuesto = !!limpio(f.puesto)
  const { codigos, segura } = porTexto((hayPuesto ? f.puesto : f.categoria) ?? '')
  const de = hayPuesto ? 'por su puesto' : 'por su categoría'
  // Un compañero manda si una persona confirmó su código o si coincide con lo que dice el puesto.
  const unico = iguales.length === 1 ? iguales[0] : null
  if (unico && (codigos.length === 0 ? unico.confirmado : codigos.includes(unico.codigo) && (unico.confirmado || segura))) {
    return { clase: 'clara', codigos: [unico.codigo], porque: unico.n === 1 ? 'Igual que un compañero con el mismo puesto' : `Igual que ${unico.n} compañeros con el mismo puesto` }
  }
  const todos = [...new Set([...iguales.map((i) => i.codigo), ...codigos])]
  if (todos.length === 0) return { clase: 'ninguna', codigos: [], porque: f.puesto || f.categoria ? 'Su puesto no basta para proponerlo' : 'No tiene puesto en Sumied' }
  if (todos.length === 1 && segura && hayPuesto) return { clase: 'clara', codigos: todos, porque: `Propuesto ${de}` }
  return { clase: 'varias', codigos: todos, porque: iguales.length ? 'Por compañeros del mismo puesto: compruébalo' : todos.length === 1 ? `Posible ${de}: compruébalo` : `Varios posibles ${de}` }
}

export const sinCodigo = (f: FilaCno): boolean => !f.cno || !f.cno_valido

export interface Filtros { vista: 'sin' | 'con' | 'todos'; empresa: string }

export const filtrar = (filas: readonly FilaCno[], f: Filtros): FilaCno[] =>
  filas.filter((x) => (!f.empresa || x.company_id === f.empresa) && (f.vista === 'todos' || (f.vista === 'sin') === sinCodigo(x)))

export function cuentas(filas: readonly FilaCno[], empresa: string): { todos: number; sin: number; con: number } {
  const deEmpresa = filtrar(filas, { vista: 'todos', empresa })
  const sin = deEmpresa.filter(sinCodigo).length
  return { todos: deEmpresa.length, sin, con: deEmpresa.length - sin }
}

export function frase(c: { todos: number; sin: number; con: number }): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  return `${n(c.todos)} ${c.todos === 1 ? 'trabajador en alta' : 'trabajadores en alta'}: ${n(c.sin)} sin código CNO y ${n(c.con)} con código. Plazo: 1 de febrero de 2027.`
}

/** El siguiente sin código de la lista en pantalla, para seguir sin cerrar el panel. */
export function siguiente(vistas: readonly FilaCno[], actual: string): string | null {
  const i = vistas.findIndex((f) => f.employee_id === actual)
  const resto = [...vistas.slice(i + 1), ...vistas.slice(0, Math.max(i, 0))]
  return resto.find((f) => f.employee_id !== actual && sinCodigo(f))?.employee_id ?? null
}

export function buscarOcupaciones(ocupaciones: readonly [string, string][], texto: string, tope = 12): [string, string][] {
  const palabras = limpio(texto).split(' ').filter(Boolean)
  if (palabras.length === 0) return []
  return ocupaciones.filter(([codigo, nombre]) => { const t = `${codigo} ${limpio(nombre)}`; return palabras.every((p) => t.includes(p)) }).slice(0, tope)
}

/** La lista impresa, por empresa y cuenta de cotización (como se teclea en RED). */
export function paraImprimir(filas: readonly FilaCno[]): { clave: string; empresa: string; cuenta: string | null; filas: FilaCno[] }[] {
  const grupos = new Map<string, { clave: string; empresa: string; cuenta: string | null; filas: FilaCno[] }>()
  for (const f of filas) {
    const clave = `${f.company_id ?? ''}|${f.cuenta_cotizacion ?? ''}`
    const g = grupos.get(clave) ?? { clave, empresa: f.empresa ?? 'Sin empresa', cuenta: f.cuenta_cotizacion, filas: [] }
    g.filas.push(f)
    grupos.set(clave, g)
  }
  return [...grupos.values()].sort((a, b) => a.empresa.localeCompare(b.empresa, 'es') || (a.cuenta ?? '').localeCompare(b.cuenta ?? ''))
}
