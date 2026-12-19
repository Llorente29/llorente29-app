// supabase/functions/_shared/f3/listoFacturar.ts
//
// QF1 (19/12) · EL CONTROL «LISTO PARA FACTURAR» de QBO (qbo_enero/QF_especificacion.md). SOLO LEE. Puro (sin red ni base).
// La MISMA vara que apuntesGc / planMandar (no se copia la regla: se llama): por cada cobro de GoCardless del mes —ya leído, o previsto
// por la suscripción activa cuyo próximo cobro cae en el mes— dice si la factura saldría sola o por qué no, y cómo se arregla.
// Lo que planMandar no mira, y la base mira al guardar (conta_f3_apuntar → _conta_f3_ficha), se pasa ya resuelto: NIF y dirección de la
// ficha, correo para el envío, y si el cliente de GoCardless está en dos fichas.

import { planMandar, type Aceptadas, type CobroParaMandar, type PorQueNoSale, type Retenciones2026, type TablaConceptos } from '../cegidMandar.ts'

export type CategoriaBloqueo =
  | 'sin_ficha' | 'dos_fichas' | 'sin_numero' | 'sin_nif' | 'sin_direccion' | 'sin_concepto' | 'sin_texto' | 'no_cuadra' | 'no_cobrado'
  | 'retencion' | 'sin_correo' | 'otro'

export interface ItemListo {
  clave: string
  partyId: string | null
  nombre: string | null
  concepto: string | null
  totalCent: number
  /** 'cobro': ya leído de GoCardless; 'prevista': la suscripción activa cobra en el mes y aún no hay cobro. */
  origen: 'cobro' | 'prevista'
  entra: boolean
  categoria: CategoriaBloqueo | null
  /** En palabras de oficina; null si entra sin nada que decir. */
  motivo: string | null
  /** Cómo se arregla, en palabras de oficina. */
  arreglo: string | null
}

export interface EntradaListo {
  mes: string
  /** Los cobros leídos del mes (cargarGc) y, ya convertidas en cobros, las suscripciones con cobro previsto (clave «prev:…»). */
  cobros: readonly CobroParaMandar[]
  tabla: TablaConceptos
  retencionAntes: Retenciones2026
  aceptadas: Aceptadas
  /** _conta_f3_ficha del número de cada ficha: null si se puede facturar; si no, la frase. Clave: party_id. */
  fichaMotivo: ReadonlyMap<string, string | null>
  /** Fichas con correo para el envío (customer_fiscal.email). */
  conCorreo: ReadonlySet<string>
  /** Cobros sin ficha cuyo cliente de GoCardless está atado a más de una ficha. Clave: gcId. */
  enDosFichas: ReadonlySet<string>
  /** Cobros que SIN la regla de apuntes ya se factura por otro camino (Contasimple, serie 3). */
  esContasimple?: (c: CobroParaMandar) => boolean
}

const ARREGLO: Record<CategoriaBloqueo, string> = {
  sin_ficha: 'Atar el cliente de GoCardless a su ficha en «Clientes y cuotas».',
  dos_fichas: 'Dejar una sola ficha atada al cliente de GoCardless (la otra, fuera) en «Clientes y cuotas».',
  sin_numero: 'Numerar la ficha: se hace sola al apuntar; si no, revisar NIF y dirección.',
  sin_nif: 'Poner el NIF en la ficha del cliente.',
  sin_direccion: 'Completar calle, código postal y población en la ficha.',
  sin_concepto: 'Elegir con qué concepto se factura (confirmar el propuesto) en Facturar el mes.',
  sin_texto: 'Volver a leer GoCardless: falta el texto del cobro.',
  no_cuadra: 'El importe no da una base exacta con el 21 %: revisar el cobro en GoCardless o repartirlo.',
  no_cobrado: 'GoCardless aún no lo ha cobrado: no se factura hasta confirmarse el ingreso.',
  retencion: 'Revisar la retención en Facturar el mes («Está bien así, facturar»).',
  sin_correo: 'Poner el correo del cliente en su ficha: sin él la factura se emite pero no se envía.',
  otro: 'Revisar el cobro en Facturar el mes.',
}
export const arregloDe = (c: CategoriaBloqueo): string => ARREGLO[c]

