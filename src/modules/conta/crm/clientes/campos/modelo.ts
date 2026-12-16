// src/modules/conta/crm/clientes/campos/modelo.ts
//
// CRM26 · Lo puro de los CAMPOS PROPIOS del cliente (por sector) y de la IMPORTACIÓN de clientes (módulo 3, PR 5).
// Sin React ni base: cómo se enseña un valor, qué columna del Excel va a qué campo, y cómo se parten las filas.
// La validación de verdad la hace la base (_conta_crm_campo_valor): aquí solo se prepara y se enseña.

export type TipoCampo = 'texto' | 'texto_largo' | 'numero' | 'importe' | 'fecha' | 'si_no' | 'lista' | 'lista_multiple' | 'telefono' | 'correo'

export interface Opcion { clave: string; nombre: string }
export interface Campo {
  id: string
  clave: string
  nombre: string
  tipo: TipoCampo
  opciones: Opcion[]
  sensible: boolean
  oculto: boolean
  orden: number
  /** CRM28 · sección de «Datos» donde sale (empresa, fiscal…); null = «Otros datos». */
  seccion: string | null
}
export interface Sector { clave: string; nombre: string; campos: number; nombres: string[] }
export interface ConfigCampos { sector: string | null; administra: boolean; sectores: Sector[]; campos: Campo[] }
export interface DatosCliente { datos: Record<string, unknown>; tapados: string[]; /** CRM28 · ¿tiene permiso para «ver» lo delicado? */ puede_ver: boolean }

/** CRM28 · Las secciones de «Datos» de la ficha de gestoría, en el orden en que salen. «otros» va siempre al final. */
export const SECCIONES_DATOS: { id: string; titulo: string }[] = [
  { id: 'empresa', titulo: 'Empresa' },
  { id: 'fiscal', titulo: 'Fiscal' },
  { id: 'contacto', titulo: 'Contacto' },
  { id: 'cobro', titulo: 'Cobro y banco' },
  { id: 'socios', titulo: 'Socios y administradores' },
  { id: 'laboral', titulo: 'Laboral' },
  { id: 'alta', titulo: 'Alta y origen' },
]
export const SECCION_OTROS = { id: 'otros', titulo: 'Otros datos' }
export const esSeccionDatos = (id: string | null | undefined): id is string => !!id && SECCIONES_DATOS.some((s) => s.id === id)

export const TIPOS: { tipo: TipoCampo; nombre: string }[] = [
  { tipo: 'texto', nombre: 'Texto corto' },
  { tipo: 'texto_largo', nombre: 'Texto largo' },
  { tipo: 'numero', nombre: 'Número' },
  { tipo: 'importe', nombre: 'Importe (€)' },
  { tipo: 'fecha', nombre: 'Fecha' },
  { tipo: 'si_no', nombre: 'Sí o no' },
  { tipo: 'lista', nombre: 'Lista (una opción)' },
  { tipo: 'lista_multiple', nombre: 'Lista (varias opciones)' },
  { tipo: 'telefono', nombre: 'Teléfono' },
  { tipo: 'correo', nombre: 'Correo' },
]
export const nombreTipo = (t: TipoCampo) => TIPOS.find((x) => x.tipo === t)?.nombre ?? t

const nombreOpcion = (c: Campo, clave: string) => c.opciones.find((o) => o.clave === clave)?.nombre ?? clave

/** El valor guardado, como lo lee una persona. Vacío = null. */
export function verValor(c: Campo, v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  switch (c.tipo) {
    case 'fecha': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v))
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v)
    }
    case 'si_no': return v === true ? 'Sí' : v === false ? 'No' : String(v)
    case 'importe': return Number(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
    case 'numero': return Number(v).toLocaleString('es-ES')
    case 'lista': return nombreOpcion(c, String(v))
    case 'lista_multiple': return (Array.isArray(v) ? v : [v]).map((x) => nombreOpcion(c, String(x))).join(', ')
    default: return String(v)
  }
}

