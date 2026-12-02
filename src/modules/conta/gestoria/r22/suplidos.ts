// src/modules/conta/gestoria/r22/suplidos.ts
//
// R22e · Los SUPLIDOS en la revisión de las facturas de QBO (Julio, 28/11). Un suplido es dinero que QBO paga en
// nombre del cliente (notaría, registro, tasas): va SIN IVA y FUERA de la base imponible (art. 78.Tres.3 de la Ley del
// IVA), en una línea aparte «Suplidos». En Cegid, QBO usaba el concepto 00015 «SUPLIDOS» y la marca esSuplido de la
// línea. Puro: no lee ni escribe nada.
//
//   · El revisor marca en una línea qué parte es suplido (por defecto, el total de la línea; puede ser una parte, si va
//     mezclado con honorarios) y qué es, en una frase. Se guarda en conta_factura_suplido (datos.ts).
//   · Lo cobrado NO cambia: el resto de la línea (si es una parte) pasa a ser base = resto / 1,21, con su IVA. La base de
//     su tipo de IVA se busca para que base + IVA (redondeado como lo pone la factura, sobre la suma de las bases del
//     tipo) + suplidos sea, al céntimo, lo cobrado. Si con ese importe no sale al céntimo, se dice con qué importes sí,
//     y no se aplica: nunca una factura que no da lo cobrado.
//   · «Puede llevar suplidos» (a «Para mirar»): un cobro de «Otros trámites», de constitución de sociedades o de un
//     trámite de notaría por encima de UMBRAL_SUPLIDOS_CENT, y cualquier cobro del banco o con tarjeta cuyo producto
//     (en Bitrix) o texto lleve «suplid».
// Lo prueba tests/unit/modules/conta/r22/suplidos.test.ts.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { baseDeLinea, resumenPorTipo } from './iva'

/** Por encima de esto (en céntimos), un trámite de notaría, constitución u «Otros trámites» puede llevar suplidos. */
export const UMBRAL_SUPLIDOS_CENT = 300_00
/** El concepto de Cegid «Otros trámites y gestiones». */
export const CONCEPTO_OTROS_TRAMITES = '0039'
/** Lo más largo que puede ser la frase de qué es un suplido (cabe en la línea de la factura). */
export const MAX_FRASE_SUPLIDO = 60

/** Un suplido guardado (conta_factura_suplido): de qué factura y de qué línea (el cobro), cuánto, qué es y cuándo. */
export interface SuplidoGuardado {
  cliente: number
  serie: string
  /** La línea: la clave del cobro mandado (conta_cegid_incidencia.gc_cobro_id). */
  clave: string
  cent: number
  frase: string
  quien: string | null
  at: string
  /** Cuándo se deshizo (null: vivo). */
  deshechoAt: string | null
}

export interface SuplidoDeLinea { cent: number; frase: string }

export interface LineaConIva { clave: string; baseCent: number; totalCent: number; ivaPct: number }

export type Reparto =
  | { ok: true; bases: Map<string, number>; porTipo: { tipo: number; baseCent: number; ivaCent: number }[]; baseCent: number; ivaCent: number; suplidos: { clave: string; cent: number; frase: string }[] }
  | { ok: false; clave: string; porque: string }

const eur = (c: number) => euros(c)

/**
 * La base de una línea que con su IVA da `total` al céntimo, o null si ninguna lo da. R23r · Con el IVA línea a línea
 * (iva.ts): es la de UNA línea, no la de un tipo entero.
 */
export function baseQueDa(total: number, pct: number): number | null {
  if (total === 0) return 0
  return baseDeLinea(total, pct)
}

/**
 * Las bases de cada línea y los totales de la factura con los suplidos marcados. Lo cobrado no cambia: base + IVA +
 * suplidos = la suma de los totales de las líneas. Si un suplido no deja el resto al céntimo con el IVA, o pasa del
 * total de su línea, no hay reparto y se dice por qué.
 * R23r · Con el IVA línea a línea (iva.ts): la línea con suplido lleva de base la que, con su IVA, da lo que le queda
 * (lo cobrado menos el suplido); las demás no cambian. El resumen por tipo, la suma de las cuotas de cada línea.
 */
