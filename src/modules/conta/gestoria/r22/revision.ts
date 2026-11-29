// src/modules/conta/gestoria/r22/revision.ts
//
// R22b · Lo revisado de cada factura («Está bien» / «Hay un error», conta_factura_revision, la 1925) frente a las
// facturas de la revisión (borradores.ts). Puro: no lee ni escribe nada.
//
// Una revisión vale para su factura solo si se hizo sobre el MISMO total: si lo mandado a Cegid cambia después, la
// factura vuelve a estar sin revisar (y lo dice). Así «Todo correcto» nunca da el visto bueno a una factura que ya no es
// la que se miró. La base lo comprueba otra vez (conta_factura_revision_todo_correcto: N facturas bien, con su total).
// R22e · Y si después de revisarla se marcó o se deshizo un suplido (Borrador.suplidosAt), la factura ya no es la que se
// miró: también vuelve a estar sin revisar, aunque el total sea el mismo.
// R22f · «Corregir» sustituye a «Hay un error»: la revisión se hace sobre lo MANDADO de la factura (Borrador.mandadoCent,
// que no cambia con lo que no se factura), y una corrección hecha o deshecha después de revisarla también la deja sin
// revisar. Las de «Hay un error» que ya estén guardadas se siguen viendo como antes. «· N corregidas» cuenta las facturas
// con alguna corrección o suplido vivos.
// Lo prueba tests/unit/modules/conta/r22/revision.test.ts.

import type { Borrador } from './borradores'

export type EstadoRevision = 'bien' | 'error'
export interface RevisionGuardada {
  cliente: number
  serie: string
  totalCent: number
  estado: EstadoRevision
  frase: string | null
  quien: string | null
  at: string
}

/** Lo que se ve de cada factura: sin revisar, bien, con error, o revisada con otro total (vuelve a estar sin revisar). */
export type EstadoFactura =
  | { que: 'sin_revisar' }
  | { que: 'bien'; quien: string | null; at: string }
  | { que: 'error'; frase: string; quien: string | null; at: string }
  | { que: 'cambiada'; antesCent: number; porSuplido?: boolean; porCorreccion?: boolean }

export function estadoDe(f: Borrador, revisiones: ReadonlyMap<number, RevisionGuardada>): EstadoFactura {
  const r = revisiones.get(f.cliente.codigo)
  if (!r || r.serie !== f.serie) return { que: 'sin_revisar' }
  const mandado = f.mandadoCent ?? f.totalCent
  if (r.totalCent !== mandado) return { que: 'cambiada', antesCent: r.totalCent }
  if (f.suplidosAt && Date.parse(f.suplidosAt) > Date.parse(r.at)) return { que: 'cambiada', antesCent: r.totalCent, porSuplido: true }
  if (f.correccionesAt && Date.parse(f.correccionesAt) > Date.parse(r.at)) return { que: 'cambiada', antesCent: r.totalCent, porCorreccion: true }
  return r.estado === 'bien' ? { que: 'bien', quien: r.quien, at: r.at } : { que: 'error', frase: r.frase ?? '', quien: r.quien, at: r.at }
}

export interface Avance {
  total: number
  revisadas: number
  conError: number
  /** Todas revisadas y ninguna con error: se puede dar el visto bueno. */
  todasBien: boolean
  /** R22f · Las facturas con alguna corrección o suplido vivos. */
  corregidas: number
}

export function avance(fs: readonly Borrador[], revisiones: ReadonlyMap<number, RevisionGuardada>): Avance {
  let revisadas = 0
  let conError = 0
  let corregidas = 0
  for (const f of fs) {
    if (f.suplidos?.length || f.fuera?.length || f.lineas.some((l) => l.correccion)) corregidas += 1
    const e = estadoDe(f, revisiones)
    if (e.que === 'bien' || e.que === 'error') revisadas += 1
    if (e.que === 'error') conError += 1
  }
  return { total: fs.length, revisadas, conError, todasBien: fs.length > 0 && revisadas === fs.length && conError === 0, corregidas }
}

/** La frase del avance, arriba: «Revisadas 40 de 187 · 3 corregidas» (y «· 2 con error», si quedan de antes). */
export function fraseAvance(a: Avance): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  return `Revisadas ${n(a.revisadas)} de ${n(a.total)}${a.corregidas ? ` · ${n(a.corregidas)} ${a.corregidas === 1 ? 'corregida' : 'corregidas'}` : ''}${a.conError ? ` · ${n(a.conError)} con error` : ''}`
}
