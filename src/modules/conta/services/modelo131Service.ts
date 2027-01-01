// src/modules/conta/services/modelo131Service.ts
//
// M131c (19/12) · Lo que la pantalla del modelo 131 lee y guarda en la base:
//   · conta_estimacion_modulos (M131b): los datos-base por actividad, año y momento; se guardan solo por conta_estimacion_modulos_guardar / _borrar.
//   · conta_modelo_fraccionado con modelo '131': el estado (borrador, revisado, presentado) por las mismas funciones que el 130
//     (conta_modelo_estado, conta_modelo_presentar, conta_modelo_deshacer_presentado, conta_modelo_documento_guardar); el PDF oficial sube con
//     subirDocumentoModelo(…, '131').
//   · [08]: la retención de las expedidas del trimestre (las mismas que lee el libro de ingresos).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { leerEmitidas } from '@/modules/conta/services/estimacionService'
import { documentoVigente, type ModeloGuardado } from '@/modules/conta/services/modelo130Service'
import { casillas131AEuros, casillas131DeEuros, type FilaModulos } from '@/modules/conta/estimacion/modelo131Pantalla'
import { POBLACIONES, type Casillas131, type Trimestre131 } from '@/modules/conta/estimacion/modulos'

type Fila = Record<string, unknown>
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
const noExiste = (e: { code?: string | null; message: string }) => e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || /does not exist|could not find/i.test(e.message)

// ── Datos-base ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Los datos-base de la empresa en dos años seguidos (el del año y el anterior: el incentivo al empleo mira el anterior). */
export async function leerModulos(accountId: string, companyId: string, ejercicio: number): Promise<{ filas: FilaModulos[]; sinBase: boolean }> {
  const { data, error } = await tabla('conta_estimacion_modulos').select('*').eq('account_id', accountId).eq('company_id', companyId).in('ejercicio', [ejercicio - 1, ejercicio])
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return { filas: [], sinBase: true }
    throw new Error(mensaje('No se han podido leer los datos-base de módulos', error))
  }
  return {
    sinBase: false,
    filas: ((data ?? []) as Fila[]).map((x) => ({
      id: String(x.id), actividadId: String(x.actividad_id), ejercicio: Number(x.ejercicio), momento: x.momento === 'anual' ? 'anual' : 'inicio',
      unidades: Object.fromEntries(Object.entries((x.unidades && typeof x.unidades === 'object' ? x.unidades : {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)])),
      vehiculos: Number(x.vehiculos ?? 0), asalariados: Number(x.asalariados ?? 0),
      porcentajePago: x.porcentaje_pago == null ? null : Number(x.porcentaje_pago), temporadaDias: x.temporada_dias == null ? null : Number(x.temporada_dias),
      sinDatosBase: x.sin_datos_base === true, viviendaDt18: x.vivienda_dt18 === true, gastosExtraordinarios: cent(x.gastos_extraordinarios),
      reduccionesIva: cent(x.reducciones_iva), cuotasOtrosPaises: cent(x.cuotas_otros_paises),
      indiceTransporte: x.indice_transporte === 'un_vehiculo' || x.indice_transporte === 'tractocamiones_sin_semirremolques' || x.indice_transporte === 'un_tractocamion_sin_semirremolques' ? x.indice_transporte : null,
      pequenaDimension: typeof x.pequena_dimension === 'boolean' ? x.pequena_dimension : null, poblacion: POBLACIONES.find((p) => p === x.poblacion) ?? null,
      temporadaDesde: txt(x.temporada_desde), temporadaHasta: txt(x.temporada_hasta), inicioNueva: x.inicio_nueva === true, inicioDiscapacidad: x.inicio_discapacidad === true,
      cambiadoEn: String(x.cambiado_en ?? ''), cambiadoPor: txt(x.cambiado_por_nombre),
    })),
  }
}

