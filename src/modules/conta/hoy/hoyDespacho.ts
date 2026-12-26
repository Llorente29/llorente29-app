// src/modules/conta/hoy/hoyDespacho.ts
//
// Paso 2 de Sumied (20/12) · LO QUE DICE «HOY» DEL DESPACHO (lienzo «El despacho que se hace solo», tablero 2), puro, para
// la prueba. HoyDespacho.tsx lee y pinta.
//
// Hoy es del DESPACHO, no de una empresa: suma lo de cada empresa activa de la cuenta. Cada número se cuenta con la MISMA
// vara que la pantalla a la que lleva (regla 31): conta_pendientes, hechoDesdeAyer y el perfil fiscal, empresa a empresa,
// los mismos que el Inicio de siempre y el menú. Nada inventado: lo que el lienzo enseña y Sumied aún no sabe (horas
// ahorradas, recargos, notificaciones) no sale con una cifra.
//
// Un número que no se ha podido contar en una empresa es null: la suma no lo esconde, lo dice («sin contar en 2»).

import type { NexoEmpresa } from './nexoHoy'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import type { AvisoImpuesto } from '@/modules/conta/lib/plazosImpuestos'
import type { HechoDesdeAyer } from '@/modules/conta/services/inicioService'

/** Lo leído de una empresa. null en una parte: no se ha podido leer. */
export interface EmpresaHoy {
  id: string
  nombre: string
  pendientes: Pendientes | null
  hecho: HechoDesdeAyer | null
  /** Los plazos de impuestos de la empresa en las próximas dos semanas; null si no se han podido leer. */
  avisos: readonly AvisoImpuesto[] | null
}

export type ClaveTrabajo = 'recibidas' | 'libros' | 'bancosConfirmar' | 'compras' | 'aclarar' | 'bancosAclarar'

interface DefinicionTrabajo {
  clave: ClaveTrabajo
  de: (p: Pendientes) => number | null
  /** «23 facturas recibidas para revisar». */
  titulo: (n: number) => string
  /** Qué es, dicho por Sumied. */
  apoyo: string
  /** azul = por aprobar · ámbar = por mirar (lienzo, Fundamentos). */
  tono: 'accion' | 'duda'
  accion: string
  /** Se cuenta una vez por cuenta, no por empresa (compras_mirar es de la cuenta). */
  deLaCuenta?: boolean
}

const n = (x: number): string => x.toLocaleString('es-ES')
const pl = (x: number, uno: string, varios: string): string => `${n(x)} ${x === 1 ? uno : varios}`

/** De más a menos urgente: lo que está preparado y solo pide un sí, primero; lo que necesita a la persona, después. */
export const TRABAJOS: readonly DefinicionTrabajo[] = [
  { clave: 'recibidas', de: (p) => p.facturasParaMirar, titulo: (x) => pl(x, 'factura recibida para revisar', 'facturas recibidas para revisar'),
    apoyo: 'Ya contabilizadas; solo falta tu visto bueno', tono: 'accion', accion: 'Revisarlas' },
  { clave: 'libros', de: (p) => p.asientosPorValidar, titulo: (x) => pl(x, 'asiento propuesto', 'asientos propuestos'),
    apoyo: 'Te los he preparado yo; revísalos antes del cierre', tono: 'accion', accion: 'Revisarlos' },
  { clave: 'bancosConfirmar', de: (p) => p.bancosConfirmar, titulo: (x) => `${pl(x, 'movimiento', 'movimientos')} de banco por confirmar`,
    apoyo: 'Cuadran con una factura o un asiento; solo falta tu visto bueno', tono: 'accion', accion: 'Confirmarlos' },
  { clave: 'compras', de: (p) => p.comprasDecidir, titulo: (x) => `${pl(x, 'compra', 'compras')} por mirar`,
    apoyo: 'No sé qué hacer con ellas sin ti', tono: 'duda', accion: 'Mirarlas', deLaCuenta: true },
  { clave: 'aclarar', de: (p) => p.facturasPorAclarar, titulo: (x) => pl(x, 'factura por aclarar', 'facturas por aclarar'),
    apoyo: 'Falta un dato: el proveedor o una diferencia de importe', tono: 'duda', accion: 'Aclararlas' },
  { clave: 'bancosAclarar', de: (p) => p.bancosAclarar, titulo: (x) => `${pl(x, 'movimiento', 'movimientos')} de banco por aclarar`,
    apoyo: 'No encuentro con qué casarlos', tono: 'duda', accion: 'Aclararlos' },
]

