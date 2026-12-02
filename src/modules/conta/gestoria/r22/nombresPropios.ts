// src/modules/conta/gestoria/r22/nombresPropios.ts
//
// A10 · Julio (02/12) · Las facturas de la autónoma (y las de cualquier empresa que no sea QBO) llevan SUS conceptos, como sus
// facturas de Cegid de los meses de antes, no los nombres de QBO. Solo cambia el nombre que se pinta en la línea: el mes al
// final («· octubre 2026»), la laboral agrupada con un trabajador por línea, el importe, el IVA y la retención, como estaban.
// Puro: no lee nada.
//
// El nombre de una línea, por este orden:
//   1. el texto con el que ESE cliente facturó ese concepto por ese mismo importe (base) en sus facturas de Cegid del año
//      (conta_cegid_factura.lineas: tituloConcepto); si hay varios, el que dice lo mismo que el texto del cobro (sin mirar
//      mayúsculas ni tildes); si ninguno, el más usado y, a igualdad, el último. Así un cliente con
//      00026 «Asesoria Emprendimiento» 220 € y 00026 «Servicios de Facturacion Mensual» 200 € lleva cada línea con el suyo;
//   2. el texto más usado con ese concepto en las facturas de Cegid del año de la empresa (de cualquier cliente);
//   3. el título del concepto en su Cegid (conta_cegid_concepto.descripcion).
// La gestión laboral no mira las facturas (allí cada línea lleva el nombre del trabajador): su grupo se llama con el título de
// SU concepto laboral («GESTION LABORAL» → «Gestión laboral»).
// Siempre en letra normal: lo que está todo en mayúsculas, con mayúscula inicial («VIGILANCIA DE NOTIFICACIONES» →
// «Vigilancia de notificaciones»); lo que ya mezcla mayúsculas y minúsculas, como está («Asesoria Emprendimiento» →
// «Asesoría Emprendimiento»); en los dos, con las tildes que Cegid se come y Contasimple con su mayúscula.
// A11 (Julio, 02/12) · El recargo por cobro devuelto («Recargo Aplicado por Cobro Devuelto» en Cegid) sale como «Recargo por
// cobro devuelto» y con su mes (lineas.ts), como las demás líneas. Los importes, los mismos.
// QBO no cambia: sus líneas siguen con los nombres de la tabla aprobada (lineas.ts).
// Lo prueba tests/unit/modules/conta/a10/susConceptos.test.ts.

import { fraseNormal, nombreNormal, RECARGO_COBRO_DEVUELTO } from './lineas'
import { TABLA_QBO, tablaDeEmpresa } from '../../../../../supabase/functions/_shared/cegidMandar'

/**
 * A10 · Si una empresa factura con los nombres de sus conceptos de Cegid: toda la que tiene su propia tabla de conceptos (la
 * autónoma, y la que venga). La que factura con la tabla de QBO (QBO, y las de prueba de staging que hacen de QBO) sigue con
 * los nombres de la tabla aprobada (lineas.ts, SERVICIOS_QBO): sus conceptos SON los de QBO.
 */
export const conNombresPropios = (companyId: string | null | undefined): boolean => !!companyId && tablaDeEmpresa(companyId) !== TABLA_QBO

/** Las palabras que Cegid escribe sin tilde (además de las de fraseNormal). */
const TILDES: Record<string, string> = {
  asesoria: 'asesoría', facturacion: 'facturación', emision: 'emisión', renovacion: 'renovación', notificacion: 'notificación',
  presentacion: 'presentación', inscripcion: 'inscripción', declaracion: 'declaración', gestion: 'gestión', gestoria: 'gestoría',
  tramite: 'trámite', tramites: 'trámites', autonomo: 'autónomo', autonomos: 'autónomos', constitucion: 'constitución',
  elaboracion: 'elaboración', legalizacion: 'legalización', regularizacion: 'regularización', certificacion: 'certificación',
  fiscalizacion: 'fiscalización', liquidacion: 'liquidación', informacion: 'información', modificacion: 'modificación',
  tramitacion: 'tramitación', electronico: 'electrónico', deposito: 'depósito', nomina: 'nómina', nominas: 'nóminas',
}
/** Las marcas, siempre con su mayúscula. */
const MARCAS: Record<string, string> = { contasimple: 'Contasimple' }

/** Una palabra con su tilde y, si es una marca, con su mayúscula; la primera letra, como venía. */
function palabra(p: string): string {
  const k = p.toLowerCase()
  if (MARCAS[k]) return MARCAS[k]
  const t = TILDES[k]
  if (!t) return p
  return p[0] === p[0].toUpperCase() ? t[0].toUpperCase() + t.slice(1) : t
}

/** A10 · Un título de Cegid en letra normal (ver arriba). */
export function tituloNormal(titulo: string): string {
  const s = titulo.replace(/\s+/g, ' ').replace(/[\s*]+$/, '').trim()
  const letras = s.replace(/[^\p{L}]/gu, '')
  const base = letras && letras === letras.toUpperCase() ? fraseNormal(s) : s
  return base.split(' ').map(palabra).join(' ')
}

