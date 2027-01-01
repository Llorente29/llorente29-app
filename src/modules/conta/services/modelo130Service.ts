// src/modules/conta/services/modelo130Service.ts
//
// M130 (14/12) · El modelo 130 contra la base. Nombres comprobados contra la migración 20261214T1045 (y, los de antes,
// contra producción en solo lectura el 14/12):
//   · conta_modelo_fraccionado (modelo, ejercicio, trimestre, estado, origen, casillas, tipo_declaracion, iban, revisado_en,
//     revisado_por_nombre, presentado_el, justificante, csv, presentado_en, presentado_por_nombre, antes);
//   · conta_estimacion_amortizacion (actividad_id, ejercicio, importe), conta_estimacion_ejercicio (ejercicio,
//     rendimiento_anterior), conta_despacho_modelos (account_id, proponer_bloqueo), company_tax_profile.proponer_bloqueo;
//   · las funciones conta_modelo_estado, conta_modelo_presentar, conta_modelo_deshacer_presentado,
//     conta_modelo_bloquear_hasta, conta_estimacion_amortizacion_poner, conta_estimacion_ajustes_130 y
//     conta_despacho_modelos_poner; y conta_banco_est_contador (BAN1, con las comisiones desde la 20261214T1046);
//   · fiscal_period_lock (month, reopened_at), el bloqueo de meses de siempre;
//   · M130b: conta_estimacion_llegada (documento_id, llegada_en), el primer guardado de cada recibida (20261214T1310).
// Los libros, con estimacionService (los mismos apuntes que los libros: las cifras cuadran por construcción).

import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { porTrozos } from '@/modules/conta/lib/leerTodas'
import { leerEmitidas, leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { armarLibro, cent, limitesTrimestre, type ActividadLibro, type FacturaParaLibro, type Grupo, type Libro, type ReglasGrupo, type Trimestre } from '@/modules/conta/estimacion/libro'
import { anotacionesPersonal } from '@/modules/conta/estimacion/bienes'
import { leerExistencias, leerPersonal } from '@/modules/conta/services/bienesService'
import { anotacionesExistencias } from '@/modules/conta/estimacion/existencias'
import { casillasAEuros, casillasDeEuros, fechaGasto130, fechaRecibida130, type Casillas, type Presentado } from '@/modules/conta/estimacion/modelo130'
import { referenciaDeFila, type Referencia130 } from '@/modules/conta/estimacion/pagoFraccionado130'

type Fila = Record<string, unknown>
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const noExiste = (e: { code?: string | null; message: string }) => e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || /does not exist|could not find/i.test(e.message)

export type EstadoModelo = 'borrador' | 'revisado' | 'presentado'

export interface ModeloGuardado {
  trimestre: Trimestre
  estado: EstadoModelo
  /** La cuenta donde se domicilió (la que se guardó al presentarlo). */
  iban: string | null
  origen: 'sumied' | 'erp10'
  casillas: Casillas | null
  tipo: string | null
  revisadoEn: string | null
  revisadoPor: string | null
  presentadoEl: string | null
  justificante: string | null
  csv: string | null
  presentadoEn: string | null
  presentadoPor: string | null
  /** M130d · El PDF oficial de la AEAT, si se subió DESPUÉS de esta presentación (uno anterior a un «Deshacer» no vale). */
  documento: { ruta: string; nombre: string; bytes: number | null; subidoEn: string; subidoPor: string | null } | null
  antes: { presentadoEl: string | null; justificante: string | null; deshechoPor: string | null; deshechoEn: string | null } | null
}

/** El PDF oficial de una fila, si es de esta presentación (subido a partir de presentado_en). */
export function documentoVigente(x: Fila): ModeloGuardado['documento'] {
  const ruta = txt(x.documento_ruta), subido = txt(x.documento_subido_en)
  if (!ruta || !subido || x.estado !== 'presentado') return null
  const pres = txt(x.presentado_en)
  if (pres && new Date(subido).getTime() < new Date(pres).getTime()) return null
  return { ruta, nombre: txt(x.documento_nombre) ?? 'justificante.pdf', bytes: x.documento_bytes == null ? null : Number(x.documento_bytes), subidoEn: subido, subidoPor: txt(x.documento_subido_por_nombre) }
}

/** Los 130 de un año de la empresa, por trimestre. En una base sin la 1045, ninguno (y lo dice `sinBase`). */
export async function leerModelos(accountId: string, companyId: string, ejercicio: number, modelo: '130' | '131' = '130'): Promise<{ modelos: Map<Trimestre, ModeloGuardado>; sinBase: boolean }> {
  const { data, error } = await tabla('conta_modelo_fraccionado').select('*').eq('account_id', accountId).eq('company_id', companyId).eq('modelo', modelo).eq('ejercicio', ejercicio)
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return { modelos: new Map(), sinBase: true }
    throw new Error(mensaje(`No se han podido leer los modelos ${modelo}`, error))
  }
  const modelos = new Map<Trimestre, ModeloGuardado>()
  for (const x of (data ?? []) as Fila[]) {
    const a = (x.antes && typeof x.antes === 'object' ? x.antes : null) as Fila | null
    modelos.set(Number(x.trimestre) as Trimestre, {
      trimestre: Number(x.trimestre) as Trimestre, estado: x.estado as EstadoModelo, origen: x.origen === 'erp10' ? 'erp10' : 'sumied', casillas: casillasDeEuros(x.casillas),
      tipo: txt(x.tipo_declaracion), iban: txt(x.iban), revisadoEn: txt(x.revisado_en), revisadoPor: txt(x.revisado_por_nombre), presentadoEl: txt(x.presentado_el), justificante: txt(x.justificante),
      csv: txt(x.csv), presentadoEn: txt(x.presentado_en), presentadoPor: txt(x.presentado_por_nombre),
      documento: documentoVigente(x),
      antes: a ? { presentadoEl: txt(a.presentado_el), justificante: txt(a.justificante), deshechoPor: txt(a.deshecho_por_nombre), deshechoEn: txt(a.deshecho_en) } : null,
    })
  }
  return { modelos, sinBase: false }
}

