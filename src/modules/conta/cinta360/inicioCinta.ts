// src/modules/conta/cinta360/inicioCinta.ts
//
// Paso 2 de Sumied · Lo que dice el Inicio de la cinta, a partir de lo que ya se lee en otros sitios (nada nuevo en la base,
// nada inventado). Puro, para la prueba: InicioCinta.tsx solo lee y pinta.
//
// 26/12 · Como la maqueta aprobada del menú nuevo: cómo va LA empresa elegida (IVA, banco, resultado, te deben, debes) y lo
// que queda por hacer en ella, con el mismo número que el menú (marco/useCuentasMenu). Debajo, lo que vence y lo hecho solo.
// Las cifras de la cartera entera están en Hoy y en Revisar.

import { rutaDocumentos } from '@/config/navegacion'
import type { HechoDesdeAyer } from '@/modules/conta/services/inicioService'

export type Tono = 'normal' | 'rojo'

export interface CifraInicio { id: string; titulo: string; valor: string; pie: string; ruta: string; tono: Tono }

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

const euros = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }).replace('-', '−')} €`

/** Una cifra en euros. */
export const cifra = (id: string, titulo: string, importe: number, pie: string, ruta: string): CifraInicio => ({ id, titulo, valor: euros(importe), pie, ruta, tono: 'normal' })

/** El IVA (o el IGIC) del trimestre: a ingresar, o a compensar si las compras llevan más. */
export function cifraIva(impuesto: string, aPagar: number, trimestre: string, ruta: string): CifraInicio {
  return cifra('iva', aPagar < 0 ? `${impuesto} a compensar` : `${impuesto} a ingresar`, Math.abs(aPagar), `${trimestre}, con lo contabilizado hasta hoy`, ruta)
}

/** Ingresos menos gastos: los grupos 6 y 7 del libro, por su cuenta de la plantilla. */
export function resultadoDelLibro(saldos: readonly { code: string; templateCode: string | null; debe: number; haber: number }[]): number {
  return Math.round(saldos.filter((x) => /^[67]/.test(x.templateCode ?? x.code)).reduce((s, x) => s + x.haber - x.debe, 0) * 100) / 100
}

export interface PorHacer { id: string; que: string; n: number }
const POR_HACER: readonly { id: string; que: string }[] = [
  { id: 'libros', que: 'Revisar lo que ha contabilizado Sumied' },
  { id: 'recibidas', que: 'Revisar facturas recibidas' },
  { id: 'aclarar', que: 'Aclarar facturas recibidas' },
  { id: 'compras', que: 'Decidir cosas de compras' },
  { id: 'bancos', que: 'Casar movimientos del banco' },
  { id: 'terceros', que: 'Revisar clientes y proveedores' },
]
/** Lo que queda por hacer, con su número; `sinContar`, lo que no se ha podido contar (no es un cero). */
export function porHacer(cuentas: Partial<Record<string, number | null>>): { filas: PorHacer[]; sinContar: string[] } {
  return {
    filas: POR_HACER.flatMap((x) => { const n = cuentas[x.id]; return n ? [{ ...x, n }] : [] }),
    sinContar: POR_HACER.filter((x) => cuentas[x.id] === null).map((x) => x.que),
  }
}

/** Las frases de «Esta noche he hecho». Una línea por cosa que sí ha pasado; vacía si no ha pasado nada. */
export type LineaDeHecho = { texto: string; a?: string }

export function lineasDeHecho(h: HechoDesdeAyer): LineaDeHecho[] {
  const l: LineaDeHecho[] = []
  if (h.asientosSolos > 0) l.push({ texto: `He contabilizado ${plural(h.asientosSolos, 'asiento', 'asientos')} yo solo.` })
  if (h.pasadasSolas !== null && h.pasadasSolas > 0) l.push({ texto: `He pasado ${plural(h.pasadasSolas, 'factura', 'facturas')} a esta empresa (iban a su nombre).`, a: `${rutaDocumentos('todas')}&pasadas=1` })
  if (h.datosDeLaEmpresa > 0) l.push({ texto: `He completado ${plural(h.datosDeLaEmpresa, 'dato', 'datos')} de la empresa.` })
  if (h.asientosParaRevisar > 0) l.push({ texto: `He dejado ${plural(h.asientosParaRevisar, 'asiento', 'asientos')} para que los revises.` })
  return l
}
