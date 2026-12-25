// supabase/functions/_shared/cegidMandar.ts
//
// Q10 · respuesta 3 (25/11) · MANDAR A CEGID TODO LO COBRADO, como incidencias del mes: Cegid solo factura lo que manda
// Sumied. Puro (sin red ni base): lo usan la pantalla («Facturas del mes», paso 2) y el servidor (conta-cegid-mandar),
// que vuelve a comprobarlo todo antes de escribir.
//
// LA REGLA (Julio, de siempre): no se factura nada sin el cobro confirmado. Solo salen cobros de GoCardless en estado
// confirmed o paid_out, con su cliente atado, con código de Cegid y con un concepto de la tabla aprobada. Lo demás no
// sale y se dice por qué.
// LAS CUOTAS FIJAS (respuesta 6, 26/11): Julio las corta en Cegid con «Facturar hasta 10/2026», y la API no devuelve esa
// fecha (GetCustomer no la trae). Los 190 clientes de QBO con cuotas fijas revisados el 26/11 están en
// conta_cegid_cuota_revisada; a un cliente con cuotas fijas que no está ahí no se le manda nada: «Cliente nuevo con
// cuota fija en Cegid: ponle el Facturar hasta». Sumied no da de alta clientes en Cegid (diezRec.ts no lo deja).
//
// LA TABLA DE EQUIVALENCIAS, aprobada por Julio el 25/11 (respuesta 3):
//   Gestoría mensual → 00001 (serie 1) · Gestión laboral → 0008 (1) · Contasimple → 0016 (3) ·
//   Vigilancia de notificaciones → 0021 (1) · Oficina virtual → 0034 (1).
// «Gestoría mensual» lleva las variantes que iban en su fila de la tabla (SERVICIOS GESTORIA, SERVICIOS MENSUALES,
// GESTION MENSUAL y la de un cliente); GESTORIA FISCAL MENSUAL, también (respuesta 4, 26/11).

import { cifrasJuntas, lineaSinBaseExacta } from './factura/partirCobro.ts'

export const COBRADO_GC = ['confirmed', 'paid_out'] as const

/**
 * A31 (Julio, 05/12) · Un mes se cuenta con cómo estaba al cerrarse: un cobro está cobrado en su mes si GoCardless lo da
 * por cobrado hoy, o si se devolvió o falló después de acabar ese mes (devueltoEl, AAAA-MM-DD, de conta_gc_cobro.devuelto_el).
 * La devolución es un hecho del día en que pasa: va en el mes de ese día. Igual que _conta_gc_cobrado_al en la base.
 */
export const cobradoAlCerrar = (c: { estado: string; devueltoEl?: string | null }, mes: string): boolean =>
  (COBRADO_GC as readonly string[]).includes(c.estado) || (!!c.devueltoEl && c.devueltoEl.slice(0, 7) > mes)

const FAMILIAS: [RegExp, string][] = [
  // R23t (Julio, 01/12): los precontratos los factura QBO siempre con el 0011 (las 7 líneas de 2026 de conta_cegid_factura).
  [/PRE ?CONTRAT/, 'PRECONTRATO LABORAL'],
  [/GESTI[OÓ]N LABORAL|N[OÓ]MINA/, 'GESTION LABORAL'],
  [/CONTA ?SIMPLE/, 'CONTASIMPLE SOFTWARE'],
  [/VIGILANCIA/, 'VIGILANCIA DE NOTIFICACIONES'],
  [/\bRENTA\b/, 'RENTA'],
  [/SERVICIOS? MENSUALES/, 'SERVICIOS MENSUALES'],
  [/SERVICIOS? (DE )?GESTOR[IÍ]A/, 'SERVICIOS GESTORIA'],
  [/GESTOR[IÍ]AL? MENSUAL/, 'GESTORIA MENSUAL'],
]
/** La familia de un concepto de GoCardless; uno que no es de ninguna, su nombre tal cual (en mayúsculas). */
export function familia(nombre: string | null | undefined): string {
  const u = (nombre ?? '').toUpperCase().replace(/\s+/g, ' ').trim()
  if (!u) return '(sin suscripción)'
  for (const [re, f] of FAMILIAS) if (re.test(u)) return f
  return u
}