/** Los presentados de un año, como los lee el cálculo (para la casilla 05 y la 15). */
export const presentadosDe = (m: ReadonlyMap<Trimestre, ModeloGuardado>): Presentado[] =>
  [...m.values()].filter((x) => x.estado === 'presentado' && x.casillas).map((x) => ({ trimestre: x.trimestre, casillas: x.casillas!, origen: x.origen, presentadoEl: x.presentadoEl ?? '', presentadoEn: x.presentadoEn ?? '' }))

export interface Ajustes130 {
  rendimientoAnterior: number | null
  /** El de la empresa (null: el del despacho). */
  proponerBloqueo: boolean | null
  proponerDespacho: boolean
  /** La amortización del año por actividad (céntimos). */
  amortizaciones: Map<string, number>
  /** EXI1 · Las existencias del año por actividad (céntimos) y las finales del año anterior (para proponer las iniciales). */
  existencias: Map<string, { inicial: number; final: number }>
  existenciasAnteriores: Map<string, number>
}

export async function leerAjustes130(accountId: string, companyId: string, ejercicio: number): Promise<Ajustes130> {
  const [ej, perfil, desp, am, ex] = await Promise.all([
    tabla('conta_estimacion_ejercicio').select('rendimiento_anterior').eq('account_id', accountId).eq('company_id', companyId).eq('ejercicio', ejercicio).maybeSingle(),
    tabla('company_tax_profile').select('proponer_bloqueo').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    tabla('conta_despacho_modelos').select('proponer_bloqueo').eq('account_id', accountId).maybeSingle(),
    tabla('conta_estimacion_amortizacion').select('actividad_id, importe').eq('account_id', accountId).eq('company_id', companyId).eq('ejercicio', ejercicio),
    tabla('conta_estimacion_existencias').select('actividad_id, ejercicio, inicial, final').eq('account_id', accountId).eq('company_id', companyId).in('ejercicio', [ejercicio - 1, ejercicio]),
  ])
  for (const r of [ej, perfil, desp, am, ex]) {
    if (r.error && !noExiste(r.error as { code?: string; message: string })) throw new Error(mensaje('No se han podido leer los datos del 130 de la ficha', r.error))
  }
  const fila = (r: { data: unknown; error: unknown }) => (r.error ? null : (r.data as Fila | null))
  const e = fila(ej), p = fila(perfil), d = fila(desp)
  const exFilas = ex.error ? [] : ((ex.data ?? []) as Fila[])
  return {
    rendimientoAnterior: e?.rendimiento_anterior == null ? null : cent(e.rendimiento_anterior as number),
    proponerBloqueo: p?.proponer_bloqueo == null ? null : p.proponer_bloqueo === true,
    proponerDespacho: d?.proponer_bloqueo == null ? true : d.proponer_bloqueo === true,
    amortizaciones: new Map((am.error ? [] : ((am.data ?? []) as Fila[])).map((x) => [String(x.actividad_id), cent(x.importe as number)])),
    existencias: new Map(exFilas.filter((x) => Number(x.ejercicio) === ejercicio).map((x) => [String(x.actividad_id), { inicial: cent(x.inicial as number), final: cent(x.final as number) }])),
    existenciasAnteriores: new Map(exFilas.filter((x) => Number(x.ejercicio) === ejercicio - 1).map((x) => [String(x.actividad_id), cent(x.final as number)])),
  }
}

