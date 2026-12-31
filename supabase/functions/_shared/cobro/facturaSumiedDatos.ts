// supabase/functions/_shared/cobro/facturaSumiedDatos.ts
//
// G05 · Tarea 4 · Los datos del modelo de factura «Sumied» de una factura que
// sale de un recibo, a partir de lo ya leído (no lee nada). Lo usan la ficha
// (ventasService.datosSumied, en el navegador) y el servidor al emitir
// (cobro/facturaRecibo.ts): el mismo PDF en los dos sitios.
// Lo prueba tests/unit/modules/conta/gestoria/g05/facturaSumiedDatos.test.ts.

import { cuentaEnmascarada, QUE_INCLUYE_POR_DEFECTO, type DatosFacturaSumied } from '../facturaSumiedPdf.ts'
import { lineaAparte } from './avisoDeCargo.ts'
import { cuotaEnFactura, PRIMER_MES_CON_FRASE } from './periodoServicios.ts'
import { mesAnterior } from './recibo.ts'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))

/** Lo que hace falta de la factura emitida (customer_invoice y sus líneas). */
export interface FacturaParaSumied {
  numero: string | null
  fecha: string
  base: number; iva: number; retencion: number; total: number
  cliente: { nombre: string | null; nif: string | null; calle: string | null; cp: string | null; ciudad: string | null; provincia: string | null }
  lineas: { tipo: number; importe: number; cuota: number | null }[]
}