export interface ConceptoCegidAprobado {
  codigo: string; serie: string; nombre: string
  /**
   * A01 · Si la línea lleva retención del IRPF (solo en una empresa que factura con retención, una persona física):
   * «segun_cobro», lo decide el importe cobrado (baseConRetencion); «no» o sin decir, nunca.
   */
  retencion?: 'segun_cobro' | 'no'
}
const GESTORIA: ConceptoCegidAprobado = { codigo: '00001', serie: '1', nombre: 'Gestoría mensual' }
/** La tabla aprobada, por familia de GoCardless. Lo que no está aquí no se manda. */
export const CONCEPTOS_APROBADOS: Readonly<Record<string, ConceptoCegidAprobado>> = {
  'GESTORIA MENSUAL': GESTORIA,
  'SERVICIOS GESTORIA': GESTORIA,
  'SERVICIOS MENSUALES': GESTORIA,
  'GESTION MENSUAL': GESTORIA,
  'INVERSIONES LOYOLAMAR SL': GESTORIA,
  // Respuesta 4 (Julio, 26/11): como su concepto fijo en Cegid y sus facturas de septiembre y octubre.
  'GESTORIA FISCAL MENSUAL': GESTORIA,
  'GESTION LABORAL': { codigo: '0008', serie: '1', nombre: 'Gestión laboral' },
  'CONTASIMPLE SOFTWARE': { codigo: '0016', serie: '3', nombre: 'Contasimple' },
  'VIGILANCIA DE NOTIFICACIONES': { codigo: '0021', serie: '1', nombre: 'Vigilancia de notificaciones' },
  'OFICINA VIRTUAL MENSUAL': { codigo: '0034', serie: '1', nombre: 'Oficina virtual' },
  // R23t (01/12): «TRAMITE PRECONTRATO LABORAL» en las facturas de QBO; en su ficha, «TRAMITE CONTRATO LABORAL».
  'PRECONTRATO LABORAL': { codigo: '0011', serie: '1', nombre: 'Trámite de precontrato laboral' },
}
/** A01 · La tabla de una empresa: por defecto, la de QBO (la de siempre, sin tocar). */
export const conceptoAprobado = (nombreGc: string | null | undefined, tabla: TablaConceptos = TABLA_QBO): ConceptoCegidAprobado | null => {
  const u = (nombreGc ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  for (const [re, c] of tabla.porNombre ?? []) if (re.test(u)) return c
  return tabla.aprobados[familia(nombreGc)] ?? null
}

/**
 * Respuesta 4 · Los conceptos de Cegid que se pueden elegir para lo que no está en la tabla (un cobro suelto, una
 * suscripción con nombre propio): todos en la serie 1, con IVA general. El 0039 es el global de Julio para lo que no
 * tiene concepto propio.
 */
export const CONCEPTOS_CEGID: Readonly<Record<string, ConceptoCegidAprobado>> = {
  '00001': GESTORIA,
  '0008': { codigo: '0008', serie: '1', nombre: 'Gestión laboral' },
  // R23t · El precontrato laboral (no es el 00011, «SERVICIOS CONTABLES MES DE NOVIEMBRE»: son conceptos distintos).
  '0011': { codigo: '0011', serie: '1', nombre: 'Trámite de precontrato laboral' },
  '0016': { codigo: '0016', serie: '3', nombre: 'Contasimple' },
  '0017': { codigo: '0017', serie: '1', nombre: 'Renta' },
  '00016': { codigo: '00016', serie: '1', nombre: 'Fiscalización' },
  '00007': { codigo: '00007', serie: '1', nombre: 'Trámite de ayuda' },
  '0021': { codigo: '0021', serie: '1', nombre: 'Vigilancia de notificaciones' },
  '0034': { codigo: '0034', serie: '1', nombre: 'Oficina virtual' },
  '0039': { codigo: '0039', serie: '1', nombre: 'Otros trámites y gestiones' },
  // Q10 · respuesta 8 · «CONSULTA Y ALTA DE AUTONOMO» en Cegid: lo pagado con tarjeta por alta de autónomo.
  '0022': { codigo: '0022', serie: '1', nombre: 'Consulta y alta de autónomo' },
  // Q10 · respuesta 9 · «CITA ONLINE- CONSULTAS» en Cegid.
  '0035': { codigo: '0035', serie: '1', nombre: 'Cita online, consultas' },
  // Q10 · respuesta 7 · El recargo por cobro devuelto: lo que pagó de verdad, con el IVA (21 %) incluido.
  '0018': { codigo: '0018', serie: '1', nombre: 'Recargo por cobro devuelto' },
}
export const conceptoDeCodigo = (codigo: string | null | undefined, tabla: TablaConceptos = TABLA_QBO): ConceptoCegidAprobado | null => {
  const c = String(codigo ?? '').trim().toUpperCase()
  return tabla.cegid[c] ?? (/^[0-9A-Z]{1,5}$/.test(c) ? { codigo: c, serie: '1', nombre: `Concepto ${c}`, ...(tabla.retiene ? { retencion: 'segun_cobro' as const } : {}) } : null)
}
/**
 * Respuesta 4 · La propuesta para lo que no tiene concepto, por palabras de su texto (Julio la confirma): precontrato →
 * 0011 (R23t), laboral → 0008, renta → 0017, fiscalización → 00016, ayuda → 00007, lo demás → 0039.
 * A01 · Con la tabla de otra empresa, la suya; si no propone nada, null (se elige con «Otro concepto»).
 */
export function proponerConcepto(texto: string | null | undefined): ConceptoCegidAprobado
export function proponerConcepto(texto: string | null | undefined, tabla: TablaConceptos): ConceptoCegidAprobado | null
export function proponerConcepto(texto: string | null | undefined, tabla: TablaConceptos = TABLA_QBO): ConceptoCegidAprobado | null {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  return tabla.proponer(t)
}
function proponerQbo(t: string): ConceptoCegidAprobado {
  if (/PRE ?CONTRAT/.test(t)) return CONCEPTOS_CEGID['0011']
  if (/LABORAL/.test(t)) return CONCEPTOS_CEGID['0008']
  if (/\bRENTA\b/.test(t)) return CONCEPTOS_CEGID['0017']
  if (/FISCALIZACION/.test(t)) return CONCEPTOS_CEGID['00016']
  if (/\bAYUDAS?\b/.test(t)) return CONCEPTOS_CEGID['00007']
  return CONCEPTOS_CEGID['0039']
}

// ── A01 · Los conceptos de cada empresa ─────────────────────────────────────────────────────────────────────────────
//
// Cada empresa factura con SUS conceptos de Cegid: los códigos de una no son los de otra (en el Cegid de la autónoma, el
// 0018 es el Impuesto de Sociedades y el 0021 las informativas; en el de QBO, el recargo y la vigilancia). La de QBO es la
// tabla de siempre (respuesta 3 y siguientes); la de la autónoma, la que aprobó Julio el 01/12 (decisión 1), sacada de
// cómo factura ella hoy en su Cegid.

export interface TablaConceptos {
  /** Por familia de GoCardless (familia()). */
  aprobados: Readonly<Record<string, ConceptoCegidAprobado>>
  /** Por código de concepto de Cegid (lo elegido por una persona y lo ya mandado). */
  cegid: Readonly<Record<string, ConceptoCegidAprobado>>
  /** Antes que la familia: un nombre de suscripción con estas palabras (en mayúsculas, sin tildes) va a este concepto. */
  porNombre?: readonly (readonly [RegExp, ConceptoCegidAprobado])[]
  /** La propuesta para un cobro sin concepto (el texto ya en mayúsculas y sin tildes); null: no se propone nada. */
  proponer: (t: string) => ConceptoCegidAprobado | null
  /** Si la empresa factura con retención del IRPF (persona física). */
  retiene: boolean
  /**
   * A02 · Julio (01/12, 21:42): sus facturas son IGUALES que las de QBO (mismas líneas y mismo diseño, r22/lineas.ts): de
   * cada concepto suyo, el de QBO que hace lo mismo, para nombrar la línea («Gestoría mensual · octubre 2026», la laboral
   * en su grupo y un trabajador por línea, «Contasimple · octubre 2026»…). Su concepto, su serie y su retención no cambian:
   * solo el nombre. Lo que no está aquí se nombra como en QBO un concepto fuera de la tabla (su título, sin mes).
   */
  comoQbo?: Readonly<Record<string, string>>
}

export const TABLA_QBO: TablaConceptos = { aprobados: CONCEPTOS_APROBADOS, cegid: CONCEPTOS_CEGID, proponer: proponerQbo, retiene: false }

/** La empresa de la autónoma (persona física, estimación directa simplificada): su Cegid es la empresa 1. */
export const EMPRESA_AUTONOMA = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
const A_ASESORIA: ConceptoCegidAprobado = { codigo: '00026', serie: '1', nombre: 'Asesoría', retencion: 'segun_cobro' }
const A_LABORAL: ConceptoCegidAprobado = { codigo: '0002', serie: '1', nombre: 'Gestión laboral', retencion: 'segun_cobro' }
const A_VIGILANCIA: ConceptoCegidAprobado = { codigo: '0023', serie: '1', nombre: 'Vigilancia de notificaciones', retencion: 'no' }
const A_CONTASIMPLE: ConceptoCegidAprobado = { codigo: '0012', serie: '3', nombre: 'Contasimple', retencion: 'no' }
const A_EMPRESA: ConceptoCegidAprobado = { codigo: '0032', serie: '1', nombre: 'Asesoría de empresa', retencion: 'segun_cobro' }
const A_RECARGO: ConceptoCegidAprobado = { codigo: '0013', serie: '1', nombre: 'Recargo por cobro devuelto', retencion: 'segun_cobro' }
const A_RENTA: ConceptoCegidAprobado = { codigo: '0017', serie: '1', nombre: 'Renta anual', retencion: 'segun_cobro' }
export const TABLA_AUTONOMA: TablaConceptos = {
  aprobados: {
    'GESTORIA MENSUAL': A_ASESORIA, 'SERVICIOS MENSUALES': A_ASESORIA, 'SERVICIOS GESTORIA': A_ASESORIA,
    'GESTION FISCAL CONTABLE': A_ASESORIA, 'SERVICIOS DE FACTURACION MENSUAL': A_ASESORIA,
    'GESTION LABORAL': A_LABORAL, 'VIGILANCIA DE NOTIFICACIONES': A_VIGILANCIA, 'CONTASIMPLE SOFTWARE': A_CONTASIMPLE,
  },
  cegid: { '00026': A_ASESORIA, '0002': A_LABORAL, '0023': A_VIGILANCIA, '0012': A_CONTASIMPLE, '0032': A_EMPRESA, '0013': A_RECARGO, '0017': A_RENTA },
  // La asesoría de Rodripoint tiene su propio concepto (0032, como en su Cegid); su gestión laboral, la de todos (0002).
  porNombre: [[/^(?!.*LABORAL).*RODRIPOINT/, A_EMPRESA]],
  proponer: (t) => (/CONTA ?SIMPLE/.test(t) ? A_CONTASIMPLE : /VIGILANCIA/.test(t) ? A_VIGILANCIA : /RECARGO|DEVUELT/.test(t) ? A_RECARGO
    : /\bRENTA\b|\bIRPF\b|FISCALIZACION/.test(t) ? A_RENTA : /LABORAL|NOMINA/.test(t) ? A_LABORAL : null),
  retiene: true,
  // A02 (Julio, 01/12, 21:42) · Sus líneas, con los nombres de QBO: la asesoría (00026, y la de empresa, 0032) es la gestoría
  // mensual (00001), la laboral (0002) la de QBO (0008), la vigilancia (0023) la 0021 y Contasimple (0012) la 0016.
  comoQbo: { '00026': '00001', '0032': '00001', '0002': '0008', '0023': '0021', '0012': '0016' },
}
/** A01 · La tabla de conceptos de una empresa: la suya si la tiene; si no, la de QBO. */
export const tablaDeEmpresa = (companyId: string | null | undefined): TablaConceptos => (companyId === EMPRESA_AUTONOMA ? TABLA_AUTONOMA : TABLA_QBO)

/** La base (sin IVA, al 21 %) que da EXACTAMENTE el cobro, en céntimos; null si ninguna (no se manda: a revisar). */
export function baseDelCobro(totalCent: number, ivaPct = 21): number | null {
  const cerca = Math.round(totalCent / (1 + ivaPct / 100))
  for (const b of [cerca, cerca - 1, cerca + 1]) if (b > 0 && b + Math.round((b * ivaPct) / 100) === totalCent) return b
  return null
}

/** A01 · La retención del IRPF de una persona física: el 15 %. */
export const RETENCION_PCT = 15
export type BaseConRetencion =
  | { ok: true; baseCent: number; ivaCent: number; retencionCent: number }
  | { ok: false; motivo: string }
/**
 * A01 · Decisión 2 de Julio (01/12) · La base de una línea y si lleva retención, por lo cobrado y nada más:
 *   · cobro = base × 1,06 exacto al céntimo (base + 21 % de IVA − 15 % de retención) → con retención;
 *   · cobro = base × 1,21 exacto al céntimo → sin retención;
 *   · ninguno exacto, o los dos → no se adivina: «Pendiente de revisar», con su motivo.
 * Un concepto que nunca lleva retención (Contasimple, vigilancia), y toda empresa que no retiene, como siempre
 * (baseDelCobro). El total de la línea es lo cobrado: base + IVA − retención.
 */
export function baseConRetencion(totalCent: number, concepto: Pick<ConceptoCegidAprobado, 'retencion'> | null | undefined): BaseConRetencion {
  if (concepto?.retencion !== 'segun_cobro') {
    const b = baseDelCobro(totalCent)
    return b === null ? { ok: false, motivo: 'Ninguna base con el IVA del 21 % da el cobro al céntimo.' } : { ok: true, baseCent: b, ivaCent: totalCent - b, retencionCent: 0 }
  }
  const con = totalCent > 0 && (totalCent * 100) % (100 + 21 - RETENCION_PCT) === 0
  const sin = totalCent > 0 && (totalCent * 100) % 121 === 0
  if (con && sin) return { ok: false, motivo: `${eur(totalCent)} da una base exacta con la retención del 15 % y también sin ella: no se adivina. Mira cómo se le factura.` }
  if (!con && !sin) return { ok: false, motivo: `${eur(totalCent)} no da una base exacta ni con la retención del 15 % ni sin ella: no se adivina. Mira cómo se le factura.` }
  if (sin) { const b = (totalCent * 100) / 121; return { ok: true, baseCent: b, ivaCent: totalCent - b, retencionCent: 0 } }
  const b = (totalCent * 100) / (100 + 21 - RETENCION_PCT)
  const iva = Math.round((b * 21) / 100), ret = Math.round((b * RETENCION_PCT) / 100)
  // Siempre cuadra (el IVA y la retención tienen los mismos decimales), pero se comprueba: un total distinto de lo cobrado no sale.
  if (b + iva - ret !== totalCent) return { ok: false, motivo: `${eur(totalCent)}: la base, el IVA y la retención no dan lo cobrado al céntimo.` }
  return { ok: true, baseCent: b, ivaCent: iva, retencionCent: ret }
}

/**
 * SBE1 (25/12) · Las cifras de la línea de un cobro de GoCardless. Lo de siempre (baseConRetencion) si da una base; y, solo en una
 * empresa que no retiene (QBO), si ninguna base de céntimos da lo cobrado, la línea como la factura Cegid: 1 × el precio de 4
 * decimales, con la base y el IVA de ese precio sin redondear (72,40 € = 59,8347 → 59,83 + 12,57). Lo cobrado NUNCA cambia. La
 * serie 3 (Contasimple) no: se factura en la base, desde GoCardless (_conta_qbo_contasimple_cobros). La retención de la autónoma, tampoco.
 */
export type CifrasDelCobro = BaseConRetencion | { ok: true; baseCent: number; ivaCent: number; retencionCent: 0; cantidad: 1; precio: number }
export function cifrasDelCobro(totalCent: number, concepto: ConceptoCegidAprobado, tabla: TablaConceptos): CifrasDelCobro {
  const b = baseConRetencion(totalCent, tabla.retiene ? concepto : null)
  if (b.ok || tabla.retiene || concepto.serie === '3') return b
  const l = lineaSinBaseExacta(totalCent)
  return l ? { ok: true, baseCent: l.baseCent, ivaCent: l.ivaCent, retencionCent: 0, cantidad: 1, precio: l.precio } : b
}
/** SBE1 · Lo que lleva de más la línea de un cobro sin base exacta (nada en las demás: salen como siempre). */
export const conPrecio = (b: CifrasDelCobro): Pick<LineaIncidencia, 'cantidad' | 'precio' | 'ivaCent'> =>
  (b.ok && 'precio' in b ? { cantidad: b.cantidad, precio: b.precio, ivaCent: b.ivaCent } : {})
/**
 * SBE1 · Si las líneas de una misma factura dan juntas lo cobrado. Sin ninguna de precio de 4 decimales, sí (el IVA va línea a línea,
 * R23r). Con alguna, el IVA va sobre la suma sin redondear y puede bailar un céntimo con otra línea de céntimos raros.
 */
export function juntasDanLoCobrado(ls: readonly Pick<LineaIncidencia, 'baseCent' | 'totalCent' | 'precio'>[]): boolean {
  if (!ls.some((l) => l.precio != null)) return true
  const c = cifrasJuntas(ls.map((l) => (l.precio != null ? { precio: l.precio } : { baseCent: l.baseCent })))
  return c.cuadra && c.totalCent === ls.reduce((t, l) => t + l.totalCent, 0)
}
export const FRASE_JUNTAS_NO = 'No da una base exacta al 21 % y, junto con los demás cobros del cliente, la factura no daría lo cobrado al céntimo.'

/** A07 · Una línea de una factura de 2026 de Cegid: su factura, su base, si llevó retención y su texto. */
export interface LineaDe2026 { orden: number; factura: string; codigo: number; baseCent: number; con: boolean; texto: string }
/** A07 · De cada cliente y concepto («cliente|concepto»), sus líneas de las facturas de 2026 (retencionesDe2026). */
export type Retenciones2026 = ReadonlyMap<string, readonly LineaDe2026[]>

/** A07 · El texto de una línea para compararlo: sin tildes, sin signos y sin espacios de más («GESTION LABORAL (ANA)» = «GESTION LABORAL  ANA»). */
export const textoComparable = (t: string | null | undefined): string =>
  String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9Ñ]+/g, ' ').trim()

