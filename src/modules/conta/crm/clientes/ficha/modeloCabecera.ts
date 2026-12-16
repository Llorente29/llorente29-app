// src/modules/conta/crm/clientes/ficha/modeloCabecera.ts
//
// FD3 · Lo que pinta la cabecera y la banda de estado de la ficha (definición §4.0 y §4.1), sin red ni pantalla:
// forma jurídica en español, comprobaciones de la banda derivadas en el cliente (sin migración) y el texto de «Por qué».
// Nada se inventa: lo que la base no tiene sale como null y la pantalla lo calla o lo marca A COMPROBAR.

/** `entity_kind` de la empresa → texto en español. La base solo admite 'company' y 'self_employed' (check de `company`).
 *  Si llega otro valor, null: nunca se enseña el código crudo. La forma exacta (SL, SA…) es `legal_form_code`: A COMPROBAR. */
export function formaJuridica(entityKind: string | null | undefined): string | null {
  if (entityKind === 'company') return 'Sociedad'
  if (entityKind === 'self_employed') return 'Autónomo'
  return null
}

export interface Comprobacion { id: string; ok: boolean; texto: string }

export interface EntradaBanda {
  /** Suscripciones de GoCardless activas; null si aún no se ha leído. */
  activas: number | null
  /** Recibos devueltos; null si aún no se ha leído. */
  devueltos: number | null
  /** Responsable visible (de Bitrix24); null si no hay. */
  responsable: string | null
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Hasta 3 comprobaciones con ✓/✗. Una que aún no se puede saber (null) no se pinta, para no afirmar lo que no se sabe. */
export function comprobacionesBanda(e: EntradaBanda): Comprobacion[] {
  const r: Comprobacion[] = []
  if (e.activas != null) r.push(e.activas > 0
    ? { id: 'cobro', ok: true, texto: `Cobro activo en GoCardless (${plural(e.activas, 'suscripción', 'suscripciones')})` }
    : { id: 'cobro', ok: false, texto: 'Sin cobro activo en GoCardless' })
  if (e.devueltos != null) r.push(e.devueltos === 0
    ? { id: 'devueltos', ok: true, texto: 'Sin recibos devueltos' }
    : { id: 'devueltos', ok: false, texto: plural(e.devueltos, 'recibo devuelto', 'recibos devueltos') })
  r.push(e.responsable
    ? { id: 'responsable', ok: true, texto: 'Responsable asignado' }
    : { id: 'responsable', ok: false, texto: 'Sin responsable asignado' })
  return r.slice(0, 3)
}

/** Texto de la banda según el estado calculado. */
export function tituloBanda(estado: 'activo' | 'inactivo', revisar: boolean): string {
  if (revisar) return 'Por revisar'
  return estado === 'activo' ? 'Activo' : 'Inactivo'
}