export interface ContadorBanco { cargosSinGasto: { n: number; importe: number }; porAprobar: { n: number; importe: number; comisiones: number; comisionesImporte: number }; abonosSinIngreso: { n: number; importe: number } }

/** Los contadores de «Revisar el banco» del trimestre (BAN1, con las comisiones de GoCardless por aprobar). */
export async function leerContadorBanco(companyId: string, desde: string, hasta: string): Promise<ContadorBanco | null> {
  try {
    const r = await rpc<Record<string, Record<string, number>>>('conta_banco_est_contador', { p_company: companyId, p_desde: desde, p_hasta: hasta })
    const n = (x: Record<string, number> | undefined, k: string) => Number(x?.[k] ?? 0)
    return {
      cargosSinGasto: { n: n(r.cargos_sin_gasto, 'n'), importe: cent(n(r.cargos_sin_gasto, 'importe')) },
      porAprobar: { n: n(r.por_aprobar, 'n'), importe: cent(n(r.por_aprobar, 'importe')), comisiones: n(r.por_aprobar, 'comisiones'), comisionesImporte: cent(n(r.por_aprobar, 'comisiones_importe')) },
      abonosSinIngreso: { n: n(r.abonos_sin_ingreso, 'n'), importe: cent(n(r.abonos_sin_ingreso, 'importe')) },
    }
  } catch { return null }
}

/**
 * M130b · El primer guardado de cada recibida en los libros (conta_estimacion_llegada: se escribe una vez y no cambia al
 * volver a guardarla), por su id. En una base sin la 1310, ninguno. LEC1 · Solo las de `ids` (las recibidas del periodo), por
 * trozos: antes, la empresa entera de una vez, y la base daba las 1.000 primeras.
 */
export async function leerLlegadas(accountId: string, companyId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const { filas, error } = await porTrozos<Fila>(ids, (trozo, a, b) => tabla('conta_estimacion_llegada').select('documento_id, llegada_en')
    .eq('account_id', accountId).eq('company_id', companyId).in('documento_id', trozo).order('documento_id').range(a, b))
  if (error) {
    if (noExiste(error)) return new Map()
    throw new Error(mensaje('No se ha podido leer cuándo se guardó cada factura recibida', error))
  }
  return new Map(filas.flatMap((x) => { const t = txt(x.llegada_en); return t ? [[String(x.documento_id), t] as [string, string]] : [] }))
}

