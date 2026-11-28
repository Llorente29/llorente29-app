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

const iva = (base: number, pct: number) => Math.round((base * pct) / 100)
const eur = (c: number) => euros(c)

/** La base de un tipo de IVA que con su IVA da `total` al céntimo, o null si ninguna lo da. */
export function baseQueDa(total: number, pct: number): number | null {
  if (total === 0) return 0
  const b0 = Math.round((total * 100) / (100 + pct))
  for (const b of [b0, b0 - 1, b0 + 1]) if (b >= 0 && b + iva(b, pct) === total) return b
  return null
}

/**
 * Las bases de cada línea y los totales de la factura con los suplidos marcados. Lo cobrado no cambia: base + IVA +
 * suplidos = la suma de los totales de las líneas. Si un suplido no deja el resto al céntimo con el IVA, o pasa del
 * total de su línea, no hay reparto y se dice por qué.
 */
export function repartirConSuplidos(lineas: readonly LineaConIva[], suplidos: ReadonlyMap<string, SuplidoDeLinea>): Reparto {
  const bases = new Map(lineas.map((l) => [l.clave, l.baseCent]))
  const tipos = [...new Set(lineas.map((l) => l.ivaPct))].sort((a, b) => b - a)
  const porTipo: { tipo: number; baseCent: number; ivaCent: number }[] = []
  for (const p of tipos) {
    const delTipo = lineas.filter((l) => l.ivaPct === p)
    const con = delTipo.filter((l) => suplidos.has(l.clave))
    for (const l of con) {
      const s = suplidos.get(l.clave)!
      if (!Number.isInteger(s.cent) || s.cent <= 0) return { ok: false, clave: l.clave, porque: 'El suplido tiene que ser de más de 0 €.' }
      if (s.cent > l.totalCent) return { ok: false, clave: l.clave, porque: `El suplido (${eur(s.cent)}) es más que lo cobrado en la línea (${eur(l.totalCent)}).` }
    }
    const baseAntes = delTipo.reduce((t, l) => t + l.baseCent, 0)
    if (!con.length) { porTipo.push({ tipo: p, baseCent: baseAntes, ivaCent: iva(baseAntes, p) }); continue }
    // Lo que daba el tipo (base + IVA) menos los suplidos: lo que tiene que dar ahora.
    const sup = con.reduce((t, l) => t + suplidos.get(l.clave)!.cent, 0)
    const objetivo = baseAntes + iva(baseAntes, p) - sup
    const b = baseQueDa(objetivo, p)
    const quedan = delTipo.filter((l) => !suplidos.has(l.clave)).reduce((t, l) => t + l.baseCent, 0)
    if (b == null || b < quedan) {
      const l = con[con.length - 1]
      const s = suplidos.get(l.clave)!
      const vale = [s.cent - 1, s.cent + 1, s.cent - 2, s.cent + 2].filter((x) => x > 0 && x <= l.totalCent && baseQueDa(objetivo + s.cent - x, p) != null).slice(0, 2)
      return { ok: false, clave: l.clave, porque: `Con ${eur(s.cent)} de suplido, el resto no sale al céntimo con el IVA del ${p} %${vale.length ? `: pon ${vale.map(eur).join(' o ')}` : ''}.` }
    }
    // La base de las líneas con suplido, en proporción a lo que les queda; el céntimo que sobre, a la última.
    const paraElLas = b - quedan
    const restos = con.map((l) => l.totalCent - suplidos.get(l.clave)!.cent)
    const sumaRestos = restos.reduce((t, x) => t + x, 0)
    let puesto = 0
    con.forEach((l, i) => {
      const x = i === con.length - 1 ? paraElLas - puesto : sumaRestos ? Math.round((paraElLas * restos[i]) / sumaRestos) : 0
      bases.set(l.clave, x); puesto += x
    })
    if (con.some((l) => bases.get(l.clave)! < 0)) return { ok: false, clave: con[0].clave, porque: 'El resto de la línea no deja una base positiva.' }
    porTipo.push({ tipo: p, baseCent: b, ivaCent: iva(b, p) })
  }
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
