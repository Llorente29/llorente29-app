// src/modules/conta/lib/cuentaDeLaRetencion.ts
//
// A26 (Julio, 05/12: «la norma es siempre igual que QBO en ERP10») · A qué
// subcuenta va la retención de una factura recibida. Antes iba siempre a la
// primera 4751 de la empresa (la 47510000), aunque el tipo de retención dijera
// otra: en QBO, «Actividades en módulos» (1 %) va a la 47510001, como en ERP10.
//
// Por orden:
//   1. la subcuenta enlazada al tipo de retención en la empresa (Definiciones ›
//      Retenciones › «Cambiar cuentas»);
//   2. la «Cuenta» escrita en el propio tipo (pgc_hint), si la empresa la tiene
//      en su plan con ese código;
//   3. la primera 4751 de la empresa, como hasta hoy.

export function cuentaDeLaRetencion(o: {
  tipo: { id: string; pgcHint: string | null } | null
  enlace: (entity: string, entityId: string, role: string) => string | null
  codigos: ReadonlySet<string> | undefined
  hoja4751: string | null
}): string {
  if (o.tipo) {
    const enlazada = o.enlace('withholding_rate', o.tipo.id, 'principal')
    if (enlazada) return enlazada
    const pista = o.tipo.pgcHint?.trim() ?? ''
    if (/^\d+$/.test(pista) && o.codigos?.has(pista)) return pista
  }
  return o.hoja4751 ?? '47510000'
}