/** A07 · La base de una línea leída de Cegid, en céntimos: su total (importe × cantidad, con su descuento); si no lo trae, importe × cantidad. */
function baseDeLineaCegid(l: Record<string, unknown>): number {
  const n = (x: unknown) => (x == null || x === '' ? NaN : Number(x))
  const t = n(l.total)
  if (Number.isFinite(t)) return Math.round(t * 100)
  const i = n(l.importe), q = n(l.cantidad)
  return Number.isFinite(i) ? Math.round(i * (Number.isFinite(q) ? q : 1) * 100) : 0
}

/**
 * A01 → A07 (Julio, 02/12) · De cada cliente y concepto, TODAS sus líneas de las facturas de 2026 (no solo la última): un mismo
 * concepto se usa para servicios distintos (el 00026 es «Asesoría Emprendimiento» con retención y «Servicio de Facturación»
 * sin ella; el 0002, trabajadores a 20 € con retención y a 10 € sin ella). Las líneas de solo texto (base 0) no cuentan.
 */
export function retencionesDe2026(facturas: readonly { ejercicio?: number | null; serie?: string | null; cliente: number | null; codigo: number; fecha?: number | null; fecha_cegid?: number | null; lineas?: readonly Record<string, unknown>[] | null }[]): Map<string, LineaDe2026[]> {
  const r = new Map<string, LineaDe2026[]>()
  for (const f of facturas) {
    if (f.cliente == null || (f.ejercicio != null && Number(f.ejercicio) !== 2026)) continue
    const orden = Number(f.fecha ?? f.fecha_cegid ?? 0)
    if (orden && Math.floor(orden / 10000) !== 2026) continue
    for (const l of f.lineas ?? []) {
      const concepto = String(l.codigoConcepto ?? '').trim()
      const baseCent = baseDeLineaCegid(l)
      if (!concepto || baseCent <= 0) continue
      const k = `${f.cliente}|${concepto}`
      const xs = r.get(k) ?? []
      xs.push({ orden, factura: `${String(f.serie ?? '').trim() || '1'}/${f.codigo}`, codigo: f.codigo, baseCent, con: l.llevaRetencion === true,
        texto: String(l.tituloConcepto ?? l.texto ?? '').replace(/\s+/g, ' ').trim() })
      r.set(k, xs)
    }
  }
  for (const xs of r.values()) xs.sort((a, b) => a.orden - b.orden || a.codigo - b.codigo)
  return r
}

