// src/modules/conta/services/bienesService.ts
//
// BIE1 (14/12) · Los bienes de inversión del autónomo y su personal, contra la base. Nombres comprobados contra la migración
// 20261214T1730_bie1_bienes_de_inversion.sql (aplicada en la base local del W09):
//   · conta_estimacion_bien (codigo, descripcion, actividad_id, proveedor, proveedor_nif, fecha_funcionamiento, fecha_compra,
//     factura_compra, precio, valor_residual, porcentaje, grupo_tabla, inmaterial, fecha_baja, motivo_baja, importe_venta,
//     observaciones, origen);
//   · conta_estimacion_bien_amortizacion (bien_id, ejercicio, importe): la de cada año guardada de ERP10;
//   · conta_estimacion_personal (actividad_id, ejercicio, mes, linea, trabajadores, sueldo, especie, base_irpf, cuota_irpf,
//     seguridad_social, indemnizaciones, dietas, aportaciones, mutua);
//   · las funciones conta_estimacion_bien_guardar, conta_estimacion_bien_baja y conta_estimacion_bien_borrar.
// En una base sin la 1730, sin bienes ni personal (y lo dice `sinBase`).

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { cent } from '@/modules/conta/estimacion/libro'
import type { Bien, Personal } from '@/modules/conta/estimacion/bienes'
import type { Existencias } from '@/modules/conta/estimacion/existencias'

type Fila = Record<string, unknown>
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const noExiste = (e: { code?: string; message: string }) => e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || /does not exist|could not find/i.test(e.message)
const num = (v: unknown) => (v == null || v === '' ? null : Number(v))

/** Los bienes de inversión de la empresa, con la amortización de cada año guardada. */
export async function leerBienes(accountId: string, companyId: string): Promise<{ bienes: Bien[]; sinBase: boolean }> {
  const [b, a] = await Promise.all([
    tabla('conta_estimacion_bien').select('*').eq('account_id', accountId).eq('company_id', companyId).order('codigo'),
    tabla('conta_estimacion_bien_amortizacion').select('bien_id, ejercicio, importe').eq('account_id', accountId).eq('company_id', companyId),
  ])
  for (const r of [b, a]) {
    if (r.error) {
      if (noExiste(r.error as { code?: string; message: string })) return { bienes: [], sinBase: true }
      throw new Error(mensaje('No se han podido leer los bienes de inversión', r.error))
    }
  }
  const porBien = new Map<string, Map<number, number>>()
  for (const x of (a.data ?? []) as Fila[]) {
    const m = porBien.get(String(x.bien_id)) ?? new Map<number, number>()
    m.set(Number(x.ejercicio), cent(x.importe as number))
    porBien.set(String(x.bien_id), m)
  }
  const bienes = ((b.data ?? []) as Fila[]).map((x): Bien => ({
    id: String(x.id), codigo: Number(x.codigo), descripcion: String(x.descripcion ?? ''), actividadId: txt(x.actividad_id),
    proveedor: txt(x.proveedor), proveedorNif: txt(x.proveedor_nif), fechaFuncionamiento: String(x.fecha_funcionamiento), fechaCompra: txt(x.fecha_compra),
    facturaCompra: txt(x.factura_compra), precio: cent(x.precio as number), valorResidual: cent(x.valor_residual as number), porcentaje: num(x.porcentaje),
    grupoTabla: num(x.grupo_tabla), inmaterial: x.inmaterial === true, fechaBaja: txt(x.fecha_baja), motivoBaja: x.motivo_baja === 'venta' ? 'venta' : x.motivo_baja === 'baja' ? 'baja' : null,
    importeVenta: x.importe_venta == null ? null : cent(x.importe_venta as number), observaciones: txt(x.observaciones), origen: x.origen === 'erp10' ? 'erp10' : 'sumied',
    guardadas: porBien.get(String(x.id)) ?? new Map(),
  }))
  return { bienes, sinBase: false }
}