export function repartirConSuplidos(lineas: readonly LineaConIva[], suplidos: ReadonlyMap<string, SuplidoDeLinea>): Reparto {
  const bases = new Map(lineas.map((l) => [l.clave, l.baseCent]))
  for (const l of lineas) {
    const s = suplidos.get(l.clave)
    if (!s) continue
    if (!Number.isInteger(s.cent) || s.cent <= 0) return { ok: false, clave: l.clave, porque: 'El suplido tiene que ser de más de 0 €.' }
    if (s.cent > l.totalCent) return { ok: false, clave: l.clave, porque: `El suplido (${eur(s.cent)}) es más que lo cobrado en la línea (${eur(l.totalCent)}).` }
    const b = baseQueDa(l.totalCent - s.cent, l.ivaPct)
    if (b == null) {
      const vale = [s.cent - 1, s.cent + 1, s.cent - 2, s.cent + 2].filter((x) => x > 0 && x <= l.totalCent && baseQueDa(l.totalCent - x, l.ivaPct) != null).slice(0, 2)
      return { ok: false, clave: l.clave, porque: `Con ${eur(s.cent)} de suplido, el resto no sale al céntimo con el IVA del ${l.ivaPct} %${vale.length ? `: pon ${vale.map(eur).join(' o ')}` : ''}.` }
    }
    bases.set(l.clave, b)
  }
  const porTipo = resumenPorTipo(lineas.map((l) => ({ baseCent: bases.get(l.clave)!, pct: l.ivaPct })))
  const lista = lineas.filter((l) => suplidos.has(l.clave)).map((l) => ({ clave: l.clave, ...suplidos.get(l.clave)! }))
  return { ok: true, bases, porTipo, baseCent: porTipo.reduce((t, x) => t + x.baseCent, 0), ivaCent: porTipo.reduce((t, x) => t + x.ivaCent, 0), suplidos: lista }
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
/** Las palabras de un trámite que puede llevar suplidos: «Otros trámites», constitución de sociedades, notaría. */
const TRAMITE = /\b(otros tramites|constitucion|constituir|notari[ao]s?|notarial|escritura|registro mercantil)\b/

export interface LineaParaMirar {
  concepto: string
  /** El título del concepto en Cegid, si lo tiene. */
  titulo: string | null
  texto: string
  totalCent: number
  /** null: GoCardless; «mov:…»: el banco; «tpv:…»: con tarjeta. */
  origen: string | null
  /** El nombre del producto en Bitrix del cobro, si se sabe. */
  producto?: string | null
}

/** Por qué una línea puede llevar suplidos (la frase de «Para mirar»), o null. */
export function puedeLlevarSuplidos(l: LineaParaMirar): string | null {
  const delBancoOTarjeta = !!l.origen && (l.origen.startsWith('tpv:') || l.origen.startsWith('mov:'))
  if (delBancoOTarjeta) {
    const donde = /suplid/.test(sinTildes(l.producto ?? '')) ? 'su producto en Bitrix' : /suplid/.test(sinTildes(l.texto)) ? 'su texto' : null
    if (donde) return `Cobro ${l.origen!.startsWith('tpv:') ? 'con tarjeta' : 'por el banco'} de ${eur(l.totalCent)} y ${donde} dice «suplido»: marca qué parte es suplido (va sin IVA).`
  }
  if (l.totalCent <= UMBRAL_SUPLIDOS_CENT) return null
  const otros = l.concepto.trim() === CONCEPTO_OTROS_TRAMITES
  if (otros || TRAMITE.test(sinTildes(`${l.titulo ?? ''} ${l.texto}`))) {
    return `${otros ? '«Otros trámites»' : 'Un trámite'} de ${eur(l.totalCent)}: si lleva notaría, registro o tasas pagadas en nombre del cliente, márcalo como suplido (va sin IVA).`
  }
  return null
}

/** R22e · «1.000,00», «1000», «400,5 €» → céntimos; null si no es un importe. */
export function centDeTexto(t: string): number | null {
  let x = t.replace(/[\s€]/g, '')
  if (!x) return null
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(x)) return null
  return Math.round(Number(x) * 100)
}