/** Lo que el 130 lee de los libros, con la fecha de cada gasto para el 130. */
export interface Libros130 {
  ingresos: Libro
  gastos: Libro
  /** Los gastos que cuentan en otro trimestre que el de su llegada (su 130 ya estaba presentado cuando entraron). */
  movidos: { numero: string; tercero: string; llegada: string; fecha: string; base: number }[]
  /** Las recibidas traídas de ERP10 cuentan con la fecha de su factura: ERP10 no da el día en que llegaron. */
  deErp10: number
}

/**
 * Los libros acumulados del año hasta el final del trimestre. Los ingresos, por la fecha de la factura; los gastos, con su
 * fecha para el 130 (fechaGasto130): la del día que llegó la recibida (o la de la factura, si vino de ERP10) y la del
 * otro gasto, movidas al trimestre siguiente si el suyo ya estaba presentado cuando entraron en los libros.
 */
export async function leerLibros130(o: {
  accountId: string; companyId: string; ejercicio: number; trimestre: Trimestre; presentados: ReadonlyMap<Trimestre, ModeloGuardado>; presentadosAnterior: ReadonlyMap<Trimestre, ModeloGuardado>
  actividades: readonly ActividadLibro[]; reglas: ReglasGrupo; gruposIngresos: readonly Grupo[]; gruposGastos: readonly Grupo[]
}): Promise<Libros130> {
  const { accountId: a, companyId: c, ejercicio } = o
  const { desde, hasta } = limitesTrimestre(ejercicio, o.trimestre, 'acumulado')
  // Los gastos se leen desde el 1 de octubre del año anterior: los que su 4T ya presentado empuja al 1 de enero.
  const desdeGastos = `${ejercicio - 1}-10-01`
  const [emitidas, otrosIng, recibidas, otrosGas, personal, existencias] = await Promise.all([
    leerEmitidas(a, c, desde, hasta), leerOtros(a, c, 'ingreso', desde, hasta),
    leerRecibidas(a, c, desdeGastos, hasta), leerOtros(a, c, 'gasto', desdeGastos, hasta),
    leerPersonal(a, c, desde, hasta), leerExistencias(a, c, desde, hasta),
  ])
  // LEC1 · Lo guardado y las llegadas, de las facturas del periodo (no de toda la empresa: Anny tiene 21.117 emitidas traídas).
  const idsR = recibidas.map((f) => f.id)
  const [puestosE, puestosR, llegadas] = await Promise.all([
    leerGruposPuestos(a, c, 'emitida', emitidas.map((f) => f.id)), leerGruposPuestos(a, c, 'recibida', idsR), leerLlegadas(a, c, idsR),
  ])
  comprobarLeido(emitidas, puestosE, recibidas, puestosR)
  const presentados = new Map<string, string>()
  for (const [t, m] of o.presentados) if (m.estado === 'presentado' && m.presentadoEn) presentados.set(`${ejercicio}-${t}`, m.presentadoEn)
  for (const [t, m] of o.presentadosAnterior) if (m.estado === 'presentado' && m.presentadoEn) presentados.set(`${ejercicio - 1}-${t}`, m.presentadoEn)
  const dentro = (f: string) => f >= desde && f <= hasta
  const movidos: Libros130['movidos'] = []
  let deErp10 = 0
  const recibidas130 = recibidas.flatMap((f) => {
    const p = puestosR.get(f.id)
    const erp = !!f.recibida?.erp10
    if (p && erp) deErp10++
    // M130b · Cuenta el PRIMER guardado (conta_estimacion_llegada, fijo), no el último. Solo en una base sin la 1310 (sin la
    // tabla de las llegadas) se usa el último guardado, como antes.
    const x = fechaRecibida130({ fecha: f.fecha, llegada: f.recibida?.introducida ?? null, erp10: erp, guardadaPrimeroEn: llegadas.get(f.id) ?? p?.cuando ?? null }, presentados)
    if (!dentro(x.fecha)) return []
    if (x.movido && p) movidos.push({ numero: f.numero, tercero: f.tercero, llegada: x.llegada, fecha: x.fecha, base: f.base })
    return [{ ...f, fecha: x.fecha }]
  })
  const otros130 = otrosGas.flatMap((m) => {
    const x = m.erp10 ? { fecha: m.fecha, movido: false } : fechaGasto130(m.fecha, m.creadoEn, presentados)
    if (!dentro(x.fecha)) return []
    if (x.movido) movidos.push({ numero: `O-${m.numero}`, tercero: m.tercero || m.lineas[0]?.concepto || '', llegada: m.fecha, fecha: x.fecha, base: m.lineas.reduce((s, l) => s + l.importe, 0) })
    return [{ ...m, fecha: x.fecha }]
  })
  return {
    ingresos: armarLibro({ tipo: 'ingresos', facturas: emitidas, otros: otrosIng, puestos: puestosE, actividades: o.actividades, reglas: o.reglas, grupos: o.gruposIngresos,
      // EXI1 · Las existencias que suben son ingreso del 31/12 (grupo 09).
      extras: anotacionesExistencias(existencias, 'ingresos', desde, hasta) }),
    // BIE1 · El personal del mes (018) es gasto del libro, con sus grupos (04–09). La amortización de las fichas no va aquí: el
    // 130 la suma aparte (casilla 02 = libro + amortización + 5 %), como la maqueta.
    gastos: armarLibro({ tipo: 'gastos', facturas: recibidas130, otros: otros130, puestos: puestosR, actividades: o.actividades, reglas: o.reglas, grupos: o.gruposGastos,
      extras: [...anotacionesPersonal(personal, desde, hasta), ...anotacionesExistencias(existencias, 'gastos', desde, hasta)] }),
    movidos, deErp10,
  }
}