const POR_QUE: Partial<Record<PorQueNoSale, CategoriaBloqueo>> = {
  no_cobrado: 'no_cobrado', sin_cliente: 'sin_ficha', sin_codigo: 'sin_numero', sin_concepto: 'sin_concepto', sin_texto: 'sin_texto',
  no_cuadra: 'no_cuadra', retencion_distinta: 'retencion',
}

/** La categoría de un motivo de ficha de la base («Le falta el NIF en la ficha.», «…la dirección…»). */
export function categoriaDeFicha(frase: string): CategoriaBloqueo {
  if (/NIF/.test(frase)) return 'sin_nif'
  if (/direcci/i.test(frase)) return 'sin_direccion'
  if (/n[uú]mero de cliente/.test(frase)) return 'sin_numero'
  return 'otro'
}

/** Pasa el control a todos los cobros del mes. Los cobros que no son del mes no se miran (planMandar los salta). */
export function listoParaFacturar(e: EntradaListo): ItemListo[] {
  const plan = planMandar(e.mes, e.cobros, new Set(), new Set(), e.tabla, e.retencionAntes, e.aceptadas)
  const porId = new Map(e.cobros.map((c) => [c.gcId, c]))
  const origen = (c: CobroParaMandar | undefined): 'cobro' | 'prevista' => (c?.gcId.startsWith('prev:') ? 'prevista' : 'cobro')
  const r: ItemListo[] = []
  const bloquear = (c: CobroParaMandar | undefined, base: Pick<ItemListo, 'clave' | 'nombre' | 'concepto' | 'totalCent'>, categoria: CategoriaBloqueo, motivo: string): void => {
    r.push({ ...base, partyId: c?.partyId ?? null, origen: origen(c), entra: false, categoria, motivo, arreglo: ARREGLO[categoria] })
  }
  for (const n of plan.noSalen) {
    const c = porId.get(n.gcId)
    let cat = POR_QUE[n.porque] ?? 'otro'
    if (cat === 'sin_ficha' && e.enDosFichas.has(n.gcId)) cat = 'dos_fichas'
    // La serie 3 (Contasimple) se factura directamente desde GoCardless: aquí no es un bloqueo de la regla de apuntes.
    if (n.porque === 'sin_concepto' && c && e.esContasimple?.(c)) continue
    const frase = cat === 'dos_fichas' ? 'El cliente de GoCardless está atado a dos fichas.' : n.frase
    bloquear(c, { clave: n.gcId, nombre: n.nombre ?? c?.nombre ?? null, concepto: n.concepto, totalCent: n.totalCent }, cat, frase)
  }
  for (const serie of ['1', '3'] as const) {
    for (const k of plan.vueltas[serie].listos) {
      for (const l of k.lineas) {
        const c = porId.get(l.gcId)
        const base = { clave: l.gcId, nombre: k.nombre, concepto: l.texto, totalCent: l.totalCent }
        const party = c?.partyId ?? null
        const ficha = serie === '1' && party ? e.fichaMotivo.get(party) ?? null : null
        if (ficha) { bloquear(c, base, categoriaDeFicha(ficha), ficha); continue }
        if (party && !e.conCorreo.has(party)) { bloquear(c, base, 'sin_correo', 'La ficha no tiene correo: la factura no se podría enviar.'); continue }
        r.push({ ...base, partyId: party, origen: origen(c), entra: true, categoria: null, motivo: null, arreglo: null })
      }
    }
  }
  return r.sort((a, b) => Number(a.entra) - Number(b.entra) || (a.nombre ?? '').localeCompare(b.nombre ?? '') || a.clave.localeCompare(b.clave))
}

export interface ResumenListo { total: number; entran: number; bloqueados: number; totalCentEntran: number; totalCentBloqueados: number; porCategoria: Partial<Record<CategoriaBloqueo, number>> }
export function resumenListo(items: readonly ItemListo[]): ResumenListo {
  const s: ResumenListo = { total: items.length, entran: 0, bloqueados: 0, totalCentEntran: 0, totalCentBloqueados: 0, porCategoria: {} }
  for (const i of items) {
    if (i.entra) { s.entran++; s.totalCentEntran += i.totalCent } else {
      s.bloqueados++; s.totalCentBloqueados += i.totalCent
      if (i.categoria) s.porCategoria[i.categoria] = (s.porCategoria[i.categoria] ?? 0) + 1
    }
  }
  return s
}
