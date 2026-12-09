// src/modules/conta/lib/asignacionCuentas.ts
//
// E5e · Parámetros › Asignación de cuentas, como ERP10 (migración 20261217T0100). Reglas puras de lo que lee la pestaña:
// las casillas tal cual las da la base (conta_asignacion_cuentas), con la cuenta que VALE (la da conta_cuenta_asignada, el
// único sitio) y de dónde sale. El front no decide ninguna cuenta: solo la enseña y manda guardar.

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
}

export interface IvaPorTipo { pct: number; trato: string; soportado: string | null; soportadoNombre: string | null; repercutido: string | null; repercutidoNombre: string | null; tipos: number }
export interface Asignacion { casillas: Casilla[]; iva: IvaPorTipo[] }

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))

export function casillaDe(f: Fila): Casilla {
  return {
    clave: String(f.clave), seccion: String(f.seccion) as Seccion, orden: Number(f.orden), etiqueta: String(f.etiqueta),
    columna: txt(f.columna), enSumied: f.en_sumied === true, donde: String(f.donde) as Donde, nota: String(f.nota ?? ''),
    subcuenta: txt(f.subcuenta), subcuentaNombre: txt(f.subcuenta_nombre), guardada: txt(f.guardada),
    origen: String(f.origen) as Origen, despachoHereda: f.despacho_hereda === true,
  }
}

export function asignacionDe(r: unknown): Asignacion {
  const o = (r ?? {}) as { casillas?: Fila[]; iva?: Fila[] }
  return {
    casillas: (o.casillas ?? []).map(casillaDe),
    iva: (o.iva ?? []).map((f) => ({
      pct: Number(f.pct), trato: String(f.trato), soportado: txt(f.soportado), soportadoNombre: txt(f.soportado_nombre),
      repercutido: txt(f.repercutido), repercutidoNombre: txt(f.repercutido_nombre), tipos: Number(f.tipos ?? 1),
    })),
  }
}

/** Se cambia aquí (F2) solo lo que Sumied usa y vive en Parámetros; lo demás se enseña con su sitio o apagado. */
export const seCambiaAqui = (c: Casilla): boolean => c.enSumied && c.donde === 'tabla'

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
