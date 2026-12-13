// src/modules/conta/lib/formasPago.ts
//
// FP1 · Ajustes › Pagos y TPV: el catálogo de formas de pago de una empresa (conta_formas_pago), en piezas puras para
// poder probarlas sin pantalla (tests/unit/modules/conta/fp1/formasPago.test.ts).
//   · Cada forma trae su estado de la base: «lista» (funciona de verdad), «pruebas» (guardada, sin mover dinero),
//     «falta» (le falta algo: lo dice el detalle), «a_mano» (se apunta a mano) o «sin_hacer» (aún no está en Sumied).
//   · El estado sale en palabras y con su tono; el color nunca va solo (WCAG 1.4.1).
//   · Lo que se puede tocar: encender o apagar (no lo que está sin hacer) y «sale en el aviso» (solo lo que está lista).

export type FormaPagoId = 'domiciliacion' | 'transferencia' | 'tarjeta' | 'bizum' | 'apple_google' | 'bizum_numero' | 'efectivo' | 'paypal' | 'plazos'
export type EstadoFormaPago = 'lista' | 'pruebas' | 'falta' | 'a_mano' | 'sin_hacer'

export interface FormaPago {
  forma: FormaPagoId
  nombre: string
  que: string
  proveedor: string | null
  estado: EstadoFormaPago
  detalle: string
  encendida: boolean
  enAviso: boolean
  orden: number
  decidido: { at: string | null; por: string | null } | null
  /** Solo en la tarjeta con TPV del banco: el prefijo del número de pedido (null: sin prefijo). */
  prefijo: string | null
  /** Solo en la tarjeta: si hay un TPV del banco guardado (para poder ponerle prefijo). */
  conTpv: boolean
}

const ESTADOS: readonly EstadoFormaPago[] = ['lista', 'pruebas', 'falta', 'a_mano', 'sin_hacer']
const FORMAS: readonly FormaPagoId[] = ['domiciliacion', 'transferencia', 'tarjeta', 'bizum', 'apple_google', 'bizum_numero', 'efectivo', 'paypal', 'plazos']

const str = (x: unknown): string | null => (typeof x === 'string' && x !== '' ? x : null)

/** Lo que devuelve conta_formas_pago, comprobado campo a campo: una forma que no se entiende no se pinta a medias. */
export function leerCatalogo(bruto: unknown): FormaPago[] {
  const formas = (bruto as { formas?: unknown } | null)?.formas
  if (!Array.isArray(formas)) throw new Error('La base no ha devuelto las formas de pago.')
  return formas.map((f: Record<string, unknown>): FormaPago => {
    const forma = f.forma as FormaPagoId
    const estado = f.estado as EstadoFormaPago
    if (!FORMAS.includes(forma) || !ESTADOS.includes(estado)) throw new Error(`Forma de pago que no se entiende: ${String(f.forma)} (${String(f.estado)}).`)
    const d = f.decidido as { at?: unknown; por?: unknown } | null
    return {
      forma, estado,
      nombre: str(f.nombre) ?? forma,
      que: str(f.que) ?? '',
      proveedor: str(f.proveedor),
      detalle: str(f.detalle) ?? '',
      encendida: f.encendida === true,
      enAviso: f.en_aviso === true,
      orden: typeof f.orden === 'number' ? f.orden : 0,
      decidido: d ? { at: str(d.at), por: str(d.por) } : null,
      prefijo: str(f.prefijo),
      conTpv: f.con_tpv === true,
    }
  }).sort((a, b) => a.orden - b.orden)
}

/** El estado en palabras. */
export function textoEstado(f: Pick<FormaPago, 'estado' | 'encendida'>): string {
  if (f.estado === 'sin_hacer') return 'Aún no está'
  if (!f.encendida) return 'Apagada'
  return f.estado === 'lista' ? 'Activa' : f.estado === 'pruebas' ? 'En pruebas' : f.estado === 'a_mano' ? 'A mano' : 'Falta algo'
}

/** El tono del estado: verde lo que funciona, ámbar lo que está en pruebas, rojo lo que falta, gris lo demás. */
export function tonoEstado(f: Pick<FormaPago, 'estado' | 'encendida'>): 'seguro' | 'duda' | 'falta' | 'neutro' {
  if (f.estado === 'sin_hacer' || !f.encendida) return 'neutro'
  return f.estado === 'lista' || f.estado === 'a_mano' ? 'seguro' : f.estado === 'pruebas' ? 'duda' : 'falta'
}

/** Se puede encender todo lo que existe en Sumied (también lo que está en pruebas o le falta algo: así se ve qué le falta). */
export const sePuedeEncender = (f: Pick<FormaPago, 'estado'>): boolean => f.estado !== 'sin_hacer'

/** Sale en el aviso de recobro solo lo que está encendido y funciona de verdad. */
export const sePuedeAvisar = (f: Pick<FormaPago, 'estado' | 'encendida'>): boolean => f.encendida && f.estado === 'lista'

/** Las formas que saldrían hoy en el aviso de recobro, en su orden, en una frase: «Transferencia, Tarjeta por enlace y Bizum por enlace». */
export function enElAviso(formas: readonly FormaPago[]): string {
  const xs = formas.filter((f) => f.enAviso && sePuedeAvisar(f)).sort((a, b) => a.orden - b.orden).map((f) => f.nombre)
  if (xs.length === 0) return 'Ninguna: el aviso no sabría cómo pedir el pago.'
  return xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

/** El prefijo escrito: vacío (sin prefijo) o de 1 a 4 cifras. Devuelve el error en palabras, o null si vale. */
export function errorPrefijo(x: string): string | null {
  const v = x.replace(/\s/g, '')
  return v === '' || /^[0-9]{1,4}$/.test(v) ? null : 'El prefijo son de 1 a 4 cifras (o nada).'
}

/** Cómo empezaría un número de pedido con ese prefijo, para enseñarlo: «7 + fecha y hora + 4 cifras». */
export function ejemploPedido(prefijo: string | null): string {
  const p = (prefijo ?? '').replace(/\s/g, '')
  return p ? `Los pedidos de Sumied empezarán por ${p}: ${p} + fecha y hora + 4 cifras (12 en total).` : 'Sin prefijo: fecha y hora + 4 cifras (12 en total).'
}
