// Agricultores, ganaderos y forestales en módulos (estimación objetiva): Anexo I de la Orden HAC/1425/2025 (BOE-A-2025-25272), leído en
// boe.es el 24/12/2026, con las medidas de 2026: gasóleo, fertilizantes y reducción del 10 % (Orden HAC/1161/2026, disposición adicional
// 4.ª, BOE-A-2026-23174), que el RDL 43/2026 (DA 67.ª de la Ley del IRPF) sube otros 5 puntos.
//
// Función pura, en céntimos. Devuelve las casillas del apartado D3 del modelo 100 (de 2025: el de 2026 aún no se ha publicado).

import type { Casillas } from './calcular'

const r = (x: number) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9)

export type ProductoAgrario =
  | 'remolacha_y_ganado_de_carne' | 'forestal_mas_de_30' | 'bovino_de_leche' | 'cereales_citricos_horticolas_olivar' | 'forestal_hasta_30'
  | 'arroz_uva_do_oleaginosas' | 'frutos_no_citricos_forrajes_y_otros' | 'textiles_y_accesorias' | 'trabajos_accesorios' | 'mejillon'
  | 'uva_de_mesa' | 'flores_y_plantas' | 'tabaco' | 'pac_sin_actividad'

/** Índice de rendimiento neto, en centésimas: el normal y el de quien transforma el producto (null: no tiene). */
export const INDICES_2026: Record<ProductoAgrario, { nombre: string; indice: number; transformacion: number | null }> = {
  remolacha_y_ganado_de_carne: { nombre: 'Remolacha azucarera, ganado de carne, avicultura y cunicultura', indice: 13, transformacion: 23 },
  forestal_mas_de_30: { nombre: 'Forestal, período medio de corta de más de 30 años', indice: 13, transformacion: 23 },
  bovino_de_leche: { nombre: 'Bovino de leche', indice: 20, transformacion: 30 },
  cereales_citricos_horticolas_olivar: { nombre: 'Cereales, cítricos, frutos secos, hortalizas, patata, leguminosas, uva sin denominación de origen, olivar, setas; ganado de cría, ovino y caprino de leche, apicultura', indice: 26, transformacion: 36 },
  forestal_hasta_30: { nombre: 'Forestal, período medio de corta de hasta 30 años', indice: 26, transformacion: 36 },
  arroz_uva_do_oleaginosas: { nombre: 'Arroz, uva con denominación de origen, oleaginosas, otras ganaderas y resina', indice: 32, transformacion: 42 },
  frutos_no_citricos_forrajes_y_otros: { nombre: 'Raíces, tubérculos, forrajes, algodón, frutos no cítricos, otros productos y engorde de ganado', indice: 37, transformacion: 47 },
  textiles_y_accesorias: { nombre: 'Plantas textiles y actividades accesorias (agroturismo, artesanía, caza…)', indice: 42, transformacion: 52 },
  trabajos_accesorios: { nombre: 'Otros trabajos y servicios accesorios', indice: 56, transformacion: null },
  mejillon: { nombre: 'Mejillón en batea', indice: 56, transformacion: null },
  // Disposición adicional 2.ª de la Orden: en 2026, en vez del suyo del Anexo I. El de transformación, el del Anexo I.
  uva_de_mesa: { nombre: 'Uva de mesa', indice: 32, transformacion: 52 },
  flores_y_plantas: { nombre: 'Flores y plantas ornamentales', indice: 32, transformacion: 47 },
  tabaco: { nombre: 'Tabaco', indice: 26, transformacion: 47 },
  // Instrucción 2.1: la ayuda directa de la PAC si lo cobrado por la actividad no llega al 25 % del total.
  pac_sin_actividad: { nombre: 'Ayudas directas de la PAC con otros ingresos por debajo del 25 %', indice: 56, transformacion: null },
}

export interface ActividadAgraria {
  /** Lo ingresado por cada producto, con sus subvenciones e indemnizaciones (y su parte de la PAC). Si se transforma, el valor a precio de mercado de lo usado. */
  productos: { producto: ProductoAgrario; ingresos: number; transformado?: boolean }[]
  /** Facturas del año de gasóleo agrícola y de fertilizantes. */
  gasoleo?: number
  fertilizantes?: number
  /** Amortización del año (las forestales no la restan). */
  amortizacion?: number
  /** a) Solo con medios de producción ajenos, sin contar el suelo. */
  mediosAjenos?: boolean
  /** b) Coste del personal asalariado del año. */
  costePersonal?: number
  /** c) Parte del rendimiento que viene de tierras arrendadas, en %. */
  arrendadas?: number
  /** d) Más de la mitad del pienso, comprado. */
  piensosComprados?: boolean
  /** e) Con certificado de operador ecológico. */
  ecologica?: boolean
  /** f) Parte del rendimiento de regadío con energía eléctrica, en %. */
  regadioElectrico?: number
  /** h) Forestal con plan de gestión aprobado y período de producción de 20 años o más. */
  planForestal?: boolean
  /** i) Número de bateas. */
  bateas?: number
  /** Agricultor joven con explotación prioritaria: 25 % los cinco años siguientes a instalarse. */
  joven?: boolean
  reintegroSubvenciones?: number
  gastosExtraordinarios?: number
  irregulares?: number
  titular?: number
}

