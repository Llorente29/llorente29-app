// src/modules/conta/notificaciones/respuesta/modelo.ts
//
// REQ1 · Los tipos de lo que devuelve conta_cyn_respuesta_ver (20261230T2230_4ujgub_req1_requerimiento) y lo que la sección dice con ello.
import { fecha } from '@/modules/conta/certificados/modelo'

export type EstadoTrabajo = 'pendiente' | 'lista' | 'error'
export interface FacturaPedida { numero: string | null; nif: string | null; nombre: string | null; fecha: string | null; importe: number | null; sentido: 'recibida' | 'emitida' | null }
export interface DatosLectura {
  modelo: string | null; impuesto: string | null; ejercicio: number | null; periodos: string[]; pide: string[]; facturas: FacturaPedida[]
  importes: { concepto: string; importe: number; periodo: string | null; casilla: string | null; declarado: number | null; comprobado: number | null }[]
  motivos: string[]; recurso: string[]; donde: string | null; resumen: string | null
}
export interface FacturaLibro {
  periodo: string; libro: 'emitida' | 'recibida'; numero: string | null; fecha: string | null; nombre: string | null; nif: string | null
  base: number | null; tipo: number | null; cuota: number | null; deducible: number | null; origen: string | null; origen_id: string | null; documento: boolean
}
export interface PeriodoExpediente {
  periodo: string; declaracion: { estado: string; presentado_at: string | null; csv: string | null; resultado: string | null; importe: number | null } | null
  libro: { emitidas: number; repercutido: number; recibidas: number; soportado: number; deducible: number; sin_documento: number }
}
export interface Expediente {
  empresa: { id: string; account_id: string; nombre: string; nif: string | null } | null; sin_permiso?: boolean
  ejercicio?: number | null; periodos?: PeriodoExpediente[]; facturas?: FacturaLibro[]
  pedidas?: (FacturaPedida & { esta: boolean; documento: boolean; cuota_libro: number | null })[]
}
export interface Respuesta {
  lectura: { estado: EstadoTrabajo; datos: DatosLectura | null; fallo: string | null; hecha_at: string | null } | null
  respuesta: { estado: EstadoTrabajo; borrador: string | null; faltan: string[]; fallo: string | null; hecha_at: string | null; editado_at: string | null; editado_por: string | null } | null
  expediente: Expediente
}

export const euros = (n: number): string => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' } as Intl.NumberFormatOptions)
const cuantas = (n: number, una: string, varias: string): string => `${n} ${n === 1 ? una : varias}`

/** ¿Está trabajando? Mientras tanto la sección se vuelve a leer sola. */
export const trabajando = (r: Respuesta | undefined): boolean => !!r && r.lectura?.estado !== 'error' && (r.lectura?.estado === 'pendiente' || r.respuesta?.estado === 'pendiente')

/** «1T: 303 presentado el 20/04/2025. En el libro, 45 emitidas y 120 recibidas (3 sin documento).» */
export function frasePeriodo(p: PeriodoExpediente): string {
  const d = p.declaracion, l = p.libro
  const dec = !d ? 'sin 303 en Sumied' : d.presentado_at ? `303 presentado el ${fecha(d.presentado_at)}${d.importe != null ? `, ${euros(d.importe)}` : ''}` : '303 sin presentar en Sumied'
  if (!l.emitidas && !l.recibidas) return `${p.periodo}: ${dec}. El libro no tiene facturas.`
  return `${p.periodo}: ${dec}. En el libro, ${cuantas(l.emitidas, 'emitida', 'emitidas')} y ${cuantas(l.recibidas, 'recibida', 'recibidas')}${l.sin_documento ? ` (${l.sin_documento} sin documento)` : ''}.`
}

/** Las que pide la carta: cuántas están y cuáles no. */
export function frasePedidas(e: Expediente): string | null {
  const p = e.pedidas ?? []
  if (!p.length) return null
  const estan = p.filter((x) => x.esta).length, sinDoc = p.filter((x) => x.esta && !x.documento).length
  return `La carta nombra ${cuantas(p.length, 'factura', 'facturas')}: ${estan === p.length ? 'todas están en los libros' : `${estan} en los libros y ${p.length - estan} sin encontrar`}${sinDoc ? `; ${sinDoc} sin documento guardado` : ''}.`
}
export const nombrePedida = (f: FacturaPedida): string =>
  [f.numero ?? 'Sin número', f.nombre ?? f.nif, f.fecha ? fecha(f.fecha) : null, f.importe != null ? euros(f.importe) : null].filter(Boolean).join(' · ')

/** Las facturas recibidas cuyos documentos se bajan: las que nombra la carta y están; si no nombra ninguna, todas las del periodo. */
export function paraBajar(e: Expediente): string[] {
  const recibidas = (e.facturas ?? []).filter((f) => f.libro === 'recibida' && f.origen === 'supplier_invoice' && f.origen_id && f.documento)
  const clave = (x: string | null) => (x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const pedidas = (e.pedidas ?? []).filter((p) => p.esta)
  const elegidas = e.pedidas?.length ? recibidas.filter((f) => pedidas.some((p) => clave(p.numero) === clave(f.numero) && (!clave(p.nif) || clave(p.nif) === clave(f.nif)))) : recibidas
  return [...new Set(elegidas.map((f) => f.origen_id!))]
}

export const CABECERA = ['Periodo', 'Número', 'Fecha', 'Nombre', 'NIF', 'Base', 'Tipo', 'Cuota', 'Deducible', 'Documento']
export const filasExcel = (e: Expediente, libro: FacturaLibro['libro']): (string | number | null)[][] => [CABECERA,
  ...(e.facturas ?? []).filter((f) => f.libro === libro).map((f) => [f.periodo, f.numero, f.fecha ? fecha(f.fecha) : null, f.nombre, f.nif, f.base, f.tipo, f.cuota, f.deducible, f.documento ? 'Sí' : 'No'])]

/** De esos periodos no hay nada: se dice una vez, no una por trimestre. */
export const sinDatos = (e: Expediente): boolean => (e.periodos ?? []).every((p) => !p.declaracion && !p.libro.emitidas && !p.libro.recibidas)
