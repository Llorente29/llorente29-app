// tests/unit/modules/conta/e6ci/datosImpuestos.ts
//
// E6ci · Los datos de Impuestos de las pruebas (los mismos que la e2e: tests/e2e/conta/e6ci/impuestosFoodint.ts), con sus tipos.

import type { Calendario } from '@/modules/conta/impuestos/calendario'
import type { RetencionesDiario } from '@/modules/conta/impuestos/trimestre'
import type { Presentado } from '@/modules/conta/services/impuestosService'
import type { Iva303DelLibro } from '@/modules/conta/lib/analisisImpuestos'
import * as d from '../../../../e2e/conta/e6ci/impuestosFoodint'

export const calendarioFoodint = (): Calendario => d.calendarioFoodint() as Calendario
export const presentadosFoodint = (): Presentado[] => d.presentadosFoodint() as Presentado[]
export const ivaFoodint = (): Iva303DelLibro => d.ivaFoodint() as Iva303DelLibro
export const retencionesFoodint = (): RetencionesDiario => d.retencionesFoodint() as RetencionesDiario
