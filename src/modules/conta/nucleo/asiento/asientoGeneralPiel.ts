// src/modules/conta/nucleo/asiento/asientoGeneralPiel.ts
//
// D2c · Lo que decide la cara nueva del asiento general (la pestaña «Asiento manual» de la maqueta aprobada el 06/12),
// sin pantalla: qué ejes de la analítica salen (solo los encendidos) y la frase del pie. La lógica del asiento (subir la
// línea, lo que falta para cuadrar, grabar) es la de siempre (asientoGeneral.ts). Lo prueba tests/unit/modules/conta/d2c.

import type { Analitica } from '@/modules/conta/esqueleto/productos'
import { formatoImporte } from '@/modules/conta/nucleo/piezas/logica'
import type { Predefinido } from '@/modules/conta/lib/tipoAsiento'
import type { ApunteEd } from './asientoGeneral'

export type EjeApunte = 'local' | 'marca' | 'plataforma'

/** Los ejes de la analítica que salen en el apunte: solo los encendidos en la empresa, en el orden de siempre. */
export function ejesDelApunte(a: Analitica): { eje: EjeApunte; nombre: string }[] {
  const out: { eje: EjeApunte; nombre: string }[] = []
  if (a.local) out.push({ eje: 'local', nombre: a.local.nombre })
  if (a.marca) out.push({ eje: 'marca', nombre: a.marca.nombre })
  if (a.plataforma) out.push({ eje: 'plataforma', nombre: a.plataforma.nombre })
  return out
}

/**
 * La frase del pie, a la izquierda de los totales (la maqueta): con descuadre, lo que falta y a qué lado (la línea de
 * abajo ya lo trae: subirLinea); cuadrado y con apuntes, que se puede contabilizar. `descuadre` = debe − haber.
 */
export function frasePie(descuadre: number, apuntes: number): { texto: string; tono: 'falta' | 'cuadra' } | null {
  if (descuadre !== 0) return { texto: `Falta ${formatoImporte(Math.abs(descuadre))} al ${descuadre > 0 ? 'haber' : 'debe'}: te lo propongo en la línea de abajo.`, tono: 'falta' }
  if (apuntes >= 2) return { texto: 'Cuadrado: Ctrl ↵ lo contabiliza.', tono: 'cuadra' }
  return null
}

/** El botón «Mayor» de la barra hace lo mismo que F5 en el marco (abre el mayor de la cuenta de la línea). */
export const MAYOR_TECLA = 'F5'

// ── D4a · «Predefinidos» y «Copiar» de la barra (como ERP10): ponen los apuntes en el asiento nuevo ──────────────────

/** Lo que se pone al elegir: los apuntes, el concepto (si el asiento aún no tiene) y cuántos quedan por completar. */
export interface Puesto { apuntes: ApunteEd[]; concepto: string; sinCuenta: number; sinImporte: number }

const cuenta = (id: string | null, codigoDe: ReadonlyMap<string, string>) => (id && codigoDe.has(id) ? { cuentaId: id, codigo: codigoDe.get(id)! } : { cuentaId: null, codigo: '' })

/**
 * Los apuntes de un predefinido de la empresa (entry_template, los mismos de Asientos › Predefinidos): su cuenta, su lado
 * y su importe fijo si lo tiene; sin importe, la casilla en blanco para escribirlo (doble clic en el apunte). Una cuenta
 * que ya no es de apunte (cerrada o con hijas) se queda vacía para que se elija: no se inventa (como lineasDePredefinido).
 */
export function apuntesDePredefinido(p: Predefinido, codigoDe: ReadonlyMap<string, string>): Puesto {
  let sinCuenta = 0, sinImporte = 0
  const apuntes = p.lineas.map((l) => {
    const c = cuenta(l.cuentaId, codigoDe)
    if (!c.cuentaId) sinCuenta += 1
    if (l.importe === null) sinImporte += 1
    const importe = l.importe === null ? '' : formatoImporte(l.importe)
    return { ...c, concepto: l.concepto ?? p.concepto, local: l.comun ? 'comun' : l.localId, marca: null, plataforma: null, debe: l.lado === 'debit' ? importe : '', haber: l.lado === 'credit' ? importe : '' }
  })
  return { apuntes, concepto: p.concepto, sinCuenta, sinImporte }
}

/**
 * Los apuntes de otro asiento, tal cual (cuenta, concepto, analítica e importes), para uno nuevo: «Copiar» de ERP10. La
 * fecha, el documento y las observaciones no se copian: son del asiento nuevo. Una cuenta que ya no es de apunte, vacía.
 */
export function apuntesCopiados(a: { cabecera: { concepto: string }; lineas: readonly { cuentaId: string; concepto: string; debe: number; haber: number; local: string | null; marca: string | null; plataforma: string | null }[] }, codigoDe: ReadonlyMap<string, string>): Puesto {
  let sinCuenta = 0
  const apuntes = a.lineas.map((l) => {
    const c = cuenta(l.cuentaId, codigoDe)
    if (!c.cuentaId) sinCuenta += 1
    return { ...c, concepto: l.concepto, local: l.local, marca: l.marca, plataforma: l.plataforma, debe: l.debe ? formatoImporte(l.debe) : '', haber: l.haber ? formatoImporte(l.haber) : '' }
  })
  return { apuntes, concepto: a.cabecera.concepto, sinCuenta, sinImporte: 0 }
}

/** Lo que dice el aviso al ponerlos: qué se ha puesto y lo que falta por completar, sin rodeos. */
export function fraseDePuesto(que: string, p: Puesto): string {
  const falta = [p.sinCuenta ? `${p.sinCuenta === 1 ? 'un apunte' : `${p.sinCuenta} apuntes`} sin cuenta (ya no es de apunte)` : null,
    p.sinImporte ? `${p.sinImporte === 1 ? 'un importe' : `${p.sinImporte} importes`} por escribir` : null].filter(Boolean)
  return `${que}: ${p.apuntes.length} ${p.apuntes.length === 1 ? 'apunte' : 'apuntes'}.${falta.length ? ` Te falta ${falta.join(' y ')}: doble clic en el apunte para completarlo.` : ' Revisa la fecha y contabiliza.'}`
}
