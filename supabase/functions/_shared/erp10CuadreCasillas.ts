// supabase/functions/_shared/erp10CuadreCasillas.ts
//
// CN3b (19/12) · NIVEL 2 DEL CUADRE: las casillas del 303 y del 130, trimestre a trimestre, Sumied frente a ERP10.
//   · 303: Sumied = lo que enseña su pantalla (conta_impuesto_303_desde_libro, que ya lleva la regularización; no escribe nada);
//     ERP10 = «303 según ERP10» (erp10Cuadre303.ts), de los documentos de ERP10 ya leídos para el nivel 1.
//   · 130: una sola calculadora (calcular130) con los documentos de cada lado (erp10Cuadre130.ts); lo que no es de ERP10 (rendimiento
//     anterior, amortización, personal, 130 presentados anteriores) se toma de Sumied en los dos lados.
// Aquí vive la parte que lee la base con el servicio y arma las diferencias. La pura está en los dos ficheros de arriba.
//
// Sin importes en ningún registro: no se escribe nada en consola.

import { facturaDe, type DiferenciaCuadre, type DocCuadre } from './erp10Cuadre.ts'
import { casillas130De, compararCasillas, type Datos130 } from './erp10Cuadre130.ts'
import { casillas303SegunErp10, conTotales303, eurosACentimos, type Casillas303, type Prorrata303 } from './erp10Cuadre303.ts'
import type { Para130 } from './erp10CuadreSumiedLibros.ts'
import { casillasDeEuros, rendimientoAnterior130, type Presentado } from './estimacion/modelo130.ts'
import { aRegimen } from './estimacion/regimen.ts'
import { DESDE_EJERCICIO, RDL_43_2026_CONVALIDADO, ejercicioDeReferencia, referenciaDeFila } from './estimacion/pagoFraccionado130.ts'
import { type Bien, type Personal } from './estimacion/bienes.ts'
import type { Trimestre } from './estimacion/libro.ts'
import { numeroFacturaErp10 } from './erp10RecibidaApi.ts'
import { porTrozos } from './erp10CuadreSumied.ts'
import { todas, txt, type Fila } from './erp10LibroLeer.ts'

// deno-lint-ignore no-explicit-any
type Srv = any

const cent = (x: unknown) => eurosACentimos(x)
const num = (v: unknown) => (v == null || v === '' ? null : Number(v))
const ESTADOS_PRESENTADO_303 = ['filed', 'booked', 'paid', 'offset', 'refunded']

/** Lo presentado y lo guardado en Sumied que hace falta ANTES de leer los documentos (la fecha de un gasto en el 130 depende de ello). */
export async function leerPara130(srv: Srv, accountId: string, companyId: string, ejercicios: readonly number[]): Promise<{ para130: Para130; presentados130: Fila[] }> {
  const anios = [...new Set(ejercicios.flatMap((e) => [e - 1, e]))]
  const { data, error } = await srv.from('conta_modelo_fraccionado').select('ejercicio, trimestre, presentado_en, casillas, origen, presentado_el')
    .eq('account_id', accountId).eq('company_id', companyId).eq('modelo', '130').eq('estado', 'presentado').in('ejercicio', anios)
  if (error) throw new Error('No se han podido leer los trimestres presentados.')
  const presentados = new Map<string, string>()
  for (const p of (data ?? []) as Fila[]) if (txt(p.presentado_en)) presentados.set(`${p.ejercicio}-${p.trimestre}`, String(p.presentado_en))
  const ls = await todas((a, b) => srv.from('conta_estimacion_llegada').select('documento_id, llegada_en').eq('account_id', accountId).eq('company_id', companyId).order('documento_id').range(a, b), 'las llegadas de las recibidas')
  const llegadas = new Map<string, string>(ls.filter((x) => txt(x.llegada_en)).map((x) => [String(x.documento_id), String(x.llegada_en)]))
  return { para130: { presentados, llegadas }, presentados130: (data ?? []) as Fila[] }
}