/** El personal de la empresa (018) de los años que tocan [desde, hasta]. */
export async function leerPersonal(accountId: string, companyId: string, desde: string, hasta: string): Promise<(Personal & { origen: 'sumied' | 'erp10' })[]> {
  const { data, error } = await tabla('conta_estimacion_personal').select('*').eq('account_id', accountId).eq('company_id', companyId)
    .gte('ejercicio', Number(desde.slice(0, 4))).lte('ejercicio', Number(hasta.slice(0, 4)))
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return []
    throw new Error(mensaje('No se ha podido leer el personal', error))
  }
  return ((data ?? []) as Fila[]).map((x) => ({
    id: String(x.id), actividadId: String(x.actividad_id), ejercicio: Number(x.ejercicio), mes: Number(x.mes), linea: Number(x.linea), trabajadores: Number(x.trabajadores ?? 0),
    sueldo: cent(x.sueldo as number), especie: cent(x.especie as number), baseIrpf: cent(x.base_irpf as number), cuotaIrpf: cent(x.cuota_irpf as number),
    seguridadSocial: cent(x.seguridad_social as number), indemnizaciones: cent(x.indemnizaciones as number), dietas: cent(x.dietas as number),
    aportaciones: cent(x.aportaciones as number), mutua: cent(x.mutua as number), origen: x.origen === 'sumied' ? 'sumied' : 'erp10',
  }))
}

/** EXI1 · Las existencias (inicial y final) de los años que tocan [desde, hasta]. En una base sin la tabla, ninguna. */
export async function leerExistencias(accountId: string, companyId: string, desde: string, hasta: string): Promise<Existencias[]> {
  const { data, error } = await tabla('conta_estimacion_existencias').select('*').eq('account_id', accountId).eq('company_id', companyId)
    .gte('ejercicio', Number(desde.slice(0, 4))).lte('ejercicio', Number(hasta.slice(0, 4)))
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return []
    throw new Error(mensaje('No se han podido leer las existencias', error))
  }
  return ((data ?? []) as Fila[]).map((x) => ({ id: String(x.id), actividadId: String(x.actividad_id), ejercicio: Number(x.ejercicio), inicial: cent(x.inicial as number), final: cent(x.final as number) }))
}

/** Lo que manda la ficha de Inmovilizado (los importes como se teclean: «1.299,00»). */
export interface BienAGuardar {
  id: string | null
  actividadId: string | null
  descripcion: string
  proveedor: string
  proveedorNif: string
  fechaFuncionamiento: string
  fechaCompra: string | null
  facturaCompra: string
  precio: string
  valorResidual: string
  porcentaje: string
  grupoTabla: number | null
  inmaterial: boolean
  observaciones: string
}