/** A07 · «Está bien así, facturar» (conta_cegid_retencion_aceptada): por cobro, con o sin retención y la base que se aceptó. */
export type Aceptadas = ReadonlyMap<string, { con: boolean; baseCent: number }>
/** A07 · Si una persona ya aceptó ESTA retención y ESTA base para el cobro (si lo cobrado cambia, vuelve el aviso). */
export const aceptada = (a: Aceptadas, gcId: string, con: boolean, baseCent: number): boolean => {
  const x = a.get(gcId)
  return !!x && x.con === con && x.baseCent === baseCent
}

/** A07 · Lo que dice el aviso de la retención: la línea de 2026 con la que se ha comparado y cómo se le facturó. */
export interface RetencionDistinta { frase: string; antes: LineaDe2026 }

/**
 * A01 → A07 (Julio, 02/12) · Si la retención que da lo cobrado no es la de sus facturas de 2026 para ESE servicio, el aviso;
 * si no, null. Solo en 2026. Se compara con las líneas del mismo cliente y concepto, en este orden:
 *   1. una línea con la MISMA base y la misma retención que da el cobro → no es caso (es ese servicio, como siempre);
 *   2. las líneas con el MISMO texto (el trabajador, el servicio) → manda la última de ellas;
 *   3. una línea con la misma base pero la otra retención → caso (ese importe se le facturaba de otra forma);
 *   4. si nada se parece, la última línea del concepto, como antes.
 */
export function retencionDistinta(antes: Retenciones2026, cliente: number, concepto: string, conRetencion: boolean, mes: string,
  baseCent?: number | null, texto?: string | null): RetencionDistinta | null {
  if (!mes.startsWith('2026-')) return null
  const ls = antes.get(`${cliente}|${concepto}`) ?? []
  if (!ls.length) return null
  if (baseCent != null && ls.some((l) => l.baseCent === baseCent && l.con === conRetencion)) return null
  const t = textoComparable(texto)
  const mismoTexto = t ? ls.filter((l) => textoComparable(l.texto) === t) : []
  const mismaBase = baseCent != null ? ls.filter((l) => l.baseCent === baseCent) : []
  const a = mismoTexto.at(-1) ?? mismaBase.at(-1) ?? ls.at(-1)!
  if (a.con === conRetencion) return null
  const que = mismoTexto.length ? `«${a.texto}»` : mismaBase.length ? `${eur(a.baseCent)} de base` : `el concepto ${concepto}`
  return { antes: a, frase: `Lo cobrado sale ${conRetencion ? 'con' : 'sin'} retención, y en 2026 ${que} se le facturó ${a.con ? 'con' : 'sin'} retención (factura ${a.factura}).` }
}

/** A01 · La retención de una línea ya mandada, de su base y su total (total = base + 21 % − retención); 0 si no lleva. */
export const retencionDeLinea = (baseCent: number, totalCent: number): number => Math.max(0, baseCent + Math.round((baseCent * 21) / 100) - totalCent)

/**
 * A09 · De una línea guardada en conta_cegid_incidencia, lo que la API necesita para volver a crearla: su cantidad, su precio y
 * su retención si es una línea partida como Cegid (guardados al mandarla); si no, la retención de su base y su total, como
 * siempre (A01). null: le falta el concepto, el texto o la base.
 */
export function lineaDeFila(f: Record<string, unknown>, tabla: TablaConceptos, gcId = String(f.gc_cobro_id)): LineaIncidencia | null {
  const concepto = conceptoDeCodigo(String(f.concepto ?? ''), tabla)
  const texto = String(f.texto ?? '').trim()
  const base = Math.round(Number(f.base) * 100), total = Math.round(Number(f.total) * 100)
  if (!concepto || !texto || !(base > 0)) return null
  if (f.precio != null) {
    const ret = Number(f.retencion_cent ?? 0)
    return { gcId, concepto, texto, fecha: '', baseCent: base, totalCent: total, cantidad: Number(f.cantidad ?? 1), precio: Number(f.precio), ivaCent: total - base + ret,
      ...(ret ? { retencionCent: ret } : {}) }
  }
  const ret = tabla.retiene ? retencionDeLinea(base, total) : 0
  return { gcId, concepto, texto, fecha: '', baseCent: base, totalCent: total, ...(ret ? { retencionCent: ret } : {}) }
}

// ── El plan: qué se manda y qué no sale ─────────────────────────

export interface CobroParaMandar {
  gcId: string
  estado: string
  /** AAAA-MM-DD */
  fecha: string
  importe: number
  /** El nombre de la suscripción en GoCardless (el texto de la incidencia); null en un cobro suelto. */
  concepto: string | null
  /** Respuesta 4 · La suscripción del cobro (null: suelto), el texto del cobro y el concepto que eligió una persona. */
  suscripcionId?: string | null
  descripcion?: string | null
  elegido?: string | null
  /** La ficha (party) y su código de cliente de Cegid; null si no tiene. */
  partyId: string | null
  nombre: string | null
  codigoCegid: number | null
  /**
   * A05 (Julio, 02/12) · El mes en que se factura (AAAA-MM), si no es el de su fecha: un cobro de antes pagado en una
   * remesa del mes y sin factura (_conta_gc_cobros_de_antes). Sin él, el de su fecha.
   */
  mesFactura?: string | null
  /** A31 · El día en que se devolvió o falló después de cobrado (conta_gc_cobro.devuelto_el); null si no. */
  devueltoEl?: string | null
}

/** A05 · El mes en que se factura un cobro: el suyo si lo trae (lo cobrado en el mes lleva factura del mes); si no, el de su fecha. */
export const mesDelCobro = (c: { fecha: string; mesFactura?: string | null }): string => c.mesFactura ?? c.fecha.slice(0, 7)

export interface LineaIncidencia {
  gcId: string
  concepto: ConceptoCegidAprobado
  /** El texto de GoCardless: «GESTION LABORAL TRABAJADOR UNO». */
  texto: string
  /**
   * R21t · El texto de la línea de la factura elegido con el concepto (conta_cegid_concepto_elegido.texto_factura): lo que ve
   * el cliente. Sin él, como siempre (a ERP10 va el texto de GoCardless; en Sumied, el nombre del concepto).
   */
  textoFactura?: string | null
  fecha: string
  baseCent: number
  totalCent: number
  /** A01 · La retención del IRPF de la línea (persona física, baseConRetencion); 0 o sin poner: no lleva. */
  retencionCent?: number
  /**
   * A09 · Una línea partida como Cegid (_shared/factura/partirCobro.ts): su cantidad y su precio (hasta 4 decimales); baseCent
   * es cantidad × precio redondeado, y su IVA (ivaCent) es su parte del de la factura, que va sobre la suma sin redondear.
   */
  cantidad?: number
  precio?: number
  ivaCent?: number
}
export interface ClienteParaMandar { codigo: number; nombre: string; lineas: LineaIncidencia[]; totalCent: number }
export type PorQueNoSale = 'no_cobrado' | 'sin_cliente' | 'sin_codigo' | 'cuota_sin_hasta' | 'sin_concepto' | 'sin_texto' | 'no_cuadra' | 'ya_mandado' | 'retencion_distinta'
export interface NoSale {
  gcId: string
  nombre: string | null
  concepto: string | null
  totalCent: number
  porque: PorQueNoSale
  frase: string
  /** Respuesta 4 · Sin concepto: lo que se propone y qué se confirma (el cobro suelto o su suscripción). */
  propuesta?: ConceptoCegidAprobado
  elegir?: { que: 'cobro' | 'suscripcion'; gcId: string }
  /**
   * A07 · Con «retencion_distinta», cómo sale con lo cobrado (para «Está bien así, facturar», que lo enseña antes de
   * guardarlo): con o sin retención, su base, su IVA y su retención; el total es lo cobrado.
   */
  retencion?: { con: boolean; baseCent: number; ivaCent: number; retencionCent: number }
}