/**
 * LEC1 · El bloqueo del 130: lo traído de ERP10 entra siempre guardado (con su grupo y su actividad). Si alguna emitida o
 * recibida traída aparece sin guardar, lo leído no cuadra con la base y el 130 no se calcula con datos a medias.
 */
export function comprobarLeido(emitidas: readonly FacturaParaLibro[], puestosE: ReadonlyMap<string, unknown>, recibidas: readonly FacturaParaLibro[], puestosR: ReadonlyMap<string, unknown>): void {
  const e = emitidas.filter((f) => f.emitida?.origen === 'erp10' && !puestosE.has(f.id)).length
  const r = recibidas.filter((f) => f.recibida?.erp10 && !puestosR.has(f.id)).length
  if (e + r === 0) return
  const partes = [e ? `${e} ${e === 1 ? 'emitida' : 'emitidas'}` : '', r ? `${r} ${r === 1 ? 'recibida' : 'recibidas'}` : ''].filter(Boolean).join(' y ')
  throw new Error(`Lo leído no cuadra con la base: ${partes} traídas de ERP10 aparecen sin guardar. El 130 no se calcula con datos a medias; vuelve a cargar y, si sigue, avisa.`)
}

// ── Lo que escribe (cada una confirma con su frase: regla 8) ──────────────────────────────────────────────────────────

export async function marcarEstado(companyId: string, ejercicio: number, trimestre: Trimestre, estado: 'revisado' | 'borrador', casillas: Casillas | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_estado', { p_company: companyId, p_modelo: '130', p_ejercicio: ejercicio, p_trimestre: trimestre, p_estado: estado, p_casillas: casillas ? casillasAEuros(casillas) : null })
  return String(r.texto)
}