const aNumero = (s: string) => { const v = s.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.'); return v ? v : null }

export async function guardarBien(companyId: string, b: BienAGuardar): Promise<{ id: string; texto: string }> {
  const r = await rpc<{ id: string; texto: string }>('conta_estimacion_bien_guardar', {
    p_company: companyId,
    p_bien: {
      id: b.id, actividad_id: b.actividadId, descripcion: b.descripcion, proveedor: b.proveedor, proveedor_nif: b.proveedorNif,
      fecha_funcionamiento: b.fechaFuncionamiento || null, fecha_compra: b.fechaCompra || null, factura_compra: b.facturaCompra,
      precio: aNumero(b.precio), valor_residual: aNumero(b.valorResidual), porcentaje: aNumero(b.porcentaje), grupo_tabla: b.grupoTabla, inmaterial: b.inmaterial, observaciones: b.observaciones,
    },
  })
  return { id: String(r.id), texto: String(r.texto) }
}

export async function bajaBien(companyId: string, bienId: string, fecha: string | null, motivo: 'venta' | 'baja', importe: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_bien_baja', { p_company: companyId, p_bien: bienId, p_fecha: fecha, p_motivo: motivo, p_importe: aNumero(importe) })
  return String(r.texto)
}

export async function borrarBien(companyId: string, bienId: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_bien_borrar', { p_company: companyId, p_bien: bienId })
  return String(r.texto)
}

/** TRA1a · Lo que se teclea de una línea de personal (importes como se teclean: «1.299,00»). */
export interface PersonalAGuardar {
  id: string | null
  actividadId: string
  ejercicio: number
  mes: number
  trabajadores: string
  sueldo: string; especie: string; baseIrpf: string; cuotaIrpf: string; seguridadSocial: string
  indemnizaciones: string; dietas: string; aportaciones: string; mutua: string
}

/** Importe tecleado: con coma decimal («1.234,56»); sin coma, un punto con 1 o 2 cifras detrás es decimal («1234.56»). */
const importeTecleado = (s: string) => { const t = s.trim().replace(/\s/g, ''); return !t.includes(',') && /\.\d{1,2}$/.test(t) ? t : aNumero(t) }

export async function guardarPersonal(companyId: string, p: PersonalAGuardar): Promise<{ id: string; texto: string }> {
  const r = await rpc<{ id: string; texto: string }>('conta_estimacion_personal_guardar', {
    p_company: companyId,
    p_linea: {
      id: p.id, actividad_id: p.actividadId, ejercicio: p.ejercicio, mes: p.mes, trabajadores: p.trabajadores.trim() || '0',
      sueldo: importeTecleado(p.sueldo), especie: importeTecleado(p.especie), base_irpf: importeTecleado(p.baseIrpf), cuota_irpf: importeTecleado(p.cuotaIrpf),
      seguridad_social: importeTecleado(p.seguridadSocial), indemnizaciones: importeTecleado(p.indemnizaciones), dietas: importeTecleado(p.dietas),
      aportaciones: importeTecleado(p.aportaciones), mutua: importeTecleado(p.mutua),
    },
  })
  return { id: String(r.id), texto: String(r.texto) }
}

export async function borrarPersonal(companyId: string, lineaId: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_personal_borrar', { p_company: companyId, p_linea: lineaId })
  return String(r.texto)
}

// ── TRA1b · La ficha de cada trabajador y lo suyo por mes (conta_estimacion_trabajador y conta_estimacion_trabajador_mes) ──
export interface Trabajador {
  id: string; nif: string; nombre: string; anioNacimiento: number; provincia: string; situacionFamiliar: '1' | '2' | '3'; contrato: '1' | '2' | '3' | '4'
}
export interface TrabajadorMes { trabajadorId: string; ejercicio: number; mes: number; bruto: number; retencion: number; cotizacion: number }
export interface TrabajadorAGuardar {
  id: string | null; nif: string; nombre: string; anioNacimiento: string; provincia: string; situacionFamiliar: string; contrato: string
}
export interface MesTrabajadorTecleado { mes: number; bruto: string; retencion: string; cotizacion: string }

export async function leerTrabajadores(accountId: string, companyId: string, ejercicio: number): Promise<{ trabajadores: Trabajador[]; meses: TrabajadorMes[] }> {
  const [t, m] = await Promise.all([
    tabla('conta_estimacion_trabajador').select('*').eq('account_id', accountId).eq('company_id', companyId).order('nombre'),
    tabla('conta_estimacion_trabajador_mes').select('*').eq('account_id', accountId).eq('company_id', companyId).eq('ejercicio', ejercicio),
  ])
  for (const r of [t, m]) {
    if (r.error) {
      if (noExiste(r.error as { code?: string; message: string })) return { trabajadores: [], meses: [] }
      throw new Error(mensaje('No se han podido leer los trabajadores', r.error))
    }
  }
  return {
    trabajadores: ((t.data ?? []) as Fila[]).map((x): Trabajador => ({
      id: String(x.id), nif: String(x.nif), nombre: String(x.nombre), anioNacimiento: Number(x.anio_nacimiento), provincia: String(x.provincia ?? ''),
      situacionFamiliar: (['1', '2', '3'].includes(String(x.situacion_familiar)) ? String(x.situacion_familiar) : '3') as Trabajador['situacionFamiliar'],
      contrato: (['1', '2', '3', '4'].includes(String(x.contrato)) ? String(x.contrato) : '1') as Trabajador['contrato'],
    })),
    meses: ((m.data ?? []) as Fila[]).map((x): TrabajadorMes => ({
      trabajadorId: String(x.trabajador_id), ejercicio: Number(x.ejercicio), mes: Number(x.mes),
      bruto: cent(x.bruto as number), retencion: cent(x.retencion as number), cotizacion: cent(x.cotizacion as number),
    })),
  }
}

export async function guardarTrabajador(companyId: string, f: TrabajadorAGuardar): Promise<{ id: string; texto: string }> {
  const r = await rpc<{ id: string; texto: string }>('conta_estimacion_trabajador_guardar', {
    p_company: companyId,
    p_ficha: { id: f.id, nif: f.nif, nombre: f.nombre, anio_nacimiento: f.anioNacimiento, provincia: f.provincia, situacion_familiar: f.situacionFamiliar, contrato: f.contrato },
  })
  return { id: String(r.id), texto: String(r.texto) }
}

export async function borrarTrabajador(companyId: string, trabajadorId: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_trabajador_borrar', { p_company: companyId, p_trabajador: trabajadorId })
  return String(r.texto)
}

export async function guardarMesesTrabajador(companyId: string, trabajadorId: string, ejercicio: number, meses: MesTrabajadorTecleado[]): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_trabajador_meses_guardar', {
    p_company: companyId, p_trabajador: trabajadorId, p_ejercicio: ejercicio,
    p_meses: meses.map((x) => ({ mes: x.mes, bruto: importeTecleado(x.bruto), retencion: importeTecleado(x.retencion), cotizacion: importeTecleado(x.cotizacion) })),
  })
  return String(r.texto)
}