/** El valor guardado, como va en el campo de edición (fecha en ISO para <input type="date">). */
export function valorParaEditar(c: Campo, v: unknown): string | string[] {
  if (v === null || v === undefined) return c.tipo === 'lista_multiple' ? [] : ''
  if (c.tipo === 'lista_multiple') return Array.isArray(v) ? v.map(String) : [String(v)]
  if (c.tipo === 'si_no') return v === true ? 'si' : v === false ? 'no' : ''
  return String(v)
}

export const camposVisibles = (cfg: ConfigCampos | undefined) => (cfg?.campos ?? []).filter((c) => !c.oculto)

/** Mover un campo una posición arriba (-1) o abajo (+1). Devuelve los ids en el orden nuevo. */
export function moverCampo(campos: Campo[], id: string, paso: -1 | 1): string[] {
  const ids = campos.map((c) => c.id)
  const i = ids.indexOf(id)
  const j = i + paso
  if (i < 0 || j < 0 || j >= ids.length) return ids
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  return ids
}

// ── Importar ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lo fijo de un cliente (no es un campo propio): nombre y NIF. Correo y teléfono son campos (sirven para encontrarlo). */
export const DESTINO_NOMBRE = '@nombre'
export const DESTINO_NIF = '@nif'
export const NO_IMPORTAR = ''

export interface Destino { valor: string; nombre: string }
export function destinos(campos: Campo[]): Destino[] {
  return [
    { valor: NO_IMPORTAR, nombre: 'No importar' },
    { valor: DESTINO_NOMBRE, nombre: 'Nombre o razón social' },
    { valor: DESTINO_NIF, nombre: 'NIF / CIF / NIE' },
    ...campos.filter((c) => !c.oculto).map((c) => ({ valor: c.clave, nombre: c.nombre })),
  ]
}

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const SINONIMOS: Record<string, string[]> = {
  [DESTINO_NOMBRE]: ['nombre', 'razon social', 'cliente', 'empresa', 'nombre y apellidos', 'nombre completo', 'denominacion', 'titular'],
  [DESTINO_NIF]: ['nif', 'cif', 'nie', 'dni', 'nif cif', 'cif nif', 'documento', 'identificacion fiscal'],
  correo: ['correo', 'email', 'e mail', 'mail', 'correo electronico'],
  telefono: ['telefono', 'movil', 'tel', 'telf', 'celular', 'whatsapp', 'phone'],
  direccion: ['direccion', 'domicilio', 'direccion fiscal'],
}

/** Propone a qué va cada columna, por su cabecera. Cada destino se usa una vez como mucho. */
export function proponerMapeo(cabeceras: string[], campos: Campo[]): string[] {
  const usados = new Set<string>()
  const ds = destinos(campos).filter((d) => d.valor !== NO_IMPORTAR)
  return cabeceras.map((cab) => {
    const c = sinAcentos(cab)
    if (!c) return NO_IMPORTAR
    const casa = ds.find((d) => !usados.has(d.valor) && (sinAcentos(d.nombre) === c || (SINONIMOS[d.valor] ?? []).includes(c) || d.valor === c.replace(/ /g, '_')))
    if (!casa) return NO_IMPORTAR
    usados.add(casa.valor)
    return casa.valor
  })
}

export interface FilaImportar { n: number; nombre: string; nif: string; correo: string; telefono: string; campos: Record<string, string> }

/** Una celda de Excel como texto: las fechas que vengan como Date, en día/mes/año. */
export function celdaTexto(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) {
    const d = String(v.getDate()).padStart(2, '0')
    const m = String(v.getMonth() + 1).padStart(2, '0')
    return `${d}/${m}/${v.getFullYear()}`
  }
  return String(v).trim()
}

