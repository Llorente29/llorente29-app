// supabase/functions/_shared/estimacion/pagoFraccionado130.ts
//
// P27 (19/12) · EL PORCENTAJE DEL 130 Y SU EXONERACIÓN POR EJERCICIO, en un solo sitio. Lo leerán el 130 (estimacion/modelo130.ts)
// y la función del cuadre con ERP10. Vive en _shared por lo mismo que la difícil justificación (DJ1).
//
// Ley (Boletín de novedades de la AEAT sobre el RDL 43/2026, BOE 25/11/2026), con efectos desde el 1 de enero de 2027, solo
// estimación directa (normal y simplificada):
//   · Porcentaje (art. 2.Cuatro del RDL, art. 109.2 del Reglamento del IRPF): 19 % en vez de 20 % si el importe neto de la
//     cifra de negocios del PERÍODO DE REFERENCIA es inferior a 250.000 €. Si las actividades empezaron en ese período, la
//     cifra se eleva al año. También el 19 % si en el período de referencia no se ejerció ninguna actividad.
//   · Período de referencia: el último cuyo plazo de declaración terminó antes de empezar el plazo del primer pago fraccionado.
//     Para el 130 del año N es la Renta de N − 2 (la de N − 1 se presenta en abril–junio de N, después del 1T).
//   · Exoneración (art. 2.Uno del RDL, art. 101.11 de la Ley del IRPF): no hay obligación de presentar el 130 si, en el período
//     de referencia, (a) la cifra de negocios fue inferior a 85.000 € (elevada al año si se empezó en él) y (b) la cuota
//     diferencial de la Renta fue negativa y su valor absoluto igual o mayor que los pagos fraccionados de ese año. Las
//     actividades agrícolas, ganaderas, forestales y pesqueras quedan fuera.
//   · Fuera de este PR (spec /mnt/project-files/autonomos/p27/P27_especificacion.md): la opción por el tipo medio de gravamen
//     (modelo 036, la regula un reglamento aún sin publicar).
//
// ENCENDIDO el 24/12/2026: el RDL se convalidó el 22/12/2026 y la Resolución del Congreso que lo publica salió en el BOE núm. 318
// del 24/12/2026 (BOE-A-2026-27040). Con las llaves apagadas, todo año da el 20 % y nadie queda exonerado.
//
// Importes en céntimos. Puro: sin red ni base.

/**
 * LLAVE DE 2027 (P27): el 19 % y la exoneración del 130. Encendida con el RDL 43/2026 convalidado y publicado
 * en el BOE del 24/12/2026 (BOE-A-2026-27040). No toca ninguna cifra de 2026.
 */
export const RDL_43_2026_CONVALIDADO = true

/**
 * LLAVE DE 2026 (DJ1 y módulos): el 10 % de difícil justificación (130 del 4T y Renta 2026, dificilJustificacion.ts) y el 10 %
 * de reducción general de módulos (131 del 4T y Renta 2026, modulos.ts). Encendida con la convalidación en el
 * BOE (BOE-A-2026-27040) por decisión de Julio del 23/12, aunque ERP10 aún no lo aplique: el 22/12 ERP10 daba el 5 % en el 4T de
 * 2026, así que el cuadre con ERP10 de ese trimestre puede marcar esa diferencia hasta que ERP10 se actualice.
 */
export const RDL_43_2026_EN_2026 = true

/** El primer ejercicio del 130 con las reglas nuevas. */
export const DESDE_EJERCICIO = 2027
export const UMBRAL_19 = 25000000
export const UMBRAL_EXONERACION = 8500000
const NORMA_PORCENTAJE = 'RDL 43/2026, art. 109.2 del Reglamento del IRPF'
const NORMA_EXONERACION = 'RDL 43/2026, art. 101.11 de la Ley del IRPF'

/** Lo que dice la Renta del período de referencia (null: no se sabe). */
export interface Referencia130 {
  /** Importe neto de la cifra de negocios de las actividades, en céntimos. */
  cifraNegocios: number | null
  /** Días de actividad en el período de referencia, si empezó en él (para elevar al año). Sin poner: el año entero. */
  diasActividad?: number | null
  /** Ninguna actividad se ejerció en el período de referencia. */
  sinActividad?: boolean
  /** Cuota diferencial de la Renta (negativa: a devolver), en céntimos. */
  cuotaDiferencial?: number | null
  /** Suma de los pagos fraccionados (130/131) de ese año, en céntimos. */
  pagosFraccionados?: number | null
}

/**
 * La Renta de referencia desde su fila de conta_estimacion_ejercicio (columnas renta_*, en euros). null: no hay fila. La usan el
 * cuadre con ERP10 y, con el mismo resultado, la pantalla (modelo130Service.leerRentaReferencia).
 */