export async function marcarPresentado(companyId: string, ejercicio: number, trimestre: Trimestre, casillas: Casillas, d: { fecha: string; justificante: string; csv: string; tipo: string; iban: string | null }): Promise<{ texto: string; proponerBloqueo: boolean; bloquearHasta: string }> {
  const r = await rpc<{ texto: string; proponer_bloqueo: boolean; bloquear_hasta: string }>('conta_modelo_presentar', {
    p_company: companyId, p_modelo: '130', p_ejercicio: ejercicio, p_trimestre: trimestre, p_casillas: casillasAEuros(casillas),
    p_fecha: d.fecha, p_justificante: d.justificante, p_csv: d.csv, p_tipo: d.tipo, p_iban: d.iban,
  })
  return { texto: String(r.texto), proponerBloqueo: r.proponer_bloqueo !== false, bloquearHasta: String(r.bloquear_hasta) }
}

/**
 * P130 (16/12) · Un 130 presentado fuera de Sumied (ERP10, la Sede), con las casillas de su justificante tal cual. Usa
 * conta_modelo_traer_erp10, la misma que la importación de ERP10 (origen «erp10»): no pisa un 130 que Sumied ya tenga
 * revisado o presentado, y lo dice.
 */
export async function guardarPresentadoFuera(companyId: string, ejercicio: number, trimestre: Trimestre, casillas: Casillas, d: { fecha: string; justificante: string | null; csv: string | null }): Promise<string> {
  const r = await rpc<{ traidos: number; ya: number; mal: number; texto: string }>('conta_modelo_traer_erp10', {
    p_company: companyId,
    p_modelos: [{ ejercicio, trimestre, casillas: casillasAEuros(casillas), presentado_el: d.fecha, justificante: d.justificante, csv: d.csv }],
  })
  if (Number(r.traidos) !== 1) {
    if (Number(r.ya) > 0) throw new Error(`El 130 del ${trimestre}T de ${ejercicio} ya está revisado o presentado en Sumied: no se pisa. Vuelve a borrador (o deshaz el presentado) y repite.`)
    throw new Error(String(r.texto || 'No se ha guardado.'))
  }
  return String(r.texto)
}

export async function deshacerPresentado(companyId: string, ejercicio: number, trimestre: Trimestre): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_deshacer_presentado', { p_company: companyId, p_modelo: '130', p_ejercicio: ejercicio, p_trimestre: trimestre })
  return String(r.texto)
}

/** CIE1 · Desbloquea el último mes bloqueado (conta_reabrir_mes: de uno en uno, con motivo, queda anotado quién y cuándo). */
export async function desbloquearUltimo(companyId: string, mes: string, motivo: string): Promise<string> {
  await rpc('conta_reabrir_mes', { p_company: companyId, p_mes: mes, p_motivo: motivo.trim() })
  return `Desbloqueado ${mes.slice(5, 7)}/${mes.slice(0, 4)}. Queda anotado quién y por qué: «${motivo.trim()}».`
}

export async function bloquearHasta(companyId: string, hasta: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_modelo_bloquear_hasta', { p_company: companyId, p_hasta: hasta })
  return String(r.texto)
}

/** El IBAN de la cuenta del banco de la empresa (la primera activa): lo que se propone para domiciliar. */
export async function leerIbanEmpresa(accountId: string, companyId: string): Promise<string | null> {
  const { data, error } = await tabla('treasury_account').select('iban, kind, is_active').eq('account_id', accountId).eq('company_id', companyId).eq('kind', 'bank').eq('is_active', true).not('iban', 'is', null).limit(1)
  if (error) return null
  return txt(((data ?? []) as Fila[])[0]?.iban)?.replace(/\s/g, '').toUpperCase() ?? null
}

/**
 * El 130 o el 131 revisado, listo para mandarlo a Hacienda desde Sumied: deja su declaración con lo revisado y devuelve cuál es. No manda nada. La
 * base se niega, diciendo por qué, si falta algo (una cuenta que no es de la empresa, los 130 anteriores del año…).
 */