/** Las filas del fichero (sin la de cabeceras) a lo que recibe la base. n = número de fila en el Excel (la 1 es la cabecera). Salta las vacías. */
export function filasParaImportar(filas: unknown[][], mapeo: string[]): FilaImportar[] {
  const out: FilaImportar[] = []
  filas.forEach((fila, i) => {
    const f: FilaImportar = { n: i + 2, nombre: '', nif: '', correo: '', telefono: '', campos: {} }
    let algo = false
    mapeo.forEach((dest, col) => {
      if (dest === NO_IMPORTAR) return
      const t = celdaTexto(fila[col])
      if (!t) return
      algo = true
      if (dest === DESTINO_NOMBRE) f.nombre = t
      else if (dest === DESTINO_NIF) f.nif = t
      else if (dest === 'correo') f.correo = t
      else if (dest === 'telefono') f.telefono = t
      else f.campos[dest] = t
    })
    if (algo) out.push(f)
  })
  return out
}

/** Partes de como mucho `tam` filas (la base acepta 1.000 por llamada). */
export function partir<T>(xs: T[], tam = 500): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += tam) out.push(xs.slice(i, i + tam))
  return out
}

export interface FilaResultado { n: number; accion: 'nuevo' | 'completar' | 'error'; nombre: string | null; party_id?: string; como?: 'nif' | 'correo' | 'telefono'; puestos?: number; avisos: string[]; error?: string }
export interface ResultadoImportar { probar: boolean; filas: number; nuevos: number; completados: number; errores: number; avisos: number; detalle: FilaResultado[]; importacion: string | null }

/** Suma los resultados de varias partes. */
export function sumar(rs: ResultadoImportar[]): ResultadoImportar {
  return rs.reduce<ResultadoImportar>((a, r) => ({
    probar: r.probar, filas: a.filas + r.filas, nuevos: a.nuevos + r.nuevos, completados: a.completados + r.completados,
    errores: a.errores + r.errores, avisos: a.avisos + r.avisos, detalle: [...a.detalle, ...r.detalle], importacion: r.importacion ?? a.importacion,
  }), { probar: true, filas: 0, nuevos: 0, completados: 0, errores: 0, avisos: 0, detalle: [], importacion: null })
}

const COMO: Record<string, string> = { nif: 'por su NIF', correo: 'por su correo', telefono: 'por su teléfono' }
/** Qué pasa con una fila, en una frase. */
export function fraseFila(f: FilaResultado, probar: boolean): string {
  if (f.accion === 'error') return f.error ?? 'No se importa.'
  if (f.accion === 'nuevo') return probar ? 'Se dará de alta como cliente nuevo.' : 'Dado de alta como cliente nuevo.'
  const ya = `Ya es cliente (${COMO[f.como ?? ''] ?? 'encontrado'}): `
  const n = f.puestos ?? 0
  if (probar) return ya + 'se rellenarán sus campos vacíos; lo que ya tiene no se toca.'
  return ya + (n === 0 ? 'no tenía nada vacío que rellenar.' : `${n} ${n === 1 ? 'campo vacío rellenado' : 'campos vacíos rellenados'}.`)
}

/** El resumen de la importación, con contenido (regla 8). */
export function resumenImportar(r: ResultadoImportar): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  const partes = r.probar
    ? [`${n(r.nuevos)} ${r.nuevos === 1 ? 'cliente nuevo' : 'clientes nuevos'}`, `${n(r.completados)} ya ${r.completados === 1 ? 'existe' : 'existen'} y se ${r.completados === 1 ? 'completa' : 'completan'}`]
    : [`${n(r.nuevos)} ${r.nuevos === 1 ? 'cliente dado de alta' : 'clientes dados de alta'}`, `${n(r.completados)} ${r.completados === 1 ? 'completado' : 'completados'}`]
  if (r.errores) partes.push(`${n(r.errores)} ${r.errores === 1 ? 'fila no se importa' : 'filas no se importan'}`)
  if (r.avisos) partes.push(`${n(r.avisos)} con avisos`)
  return `${r.probar ? 'Vista previa de' : r.filas === 1 ? 'Importada' : 'Importadas'} ${n(r.filas)} ${r.filas === 1 ? 'fila' : 'filas'}: ${partes.join(', ')}.`
}