export function referenciaDeFila(f: Readonly<Record<string, unknown>> | null, aCentimos: (v: unknown) => number): Referencia130 | null {
  if (!f) return null
  const c = (v: unknown) => (v == null ? null : aCentimos(v))
  return {
    cifraNegocios: c(f.renta_cifra_negocios), diasActividad: f.renta_dias_actividad == null ? null : Number(f.renta_dias_actividad),
    sinActividad: f.renta_sin_actividad === true, cuotaDiferencial: c(f.renta_cuota_diferencial), pagosFraccionados: c(f.renta_pagos_fraccionados),
  }
}

/** La Renta que hace de período de referencia para el 130 de un ejercicio. */
export const ejercicioDeReferencia = (ejercicio: number): number => ejercicio - 2

/** La cifra de negocios elevada al año si la actividad empezó en el período de referencia. */
export function cifraAnual(r: Referencia130, diasDelAnio = 365): number | null {
  if (r.cifraNegocios === null) return null
  const d = r.diasActividad
  return d && d > 0 && d < diasDelAnio ? Math.round((r.cifraNegocios * diasDelAnio) / d) : r.cifraNegocios
}

export interface Porcentaje130 {
  /** En tanto por cien: 20 o 19. */
  porcentaje: number
  norma: string
  /** Por qué, para enseñarlo junto a la casilla 04. */
  motivo: string
  /** No se sabe la cifra de negocios del período de referencia: se usa el 20 % y el 130 avisa. */
  sinDatos: boolean
}

export function porcentaje130(ejercicio: number, r: Referencia130 | null, convalidado = RDL_43_2026_CONVALIDADO): Porcentaje130 {
  const general: Porcentaje130 = { porcentaje: 20, norma: 'art. 110.1 a) del Reglamento del IRPF', motivo: 'porcentaje general', sinDatos: false }
  if (!(convalidado && ejercicio >= DESDE_EJERCICIO)) return general
  const ref = ejercicioDeReferencia(ejercicio)
  if (r?.sinActividad) return { porcentaje: 19, norma: NORMA_PORCENTAJE, motivo: `sin actividad en ${ref}`, sinDatos: false }
  const cifra = r ? cifraAnual(r) : null
  if (cifra === null) return { ...general, motivo: `falta la cifra de negocios de ${ref}`, sinDatos: true }
  return cifra < UMBRAL_19
    ? { porcentaje: 19, norma: NORMA_PORCENTAJE, motivo: `cifra de negocios de ${ref} por debajo de 250.000 €`, sinDatos: false }
    : { ...general, motivo: `cifra de negocios de ${ref} de 250.000 € o más` }
}

export interface Exoneracion130 {
  /** true: no presenta el 130 ese año; false: lo presenta; null: faltan datos (se presenta y se avisa). */
  exento: boolean | null
  norma: string
  motivo: string
}

export function exoneracion130(ejercicio: number, r: Referencia130 | null, o: { agricola?: boolean } = {}, convalidado = RDL_43_2026_CONVALIDADO): Exoneracion130 {
  const no = (motivo: string): Exoneracion130 => ({ exento: false, norma: NORMA_EXONERACION, motivo })
  if (!(convalidado && ejercicio >= DESDE_EJERCICIO)) return { exento: false, norma: 'art. 99 de la Ley del IRPF', motivo: 'obligado a los pagos fraccionados' }
  if (o.agricola) return no('las actividades agrícolas, ganaderas, forestales y pesqueras no se pueden exonerar')
  const ref = ejercicioDeReferencia(ejercicio)
  const cifra = r ? cifraAnual(r) : null
  if (cifra === null) return { exento: null, norma: NORMA_EXONERACION, motivo: `falta la cifra de negocios de ${ref}` }
  if (cifra >= UMBRAL_EXONERACION) return no(`cifra de negocios de ${ref} de 85.000 € o más`)
  const cd = r?.cuotaDiferencial ?? null
  const pf = r?.pagosFraccionados ?? null
  if (cd === null || pf === null) return { exento: null, norma: NORMA_EXONERACION, motivo: `falta la cuota diferencial o los pagos fraccionados de la Renta de ${ref}` }
  if (cd >= 0) return no(`la Renta de ${ref} no salió a devolver`)
  if (-cd < pf) return no(`la Renta de ${ref} devolvió menos que los pagos fraccionados`)
  return { exento: true, norma: NORMA_EXONERACION, motivo: `cifra de negocios de ${ref} por debajo de 85.000 € y Renta a devolver al menos lo pagado en el 130` }
}