/** Q10 · respuesta 4 · Una vuelta por serie: la incidencia no lleva serie (la pone la «Facturación automática»), así que
 * se manda primero todo menos Contasimple (Julio factura con la serie 1) y después Contasimple (con la serie 3). */
export type SerieVuelta = '1' | '3'
export interface Vuelta { serie: SerieVuelta; listos: ClienteParaMandar[]; cent: number; lineas: number; frase: string }

export interface PlanMandar {
  mes: string
  vueltas: Record<SerieVuelta, Vuelta>
  noSalen: NoSale[]
  yaMandados: number
}

const FRASE_NO_SALE: Record<PorQueNoSale, string> = {
  no_cobrado: 'GoCardless no lo ha cobrado: no se factura (se sigue como deuda).',
  sin_cliente: 'El cobro no tiene su cliente atado a una ficha.',
  sin_codigo: 'La ficha no tiene código de cliente en Cegid.',
  cuota_sin_hasta: 'Cliente nuevo con cuota fija en Cegid: ponle el Facturar hasta.',
  sin_concepto: 'Su concepto no está en la tabla aprobada: confirma el que se propone o elige otro.',
  sin_texto: 'Falta el texto del cobro en GoCardless: vuelve a leer GoCardless.',
  no_cuadra: 'Ninguna base con el IVA del 21 % da el cobro al céntimo.',
  ya_mandado: 'Ya está mandado a Cegid.',
  retencion_distinta: 'Pendiente de revisar: la retención no es la de sus facturas de 2026.',
}
// A07 · Un solo formateador (crear uno por cifra hacía que recorrer 200.000 importes pasara de los 5 s de una unitaria).
const FORMATO_EUR = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions)
const eur = (c: number) => `${FORMATO_EUR.format(c / 100)} €`

/** Respuesta 6 · La frase de la guarda de las cuotas fijas, la misma en la pantalla y en el servidor. */
export const FRASE_CUOTA_SIN_HASTA = FRASE_NO_SALE.cuota_sin_hasta

/**
 * A32 (Julio, 06/12) · Desde diciembre de 2026 «Facturar el mes» va sin el plan Cegid (en la base, _conta_qbo_sin_cegid): los cobros
 * de la serie 1 se apuntan solo en Sumied (no se mandan a Cegid como incidencias), sin retirar de Cegid ni visto bueno del mes
 * entero, «Emitir lo nuevo» tantas veces como haga falta y la fecha de cada factura, la de su cobro. Hasta noviembre, como era.
 * Un solo sitio para las funciones y la pantalla (r23/lote.ts lo reexporta).
 */
export const DESDE_SIN_CEGID = '2026-12'
export const mesSinCegid = (mes: string) => mes >= DESDE_SIN_CEGID
/**
 * Respuesta 6 · Los clientes de Cegid con cuotas fijas en su ficha que no están entre los revisados (los que ya
 * llevan «Facturar hasta»): a ellos no se les manda nada.
 */
export function cuotasSinHasta(clientes: readonly { codigo: number; conceptos: readonly unknown[] | null }[], revisados: Iterable<number>): Set<number> {
  const r = new Set(revisados)
  return new Set(clientes.filter((c) => (c.conceptos?.length ?? 0) > 0 && !r.has(c.codigo)).map((c) => c.codigo))
}

/**
 * El plan de un mes: por vuelta (serie) y por cliente de Cegid, sus incidencias (una por cobro, con su concepto). Los
 * cobros ya mandados no vuelven a salir.
 */
export function planMandar(mes: string, cobros: readonly CobroParaMandar[], yaMandados: ReadonlySet<string>, cuotaSinHasta: ReadonlySet<number> = new Set(),
  tabla: TablaConceptos = TABLA_QBO,
  /** A01 → A07 · Con retención, de cada cliente y concepto, sus líneas de las facturas de 2026 (retencionesDe2026). */
  retencionAntes: Retenciones2026 = new Map(),
  /**
   * A07 · «Está bien así, facturar»: los cobros cuya retención ya ha aceptado una persona (conta_cegid_retencion_aceptada),
   * por cobro, con o sin retención y su base. Vale solo si lo cobrado sigue dando esa misma.
   */
  aceptadas: Aceptadas = new Map()): PlanMandar {
  const por: Record<SerieVuelta, Map<number, ClienteParaMandar>> = { '1': new Map(), '3': new Map() }
  const noSalen: NoSale[] = []
  let ya = 0
  for (const c of cobros) {
    if (mesDelCobro(c) !== mes) continue
    const totalCent = Math.round(c.importe * 100)
    const no = (porque: PorQueNoSale, frase = FRASE_NO_SALE[porque]) => noSalen.push({ gcId: c.gcId, nombre: c.nombre, concepto: c.concepto, totalCent, porque, frase })
    if (!cobradoAlCerrar(c, mes)) { no('no_cobrado'); continue }
    if (yaMandados.has(c.gcId)) { ya++; continue }
    // A31 · Cobrado al cerrar el mes y devuelto después sin haberse mandado: no se factura ahora (A20o: un cobro devuelto
    // sin factura se apunta con su devolución y no lleva factura). El servidor tampoco lo manda (conta-cegid-mandar).
    if (!(COBRADO_GC as readonly string[]).includes(c.estado)) { no('no_cobrado'); continue }
    if (!c.partyId) { no('sin_cliente'); continue }
    if (c.codigoCegid === null) { no('sin_codigo'); continue }
    if (cuotaSinHasta.has(c.codigoCegid)) { no('cuota_sin_hasta'); continue }
    const suelto = !c.concepto
    const concepto = c.elegido ? conceptoDeCodigo(c.elegido, tabla) : conceptoAprobado(c.concepto, tabla)
    if (!concepto) {
      const texto = suelto ? c.descripcion : c.concepto
      const propuesta = proponerConcepto(texto, tabla)
      noSalen.push({ gcId: c.gcId, nombre: c.nombre, concepto: texto ?? null, totalCent, porque: 'sin_concepto', frase: FRASE_NO_SALE.sin_concepto,
        ...(propuesta ? { propuesta } : {}), elegir: suelto || !c.suscripcionId ? { que: 'cobro', gcId: c.gcId } : { que: 'suscripcion', gcId: c.suscripcionId } })
      continue
    }
    // El texto de la incidencia: el nombre de la suscripción o, en un cobro suelto, el texto del cobro.
    const texto = (suelto ? c.descripcion ?? '' : c.concepto ?? '').replace(/\s+/g, ' ').trim()
    if (!texto) { no('sin_texto'); continue }
    // A01 · Con retención (persona física), la base la decide lo cobrado (baseConRetencion); sin ella, como siempre.
    // SBE1 · Un cobro de QBO sin base de céntimos exacta, con su precio de 4 decimales, como Cegid (cifrasDelCobro).
    const b = cifrasDelCobro(totalCent, concepto, tabla)
    if (!b.ok) { no('no_cuadra', tabla.retiene ? b.motivo : FRASE_NO_SALE.no_cuadra); continue }
    // A01 · Julio (01/12, 19:51) · 2026 sale como el resto de 2026: si el cliente ya tiene facturas de este concepto en
    // 2026, la retención deducida del importe tiene que ser la de su última; si no, «Pendiente de revisar».
    // A07 · Comparado con las líneas de ese mismo servicio (su base y su texto), no con la última del concepto.
    const con = b.retencionCent > 0
    const motivoRet = tabla.retiene && !aceptada(aceptadas, c.gcId, con, b.baseCent) ? retencionDistinta(retencionAntes, c.codigoCegid, concepto.codigo, con, mes, b.baseCent, texto) : null
    if (motivoRet) {
      noSalen.push({ gcId: c.gcId, nombre: c.nombre, concepto: c.concepto, totalCent, porque: 'retencion_distinta', frase: motivoRet.frase,
        retencion: { con, baseCent: b.baseCent, ivaCent: b.ivaCent, retencionCent: b.retencionCent } })
      continue
    }
    const baseCent = b.baseCent
    const m = por[concepto.serie === '3' ? '3' : '1']
    const k = m.get(c.codigoCegid) ?? { codigo: c.codigoCegid, nombre: c.nombre ?? String(c.codigoCegid), lineas: [], totalCent: 0 }
    k.lineas.push({ gcId: c.gcId, concepto, texto, fecha: c.fecha, baseCent, totalCent, ...(b.retencionCent ? { retencionCent: b.retencionCent } : {}), ...conPrecio(b) })
    k.totalCent += totalCent
    m.set(c.codigoCegid, k)
  }
  // SBE1 · Si con las demás líneas del cliente la factura no diera lo cobrado, la de precio de 4 decimales no sale (como antes) y las
  // demás se facturan como siempre: nunca frena una factura que ya cuadra.
  for (const m of Object.values(por)) {
    for (const [codigo, k] of m) {
      if (juntasDanLoCobrado(k.lineas)) continue
      for (const l of k.lineas.filter((x) => x.precio != null)) {
        noSalen.push({ gcId: l.gcId, nombre: k.nombre, concepto: l.texto, totalCent: l.totalCent, porque: 'no_cuadra', frase: FRASE_JUNTAS_NO })
        k.totalCent -= l.totalCent
      }
      k.lineas = k.lineas.filter((x) => x.precio == null)
      if (!k.lineas.length) m.delete(codigo)
    }
  }
  const vuelta = (serie: SerieVuelta): Vuelta => {
    const listos = [...por[serie].values()].sort((a, b) => a.codigo - b.codigo)
    for (const k of listos) k.lineas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.gcId.localeCompare(b.gcId))
    const cent = listos.reduce((t, k) => t + k.totalCent, 0)
    const n = `${listos.length} ${listos.length === 1 ? 'cliente' : 'clientes'}, ${eur(cent)}`
    return { serie, listos, cent, lineas: listos.reduce((t, k) => t + k.lineas.length, 0),
      frase: serie === '1' ? `Primero: ${n} → factura con la serie 1` : `Después: Contasimple, ${n} → factura con la serie 3` }
  }
  return { mes, vueltas: { '1': vuelta('1'), '3': vuelta('3') }, noSalen, yaMandados: ya }
}

