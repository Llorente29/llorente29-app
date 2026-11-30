// supabase/functions/_shared/repartoCobro.ts
//
// R23k (30/11) · «Repartir un cobro entre dos clientes»: cómo se parte una línea mandada en lo que se queda y lo que va
// al otro cliente, cada parte con su base al 21 % y al céntimo. Puro: lo usan conta-cegid-mandar (cambiar.ts) y la
// pantalla de «Revisar las facturas». La parte del otro cliente es una línea nueva con la clave del cobro y «:reparto»
// detrás (la relación del mes la cuenta con su cobro: 20261130T2010).

export const SUFIJO_REPARTO = ':reparto'

/** Si una clave de línea es la parte repartida de otro cobro. */
export const esReparto = (clave: string) => clave.endsWith(SUFIJO_REPARTO)
/** La clave del cobro de una línea (sin «:reparto»). */
export const claveDelCobro = (clave: string) => (esReparto(clave) ? clave.slice(0, -SUFIJO_REPARTO.length) : clave)

const eur = (c: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c / 100)} €`

/** La base al 21 % que da un total al céntimo, o null (la misma regla que baseDelCobro de cegidMandar.ts). */
export function baseAl21(totalCent: number): number | null {
  const cerca = Math.round(totalCent / 1.21)
  for (const b of [cerca, cerca - 1, cerca + 1]) if (b > 0 && b + Math.round((b * 21) / 100) === totalCent) return b
  return null
}

export type Reparto = { ok: true; queda: { cent: number; base: number }; otra: { cent: number; base: number } } | { ok: false; porque: string }

/** Lo que se queda y lo que se va de una línea (total y base en céntimos) si al otro cliente van `otraCent`. */
export function repartoDeLinea(totalCent: number, baseCent: number, otraCent: number | null): Reparto {
  if (otraCent == null || !Number.isInteger(otraCent) || otraCent <= 0) return { ok: false, porque: 'Escribe cuánto va al otro cliente, en euros (por ejemplo 72,60).' }
  if (otraCent >= totalCent) return { ok: false, porque: `Al otro cliente tiene que ir menos de lo cobrado (${eur(totalCent)}).` }
  const quedaCent = totalCent - otraCent
  const bo = baseAl21(otraCent), bq = baseAl21(quedaCent)
  if (bo == null || bq == null) return { ok: false, porque: `Con ${eur(otraCent)} y ${eur(quedaCent)} alguna parte no sale al céntimo con el IVA al 21 %: prueba con otro importe.` }
  if (bo + bq !== baseCent) return { ok: false, porque: `Las dos partes no suman la base de la línea al céntimo (${eur(bo + bq)}, y la línea es de ${eur(baseCent)} sin IVA): prueba con otro importe.` }
  return { ok: true, queda: { cent: quedaCent, base: bq }, otra: { cent: otraCent, base: bo } }
}

/** La mitad de lo cobrado, si sale al céntimo con su base (lo que propone la pantalla), o null. */
export function mitad(totalCent: number, baseCent: number): number | null {
  if (totalCent % 2 !== 0) return null
  return repartoDeLinea(totalCent, baseCent, totalCent / 2).ok ? totalCent / 2 : null
}
