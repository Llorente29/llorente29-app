// supabase/functions/_shared/erp10VinculoNumeros.ts
//
// SYN1 (17/12) · «Rellenar sin_numero»: las facturas que Sumied mandó a ERP10 antes de guardarse su Numero (la 1/633 de Anny es la
// 668) se buscan en ERP10 por su NumeroFactura y se devuelve su clave y las dos huellas. SOLO LECTURA (GET): no escribe nada en
// ERP10; quien llama apunta el vínculo en la base (conta_erp10_vinculo_apuntar). Pura sobre el cliente: se prueba con uno falso.

import type { ClienteErp10 } from './erp10Cliente.ts'
import type { LeidaLibro } from './erp10LibroIngresos.ts'
import { vinculoDe, type VinculoEmitida } from './erp10LibroApi.ts'

export type ResultadoNumero = { numero: string; estado: 'encontrada' | 'no_esta' | 'fallo'; vinculo?: VinculoEmitida; motivo?: string }

export async function buscarNumeros(erp10: Pick<ClienteErp10, 'emitidasEstimacion'>, lista: readonly LeidaLibro[], o: { actividad: number; tope?: () => boolean }): Promise<ResultadoNumero[]> {
  const out: ResultadoNumero[] = []
  for (const x of lista) {
    if (o.tope?.()) break
    try {
      const ya = await erp10.emitidasEstimacion({ ejercicio: Number(x.fecha.slice(0, 4)), actividad: o.actividad, numeroFactura: x.numero, top: 1 })
      const v = ya.length ? await vinculoDe(x, o, ya[0]) : undefined
      out.push(v ? { numero: x.numero, estado: 'encontrada', vinculo: v } : { numero: x.numero, estado: 'no_esta', motivo: 'ERP10 no tiene esta factura.' })
    } catch (e) {
      out.push({ numero: x.numero, estado: 'fallo', motivo: e instanceof Error ? e.message : String(e) })
    }
  }
  return out
}
