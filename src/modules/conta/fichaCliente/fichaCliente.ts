// src/modules/conta/fichaCliente/fichaCliente.ts
//
// Sumied (21/12) · LO QUE DICE LA FICHA DEL CLIENTE (lienzo «Sumied, sistema de diseño (paso 1)», tablero Ficha), puro,
// para la prueba. FichaClientePage.tsx lee y pinta; services/fichaClienteService.ts lee.
//
// Un cliente es una empresa del despacho. La ficha cuenta con la MISMA vara que Hoy y la Bandeja (regla 31): lo que espera
// tu sí sale de la Bandeja (los mismos elementos que se aprueban allí), lo que necesita a la persona de conta_pendientes
// (lo que cuenta Hoy) y lo hecho desde ayer de hechoDesdeAyer. Nada inventado: lo que el lienzo enseña y Sumied aún no sabe
// (el % en orden, la dedicación, el margen, la relación) no sale con una cifra; su pestaña se ve apagada, con su porqué.
//
// Las pestañas son DATOS: cambiar una, su nombre o adónde lleva es cambiar una línea de PESTANAS_CLIENTE.

import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import type { AvisoImpuesto } from '@/modules/conta/lib/plazosImpuestos'
import type { HechoDesdeAyer } from '@/modules/conta/services/inicioService'
import { TRABAJOS, estadoVencimiento, numeroEs, pluralEs, type ClaveTrabajo } from '@/modules/conta/hoy/hoyDespacho'
import { NOMBRE_TIPO, TIPOS_BANDEJA, itemsDe, type BandejaEmpresa, type ItemBandeja, type TipoBandeja } from '@/modules/conta/bandeja/bandeja'

/** Lo leído de un cliente. null en una parte: no se ha podido leer. */
export interface LeidoCliente {
  pendientes: Pendientes | null
  hecho: HechoDesdeAyer | null
  /** Los plazos de impuestos de los próximos DIAS_IMPUESTOS días; null si no se han podido leer. */
  avisos: readonly AvisoImpuesto[] | null
  bandeja: BandejaEmpresa
}

/** Lo que enseña «Impuestos que vienen»: dos meses, para que salga el trimestre que viene. */
export const DIAS_IMPUESTOS = 60

// ── Las pestañas ──────────────────────────────────────────────────────────────────────────────────

export type IdPestana = 'resumen' | 'contabilidad' | 'fiscal' | 'laboral' | 'mercantil' | 'tesoreria' | 'documentos' | 'relacion'

/** Adónde lleva cada pestaña: la pantalla de siempre de ESTA empresa (se elige antes), o null si aún no hay. */
export type DestinoPestana = 'resumen' | 'diario' | 'impuestos' | 'laboral' | 'bancos' | 'documentos' | null

export interface PestanaCliente { id: IdPestana; nombre: string; destino: DestinoPestana }

/** En el orden del lienzo. */
export const PESTANAS_CLIENTE: readonly PestanaCliente[] = [
  { id: 'resumen', nombre: 'Resumen', destino: 'resumen' },
  { id: 'contabilidad', nombre: 'Contabilidad', destino: 'diario' },
  { id: 'fiscal', nombre: 'Fiscal', destino: 'impuestos' },
  { id: 'laboral', nombre: 'Laboral', destino: 'laboral' },
  { id: 'mercantil', nombre: 'Mercantil', destino: null },
  { id: 'tesoreria', nombre: 'Tesorería', destino: 'bancos' },
  { id: 'documentos', nombre: 'Documentos', destino: 'documentos' },
  { id: 'relacion', nombre: 'Relación', destino: null },
]

/** El número de la pestaña: Contabilidad, lo que espera tu sí; Fiscal, lo que vence en dos días o menos (en rojo). */
export function contadorPestana(id: IdPestana, porAprobar: number | null, vencenYa: number | null): { n: number; tono: 'accion' | 'falta' } | null {
  if (id === 'contabilidad' && porAprobar) return { n: porAprobar, tono: 'accion' }
  if (id === 'fiscal' && vencenYa) return { n: vencenYa, tono: 'falta' }
  return null
}

// ── «Solo necesito que me digas esto», de este cliente ───────────────────────────────────────────

export interface FilaCliente {
  clave: ClaveTrabajo
  numero: number
  titulo: string
  quien: string
  tono: 'accion' | 'duda'
  /** Lo que se aprueba a ciegas con «Aprobar N» (solo los tres tipos de la Bandeja). */
  listas: ItemBandeja[]
  /** El tipo de la Bandeja, si lo es. */
  tipo: TipoBandeja | null
}

const esTipoBandeja = (c: ClaveTrabajo): c is TipoBandeja => (TIPOS_BANDEJA as readonly string[]).includes(c)

/** «8 las he dejado listas yo; 1 para mirar tú». */
function quienDe(tipo: TipoBandeja, total: number, listas: number): string {
  const t = NOMBRE_TIPO[tipo]
  if (listas === total) return total === 1 ? 'La he dejado lista yo' : 'Las he dejado listas yo'
  if (listas > 0) return `${numeroEs(listas)} listas para aprobar; ${pluralEs(total - listas, t.uno, t.varios)} para mirar tú`
  return 'Necesito que las mires tú'
}