/** Reducción general de 2026 para estas actividades: el 10 % de la Orden HAC/1161/2026 más 5 puntos del RDL 43/2026. */
export const REDUCCION_AGRARIA_2026 = 15
const PEQUENA = 9_447_91

export function calcularAgraria(a: ActividadAgraria): { casillas: Casillas; pasos: string[] } {
  const c: Casillas = {}, pasos: string[] = []
  const forestal = a.productos.some((p) => p.producto.startsWith('forestal')), mejillon = a.productos.some((p) => p.producto === 'mejillon')
  if ((forestal || mejillon) && new Set(a.productos.map((p) => (p.producto.startsWith('forestal') ? 'forestal' : p.producto === 'mejillon' ? 'mejillon' : 'agraria'))).size > 1) {
    throw new Error('Las actividades forestales y la del mejillón llevan sus propios índices: ponlas aparte de las agrícolas y ganaderas')
  }
  c['1536'] = a.productos.reduce((s, p) => s + p.ingresos, 0)
  let previo = 0
  for (const p of a.productos) {
    const t = INDICES_2026[p.producto]
    if (p.transformado && t.transformacion === null) throw new Error(`${t.nombre}: la Orden no tiene índice de transformación`)
    const i = p.transformado ? t.transformacion! : t.indice
    const x = r((p.ingresos * i) / 100)
    pasos.push(`${t.nombre}: ${p.ingresos / 100} € × 0,${i} = ${x / 100} €`)
    previo += x
  }
  const insumos = forestal ? 0 : r(((a.gasoleo ?? 0) * 35) / 100) + r(((a.fertilizantes ?? 0) * 15) / 100)
  if (insumos) pasos.push(`Menos el 35 % del gasóleo agrícola y el 15 % de los fertilizantes: ${insumos / 100} € (Orden HAC/1161/2026)`)
  c['1537'] = previo - insumos
  c['1538'] = forestal ? 0 : a.amortizacion ?? 0
  c['1539'] = c['1537'] - c['1538']
  let v = c['1539']
  if (v > 0) {
    /** El índice, sobre la parte del rendimiento que lo lleva. */
    const indice = (que: string, centesimas: number, parte = 100) => {
      const antes = v
      v = r(v * (1 - ((100 - centesimas) * Math.min(100, Math.max(0, parte))) / 10000))
      pasos.push(`${que}: × 0,${centesimas}${parte < 100 ? ` sobre el ${parte} %` : ''}, de ${antes / 100} a ${v / 100} €`)
    }
    if (forestal) { if (a.planForestal) indice('Finca forestal con plan de gestión', 80) }
    else if (mejillon) { if (a.bateas === 5) indice('Mejillón, 5 bateas', 85); else if (a.bateas === 3 || a.bateas === 4) indice(`Mejillón, ${a.bateas} bateas`, 90) }
    else {
      const personal = c['1536'] > 0 ? ((a.costePersonal ?? 0) * 100) / c['1536'] : 0
      if (a.mediosAjenos) indice('Medios de producción ajenos', 75)
      else if (personal > 10) indice('Personal asalariado', personal > 40 ? 75 : personal > 30 ? 80 : personal > 20 ? 85 : 90)
      if (a.arrendadas) indice('Tierras arrendadas', 90, a.arrendadas)
      if (a.piensosComprados) indice('Piensos comprados', 50)
      if (a.ecologica) indice('Agricultura ecológica', 95)
      if (a.regadioElectrico) indice('Regadío con energía eléctrica', 75, a.regadioElectrico)
      if (c['1539'] <= PEQUENA && !a.joven) indice('Rendimiento de hasta 9.447,91 €', 90)
    }
  }
  c['1548'] = v
  c['1549'] = v > 0 ? r((v * REDUCCION_AGRARIA_2026) / 100) : 0
  c['1550'] = c['1548'] - c['1549']
  // La Orden deja fuera de esta reducción el período anterior a instalarse; el derecho lo dice quien prepara la renta.
  c['1551'] = a.joven && c['1550'] > 0 ? r((c['1550'] * 25) / 100) : 0
  c['1552'] = a.gastosExtraordinarios ?? 0
  c['0239'] = a.reintegroSubvenciones ?? 0
  c['1553'] = c['1550'] - c['1551'] - c['0239'] - c['1552']
  c['1554'] = a.irregulares ?? 0
  c['1555'] = c['1553'] - c['1554']
  pasos.push(`Reducción general del ${REDUCCION_AGRARIA_2026} % en 2026: ${c['1549'] / 100} €; rendimiento neto ${c['1553'] / 100} €`)
  return { casillas: c, pasos }
}
