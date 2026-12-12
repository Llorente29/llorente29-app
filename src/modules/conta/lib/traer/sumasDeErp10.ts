// src/modules/conta/lib/traer/sumasDeErp10.ts
//
// X14 · 2 (Julio, 25/11) · El sumas y saldos de ERP10, de su fichero, para compararlo en la base con lo traído en prueba,
// cuenta a cuenta, debe y haber (conta_traer_poner_sumas). Con la conexión, el sumas y saldos se calculaba sumando los
// mismos asientos leídos: no comparaba nada. Puro: sin base y sin red.

import { fecha, texto, type FicheroExcel } from './excel'
import { leerCarga } from './index'
import type { DatosDeLaCarga } from './paraLaBase'

export type SumasDelFichero = { sumas: DatosDeLaCarga['sumas']; cuentas: number; /** X14p · Hasta qué día dice que llega (AAAA-MM-DD), si lo dice. */ hasta: string | null } | { porque: string }

/**
 * X14p · Hasta qué día llega un sumas y saldos de ERP10, si lo dice: la fecha más alta de las filas de arriba, antes de la de
 * «Subcuenta» (ERP10 pone ahí el periodo: «Desde 01/01/2026 hasta 31/10/2026»). Null si no lo dice: entonces se pide.
 */
export function hastaDelFichero(f: FicheroExcel): string | null {
  let max: string | null = null
  for (const h of f.hojas) {
    for (const fila of h.filas) {
      if (fila.some((c) => /^subcuenta$/i.test(texto(c)))) break
      for (const c of fila) {
        const ds = [fecha(c), ...[...texto(c).matchAll(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/g)].map((m) => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)]
        for (const d of ds) if (d && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) && (!max || d > max)) max = d
      }
    }
  }
  return max
}

/** Lee un fichero soltado: si es el sumas y saldos de ERP10, sus cuentas en céntimos; si no, por qué no. */
export function sumasDelFichero(f: FicheroExcel): SumasDelFichero {
  const c = leerCarga([f])
  const fi = c.ficheros.find((x) => x.tipo === 'sumas_saldos')
  if (!fi || fi.origen !== 'fichero' || !c.sumas) {
    return { porque: `«${f.nombre}» no es el sumas y saldos de ERP10 (el del ejercicio, en Excel). No se ha comparado nada.` }
  }
  const sumas = c.sumas.filas.map((x) => ({ cuenta: x.subcuenta, nombre: x.nombre, debe: x.debe, haber: x.haber }))
  if (!sumas.length) return { porque: `«${f.nombre}» no trae ninguna cuenta. No se ha comparado nada.` }
  return { sumas, cuentas: sumas.length, hasta: hastaDelFichero(f) }
}