/** Un texto sin mayúsculas, tildes ni espacios de más: para ver si dos dicen lo mismo. */
const clave = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** A11 · Si un texto de Cegid es el del recargo por cobro devuelto («Recargo Aplicado por Cobro Devuelto», «RECARGO COBRO DEVUELTO»…). */
export const esRecargoCobroDevuelto = (t: string) => /^recargo\b.*\bcobros? devueltos?\b/.test(clave(t))

/** Una factura de Cegid de antes, con sus líneas como las guarda conta_cegid_factura.lineas. */
export interface FacturaConLineas {
  serie: string
  cliente: number | null
  /** AAAAMMDD, como la da Cegid. */
  fecha: number | null
  lineas?: readonly { codigoConcepto?: unknown; tituloConcepto?: unknown; importe?: unknown }[] | null
}

export interface NombresPropios {
  /**
   * El nombre de una línea de un cliente con su concepto de Cegid, su base y el texto del cobro; null si no hay nada que
   * decir (como antes).
   */
  nombre: (cliente: number, concepto: string, baseCent: number, texto?: string | null) => string | null
  /** El nombre del grupo de la gestión laboral: el título de su concepto laboral; null si no lo tiene. */
  laboral: (concepto: string) => string | null
}

/**
 * A10 · Los nombres de los conceptos de una empresa: de sus facturas de Cegid del año `anio` (AAAA) de la serie `serie` y de
 * los títulos de sus conceptos.
 */
export function nombresPropios(facturas: readonly FacturaConLineas[], titulos: ReadonlyMap<string, string | null>, serie: string, anio: string): NombresPropios {
  // Por cliente, concepto e importe; y por concepto: cuántas veces sale cada texto y cuándo fue la última.
  const delCliente = new Map<string, Map<string, { n: number; fecha: number }>>()
  const delConcepto = new Map<string, Map<string, { n: number; fecha: number }>>()
  const contar = (m: Map<string, Map<string, { n: number; fecha: number }>>, k: string, t: string, fecha: number) => {
    const x = m.get(k) ?? new Map<string, { n: number; fecha: number }>()
    const y = x.get(t) ?? { n: 0, fecha: 0 }
    x.set(t, { n: y.n + 1, fecha: Math.max(y.fecha, fecha) })
    m.set(k, x)
  }
  for (const f of facturas) {
    if (f.cliente == null || f.fecha == null || String(f.serie).trim() !== serie || !String(f.fecha).startsWith(anio)) continue
    for (const l of f.lineas ?? []) {
      const codigo = String(l.codigoConcepto ?? '').trim()
      const titulo = String(l.tituloConcepto ?? '').replace(/\s+/g, ' ').trim()
      const importe = Number(l.importe)
      if (!codigo || !titulo || !/\p{L}/u.test(titulo) || !Number.isFinite(importe)) continue
      contar(delCliente, `${f.cliente}|${codigo}|${Math.round(importe * 100)}`, titulo, f.fecha)
      contar(delConcepto, codigo, titulo, f.fecha)
    }
  }
  // Los textos que solo cambian en mayúsculas, tildes o espacios son el mismo: cuentan juntos y sale el más usado de ellos.
  const elMejor = (x: Map<string, { n: number; fecha: number }> | undefined, texto?: string | null) => {
    if (!x) return null
    const grupos = new Map<string, { n: number; fecha: number; variantes: [string, { n: number; fecha: number }][] }>()
    for (const [t, v] of x) {
      const k = clave(t)
      const g = grupos.get(k) ?? { n: 0, fecha: 0, variantes: [] }
      grupos.set(k, { n: g.n + v.n, fecha: Math.max(g.fecha, v.fecha), variantes: [...g.variantes, [t, v]] })
    }
    const igual = texto ? grupos.get(clave(texto)) : undefined
    const g = igual ?? [...grupos.values()].sort((a, b) => b.n - a.n || b.fecha - a.fecha)[0]
    return g ? [...g.variantes].sort((a, b) => b[1].n - a[1].n || b[1].fecha - a[1].fecha)[0][0] : null
  }
  const deConcepto = (concepto: string) => titulos.get(concepto.trim())?.trim() || null
  return {
    nombre: (cliente, concepto, baseCent, texto) => {
      const k = concepto.trim()
      const t = elMejor(delCliente.get(`${cliente}|${k}|${baseCent}`), texto) ?? elMejor(delConcepto.get(k)) ?? deConcepto(k)
      if (!t) return null
      if (esRecargoCobroDevuelto(t)) return RECARGO_COBRO_DEVUELTO
      // El título del concepto con algo detrás (un nombre: «VIGILANCIA DE NOTIFICACIONES NIEVES»): lo de detrás, como un nombre.
      const titulo = deConcepto(k)
      const resto = titulo && clave(t).startsWith(`${clave(titulo)} `) ? t.replace(/\s+/g, ' ').trim().slice(titulo.replace(/\s+/g, ' ').trim().length).trim() : ''
      return resto && resto === resto.toUpperCase() ? `${tituloNormal(titulo!)} ${nombreNormal(resto)}` : tituloNormal(t)
    },
    laboral: (concepto) => { const t = deConcepto(concepto); return t ? tituloNormal(t) : null },
  }
}
