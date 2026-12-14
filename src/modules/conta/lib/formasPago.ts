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

// FP2 · La pantalla nueva (tarjetas por forma, panel lateral y la vista previa del aviso).

/** Dónde se configura cada forma: la pasarela (panel lateral con Stripe, el TPV y el prefijo), Bancos (el IBAN) o en ningún sitio. */
export function dondeSeConfigura(f: Pick<FormaPago, 'forma' | 'estado'>): 'pasarela' | 'bancos' | null {
  if (f.estado === 'sin_hacer') return null
  if (f.forma === 'tarjeta' || f.forma === 'bizum') return 'pasarela'
  if (f.forma === 'transferencia' || f.forma === 'domiciliacion') return 'bancos'
  return null
}

/** Las que existen en Sumied (se encienden y se configuran) y las que aún no están (van aparte, agrupadas y discretas). */
export function separarFormas(formas: readonly FormaPago[]): { disponibles: FormaPago[]; pronto: FormaPago[] } {
  return { disponibles: formas.filter((f) => f.estado !== 'sin_hacer'), pronto: formas.filter((f) => f.estado === 'sin_hacer') }
}

/** Las formas que saldrían hoy en el aviso, en su orden (para la vista previa). */
export const formasDelAviso = (formas: readonly FormaPago[]): FormaPago[] =>
  formas.filter((f) => f.enAviso && sePuedeAvisar(f)).sort((a, b) => a.orden - b.orden)

/** Las 4 últimas cifras del IBAN de la transferencia, sacadas de su detalle («Al IBAN acabado en 1234…»), o null. */
export function finalIban(formas: readonly FormaPago[]): string | null {
  const t = formas.find((f) => f.forma === 'transferencia')?.detalle ?? ''
  return /acabado en (\d{4})/.exec(t)?.[1] ?? null
}

/** Cuántas usa la empresa, en palabras: «3 de 6 en uso». */
export function resumenUso(formas: readonly FormaPago[]): string {
  const { disponibles } = separarFormas(formas)
  const n = disponibles.filter((f) => f.encendida).length
  return `${n} de ${disponibles.length} en uso`
}

/** Los grupos de la pantalla, como las familias de Stripe (tarjetas, carteras, débitos bancarios): por el banco, por enlace y a mano. */
export const GRUPOS_FORMA = [
  { id: 'banco', titulo: 'Por el banco', apoyo: 'El dinero llega a la cuenta de la empresa y Sumied lo casa con el banco.', formas: ['domiciliacion', 'transferencia'] },
  { id: 'enlace', titulo: 'Por enlace de pago', apoyo: 'El cliente paga en la página segura de tu pasarela; Sumied apunta el cobro solo.', formas: ['tarjeta', 'bizum', 'apple_google', 'paypal'] },
  { id: 'otras', titulo: 'Otras', apoyo: 'Lo que se cobra fuera de Sumied y se apunta en el recibo.', formas: ['efectivo', 'bizum_numero', 'plazos'] },
] as const satisfies readonly { id: string; titulo: string; apoyo: string; formas: readonly FormaPagoId[] }[]

/** Las formas de cada grupo, en su orden; un grupo sin ninguna no sale. */
export function agrupar(formas: readonly FormaPago[]): { id: string; titulo: string; apoyo: string; formas: FormaPago[] }[] {
  return GRUPOS_FORMA.map((g) => ({ id: g.id, titulo: g.titulo, apoyo: g.apoyo, formas: formas.filter((f) => (g.formas as readonly string[]).includes(f.forma)) }))
    .filter((g) => g.formas.length > 0)
}

/** FP2b · Qué vías lleva el aviso de impagado: lo encendido «en el aviso» y listo (la tarjeta y Bizum van por el enlace del recibo; la transferencia, con su referencia). */
export function viasDelAviso(formas: readonly FormaPago[]): { tarjeta: boolean; bizum: boolean; transferencia: boolean } {
  const si = (id: FormaPagoId) => formasDelAviso(formas).some((f) => f.forma === id)
  return { tarjeta: si('tarjeta'), bizum: si('bizum'), transferencia: si('transferencia') }
}