export function declaracionParaEnviar(companyId: string, modelo: '130' | '131', ejercicio: number, trimestre: Trimestre, casillas: Record<string, number>, tipo: string, iban: string, detalle: unknown = null): Promise<string> {
  return rpc<string>('conta_modelo_envio_declaracion', {
    p_company: companyId, p_modelo: modelo, p_ejercicio: ejercicio, p_trimestre: trimestre, p_casillas: casillas, p_tipo: tipo, p_iban: tipo === 'U' ? iban : null, p_detalle: detalle,
  })
}

/** El último mes bloqueado del año (null: ninguno). */
export async function leerBloqueadoHasta(accountId: string, companyId: string, ejercicio: number): Promise<string | null> {
  const { data, error } = await tabla('fiscal_period_lock').select('month').eq('account_id', accountId).eq('company_id', companyId).is('reopened_at', null)
    .gte('month', `${ejercicio}-01-01`).lte('month', `${ejercicio}-12-01`).order('month', { ascending: false }).limit(1)
  if (error) return null
  return txt(((data ?? []) as Fila[])[0]?.month)
}

export async function guardarAmortizacion(companyId: string, actividadId: string, ejercicio: number, importe: string): Promise<string> {
  const v = importe.trim().replace(/\./g, '').replace(',', '.')
  const r = await rpc<{ texto: string }>('conta_estimacion_amortizacion_poner', { p_company: companyId, p_actividad: actividadId, p_ejercicio: ejercicio, p_importe: v ? v : null })
  return String(r.texto)
}

export async function guardarExistencias(companyId: string, actividadId: string, ejercicio: number, inicial: string, final: string): Promise<string> {
  const n = (t: string) => { const v = t.trim().replace(/\./g, '').replace(',', '.'); return v ? v : null }
  const r = await rpc<{ texto: string }>('conta_estimacion_existencias_poner', { p_company: companyId, p_actividad: actividadId, p_ejercicio: ejercicio, p_inicial: n(inicial), p_final: n(final) })
  return String(r.texto)
}

export async function guardarAjustes130(companyId: string, ejercicio: number, rendimiento: string, proponer: boolean | null): Promise<string> {
  const v = rendimiento.trim().replace(/\./g, '').replace(',', '.')
  const r = await rpc<{ texto: string }>('conta_estimacion_ajustes_130', { p_company: companyId, p_ejercicio: ejercicio, p_rendimiento_anterior: v ? v : null, p_proponer_bloqueo: proponer })
  return String(r.texto)
}

/**
 * P27b · Lo de la Renta de un ejercicio que decide el 130 de dos años después (RDL 43/2026): cifra de negocios, días de actividad,
 * sin actividad, cuota diferencial y pagos fraccionados. null: no hay fila o la base aún no tiene las columnas.
 */
export async function leerRentaReferencia(accountId: string, companyId: string, ejercicioRenta: number): Promise<Referencia130 | null> {
  const r = await tabla('conta_estimacion_ejercicio').select('renta_cifra_negocios, renta_dias_actividad, renta_sin_actividad, renta_cuota_diferencial, renta_pagos_fraccionados')
    .eq('account_id', accountId).eq('company_id', companyId).eq('ejercicio', ejercicioRenta).maybeSingle()
  if (r.error) {
    if (noExiste(r.error as { code?: string; message: string })) return null
    throw new Error(mensaje('No se ha podido leer la Renta de referencia del 130', r.error))
  }
  return referenciaDeFila(r.data as Fila | null, (v) => cent(v as number))
}

export interface RentaTecleada { cifraNegocios: string; diasActividad: string; sinActividad: boolean; cuotaDiferencial: string; pagosFraccionados: string }

