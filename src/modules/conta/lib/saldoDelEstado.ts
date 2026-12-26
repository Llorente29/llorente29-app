// src/modules/conta/lib/saldoDelEstado.ts
//
// C05 · Qué parte del saldo de una cuenta entra en el balance y cuál en las pérdidas y ganancias. La usan los libros, las cifras y
// el informe de un grupo (GRE1): una sola vara. Vivía en services/librosService.ts, que la reexporta.

import type { SaldoCuenta } from '@/modules/conta/lib/cuentasAnuales'
import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'

/**
 * Saldo a una fecha para el balance (con apertura, sin regularización ni
 * cierre: el resultado aún vive en 6 y 7 o ya en la 129, nunca en las dos).
 * Para la PyG del periodo, sin apertura ni regularización.
 */
export function aSaldoCuenta(s: SaldoPartido & { companyAccountId?: string }, para: 'balance' | 'pyg'): SaldoCuenta {
  if (para === 'balance') {
    return { code: s.code, name: s.name, templateCode: s.templateCode, companyAccountId: s.companyAccountId,
      debe: s.inicialDebe + s.aperturaDebe + s.periodoDebe + s.regularizacionDebe,
      haber: s.inicialHaber + s.aperturaHaber + s.periodoHaber + s.regularizacionHaber }
  }
  return { code: s.code, name: s.name, templateCode: s.templateCode, companyAccountId: s.companyAccountId,
    debe: s.inicialDebe + s.periodoDebe, haber: s.inicialHaber + s.periodoHaber }
}