// ── Q10 · respuesta 4 · Lo que hay en Cegid para facturar, cobro por cobro ─────────────

/** Una incidencia del mes leída de Cegid (GET /api/Incidences): las de Sumied y las de cualquiera. */
export interface IncidenciaCegid {
  cliente: number
  incidencia: number
  concepto: string | null
  titulo: string | null
  texto: string | null
  importe: number | null
  total: number | null
  facturada: boolean
  serieFactura: string | null
  numeroFactura: number | null
}
/** Lo que Sumied mandó (conta_cegid_incidencia): de qué cobro es cada incidencia. */
export interface MandadaCuadre { gcCobroId: string; cliente: number; incidencia: number | null; estado: string }
export interface FilaCuadre {
  gcId: string | null
  fecha: string | null
  cliente: string | null
  importeCent: number | null
  codigo: number | null
  nombreCegid: string | null
  concepto: string | null
  texto: string | null
  importeCegidCent: number | null
  serie: string | null
  cuadra: boolean
  porque: string
}
export interface Cuadre {
  filas: FilaCuadre[]
  diferencias: number
  cuadra: boolean
  cegidCent: number
  clientesCegid: number
  cobradoCent: number
  porSerie: Record<SerieVuelta, { cent: number; clientes: number; lineas: number }>
  frase: string
}

/**
 * Lo que va a cobrar una incidencia, con su IVA, en céntimos: su importe (la base) con el 21 %, redondeado como
 * baseDelCobro. Respuesta 6: el «total» de la API es la base (lo corrigió Julio el 26/11), así que no vale para
 * compararlo con lo cobrado; solo cuando no hay importe.
 */
export const totalIncidenciaCent = (x: IncidenciaCegid): number => {
  if (x.importe != null) { const b = Math.round(x.importe * 100); return b + Math.round((b * 21) / 100) }
  return x.total != null ? Math.round(x.total * 100) : 0
}
/** La serie de una incidencia: la de su factura si ya está facturada; si no, la de su concepto (0016 en la 3). */
export const serieDeIncidencia = (x: IncidenciaCegid): SerieVuelta => (x.facturada && x.serieFactura ? (x.serieFactura.trim() === '3' ? '3' : '1') : (x.concepto ?? '').trim() === '0016' ? '3' : '1')

/**
 * El cruce, cobro por cobro, de lo cobrado por GoCardless (confirmado) con las incidencias del mes en Cegid. Primero por
 * lo que mandó Sumied (cobro → cliente e incidencia); lo demás, por cliente e importe. Cada cobro con su incidencia;
 * lo que sobra en Cegid; lo que falta. Un cobro que no va a Cegid (sin concepto aprobado, sin ficha…) es una diferencia.
 */
export function cuadreCegid(mes: string, cobros: readonly CobroParaMandar[], incidencias: readonly IncidenciaCegid[], mandadas: readonly MandadaCuadre[],
  nombresCegid: ReadonlyMap<number, string>): Cuadre {
  const cobrados = cobros.filter((c) => mesDelCobro(c) === mes && cobradoAlCerrar(c, mes))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.gcId.localeCompare(b.gcId))
  const libres = new Map(incidencias.map((x) => [`${x.cliente}/${x.incidencia}`, x]))
  const deSumied = new Map(mandadas.filter((m) => m.incidencia != null && ['mandada', 'facturada'].includes(m.estado)).map((m) => [m.gcCobroId, `${m.cliente}/${m.incidencia}`]))
  const pareja = new Map<string, IncidenciaCegid>()
  for (const c of cobrados) {
    const k = deSumied.get(c.gcId)
    if (k && libres.has(k)) { pareja.set(c.gcId, libres.get(k)!); libres.delete(k) }
  }
  for (const c of cobrados) {
    if (pareja.has(c.gcId) || c.codigoCegid === null) continue
    const t = Math.round(c.importe * 100)
    const x = [...libres.values()].find((y) => y.cliente === c.codigoCegid && totalIncidenciaCent(y) === t)
    if (x) { pareja.set(c.gcId, x); libres.delete(`${x.cliente}/${x.incidencia}`) }
  }
  const filas: FilaCuadre[] = []
  const deCegid = (x: IncidenciaCegid) => ({ codigo: x.cliente, nombreCegid: nombresCegid.get(x.cliente) ?? null, concepto: x.concepto, texto: x.texto ?? x.titulo,
    importeCegidCent: totalIncidenciaCent(x), serie: serieDeIncidencia(x) })
  for (const c of cobrados) {
    const t = Math.round(c.importe * 100)
    const base = { gcId: c.gcId, fecha: c.fecha, cliente: c.nombre, importeCent: t }
    const x = pareja.get(c.gcId)
    if (!x) {
      const ap = c.elegido ? conceptoDeCodigo(c.elegido) : conceptoAprobado(c.concepto)
      const porque = !c.partyId ? 'Cobrado y no está en Cegid: el cobro no tiene su ficha.' : c.codigoCegid === null ? 'Cobrado y no está en Cegid: la ficha no tiene código de Cegid.'
        : !ap ? 'Cobrado y no está en Cegid: su concepto no está en la tabla aprobada.' : 'Cobrado y no está en Cegid: falta mandarlo.'
      filas.push({ ...base, codigo: c.codigoCegid, nombreCegid: c.codigoCegid != null ? nombresCegid.get(c.codigoCegid) ?? null : null, concepto: ap?.codigo ?? null,
        texto: c.concepto ?? c.descripcion ?? null, importeCegidCent: null, serie: ap?.serie ?? null, cuadra: false, porque })
      continue
    }
    const ap = c.elegido ? conceptoDeCodigo(c.elegido) : conceptoAprobado(c.concepto)
    const malo = x.cliente !== c.codigoCegid ? `En Cegid está en el cliente ${x.cliente}, y su ficha es el ${c.codigoCegid ?? '(sin código)'}.`
      : totalIncidenciaCent(x) !== t ? `En Cegid son ${eur(totalIncidenciaCent(x))} y GoCardless cobró ${eur(t)}.`
      : ap && (x.concepto ?? '').trim() !== ap.codigo ? `En Cegid va con el concepto ${x.concepto ?? '(ninguno)'} y le toca el ${ap.codigo}.` : null
    filas.push({ ...base, ...deCegid(x), cuadra: !malo, porque: malo ?? 'Cuadra.' })
  }
  for (const x of [...libres.values()].sort((a, b) => a.cliente - b.cliente || a.incidencia - b.incidencia)) {
    filas.push({ gcId: null, fecha: null, cliente: null, importeCent: null, ...deCegid(x), cuadra: false, porque: 'Está en Cegid y no tiene cobro de GoCardless.' })
  }
  const porSerie: Cuadre['porSerie'] = { '1': { cent: 0, clientes: 0, lineas: 0 }, '3': { cent: 0, clientes: 0, lineas: 0 } }
  const clientes: Record<SerieVuelta, Set<number>> = { '1': new Set(), '3': new Set() }
  for (const x of incidencias) { const s = serieDeIncidencia(x); porSerie[s].cent += totalIncidenciaCent(x); porSerie[s].lineas++; clientes[s].add(x.cliente) }
  porSerie['1'].clientes = clientes['1'].size; porSerie['3'].clientes = clientes['3'].size
  const cegidCent = porSerie['1'].cent + porSerie['3'].cent
  const clientesCegid = new Set(incidencias.map((x) => x.cliente)).size
  const cobradoCent = cobrados.reduce((t, c) => t + Math.round(c.importe * 100), 0)
  const diferencias = filas.filter((f) => !f.cuadra).length
  const frase = `Cegid va a facturar ${eur(cegidCent)} en ${clientesCegid} ${clientesCegid === 1 ? 'cliente' : 'clientes'}. GoCardless cobró ${eur(cobradoCent)}. `
    + (diferencias ? `No cuadra: ${diferencias} ${diferencias === 1 ? 'diferencia' : 'diferencias'}.` : 'Cuadra cobro por cobro.')
  return { filas, diferencias, cuadra: diferencias === 0, cegidCent, clientesCegid, cobradoCent, porSerie, frase }
}