export interface FilaTrabajoHoy {
  clave: ClaveTrabajo
  numero: number
  titulo: string
  /** Lo que dice Sumied y en cuántos clientes está. */
  apoyo: string
  tono: 'accion' | 'duda'
  accion: string
  /** La empresa con más: adonde lleva el botón (las pantallas son de una empresa). null: de la cuenta. */
  primera: { id: string; nombre: string; n: number } | null
}

/** Las empresas que tienen algo de un trabajo, de más a menos, y cuántas no se han podido contar. */
function reparto(empresas: readonly EmpresaHoy[], de: (p: Pendientes) => number | null) {
  const con: { id: string; nombre: string; n: number }[] = []
  let sinContar = 0
  for (const e of empresas) {
    const v = e.pendientes ? de(e.pendientes) : null
    if (v === null) sinContar++
    else if (v > 0) con.push({ id: e.id, nombre: e.nombre, n: v })
  }
  con.sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'))
  return { con, sinContar }
}

/** «en Carpintería Olmedo» · «en 3 clientes: Olmedo (9), La Espiga (4) y otro». */
export function dondeEsta(con: readonly { nombre: string; n: number }[]): string {
  if (con.length === 0) return ''
  if (con.length === 1) return `en ${con[0].nombre}`
  const nombres = con.slice(0, 2).map((c) => `${c.nombre} (${n(c.n)})`)
  const resto = con.length - 2
  return `en ${n(con.length)} clientes: ${resto > 0 ? `${nombres.join(', ')} y ${pl(resto, 'más', 'más')}` : nombres.join(' y ')}`
}

/** «Solo necesito que me digas esto»: una fila por trabajo con algo; de más a menos urgente. */
export function filasDeTrabajo(empresas: readonly EmpresaHoy[]): FilaTrabajoHoy[] {
  const filas: FilaTrabajoHoy[] = []
  for (const t of TRABAJOS) {
    if (t.deLaCuenta) {
      // Es de la cuenta: la misma cifra en cada empresa. La primera que la sepa.
      const v = empresas.map((e) => (e.pendientes ? t.de(e.pendientes) : null)).find((x) => x !== null) ?? null
      if (v && v > 0) filas.push({ clave: t.clave, numero: v, titulo: t.titulo(v), apoyo: t.apoyo, tono: t.tono, accion: t.accion, primera: null })
      continue
    }
    const { con, sinContar } = reparto(empresas, t.de)
    const total = con.reduce((s, c) => s + c.n, 0)
    if (total === 0) continue
    const partes = [t.apoyo, dondeEsta(con)]
    if (sinContar > 0) partes.push(`sin contar en ${pl(sinContar, 'cliente', 'clientes')}`)
    filas.push({ clave: t.clave, numero: total, titulo: t.titulo(total), apoyo: partes.join(' · '), tono: t.tono, accion: t.accion, primera: con[0] })
  }
  return filas
}

export interface ClienteHoy { id: string; nombre: string; total: number; que: string; clave: ClaveTrabajo | null; nexo: NexoEmpresa | null }

/**
 * «Clientes que necesitan algo de ti»: los que tienen algo, con lo que necesitan en una frase. Con Nexo (26/12), también quien
 * ha escrito y espera respuesta y las tareas vencidas: primero quien espera, del que más; luego, de más cosas a menos.
 */