/** Lo que se teclea de una actividad, en texto (con coma o con punto): se valida en la base, que dice qué falla. */
export interface DatoBaseTecleado {
  actividadId: string; ejercicio: number; momento: 'inicio' | 'anual'
  unidades: Record<string, string>; vehiculos: string; asalariados: string; porcentajePago: string
  sinDatosBase: boolean; viviendaDt18: boolean; gastosExtraordinarios: string; reduccionesIva: string; cuotasOtrosPaises: string
  indiceTransporte: string; /** '' sin contestar, 'si' o 'no'. */ pequenaDimension: string; poblacion: string; temporadaDias: string; temporadaDesde: string; temporadaHasta: string; inicioNueva: boolean; inicioDiscapacidad: boolean
}
const numDec = (s: string) => { const v = s.trim(); return v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v }

export async function guardarModulos(companyId: string, d: DatoBaseTecleado): Promise<string> {
  const unidades: Record<string, number> = {}
  // Vacío no es cero: del personal asalariado salen un módulo, el % del 131 y el índice de pequeña dimensión.
  if (!d.asalariados.trim() && !d.sinDatosBase) throw new Error('Pon el personal asalariado (0 si no hay).')
  for (const v of [d.asalariados, ...Object.values(d.unidades)]) {
    if (/^\d{1,3}(\.\d{3})+$/.test(v.trim())) throw new Error(`«${v.trim()}» se puede leer de dos maneras: escribe los miles sin punto (1200) y los decimales con coma (1,20).`)
  }
  for (const [k, v] of Object.entries(d.unidades)) {
    if (!v.trim()) continue
    const n = Number(numDec(v))
    if (!Number.isFinite(n)) throw new Error(`«${v}» no es un número.`)
    unidades[k] = n
  }
  const r = await rpc<{ texto: string }>('conta_estimacion_modulos_guardar', {
    p_company: companyId,
    p_dato: {
      actividad_id: d.actividadId, ejercicio: d.ejercicio, momento: d.momento, unidades, vehiculos: d.vehiculos.trim() || '0', asalariados: numDec(d.asalariados) || '0',
      porcentaje_pago: numDec(d.porcentajePago) || null, sin_datos_base: d.sinDatosBase, vivienda_dt18: d.viviendaDt18, gastos_extraordinarios: numDec(d.gastosExtraordinarios) || '0',
      indice_transporte: d.indiceTransporte || null, pequena_dimension: d.pequenaDimension ? d.pequenaDimension === 'si' : null, poblacion: d.poblacion || null, temporada_dias: d.temporadaDias.trim() || null, temporada_desde: d.temporadaDesde || null, temporada_hasta: d.temporadaHasta || null,
      inicio_nueva: d.inicioNueva, inicio_discapacidad: d.inicioDiscapacidad,
      reducciones_iva: numDec(d.reduccionesIva) || '0', cuotas_otros_paises: numDec(d.cuotasOtrosPaises) || '0',
    },
  })
  return String(r.texto)
}

export async function borrarModulos(companyId: string, id: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_modulos_borrar', { p_company: companyId, p_id: id })
  return String(r.texto)
}

// ── Los 131 de un año ────────────────────────────────────────────────────────────────────────────────────────────
export type Guardado131 = Omit<ModeloGuardado, 'casillas'> & { casillas: Casillas131 | null }

export async function leerModelos131(accountId: string, companyId: string, ejercicio: number): Promise<{ modelos: Map<Trimestre131, Guardado131>; sinBase: boolean }> {
  const { data, error } = await tabla('conta_modelo_fraccionado').select('*').eq('account_id', accountId).eq('company_id', companyId).eq('modelo', '131').eq('ejercicio', ejercicio)
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return { modelos: new Map(), sinBase: true }
    throw new Error(mensaje('No se han podido leer los modelos 131', error))
  }
  const modelos = new Map<Trimestre131, Guardado131>()
  for (const x of (data ?? []) as Fila[]) {
    const a = (x.antes && typeof x.antes === 'object' ? x.antes : null) as Fila | null
    modelos.set(Number(x.trimestre) as Trimestre131, {
      trimestre: Number(x.trimestre) as Trimestre131, estado: x.estado as Guardado131['estado'], origen: x.origen === 'erp10' ? 'erp10' : 'sumied', casillas: casillas131DeEuros(x.casillas),
      tipo: txt(x.tipo_declaracion), iban: txt(x.iban), revisadoEn: txt(x.revisado_en), revisadoPor: txt(x.revisado_por_nombre), presentadoEl: txt(x.presentado_el), justificante: txt(x.justificante),
      csv: txt(x.csv), presentadoEn: txt(x.presentado_en), presentadoPor: txt(x.presentado_por_nombre), documento: documentoVigente(x),
      antes: a ? { presentadoEl: txt(a.presentado_el), justificante: txt(a.justificante), deshechoPor: txt(a.deshecho_por_nombre), deshechoEn: txt(a.deshecho_en) } : null,
    })
  }
  return { modelos, sinBase: false }
}

