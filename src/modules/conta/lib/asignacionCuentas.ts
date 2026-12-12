// src/modules/conta/lib/asignacionCuentas.ts
//
// E5e · Parámetros › Asignación de cuentas, como ERP10 (migraciones 20261217T0100 y T0200). Reglas puras de lo que lee
// la pestaña: las casillas tal cual las da la base (conta_asignacion_cuentas), con la cuenta que VALE (la da
// conta_cuenta_asignada, el único sitio) y de dónde sale. El front no decide ninguna cuenta: solo la enseña y manda
// guardar. Parte 2 (0200): lo que se escribe (borrador, cambios, qué se manda) y la serie, los suplidos y el IVA por %.

export type Seccion = 'retencion' | 'declaraciones' | 'automaticos' | 'otras'
/** tabla: se guarda en Parámetros; retencion: el enlace del tipo de retención; modelo: la 4751 que dice su modelo. */
export type Donde = 'tabla' | 'retencion' | 'modelo'
/** empresa: guardada en esta empresa; de_siempre: la regla de siempre; vacia: sin cuenta; retencion/modelo: su sitio. */
export type Origen = 'empresa' | 'de_siempre' | 'vacia' | 'retencion' | 'modelo'

export interface Casilla {
  clave: string
  seccion: Seccion
  orden: number
  etiqueta: string
  /** recibidas / expedidas (retención) o el modelo (declaraciones). */
  columna: string | null
  enSumied: boolean
  donde: Donde
  nota: string
  /** La cuenta que vale hoy (null: ninguna). */
  subcuenta: string | null
  subcuentaNombre: string | null
  /** Lo guardado en la tabla (puede no valer si ya no está en el plan). */
  guardada: string | null
  origen: Origen
  despachoHereda: boolean
  /** Solo «Serie»: la serie que vale (la 4 de siempre si no hay otra) y su nombre. */
  serie: number | null
  serieNombre: string | null
  /** Retención de recibidas: la empresa no tiene ese tipo de retención (no hay dónde guardarla). */
  sinTipo: boolean
}

export interface IvaPorTipo { pct: number; trato: string; soportado: string | null; soportadoNombre: string | null; repercutido: string | null; repercutidoNombre: string | null; tipos: number; editable: boolean }
export interface SerieAsiento { codigo: number; nombre: string }
export interface Asignacion { casillas: Casilla[]; iva: IvaPorTipo[]; series: SerieAsiento[]; tiposIva: number[] }

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))

export function casillaDe(f: Fila): Casilla {
  return {
    clave: String(f.clave), seccion: String(f.seccion) as Seccion, orden: Number(f.orden), etiqueta: String(f.etiqueta),
    columna: txt(f.columna), enSumied: f.en_sumied === true, donde: String(f.donde) as Donde, nota: String(f.nota ?? ''),
    subcuenta: txt(f.subcuenta), subcuentaNombre: txt(f.subcuenta_nombre), guardada: txt(f.guardada),
    origen: String(f.origen) as Origen, despachoHereda: f.despacho_hereda === true,
    serie: f.serie === null || f.serie === undefined ? null : Number(f.serie), serieNombre: txt(f.serie_nombre), sinTipo: f.sin_tipo === true,
  }
}

export function asignacionDe(r: unknown): Asignacion {
  const o = (r ?? {}) as { casillas?: Fila[]; iva?: Fila[]; series?: Fila[]; tipos_iva?: unknown[] }
  return {
    casillas: (o.casillas ?? []).map(casillaDe),
    iva: (o.iva ?? []).map((f) => ({
      pct: Number(f.pct), trato: String(f.trato), soportado: txt(f.soportado), soportadoNombre: txt(f.soportado_nombre),
      repercutido: txt(f.repercutido), repercutidoNombre: txt(f.repercutido_nombre), tipos: Number(f.tipos ?? 1), editable: f.editable !== false,
    })),
    series: (o.series ?? []).map((f) => ({ codigo: Number(f.codigo), nombre: String(f.nombre ?? '') })),
    tiposIva: (o.tipos_iva ?? []).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => b - a),
  }
}

/** Se cambia aquí (F2) todo lo que Sumied usa: lo de Parámetros en su tabla; la retención de recibidas, en su tipo; la
 *  subcuenta de cierre, en la ficha de su 4751. Lo que Sumied aún no usa (o un tipo que la empresa no tiene), apagado. */
export const seCambiaAqui = (c: Casilla): boolean => c.enSumied && !c.sinTipo

/** La etiqueta pequeña de al lado: de dónde sale la cuenta que vale. */
export function textoOrigen(c: Casilla): string | null {
  if (!c.enSumied) return null
  switch (c.origen) {
    case 'empresa': return 'esta empresa'
    case 'de_siempre': return 'la de siempre'
    case 'retencion': return 'de su tipo de retención'
    case 'modelo': return 'de la ficha de su 4751'
    default: return null
  }
}

/** Una casilla de la sección, por su clave (null si la base no la trae). */
export const casilla = (a: Asignacion, clave: string): Casilla | null => a.casillas.find((c) => c.clave === clave) ?? null