export function clientesConAlgo(empresas: readonly EmpresaHoy[], nexo: ReadonlyMap<string, NexoEmpresa> | null = null): { clientes: ClienteHoy[]; enOrden: number; sinContar: number } {
  const clientes: ClienteHoy[] = []
  let enOrden = 0, sinContar = 0
  for (const e of empresas) {
    const suyo = nexo?.get(e.id) ?? null
    if (!e.pendientes) sinContar++
    if (!e.pendientes && !suyo) continue
    const partes = !e.pendientes ? [] : TRABAJOS.filter((t) => !t.deLaCuenta)
      .map((t) => ({ t, v: t.de(e.pendientes as Pendientes) }))
      .filter((x): x is { t: DefinicionTrabajo; v: number } => x.v !== null && x.v > 0)
    if (partes.length === 0 && !suyo) { enOrden++; continue }
    partes.sort((a, b) => b.v - a.v)
    const frases = partes.map((x) => x.t.titulo(x.v))
    clientes.push({
      id: e.id, nombre: e.nombre, clave: partes[0]?.t.clave ?? null, nexo: suyo,
      total: partes.reduce((s, x) => s + x.v, 0) + (suyo ? suyo.esperan + suyo.vencidas : 0),
      que: frases.length < 2 ? frases[0] ?? (e.pendientes ? 'Contabilidad en orden' : 'Contabilidad sin contar') : `${frases.slice(0, -1).join(', ')} y ${frases[frases.length - 1]}`,
    })
  }
  const espera = (c: ClienteHoy) => c.nexo?.desde ?? '9'
  clientes.sort((a, b) => espera(a).localeCompare(espera(b)) || b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'))
  return { clientes, enOrden, sinContar }
}

export interface HechoDespacho {
  asientosSolos: number
  asientosParaRevisar: number
  datosDeLaEmpresa: number
  /** null si en ninguna empresa se ha podido saber. */
  pasadasSolas: number | null
  total: number
  /** Empresas en las que no se ha podido leer. */
  sinContar: number
}

/** «Lo que he hecho yo desde ayer», sumado en todo el despacho. */
export function hechoDelDespacho(empresas: readonly EmpresaHoy[]): HechoDespacho {
  let asientosSolos = 0, asientosParaRevisar = 0, datosDeLaEmpresa = 0, sinContar = 0
  let pasadas: number | null = null
  for (const e of empresas) {
    const h = e.hecho
    if (!h) { sinContar++; continue }
    asientosSolos += h.asientosSolos
    asientosParaRevisar += h.asientosParaRevisar
    datosDeLaEmpresa += h.datosDeLaEmpresa
    if (h.pasadasSolas !== null) pasadas = (pasadas ?? 0) + h.pasadasSolas
  }
  return {
    asientosSolos, asientosParaRevisar, datosDeLaEmpresa, pasadasSolas: pasadas, sinContar,
    total: asientosSolos + asientosParaRevisar + datosDeLaEmpresa + (pasadas ?? 0),
  }
}

export interface VencimientoHoy {
  modelo: string
  /** «IVA del 4.º trimestre de 2026». */
  que: string
  /** Último día sin domiciliar (YYYY-MM-DD). */
  hasta: string
  clientes: number
  /** Días que faltan (0 = hoy). */
  dias: number
}

const diasEntre = (hoy: string, dia: string): number =>
  Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000)

/** «Vence en las próximas dos semanas»: cada obligación una vez, con cuántos clientes la tienen. */
export function vencimientos(empresas: readonly EmpresaHoy[], hoy: string): { filas: VencimientoHoy[]; obligaciones: number; sinContar: number } {
  const por = new Map<string, VencimientoHoy>()
  let obligaciones = 0, sinContar = 0
  for (const e of empresas) {
    if (!e.avisos) { sinContar++; continue }
    for (const a of e.avisos) {
      obligaciones++
      const clave = `${a.hasta}|${a.modelo}|${a.que}`
      const v = por.get(clave)
      if (v) v.clientes++
      else por.set(clave, { modelo: a.modelo, que: a.que, hasta: a.hasta, clientes: 1, dias: diasEntre(hoy, a.hasta) })
    }
  }
  const filas = [...por.values()].sort((a, b) => a.hasta.localeCompare(b.hasta) || a.modelo.localeCompare(b.modelo))
  return { filas, obligaciones, sinContar }
}

/** El chip de un vencimiento: rojo si vence en dos días o menos (siempre con texto), si no, neutro. */
export function estadoVencimiento(dias: number): { texto: string; tono: 'falta' | 'neutro' } {
  if (dias <= 0) return { texto: 'Vence hoy', tono: 'falta' }
  if (dias === 1) return { texto: 'Vence mañana', tono: 'falta' }
  if (dias === 2) return { texto: 'Vence pasado mañana', tono: 'falta' }
  return { texto: `Quedan ${n(dias)} días`, tono: 'neutro' }
}

/** El titular: «Buenas noches, Julio. Desde ayer he hecho 12 cosas; te quedan 66 por aprobar.» */
export function titular(saludo: string, nombre: string | null, hecho: number, porAprobar: number): { saludo: string; hecho: string; quedan: string } {
  return {
    saludo: `${saludo}${nombre ? `, ${nombre}` : ''}.`,
    hecho: n(hecho),
    quedan: n(porAprobar),
  }
}

/** «Domingo 20 de diciembre de 2026 · 12 clientes». */
export function lineaDelDia(dia: string, anio: string, clientes: number): string {
  return `${dia} de ${anio} · ${pl(clientes, 'cliente', 'clientes')}`
}

export { n as numeroEs, pl as pluralEs }