/** Los datos de Sumied que el 130 usa en los dos lados, de un ejercicio. */
async function leerDatos130(srv: Srv, accountId: string, companyId: string, ejercicio: number, presentadosFilas: readonly Fila[], porDefectoId: string | null, actividadesIds: readonly string[], inicios: readonly (string | null)[], anioEnCurso: number): Promise<Datos130> {
  const q = (t: string) => srv.from(t).select('*').eq('account_id', accountId).eq('company_id', companyId)
  const [perfil, grupos, ej, am, bs, ba, ps, ex, rf] = await Promise.all([
    q('company_tax_profile').maybeSingle(),
    srv.from('conta_grupo_estimacion').select('tipo, codigo, casilla_130'),
    q('conta_estimacion_ejercicio').eq('ejercicio', ejercicio).maybeSingle(),
    q('conta_estimacion_amortizacion').eq('ejercicio', ejercicio),
    q('conta_estimacion_bien').order('codigo'),
    q('conta_estimacion_bien_amortizacion'),
    q('conta_estimacion_personal').gte('ejercicio', ejercicio).lte('ejercicio', ejercicio),
    q('conta_estimacion_existencias').eq('ejercicio', ejercicio),
    // P27 · La Renta de referencia (columnas renta_* de la fila de su año): el 19 % o el 20 % de la casilla 04, como la pantalla.
    // Solo con la llave de 2027 encendida y desde 2027 (como Ajustes130): apagada no se lee y el cuadre no puede fallar por ella.
    RDL_43_2026_CONVALIDADO && ejercicio >= DESDE_EJERCICIO
      ? srv.from('conta_estimacion_ejercicio').select('renta_cifra_negocios, renta_dias_actividad, renta_sin_actividad, renta_cuota_diferencial, renta_pagos_fraccionados')
        .eq('account_id', accountId).eq('company_id', companyId).eq('ejercicio', ejercicioDeReferencia(ejercicio)).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const r of [perfil, grupos, ej, am, bs, ba, ps]) if (r.error) throw new Error('No se han podido leer los datos del 130 de la ficha.')
  // Como la pantalla (modelo130Service, noExiste): una base sin las columnas o la tabla de P27b no tiene Renta de referencia;
  // cualquier otro error para el cuadre, porque decidiría mal el porcentaje.
  if (rf.error && !/42703|42P01|PGRST204|PGRST205|does not exist|could not find/i.test(`${rf.error.code ?? ''} ${rf.error.message ?? ''}`)) throw new Error('No se ha podido leer la Renta de referencia del 130.')
  const catalogo = (tipo: string) => new Map<string, boolean>(((grupos.data ?? []) as Fila[]).filter((g) => g.tipo === tipo).map((g) => [String(g.codigo), !!txt(g.casilla_130)]))
  const porBien = new Map<string, Map<number, number>>()
  for (const x of (ba.data ?? []) as Fila[]) {
    const m = porBien.get(String(x.bien_id)) ?? new Map<number, number>()
    m.set(Number(x.ejercicio), cent(x.importe)); porBien.set(String(x.bien_id), m)
  }
  const bienes = ((bs.data ?? []) as Fila[]).map((x): Bien => ({
    id: String(x.id), codigo: Number(x.codigo), descripcion: String(x.descripcion ?? ''), actividadId: txt(x.actividad_id), proveedor: txt(x.proveedor), proveedorNif: txt(x.proveedor_nif),
    fechaFuncionamiento: String(x.fecha_funcionamiento), fechaCompra: txt(x.fecha_compra), facturaCompra: txt(x.factura_compra), precio: cent(x.precio), valorResidual: cent(x.valor_residual),
    porcentaje: num(x.porcentaje), grupoTabla: num(x.grupo_tabla), inmaterial: x.inmaterial === true, fechaBaja: txt(x.fecha_baja), motivoBaja: x.motivo_baja === 'venta' ? 'venta' : x.motivo_baja === 'baja' ? 'baja' : null,
    importeVenta: x.importe_venta == null ? null : cent(x.importe_venta), observaciones: txt(x.observaciones), origen: x.origen === 'erp10' ? 'erp10' : 'sumied', guardadas: porBien.get(String(x.id)) ?? new Map(),
  }))
  // Como la pantalla (BIE1): una actividad con fichas amortiza por ellas; sin fichas, la tecleada en su ficha. Un bien sin actividad es de la principal.
  const conFichas = new Set(bienes.map((b) => b.actividadId ?? porDefectoId))
  const tecleadas = new Map<string, number>(((am.data ?? []) as Fila[]).map((x) => [String(x.actividad_id), cent(x.importe)]))
  const amortizacionAnual = actividadesIds.filter((id) => !conFichas.has(id)).reduce((s, id) => s + (tecleadas.get(id) ?? 0), 0)
  const personal = ((ps.data ?? []) as Fila[]).map((x): Personal => ({
    id: String(x.id), actividadId: String(x.actividad_id), ejercicio: Number(x.ejercicio), mes: Number(x.mes), linea: Number(x.linea), trabajadores: Number(x.trabajadores ?? 0),
    sueldo: cent(x.sueldo), especie: cent(x.especie), baseIrpf: cent(x.base_irpf), cuotaIrpf: cent(x.cuota_irpf), seguridadSocial: cent(x.seguridad_social),
    indemnizaciones: cent(x.indemnizaciones), dietas: cent(x.dietas), aportaciones: cent(x.aportaciones), mutua: cent(x.mutua),
  }))
  // EXI1 · Sin la tabla (base sin la 1910) no hay existencias.
  const existencias = ex.error ? [] : ((ex.data ?? []) as Fila[]).map((x) => ({ id: String(x.id), actividadId: String(x.actividad_id), ejercicio: Number(x.ejercicio), inicial: cent(x.inicial), final: cent(x.final) }))
  const presentados: Presentado[] = []
  for (const p of presentadosFilas) {
    const c = casillasDeEuros(p.casillas)
    if (Number(p.ejercicio) === ejercicio && c) presentados.push({ trimestre: Number(p.trimestre) as Trimestre, casillas: c, origen: p.origen === 'erp10' ? 'erp10' : 'sumied', presentadoEl: txt(p.presentado_el) ?? '', presentadoEn: txt(p.presentado_en) ?? '' })
  }
  // CIE2 · El rendimiento del año anterior como la pantalla: tecleado, o la casilla 03 del 130 del 4T anterior presentado, o cero si no había actividad.
  const cuarto = presentadosFilas.map((p) => ({ p, c: casillasDeEuros(p.casillas) })).find((x) => Number(x.p.ejercicio) === ejercicio - 1 && Number(x.p.trimestre) === 4 && x.c)
  const rendimiento = rendimientoAnterior130({
    anio: ejercicio, tecleado: ej.data?.rendimiento_anterior == null ? null : cent(ej.data.rendimiento_anterior),
    cuartoAnterior: cuarto ? { trimestre: 4, casillas: cuarto.c!, origen: cuarto.p.origen === 'erp10' ? 'erp10' : 'sumied', presentadoEl: txt(cuarto.p.presentado_el) ?? '', presentadoEn: txt(cuarto.p.presentado_en) ?? '' } : null,
    inicios,
  })
  return {
    regimen: aRegimen((perfil.data as Fila | null)?.tax_regime), ingresos: catalogo('ingresos'), gastos: catalogo('gastos'),
    rendimientoAnterior: rendimiento ? rendimiento.importe : null, amortizacionAnual, bienes, anioEnCurso, personal, existencias, presentados,
    renta: rf.error ? null : referenciaDeFila(rf.data as Fila | null, cent),
  }
}

/** El 303 presentado (1T–4T, primera presentación) de un ejercicio: sus casillas en céntimos, por trimestre. */
async function leerPresentados303(srv: Srv, accountId: string, companyId: string, ejercicio: number): Promise<Map<number, Casillas303>> {
  const { data, error } = await srv.from('tax_return').select('id, period').eq('account_id', accountId).eq('company_id', companyId).eq('form_code', '303')
    .eq('fiscal_year', ejercicio).eq('sequence', 1).in('status', ESTADOS_PRESENTADO_303)
  if (error) throw new Error('No se han podido leer los 303 presentados.')
  const retornos = ((data ?? []) as Fila[]).filter((r) => /^[1-4]T$/.test(String(r.period)))
  const cajas = await porTrozos(retornos.map((r) => String(r.id)), 'las casillas de los 303 presentados', (trozo) => (a, b) => srv.from('tax_return_box')
    .select('tax_return_id, box, value').eq('account_id', accountId).in('tax_return_id', trozo).not('value', 'is', null).order('tax_return_id').order('box').range(a, b))
  const out = new Map<number, Casillas303>()
  for (const r of retornos) {
    const q = Number(String(r.period)[0])
    const c: Casillas303 = out.get(q) ?? {}
    for (const b of cajas) if (String(b.tax_return_id) === String(r.id)) c[String(b.box)] = (c[String(b.box)] ?? 0) + cent(b.value)
    out.set(q, c)
  }
  return out
}

export interface EntradaCasillas {
  srv: Srv
  accountId: string
  companyId: string
  ejercicios: readonly number[]
  /** Hoy en Madrid (AAAA-MM-DD): los trimestres que aún no han empezado no se cuadran. */
  hoy: string
  sumied: readonly DocCuadre[]
  erp10: readonly DocCuadre[]
  presentados130: readonly Fila[]
  actividadPorDefectoId: string | null
  actividadesIds: readonly string[]
  /** El día de alta de cada actividad (para el rendimiento del año anterior). */
  inicios: readonly (string | null)[]
  /** Lanza «Se acabó el tiempo» si la pasada se pasa de su límite. */
  hayTiempo: (donde: string) => void
}

/** PRO1 · Lo que dice conta_prorrata_de, para las casillas de ERP10; null si no aplica. */
export function prorrataDe(x: unknown): Prorrata303 | null {
  const p = x as { aplica?: boolean; tipo?: string; provisional?: unknown; definitiva?: unknown } | null
  if (!p?.aplica || p.provisional == null) return null
  return { tipo: p.tipo === 'E' ? 'E' : 'G', provisional: Number(p.provisional), definitiva: p.definitiva == null ? null : Number(p.definitiva) }
}

/** Las diferencias de casilla (nivel 2) y los trimestres presentados del 303 («ejercicio-trimestre»), con los recuentos de casillas miradas. */
export async function cuadrarCasillas(e: EntradaCasillas): Promise<{ difs: DiferenciaCuadre[]; presentados303: Set<string>; casillas303: number; casillas130: number }> {
  const difs: DiferenciaCuadre[] = []
  const presentados303 = new Set<string>()
  let casillas303 = 0, casillas130 = 0
  const anioEnCurso = Number(e.hoy.slice(0, 4))
  for (const ej of e.ejercicios) {
    const datos = await leerDatos130(e.srv, e.accountId, e.companyId, ej, e.presentados130, e.actividadPorDefectoId, e.actividadesIds, e.inicios, anioEnCurso)
    const p303 = await leerPresentados303(e.srv, e.accountId, e.companyId, ej)
    for (const q of p303.keys()) presentados303.add(`${ej}-${q}`)
    // El 130 mira todos los documentos leídos (no solo los del ejercicio): un gasto movido de año por su fecha del 130 cuenta donde la pantalla lo cuenta.
    const sumied = e.sumied, erp10 = e.erp10
    const emit10 = erp10.filter((d) => d.libro === 'emitida' && d.ejercicio === ej), rec10 = erp10.filter((d) => d.libro === 'recibida' && d.ejercicio === ej)
    const compras = datos.bienes.filter((b) => b.facturaCompra && b.fechaCompra).map((b) => ({ factura: facturaDe(numeroFacturaErp10(b.facturaCompra as string)), fecha: b.fechaCompra as string }))
    const trimestres = ([1, 2, 3, 4] as Trimestre[]).filter((q) => `${ej}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01` <= e.hoy)
    // PRO1 · La prorrata de la empresa ese año (sin ella, todo como siempre).
    const pr = await e.srv.rpc('conta_prorrata_de', { p_company: e.companyId, p_year: ej, p_con_ventas: false })
    if (pr.error) throw new Error(`No se ha podido leer la prorrata del ${ej}: ${pr.error.message}.`)
    const prorrata = prorrataDe(pr.data)
    e.hayTiempo(`antes de las casillas del ${ej}`)
    // 20/12: de uno en uno, no en paralelo. Con la base cargada, los 4 «303 desde el libro» a la vez pasaban del límite de 8 s de cada
    // petición (el cuadre del 22 caía siempre en «canceling statement due to statement timeout»); solos tardan ~1 s cada uno.
    const hechos: { d: DiferenciaCuadre[]; n303: number }[] = []
    // CAJ1 · Las facturas de un proveedor en criterio de caja y lo que Sumied deduce de ellas en cada trimestre (ERP10 no da su fecha de pago).
    const claves = new Set<string>(), deducido = new Map<number, Casillas303>()
    for (const q of trimestres) hechos.push(await (async () => {
      // 303
      // 21/12: con la base ocupada (crons, semáforo, PDF) un trimestre pasó de los 8 s y el «Cuadrar ahora» de Anny cayó entero. Hasta 3
      // intentos, separados 1 y 2 s; si los tres fallan, «no se pudo» como antes.
      let data: unknown = null, error: { message?: string } | null = null
      for (let intento = 0; intento < 3; intento++) {
        if (intento > 0) { e.hayTiempo(`303 de Sumied ${ej} ${q}T (reintento)`); await new Promise((r) => setTimeout(r, intento * 1000)) }
        const r = await e.srv.rpc('conta_impuesto_303_desde_libro', { p_company: e.companyId, p_year: ej, p_period: `${q}T` })
        data = r.data; error = r.error
        if (!error && data && typeof data === 'object') break
      }
      if (error || !data || typeof data !== 'object') throw new Error(`No se ha podido leer el 303 de Sumied (${ej} ${q}T): ${error?.message ?? 'sin datos'}.`)
      const dl = data as { casillas?: Record<string, unknown>; caja?: Record<string, unknown>; caja_claves?: string[] } & Record<string, unknown>
      for (const k of dl.caja_claves ?? []) claves.add(k)
      deducido.set(q, Object.fromEntries(Object.entries(dl.caja ?? {}).map(([k, v]) => [k, cent(v)])))
      const s303: Casillas303 = {}
      for (const [k, v] of Object.entries(dl.casillas ?? {})) { const c = cent(v); if (c !== 0) s303[k] = c }
      const s303t = { ...conTotales303(s303), '27': cent(dl['27']), '45': cent(dl['45']), '46': cent(dl['46']) }
      const e303 = casillas303SegunErp10(emit10, rec10, ej, q, p303, compras, prorrata, { claves, deducido })
      // 130
      const c130 = (docs: readonly DocCuadre[]) => casillas130De(docs, datos, ej, q) as unknown as Record<string, number>
      return {
        d: [...compararCasillas('modelo303', ej, q, s303t, e303), ...compararCasillas('modelo130', ej, q, c130(sumied), c130(erp10))],
        n303: new Set([...Object.keys(s303t), ...Object.keys(e303)]).size,
      }
    })())
    e.hayTiempo(`casillas del ${ej}`)
    for (const h of hechos) { difs.push(...h.d); casillas303 += h.n303; casillas130 += 19 }
  }
  return { difs, presentados303, casillas303, casillas130 }
}