/**
 * Una fila por trabajo con algo, de más a menos urgente (el orden de Hoy). Lo que se aprueba (recibidas, asientos y banco
 * por confirmar) se cuenta con los elementos de la Bandeja, quitando lo que ya se ha aprobado en esta pantalla (`fuera`);
 * lo que necesita a la persona, con conta_pendientes. Lo que no se ha podido leer va en `sinLeer`, con su nombre.
 */
export function filasDelCliente(l: LeidoCliente, fuera: ReadonlySet<string> = new Set()): { filas: FilaCliente[]; sinLeer: string[] } {
  const filas: FilaCliente[] = []
  const sinLeer: string[] = []
  for (const t of TRABAJOS) {
    if (esTipoBandeja(t.clave)) {
      if (l.bandeja.items[t.clave] === null) { sinLeer.push(NOMBRE_TIPO[t.clave].titulo.toLowerCase()); continue }
      const xs = itemsDe([l.bandeja], t.clave, fuera)
      if (xs.length === 0) continue
      const listas = xs.filter((x) => x.deConfianza)
      filas.push({ clave: t.clave, numero: xs.length, titulo: t.titulo(xs.length), quien: quienDe(t.clave, xs.length, listas.length),
        tono: listas.length > 0 ? 'accion' : 'duda', listas, tipo: t.clave })
      continue
    }
    if (!l.pendientes) { sinLeer.push(t.titulo(2).replace(/^2 /, '')); continue }
    const v = t.de(l.pendientes)
    if (v === null) { sinLeer.push(t.titulo(2).replace(/^2 /, '')); continue }
    if (v === 0) continue
    // compras_mirar es de la cuenta, no de la empresa: se dice (como en Hoy, que la cuenta una vez).
    filas.push({ clave: t.clave, numero: v, titulo: t.titulo(v), quien: t.deLaCuenta ? `${t.apoyo} · de toda la cuenta, no solo de este cliente` : t.apoyo,
      tono: t.tono, listas: [], tipo: null })
  }
  return { filas, sinLeer }
}

/** Lo que espera el sí en este cliente (lo de la Bandeja): el número de la pestaña Contabilidad. */
export const porAprobar = (filas: readonly FilaCliente[]): number => filas.filter((f) => f.tipo !== null).reduce((s, f) => s + f.numero, 0)

/** La línea de estado de la cabecera: «En orden» o «12 cosas esperan tu sí». */
export function estadoCliente(filas: readonly FilaCliente[], sinLeer: number): { texto: string; tono: 'ok' | 'accion' | 'neutro' } {
  const total = filas.reduce((s, f) => s + f.numero, 0)
  if (total > 0) return { texto: `${pluralEs(total, 'cosa', 'cosas')} ${total === 1 ? 'espera' : 'esperan'} de ti`, tono: 'accion' }
  if (sinLeer > 0) return { texto: 'Sin poder leerlo todo', tono: 'neutro' }
  return { texto: 'En orden', tono: 'ok' }
}

// ── Impuestos que vienen ─────────────────────────────────────────────────────────────────────────

export interface ImpuestoQueViene { clave: string; modelo: string; que: string; hasta: string; dias: number; chip: ReturnType<typeof estadoVencimiento> }

const diasEntre = (hoy: string, dia: string): number =>
  Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000)

/** Los plazos del cliente, del más cercano al más lejano, con su chip (rojo, con texto, a dos días o menos). */
export function impuestosQueVienen(avisos: readonly AvisoImpuesto[], hoy: string): ImpuestoQueViene[] {
  return [...avisos]
    .sort((a, b) => a.hasta.localeCompare(b.hasta) || a.modelo.localeCompare(b.modelo))
    .map((a) => {
      const dias = diasEntre(hoy, a.hasta)
      return { clave: `${a.hasta}|${a.modelo}|${a.que}`, modelo: a.modelo, que: a.que, hasta: a.hasta, dias, chip: estadoVencimiento(dias) }
    })
}

/** Cuántos vencen en dos días o menos: el número rojo de la pestaña Fiscal. */
export const vencenYa = (xs: readonly ImpuestoQueViene[]): number => xs.filter((x) => x.chip.tono === 'falta').length

// ── La cabecera ──────────────────────────────────────────────────────────────────────────────────

/** «CO» de «Carpintería Olmedo S.L.»: las dos primeras palabras que no son la forma jurídica ni de enlace. */
export function inicialesCliente(nombre: string): string {
  const fuera = new Set(['sl', 'sa', 'slu', 'slp', 'sc', 'cb', 'de', 'del', 'la', 'las', 'los', 'el', 'y'])
  const palabras = nombre.split(/[\s,.]+/).filter((p) => p && !fuera.has(p.toLowerCase()))
  return (palabras.slice(0, 2).map((p) => p[0]).join('') || nombre.slice(0, 1)).toUpperCase()
}

/** «Fecha DD/MM/AAAA» de una ISO. */
export const fechaEs = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