export async function guardarRentaReferencia(companyId: string, ejercicioRenta: number, v: RentaTecleada): Promise<string> {
  const num = (x: string) => { const t = x.trim().replace(/\./g, '').replace(',', '.'); return t ? t : null }
  const r = await rpc<{ texto: string }>('conta_estimacion_renta_referencia', {
    p_company: companyId, p_ejercicio: ejercicioRenta, p_cifra_negocios: num(v.cifraNegocios), p_dias_actividad: v.diasActividad.trim() ? Number(v.diasActividad.trim()) : null,
    p_sin_actividad: v.sinActividad, p_cuota_diferencial: num(v.cuotaDiferencial), p_pagos_fraccionados: num(v.pagosFraccionados),
  })
  return String(r.texto)
}

export async function guardarDespacho(accountId: string, proponer: boolean): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_despacho_modelos_poner', { p_account: accountId, p_proponer_bloqueo: proponer })
  return String(r.texto)
}


// ── M130d · El PDF oficial del modelo presentado ────────────────────────────────────────────────────────────
const ALMACEN = 'conta-documentos'
export const MAX_BYTES_PDF_MODELO = 5 * 1024 * 1024

/** La ruta del PDF en el almacén: <cuenta>/modelos/<empresa>/<modelo>-<año>-<T>-<huella>.pdf (la misma que exige la base). */
export const rutaPdfModelo = (accountId: string, companyId: string, modelo: '130' | '131', ejercicio: number, trimestre: number, huella: string): string =>
  `${accountId}/modelos/${companyId}/${modelo}-${ejercicio}-${trimestre}-${huella}.pdf`

/** Un nombre que pasa la comprobación de la base (letras, cifras, punto y guion; termina en .pdf). */
export function nombrePdfModelo(original: string): string {
  const base = original.replace(/\.pdf$/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 100)
  return `${base || 'justificante'}.pdf`
}

/** Sube el PDF oficial (el justificante de la AEAT) de un modelo presentado y lo enlaza. Devuelve la frase de lo guardado. */
export async function subirDocumentoModelo(accountId: string, companyId: string, ejercicio: number, trimestre: Trimestre, fichero: File, modelo: '130' | '131' = '130'): Promise<string> {
  if (!supabase) throw new Error('No hay conexión con la base de datos.')
  const cabecera = new Uint8Array(await fichero.slice(0, 5).arrayBuffer())
  if (String.fromCharCode(...cabecera) !== '%PDF-') throw new Error('Ese fichero no es un PDF: sube el justificante que baja la Sede de la AEAT.')
  if (fichero.size > MAX_BYTES_PDF_MODELO) throw new Error(`El PDF pesa ${Math.round((fichero.size / 1048576) * 10) / 10} MB y caben 5 MB.`)
  const bytes = new Uint8Array(await fichero.arrayBuffer())
  const huella = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice().buffer))).map((b) => b.toString(16).padStart(2, '0')).join('')
  const ruta = rutaPdfModelo(accountId, companyId, modelo, ejercicio, trimestre, huella)
  const sub = await supabase.storage.from(ALMACEN).upload(ruta, new Blob([bytes as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false })
  if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`No se ha podido subir el PDF (${sub.error.message}).`)
  const r = await rpc<{ texto: string }>('conta_modelo_documento_guardar', {
    p_company: companyId, p_modelo: modelo, p_ejercicio: ejercicio, p_trimestre: trimestre, p_ruta: ruta, p_nombre: nombrePdfModelo(fichero.name), p_sha256: huella, p_bytes: bytes.length,
  })
  return String(r.texto)
}

/** El PDF oficial, para verlo o bajarlo (con la sesión de quien lo pide). */
export async function bajarDocumentoModelo(ruta: string): Promise<Blob> {
  if (!supabase) throw new Error('No hay conexión con la base de datos.')
  const { data, error } = await supabase.storage.from(ALMACEN).download(ruta)
  if (error || !data) throw new Error(`No se ha podido bajar el PDF (${error?.message ?? 'no ha contestado'}).`)
  return new Blob([await data.arrayBuffer()], { type: 'application/pdf' })
}
