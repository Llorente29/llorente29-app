// src/modules/conta/cinta360/inicioCinta.ts
//
// Paso 2 de Sumied · Lo que dice el Inicio de la cinta, a partir de lo que ya se lee en otros sitios (nada nuevo en la base,
// nada inventado). Puro, para la prueba: InicioCinta.tsx solo lee y pinta.
//
// De la maqueta («Hoy en el despacho») sale lo que ya tiene de dónde salir:
//   · Empresas del despacho: las de la cuenta (useEmpresas), las inactivas aparte.
//   · Vencen en dos semanas: los plazos de impuestos de la empresa activa (lib/plazosImpuestos, como el Inicio de hoy).
//   · Facturas por mirar: las recibidas para revisar y por aclarar (recibidasPorEstado, la misma cuenta de «Pendiente de ti»).
//   · «Esta noche he hecho»: lo de hechoDesdeAyer (asientos solos, para revisar, datos de la empresa, facturas pasadas).
// Lo que aún no existe (notificaciones, bandeja) no sale; lo dice una línea abajo.

import type { AvisoImpuesto } from '@/modules/conta/lib/plazosImpuestos'
import type { HechoDesdeAyer } from '@/modules/conta/services/inicioService'

export type Tono = 'normal' | 'rojo'

export interface CifraInicio { id: string; titulo: string; valor: string; pie: string; ruta: string; tono: Tono }

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

export function cifraEmpresas(activas: number, inactivas: number, ruta: string): CifraInicio {
  return {
    id: 'empresas', titulo: 'Empresas del despacho', valor: activas.toLocaleString('es-ES'), ruta, tono: 'normal',
    pie: inactivas > 0 ? `y ${plural(inactivas, 'inactiva', 'inactivas')}` : 'todas activas',
  }
}

export function cifraVencimientos(avisos: readonly AvisoImpuesto[], empresa: string, ruta: string): CifraInicio {
  const modelos = [...new Set(avisos.map((a) => a.modelo))]
  return {
    id: 'vencen', titulo: 'Vencen en dos semanas', valor: avisos.length.toLocaleString('es-ES'), ruta, tono: 'normal',
    pie: avisos.length === 0 ? `nada de ${empresa}` : `${modelos.length === 1 ? 'modelo' : 'modelos'} ${unir(modelos)} de ${empresa}`,
  }
}

export function cifraPorMirar(r: { paraMirar: number; porAclarar: number }, ruta: string): CifraInicio {
  return {
    id: 'por-mirar', titulo: 'Facturas recibidas por mirar', valor: r.paraMirar.toLocaleString('es-ES'), ruta,
    tono: r.porAclarar > 0 ? 'rojo' : 'normal',
    pie: r.porAclarar > 0 ? `y ${plural(r.porAclarar, 'por aclarar', 'por aclarar')}` : 'ninguna por aclarar',
  }
}

/** Las frases de «Esta noche he hecho». Una línea por cosa que sí ha pasado; vacía si no ha pasado nada. */
export function lineasDeHecho(h: HechoDesdeAyer): string[] {
  const l: string[] = []
  if (h.asientosSolos > 0) l.push(`He contabilizado ${plural(h.asientosSolos, 'asiento', 'asientos')} yo solo.`)
  if (h.pasadasSolas !== null && h.pasadasSolas > 0) l.push(`He pasado ${plural(h.pasadasSolas, 'factura', 'facturas')} a esta empresa (iban a su nombre).`)
  if (h.datosDeLaEmpresa > 0) l.push(`He completado ${plural(h.datosDeLaEmpresa, 'dato', 'datos')} de la empresa.`)
  if (h.asientosParaRevisar > 0) l.push(`He dejado ${plural(h.asientosParaRevisar, 'asiento', 'asientos')} para que los revises.`)
  return l
}

/** «111, 115 y 130». */
export function unir(xs: readonly string[]): string {
  if (xs.length <= 1) return xs.join('')
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

/** Lo que la maqueta enseña y aún no existe en Sumied: la línea de abajo del Inicio. */
export const AUN_NO_EN_EL_INICIO = 'Aún no salen aquí, porque Sumied todavía no los tiene: las notificaciones de Hacienda y de la Seguridad Social y la bandeja de mensajes.'
