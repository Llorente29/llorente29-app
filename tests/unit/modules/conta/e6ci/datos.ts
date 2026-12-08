// tests/unit/modules/conta/e6ci/datos.ts
//
// E6ci · Los datos de las pruebas de «Comparar años» e «Impuestos». El informe de octubre es el de la prueba de E6d
// (empresa INVENTADA con las cifras de octubre de 2026 de Llorente29 Food: resultado de enero a octubre −39.158,17 y
// del año anterior −5.410,69). El del año anterior se saca de él: su año es el «año anterior» de octubre y su año
// anterior lleva las cifras de 2024 de Foodint (resultado +1.616,57, medido en producción solo lectura el 08/12).

import octubre from '../e6d/informe_octubre_prueba.json'

type J = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** Lo que devuelve conta_informe_cliente para octubre de 2026 (JSON de la base). */
export const informeOctubre = (): J => structuredClone(octubre) as J

/** 2024 (enero a octubre) por línea: lo que se pone como «año anterior» del informe de octubre de 2025. */
export const DE_2024: Record<string, number> = { '1': 300000, '4': -150000, '6': -40000, '7': -108383.43, '=A': 1677.28, '=B': -60.71, '=C': 1616.57, '=D': 1616.57, '13': -60.71 }

/** El informe de octubre de 2025, sacado del de 2026. */
export function informeOctubreAnterior(): J {
  const j = informeOctubre()
  j.mes = '2025-10'
  for (const l of j.pyg.lineas) { l.anio = l.anio_anterior; l.anio_anterior = DE_2024[l.codigo] ?? 0 }
  j.serie = (j.serie as J[]).map((s, i) => ({ ...s, mes: `${Number(s.mes.slice(0, 4)) - 1}${s.mes.slice(4)}`, ingresos: 20000 + i * 1000 }))
  return j
}