/** Lo que se manda al guardar: vacío = vuelve a la de siempre. Una subcuenta son de 3 a 12 dígitos. */
export function leerSubcuenta(texto: string): { valor: string | null } | { fallo: string } {
  const t = texto.trim()
  if (t === '') return { valor: null }
  if (!/^\d{3,12}$/.test(t)) return { fallo: 'Una subcuenta son solo números (de 3 a 12).' }
  return { valor: t }
}

// ── Parte 2 · lo que se escribe ──────────────────────────────────────────────────────────────────────────────────────

/** Lo escrito en la pestaña: una caja por casilla que se cambia aquí (el texto tal cual) y la serie. */
export interface BorradorAsignacion { cuentas: Record<string, string>; serie: string }

export function borradorAsignacion(a: Asignacion): BorradorAsignacion {
  const cuentas: Record<string, string> = {}
  for (const c of a.casillas) if (seCambiaAqui(c) && c.clave !== 'auto_serie') cuentas[c.clave] = c.subcuenta ?? ''
  const s = casilla(a, 'auto_serie')
  return { cuentas, serie: s?.serie !== null && s?.serie !== undefined ? String(s.serie) : '' }
}

export type CambioAsignacion = { tipo: 'cuenta'; clave: string; etiqueta: string; antes: string; ahora: string } | { tipo: 'serie'; antes: string; ahora: string }

/** Lo que ha cambiado respecto a lo leído, en el orden de la pantalla. */
export function cambiosAsignacion(a: Asignacion, b: BorradorAsignacion): CambioAsignacion[] {
  const r: CambioAsignacion[] = []
  for (const c of a.casillas) {
    if (!(c.clave in b.cuentas)) continue
    const antes = c.subcuenta ?? '', ahora = b.cuentas[c.clave].trim()
    if (antes !== ahora) r.push({ tipo: 'cuenta', clave: c.clave, etiqueta: etiquetaLarga(c), antes, ahora })
  }
  const s = casilla(a, 'auto_serie')
  const antesSerie = s?.serie !== null && s?.serie !== undefined ? String(s.serie) : ''
  if (s && b.serie.trim() !== antesSerie) r.push({ tipo: 'serie', antes: antesSerie, ahora: b.serie.trim() })
  return r
}

/** La etiqueta con su apellido (recibidas/expedidas o el modelo), para los avisos. */
export function etiquetaLarga(c: Casilla): string {
  if (c.seccion === 'retencion') return `${c.etiqueta} · ${c.columna === 'recibidas' ? 'recibidas' : 'expedidas'}`
  if (c.seccion === 'declaraciones') return `${c.columna} · ${c.etiqueta}`
  return c.etiqueta
}

/** Por qué no se puede guardar lo escrito (la primera que falle), o null. Lo demás lo comprueba la base. */
export function porQueNoSeGuardaAsignacion(a: Asignacion, b: BorradorAsignacion): string | null {
  for (const x of cambiosAsignacion(a, b)) {
    if (x.tipo === 'serie') {
      if (x.ahora !== '' && !a.series.some((s) => String(s.codigo) === x.ahora)) return `La serie ${x.ahora} no es de esta empresa.`
      continue
    }
    const r = leerSubcuenta(x.ahora)
    if ('fallo' in r) return `${x.etiqueta}: ${r.fallo}`
    if (x.clave === 'suplidos' && r.valor && !r.valor.startsWith('555')) return 'La subcuenta de suplidos es una 555.'
    if (x.clave.endsWith('_cierre') && r.valor && !r.valor.startsWith('4751')) return `${x.etiqueta}: es una 4751.`
  }
  return null
}

/** Una línea de «Subcuentas de IVA» en la ficha de abajo (nueva o la elegida). */
export interface LineaIva { nueva: boolean; pct: string; soportado: string; repercutido: string }

export const lineaIvaDe = (f: IvaPorTipo): LineaIva => ({ nueva: false, pct: String(f.pct), soportado: f.soportado ?? '', repercutido: f.repercutido ?? '' })

export function lineaIvaCambiada(a: Asignacion, l: LineaIva | null): boolean {
  if (!l) return false
  if (l.nueva) return l.pct !== '' || l.soportado !== '' || l.repercutido !== ''
  const f = a.iva.find((x) => String(x.pct) === l.pct && x.editable)
  return !f || (f.soportado ?? '') !== l.soportado.trim() || (f.repercutido ?? '') !== l.repercutido.trim()
}

/** Por qué no se guarda la línea de IVA, o null. */
export function porQueNoLineaIva(a: Asignacion, l: LineaIva): string | null {
  if (l.pct === '') return 'Elige el % de la línea.'
  if (l.nueva && a.iva.some((x) => String(x.pct) === l.pct && x.editable)) return `El ${l.pct} % ya tiene su línea: elígela arriba para cambiarla.`
  if (!/^472\d{0,9}$/.test(l.soportado.trim())) return 'El IVA soportado es una 472.'
  if (!/^477\d{0,9}$/.test(l.repercutido.trim())) return 'El IVA repercutido es una 477.'
  return null
}

/** «Todas las facturas» como ERP10 para el IVA sujeto; los demás tratos, con su nombre. */
export function tipoDeLinea(f: IvaPorTipo): string {
  switch (f.trato) {
    case 'taxed': return 'Todas las facturas'
    case 'exempt': return 'Exentas'
    case 'not_subject': return 'No sujetas'
    case 'reverse_charge': return 'Inversión del sujeto pasivo'
    default: return f.trato
  }
}