export interface EntradaSumied {
  factura: FacturaParaSumied
  /** conta_recibo: el mes, sus líneas (factura->lineas) y el día del cobro. */
  recibo: { mes: string; factura: Fila | null; confirmado_el: string | null; numero?: string | null; /** El día del cargo (conta_recibo.cargo_el). */ cargo_el?: string | null; /** Las líneas de la nota (conta_recibo.lineas): solo ellas dicen si una es anual. */ lineas?: unknown; /** TE3c · el texto del periodo, si no es «Servicios de <mes>» (un trabajo extra). */ periodo?: string | null; /** TE3e · «Tarjeta» o «Bizum» si se pagó por enlace; sin él, domiciliación. */ formaPago?: string | null }
  /** company: nombre, NIF, dirección fiscal y contacto. */
  empresa: Fila
  codigoCliente: number | null
  /** conta_consulta_asignacion (id, servicio_id, nivel_id, paquete_id), conta_servicio_nivel (id, incluye), conta_servicio (id, clave, incluye), conta_paquete (id, descripcion). */
  asignaciones: Fila[]; niveles: Fila[]; servicios: Fila[]; paquetes: Fila[]
  /** ids de conta_linea de tipo «suelto» entre las líneas del recibo: con una, la factura no es solo cuota. */
  sueltos?: string[]
  /** conta_gc_mandato: los últimos dígitos y el país de la cuenta. */
  cuenta: { pais: string | null; final: string | null } | null
  logo: DatosFacturaSumied['emisor']['logo']
  demo: boolean
  verifactu: DatosFacturaSumied['verifactu']
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const fechaLargaSumied = (iso: string, conAnio = true) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}${conAnio ? ` de ${iso.slice(0, 4)}` : ''}`
const cent = (x: number) => Math.round(x * 100)

/** Por tipo de IVA: la base y el IVA guardados (la cuota de cada línea si la tiene; si no, la base por el tipo). */
export function porTipoGuardado(lineas: FacturaParaSumied['lineas']): { tipo: number; baseCent: number; ivaCent: number }[] {
  const tipos = [...new Set(lineas.map((l) => l.tipo))].sort((a, b) => b - a)
  return tipos.map((tipo) => {
    const del = lineas.filter((l) => l.tipo === tipo)
    const baseCent = del.reduce((t, l) => t + cent(l.importe), 0)
    const ivaCent = del.every((l) => l.cuota !== null) ? del.reduce((t, l) => t + cent(l.cuota ?? 0), 0) : Math.round(baseCent * tipo / 100)
    return { tipo, baseCent, ivaCent }
  })
}

export function montarDatosSumied(e: EntradaSumied): DatosFacturaSumied {
  const f = e.factura
  const mes = String(e.recibo.mes)
  const lineasRecibo = Array.isArray(e.recibo.factura?.lineas) ? (e.recibo.factura!.lineas as Fila[]) : []
  const enLista = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1].charAt(0).toLowerCase()}${xs[xs.length - 1].slice(1)}`)
  const queIncluye = (asignacionId: string | null): string | null => {
    const a = e.asignaciones.find((x) => String(x.id) === asignacionId)
    if (!a) return null
    // Por orden: lo que incluye su nivel, lo del servicio, la descripción del paquete y, si no, el de siempre del catálogo.
    const n = e.niveles.find((x) => String(x.id) === s(a.nivel_id))
    if (n && Array.isArray(n.incluye) && n.incluye.length) return enLista((n.incluye as unknown[]).map(String).slice(0, 3))
    const sv = e.servicios.find((x) => String(x.id) === s(a.servicio_id))
    if (s(sv?.incluye)) return s(sv?.incluye)
    const p = e.paquetes.find((x) => String(x.id) === s(a.paquete_id))
    if (s(p?.descripcion)) return s(p?.descripcion)
    return QUE_INCLUYE_POR_DEFECTO[String(sv?.clave ?? '')] ?? null
  }
  const desde = (iso: string | null) => (!iso ? null : iso.slice(0, 7) === mes ? `Alta el ${fechaLargaSumied(iso)}` : `Desde el ${fechaLargaSumied(iso)}`)
  const lineas = lineasRecibo.map((l) => {
    const m = String(l.concepto ?? '').match(/^(.*?)\s*·\s*(\d+ trabajador(?:es)?)$/)
    const nombre = m ? m[1] : String(l.concepto ?? '')
    const incluye = queIncluye(s(l.asignacionId))
    const trabajadores = Array.isArray(l.trabajadores) ? (l.trabajadores as Fila[]).map((t) => ({ nombre: String(t.nombre ?? ''), desde: desde(s(t.desde)) })) : null
    return {
      concepto: nombre, explicacion: [incluye, m ? m[2] : null].filter(Boolean).join(' · ') || null,
      cantidad: Number(l.cantidad ?? 1), precioCent: Number(l.precioCent ?? 0), importeCent: Number(l.baseCent ?? 0),
      trabajadores, trabajadoresEn: (l.trabajadoresEn === 'linea' || l.trabajadoresEn === 'hoja' ? l.trabajadoresEn : null) as 'linea' | 'hoja' | null,
    }
  })
  const emp = e.empresa
  const calle = [s(emp.fiscal_street_type), s(emp.fiscal_street), s(emp.fiscal_number), s(emp.fiscal_extra)].filter(Boolean).join(' ')
  const direccionEmisor = [calle, [s(emp.fiscal_postal_code), s(emp.fiscal_city)].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  const contacto = [s(emp.email), s(emp.phone)].filter(Boolean).join(' · ')
  const pagada = s(e.recibo.confirmado_el)
  // C5 · Con la retención de cada línea (la de la ficha; 0 en la vigilancia), el % es el de las líneas que la llevan, no
  // el de la base entera (15 %, no 13,5 %).
  const pctLineas = lineasRecibo.map((l) => Number(l.retencionPct ?? 0)).filter((x) => x > 0)
  const retPct = pctLineas.length ? Math.max(...pctLineas) : f.base === 0 ? 0 : Math.round(f.retencion / f.base * 10000) / 100
  const cli = f.cliente
  // Julio, 22/12 · Solo la factura de una nota de cargo cuyas líneas son todas cuota mensual dice por qué mes es.
  const sueltos = new Set(e.sueltos ?? [])
  const delRecibo = Array.isArray(e.recibo.lineas) ? (e.recibo.lineas as Fila[]) : []
  const esCuota = !!s(e.recibo.numero) && !s(e.recibo.periodo) && mes.slice(0, 7) >= PRIMER_MES_CON_FRASE
    && lineasRecibo.length > 0 && delRecibo.length > 0 && ![...lineasRecibo, ...delRecibo].some((l) => lineaAparte(l, sueltos))
  // Julio, 31/12 · Un cobro de enero o posterior es por los servicios del mes anterior aunque lleve un extra: la factura lo dice igual.
  const delCobroMensual = !!s(e.recibo.numero) && !s(e.recibo.periodo) && mes.slice(0, 7) >= PRIMER_MES_CON_FRASE
  const mesServicios = delCobroMensual ? mesAnterior(mes.slice(0, 7)) : null
  const [anioS, mS] = (mesServicios ?? mes).split('-')
  return {
    mesServicios,
    cuota: esCuota ? cuotaEnFactura(mes.slice(0, 7), s(e.recibo.cargo_el)) : null,
    emisor: { nombre: String(s(emp.trade_name) ?? s(emp.legal_name) ?? ''), nif: String(emp.tax_id ?? ''), lineas: [direccionEmisor, contacto].filter(Boolean), logo: e.logo },
    numero: f.numero ?? '', fecha: f.fecha, pagadaEl: pagada, periodo: s(e.recibo.periodo) ?? `Servicios de ${MESES[Number(mS) - 1]} de ${anioS}`,
    cliente: { nombre: cli.nombre ?? '', nif: cli.nif ?? '', codigo: e.codigoCliente,
      direccion: [[cli.calle].filter(Boolean).join(''), [cli.cp, cli.ciudad].filter(Boolean).join(' ') + (cli.provincia && cli.provincia !== cli.ciudad ? ` (${cli.provincia})` : '')].filter(Boolean).join(' · ') || null },
    pago: e.recibo.formaPago ? { forma: e.recibo.formaPago, cuenta: null, texto: `${pagada ? `Pagada el ${fechaLargaSumied(pagada, false)}` : 'Pagada'} por enlace de pago${s(e.recibo.numero) ? ` · nota de cargo ${s(e.recibo.numero)}` : ''}` }
      : { forma: 'Domiciliación SEPA', cuenta: cuentaEnmascarada(e.cuenta?.pais ?? null, e.cuenta?.final ?? null), texto: `${pagada ? `Cargada el ${fechaLargaSumied(pagada, false)} · pagada` : 'Pendiente de cargo'}${s(e.recibo.numero) ? ` · nota de cargo ${s(e.recibo.numero)}` : ''}` },
    lineas,
    porTipo: porTipoGuardado(f.lineas),
    baseCent: cent(f.base), ivaCent: cent(f.iva), retencion: f.retencion ? { pct: retPct, cent: cent(f.retencion) } : null, totalCent: cent(f.total),
    verifactu: e.verifactu ?? null, demo: e.demo,
  }
}

/** Los ids de conta_linea que hay en las líneas de un recibo (para saber cuáles son sueltos). */
export const idsDeLinea = (lineas: readonly Fila[]): string[] =>
  lineas.map((l) => String(l.asignacionId ?? '').replace(/^linea:/, '')).filter((x) => /^[0-9a-f-]{36}$/i.test(x))