/** Lo mandado a Cegid de un mes (conta_cegid_incidencia), lo justo para la puerta de la vuelta 3. */
export interface MandadaQ10 { estado: string; serie: string; serieFactura: string | null }

/** Si la vuelta 3 (Contasimple) se puede mandar ya: todo lo de la vuelta 1 del mes, facturado en la serie 1. */
export function puertaContasimple(mandadas: readonly MandadaQ10[]): { abierta: boolean; porque: string } {
  const s1 = mandadas.filter((x) => x.serie === '1' && ['mandando', 'mandada', 'facturada'].includes(x.estado))
  if (!s1.length) return { abierta: false, porque: 'Primero se manda y se factura con la serie 1 todo lo demás.' }
  const sin = s1.filter((x) => x.estado !== 'facturada').length
  if (sin) return { abierta: false, porque: `Aún hay ${sin} ${sin === 1 ? 'línea' : 'líneas'} de la serie 1 sin facturar en Cegid: factura con la serie 1 y vuelve a leer de Cegid.` }
  const otra = s1.filter((x) => (x.serieFactura ?? '').trim() !== '1').length
  if (otra) return { abierta: false, porque: `${otra} ${otra === 1 ? 'línea' : 'líneas'} de la vuelta 1 se facturaron en otra serie que la 1: míralo en Cegid.` }
  return { abierta: true, porque: '' }
}

// ── Q10 · respuesta 4 · Atar una ficha a su cliente de Cegid ──────────────────────────

/** El tipo de un NIF: CIF de una empresa, DNI o NIE de una persona; y si su letra de control cuadra. */
export function tipoNif(n: string | null | undefined): { nif: string; tipo: 'cif' | 'dni' | 'nie' | 'otro'; valido: boolean } | null {
  const x = String(n ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^ES(?=[0-9A-Z]{9}$)/, '')
  if (!x) return null
  const L = 'TRWAGMYFPDXBNJZSQVHLCKE'
  if (/^\d{8}[A-Z]$/.test(x)) return { nif: x, tipo: 'dni', valido: L[Number(x.slice(0, 8)) % 23] === x[8] }
  if (/^[XYZ]\d{7}[A-Z]$/.test(x)) return { nif: x, tipo: 'nie', valido: L[Number('XYZ'.indexOf(x[0]) + x.slice(1, 8)) % 23] === x[8] }
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(x)) return { nif: x, tipo: 'cif', valido: true }
  return { nif: x, tipo: 'otro', valido: false }
}
export type GanaNif = 'iguales' | 'sumied' | 'cegid' | 'mirar'
/**
 * La regla del NIF (Julio, respuesta 4): el que no pasa su letra pierde; el CIF de la empresa gana al DNI o NIE de una
 * persona; el DNI gana al NIE; si falta en un lado, se toma el del otro. Dos distintos del mismo tipo y válidos: a mirar.
 */
export function ganaNif(sumied: string | null | undefined, cegid: string | null | undefined): GanaNif {
  const a = tipoNif(sumied), b = tipoNif(cegid)
  if (!a && !b) return 'mirar'
  if (!a) return 'cegid'
  if (!b) return 'sumied'
  if (a.nif === b.nif) return 'iguales'
  if (a.valido !== b.valido) return a.valido ? 'sumied' : 'cegid'
  const peso = { cif: 3, dni: 2, nie: 1, otro: 0 }
  if (peso[a.tipo] !== peso[b.tipo]) return peso[a.tipo] > peso[b.tipo] ? 'sumied' : 'cegid'
  return 'mirar'
}

const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'SL', 'SA', 'SLU', 'SLL', 'SC', 'CB', 'SOCIEDAD', 'LIMITADA'])
/** Las palabras de un nombre, sin tildes, signos ni las que no distinguen («de», «SL»…). */
export function palabrasNombre(n: string | null | undefined): string[] {
  return [...new Set(String(n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\bS\.\s?L\.?(U\.?)?/g, ' ').replace(/[^A-Z0-9Ñ ]/g, ' ')
    .split(/\s+/).filter((w) => w.length >= 2 && !VACIAS.has(w)))]
}
export interface ClienteCegidAtar { codigo: number; nombre: string | null; nif: string | null; email: string | null }
export interface PropuestaAtado { codigo: number; nombre: string | null; por: 'nombre' | 'correo'; comunes: number }
/**
 * Las propuestas para atar una ficha sin código: los clientes de Cegid con su mismo correo, y los que comparten con su
 * nombre al menos dos palabras (o la única, si el nombre de Cegid solo tiene una). Primero el correo, después las que
 * más palabras comparten.
 */
export function proponerAtado(nombre: string | null, correos: readonly (string | null)[], clientes: readonly ClienteCegidAtar[]): PropuestaAtado[] {
  const mias = new Set(palabrasNombre(nombre))
  const mails = new Set(correos.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean))
  const r: PropuestaAtado[] = []
  for (const c of clientes) {
    const e = String(c.email ?? '').trim().toLowerCase()
    if (e && mails.has(e)) { r.push({ codigo: c.codigo, nombre: c.nombre, por: 'correo', comunes: 99 }); continue }
    const suyas = palabrasNombre(c.nombre)
    const comunes = suyas.filter((w) => mias.has(w)).length
    if (comunes >= 2 || (comunes === 1 && suyas.length === 1 && mias.size === 1)) r.push({ codigo: c.codigo, nombre: c.nombre, por: 'nombre', comunes })
  }
  return r.sort((a, b) => b.comunes - a.comunes || a.codigo - b.codigo).slice(0, 3)
}