/** Lo que el 131 lee de los libros del trimestre: [08] las retenciones y la base de las expedidas (la [03] sin datos-base). */
export async function leerVentas131(accountId: string, companyId: string, desde: string, hasta: string): Promise<{ retenciones: number; base: number; facturas: number }> {
  const f = await leerEmitidas(accountId, companyId, desde, hasta)
  return { retenciones: f.reduce((s, x) => s + x.retencion, 0), base: f.reduce((s, x) => s + x.base, 0), facturas: f.length }
}

export async function marcarEstado131(companyId: string, ejercicio: number, trimestre: Trimestre131, estado: 'revisado' | 'borrador', casillas: Casillas131 | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_estado', { p_company: companyId, p_modelo: '131', p_ejercicio: ejercicio, p_trimestre: trimestre, p_estado: estado, p_casillas: casillas ? casillas131AEuros(casillas) : null })
  return String(r.texto)
}

export async function marcarPresentado131(companyId: string, ejercicio: number, trimestre: Trimestre131, casillas: Casillas131, d: { fecha: string; justificante: string; csv: string; tipo: string; iban: string | null }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_presentar', {
    p_company: companyId, p_modelo: '131', p_ejercicio: ejercicio, p_trimestre: trimestre, p_casillas: casillas131AEuros(casillas),
    p_fecha: d.fecha, p_justificante: d.justificante, p_csv: d.csv, p_tipo: d.tipo, p_iban: d.iban,
  })
  return String(r.texto)
}

export async function deshacerPresentado131(companyId: string, ejercicio: number, trimestre: Trimestre131): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_deshacer_presentado', { p_company: companyId, p_modelo: '131', p_ejercicio: ejercicio, p_trimestre: trimestre })
  return String(r.texto)
}

/**
 * M131d2 · Un 131 presentado fuera de Sumied (ERP10, la Sede), con las casillas de su justificante tal cual. Usa conta_modelo_traer_erp10_131: valida
 * las 15 casillas y la aritmética del impreso, y no pisa un 131 que Sumied ya tenga revisado o presentado.
 */
export async function guardarPresentadoFuera131(companyId: string, ejercicio: number, trimestre: Trimestre131, casillas: Casillas131, d: { fecha: string; justificante: string | null; csv: string | null }): Promise<string> {
  const r = await rpc<{ traidos: number; ya: number; mal: number; texto: string }>('conta_modelo_traer_erp10_131', {
    p_company: companyId,
    p_modelos: [{ ejercicio, trimestre, casillas: casillas131AEuros(casillas), presentado_el: d.fecha, justificante: d.justificante, csv: d.csv }],
  })
  if (Number(r.traidos) !== 1) {
    if (Number(r.ya) > 0) throw new Error(`El 131 del ${trimestre}T de ${ejercicio} ya está revisado o presentado en Sumied: no se pisa. Vuelve a borrador (o deshaz el presentado) y repite.`)
    throw new Error(String(r.texto || 'No se ha guardado.'))
  }
  return String(r.texto)
}

/** M131d2 · REGLA 1: el cuadre casilla a casilla (en la base) del 131 presentado fuera con las 15 casillas que Sumied calcula. Solo lee. */
export async function cuadrar131ConErp10(companyId: string, ejercicio: number, trimestre: Trimestre131, sumied: Casillas131): Promise<{ hay: boolean; diferencias: number | null; texto: string }> {
  const r = await rpc<{ hay: boolean; diferencias: number | null; texto: string }>('conta_modelo_131_cuadre', { p_company: companyId, p_ejercicio: ejercicio, p_trimestre: trimestre, p_sumied: casillas131AEuros(sumied) })
  return { hay: r.hay === true, diferencias: r.diferencias == null ? null : Number(r.diferencias), texto: String(r.texto) }
}
