// src/modules/conta/services/facturarSumiedService.ts
//
// R23 · PR 1 · «Facturar con Sumied (Cegid ya no factura)»: leer cómo va la numeración, leer de Cegid las facturas del
// ejercicio (para saber por qué número va cada serie) y encender o apagar. Lo que escribe lo hace la base
// (conta_facturar_con_sumied); de Cegid solo se lee, por conta-cegid-leer.

import { rpc } from '@/modules/conta/services/bd'
import { leerPaginaCegid } from '@/modules/conta/services/cegidService'
import { deLaBase, type NumeracionSumied } from '@/modules/conta/gestoria/r23/numeracion'

export async function leerNumeracionSumied(companyId: string, ejercicio?: number): Promise<NumeracionSumied> {
  return deLaBase(await rpc<Record<string, unknown>>('conta_numeracion_sumied', { p_company: companyId, p_ejercicio: ejercicio ?? null }))
}

/** Lee de Cegid todas las facturas del ejercicio, por páginas. No escribe nada en Cegid. */
export async function leerFacturasCegid(companyId: string, ejercicio: number, avance: (frase: string) => void): Promise<number> {
  let n = 0
  for (let p = 0; p < 1000; p++) {
    avance(`Leyendo de Cegid las facturas de ${ejercicio}… (${n} leídas)`)
    const r = await leerPaginaCegid(companyId, 'facturas', p, ejercicio)
    n += r.leidas
    if (r.ultima) break
  }
  return n
}

export async function facturarConSumied(companyId: string, encender: boolean, desde: string | null, quien: string | null): Promise<NumeracionSumied> {
  return deLaBase(await rpc<Record<string, unknown>>('conta_facturar_con_sumied', {
    p_company: companyId, p_encender: encender, p_desde: encender ? desde : null, p_quien_nombre: quien,
  }))
}