// ── La incidencia, como la pide la API (POST y PUT /api/Incidences/incidence) ───────────────
//
// Respuesta 6 (26/11) · Cómo la quiere Cegid para facturar, sacado de la 9/2 que corrigió Julio a mano (run 45901138694):
//   · textoIncidencia: la descripción de la línea de la factura, en RTF, con el mismo formato que la 9/2;
//   · ivaConcepto: el código del TIPO de IVA en Cegid (no el del concepto): el «1» es «I.V.A. GENERAL», el 21 %. La
//     API no da la tabla de tipos de IVA: con otro porcentaje, se para y se dice;
//   · total: el importe sin IVA (la base). Cegid toma el total como base: con 84,70 facturaba 84,70 + IVA.
// fecha y serieFactura no se tocan.

/** El código del tipo de IVA de Cegid de cada porcentaje que se conoce (Julio, 26/11). Ninguno más: no se inventa. */
export const TIPO_IVA_CEGID: Readonly<Record<number, string>> = { 21: '1' }
export const tipoIvaCegid = (porcentaje: unknown): string | null => {
  const n = Number(porcentaje)
  return porcentaje == null || porcentaje === '' || !Number.isFinite(n) ? null : TIPO_IVA_CEGID[n] ?? null
}

/** Un carácter del texto, como lo escribe RTF con la página de códigos 1252 (la de la 9/2). */
const CP1252: Readonly<Record<string, number>> = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b,
  'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f }
function caracterRtf(ch: string): string {
  if (ch === '\\' || ch === '{' || ch === '}') return `\\${ch}`
  const c = ch.codePointAt(0)!
  if (c < 0x20) return ' '
  if (c < 0x80) return ch
  const b = c >= 0xa0 && c <= 0xff ? c : CP1252[ch]
  if (b !== undefined) return `\\'${b.toString(16).padStart(2, '0')}`
  // Fuera de la 1252: \uN con «?» de reserva (\uc1).
  return c > 0xffff ? '?' : `\\u${c > 0x7fff ? c - 0x10000 : c}?`
}
/**
 * La descripción de la línea, en RTF, copiada tal cual de la 9/2 (Julio, 26/11) y cambiando solo el texto. El RTF de
 * Cegid acaba en un carácter nulo: va también.
 */
export function textoRtf(texto: string): string {
  const t = [...texto.replace(/\s+/g, ' ').trim()].map(caracterRtf).join('')
  return '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fnil\\fcharset0 Verdana;}}\r\n{\\colortbl ;\\red0\\green0\\blue0;}\r\n'
    + `\\viewkind4\\uc1\\pard\\cf1\\lang3082\\f0\\fs18 ${t}\\par\r\n\\par\r\n}\r\n\u0000`
}

/** El cuerpo de una incidencia nueva (incidencia 0: la numera Cegid). Importe y total sin IVA, con el 21 % y su tipo aparte;
 * sin retención en QBO; A01 · con «llevaRetencion» en la línea de una persona física que la lleva. */
/** R21t · Lo que guarda ERP10 de una línea: el título, hasta 45 letras; la descripción, hasta 250. */
export const TITULO_ERP10 = 45
export const TEXTO_ERP10 = 250
/** R21t · El texto de una línea que va a ERP10: el «Texto en la factura» elegido o, sin él, el de GoCardless. */
export const textoDeLinea = (l: Pick<LineaIncidencia, 'texto' | 'textoFactura'>) => (l.textoFactura?.trim() || l.texto)

export function cuerpoIncidencia(cliente: number, l: LineaIncidencia, mes: string): Record<string, unknown> {
  return {
    cliente, incidencia: 0, concepto: l.concepto.codigo,
    // R21t · Con «Texto en la factura», ése (el título, sus 45 primeras letras: TITULO_ERP10; la descripción, entero).
    titulo: textoDeLinea(l).slice(0, TITULO_ERP10), textoConcepto: textoDeLinea(l).slice(0, TEXTO_ERP10), textoIncidencia: textoRtf(textoDeLinea(l)),
    // A09 · Una línea partida como Cegid: su precio (hasta 4 decimales) y su cantidad; el total, cantidad × precio redondeado.
    importe: l.precio ?? l.baseCent / 100, ivaConcepto: TIPO_IVA_CEGID[21], porcentajeIva: 21, unidades: l.cantidad ?? 1, total: l.baseCent / 100,
    llevaRetencion: (l.retencionCent ?? 0) > 0, esSuplido: false, estaFacturado: false, incluyeIva: false,
    mes: Number(mes.slice(5, 7)), ano: Number(mes.slice(0, 4)),
  }
}

// ── Respuesta 6 · Corregir una incidencia ya mandada (PUT) ──────────────────────────────

export type Corregir =
  | { que: 'corregir'; cuerpo: Record<string, unknown>; texto: string; tipoIva: string; baseCent: number }
  | { que: 'ya_bien' }
  | { que: 'parar'; porque: string }

const r2 = (n: number) => Math.round(n * 100) / 100
/**
 * Lo que hay que mandar por PUT para corregir una incidencia leída de Cegid (GET): la misma, con la descripción en
 * RTF, el tipo de IVA de su porcentaje y el total igual a la base. `base` es la que apuntó Sumied al mandarla: si Cegid
 * dice otra, se para. Si ya está así, no se toca (la 9/2). Con algo que no se sabe arreglar, se para y se dice por qué.
 */
export function corregirIncidencia(x: Record<string, unknown>, base: number): Corregir {
  const id = `${x.cliente}/${x.incidencia}`
  if (x.estaFacturado === true) return { que: 'parar', porque: `La ${id} ya está facturada en Cegid: no se toca.` }
  if (x.incluyeIva === true) return { que: 'parar', porque: `La ${id} dice que su importe incluye el IVA: no se sabe corregir.` }
  const tipoIva = tipoIvaCegid(x.porcentajeIva)
  if (!tipoIva) return { que: 'parar', porque: `La ${id} lleva el ${x.porcentajeIva ?? '(ninguno)'} % de IVA y no se sabe su tipo de IVA en Cegid: la API no da la tabla. Dime su código.` }
  const importe = x.importe == null || x.importe === '' ? NaN : Number(x.importe), unidades = x.unidades == null || x.unidades === '' ? 1 : Number(x.unidades)
  if (!Number.isFinite(importe) || !Number.isFinite(unidades)) return { que: 'parar', porque: `La ${id} no tiene importe en Cegid.` }
  const baseCent = Math.round(importe * unidades * 100)
  if (baseCent !== Math.round(base * 100)) return { que: 'parar', porque: `La ${id} tiene en Cegid una base de ${eur(baseCent)} y Sumied mandó ${eur(Math.round(base * 100))}: míralo antes.` }
  const texto = String(x.textoConcepto ?? x.titulo ?? '').replace(/\s+/g, ' ').trim()
  if (!texto) return { que: 'parar', porque: `La ${id} no tiene texto en Cegid para la descripción.` }
  const totalBien = x.total != null && x.total !== '' && Math.round(Number(x.total) * 100) === baseCent
  const textoBien = typeof x.textoIncidencia === 'string' && x.textoIncidencia.trim() !== ''
  if (String(x.ivaConcepto ?? '').trim() === tipoIva && totalBien && textoBien) return { que: 'ya_bien' }
  return { que: 'corregir', texto, tipoIva, baseCent, cuerpo: { ...x, ivaConcepto: tipoIva, total: r2(baseCent / 100), textoIncidencia: textoRtf(texto) } }
}

/** Después del PUT, si lo leído otra vez de Cegid tiene ya los tres campos; si no, qué falta. */
export function faltaTrasCorregir(x: Record<string, unknown>, c: { tipoIva: string; baseCent: number }): string | null {
  const falta: string[] = []
  if (!(typeof x.textoIncidencia === 'string' && x.textoIncidencia.trim() !== '')) falta.push('la descripción')
  if (String(x.ivaConcepto ?? '').trim() !== c.tipoIva) falta.push('el tipo de IVA')
  if (x.total == null || Math.round(Number(x.total) * 100) !== c.baseCent) falta.push('el total igual a la base')
  return falta.length ? `Cegid no ha guardado ${falta.join(', ')}` : null
}
