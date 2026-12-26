// supabase/functions/_shared/erp10CuadreSumied.ts
//
// CN2a (18/12) · EL LADO SUMIED DEL CUADRE NOCTURNO, para las EMITIDAS. Decisión del coordinador (18/12): se compara ERP10 contra el
// LIBRO de Sumied —el mismo que alimenta el 303 y el 130, con el grupo puesto a mano, el repartido (GRP1) y la actividad (ACT1)—,
// NO contra lo que la salida mandó. Si la salida mandó otro grupo que el del libro, es una diferencia y sale en rojo.
//
// Dos partes:
//   · PURA (`docsEmitidasSumied`, `tramosDeFactura`): de lo leído de la base a la forma corta del cuadre (`DocCuadre`). El grupo sale
//     de `armarLibro` (el libro de verdad: una anotación por línea), el resto de la propia factura. Lo prueba
//     tests/conta/cuadre/erp10CuadreSumied.test.ts con datos inventados.
//   · LECTORA (`leerEmitidasSumied`): la base con el servicio. Es el mismo trabajo que `leerEmitidas` + `leerGruposPuestos` de
//     src/modules/conta/services/estimacionService.ts, que va con la sesión del navegador y no se puede llamar desde una función;
//     se repite aquí con las mismas tablas y columnas (deuda anotada: unirlas cuando el servicio del navegador acepte un cliente).
//
// Las que nacieron en Sumied (customer_invoice) y las traídas de ERP10 (conta_estimacion_emitida, IMP2). Su clave de ERP10
// (ejercicio, actividad, número): el vínculo SYN1 (conta_erp10_vinculo) o, en las traídas, su propia fila. Sin número de ERP10 no hay
// con qué emparejarla: sale como «sin_numero».
// TipoFactura y Clave340: lo que Sumied manda hoy (1 y 1, RECT1) en las que nacieron en Sumied; las traídas no los llevan (`sinMarcas`).
//
// Sin importes en ningún registro: aquí no se escribe nada en consola.

import { actividadPrincipal, cent as c100, armarLibro, limitesTrimestre, trimestreDe, type Anotacion, type ActividadLibro, type FacturaParaLibro, type Grupo, type GrupoPuesto, type LineaGuardada, type ReglasGrupo } from './estimacion/libro.ts'
import type { ContextoActividad } from './estimacion/actividad.ts'
import { gruposRepartidos } from './erp10EstimacionTraer.ts'
import { facturaDe, nifLimpio, ordenarTramos, type DocCuadre, type TramoCorto } from './erp10Cuadre.ts'
import { aModoSalida, numeroLibro, type FacturaLibro, type ModoSalida } from './erp10LibroIngresos.ts'
import { facturasDelMes, todas, txt, type Fila } from './erp10LibroLeer.ts'


// ── Pura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Los tramos de I.V.A. de una factura de Sumied (céntimos; el % en centésimas), con el recargo de equivalencia como en la salida. */
export function tramosDeFactura(f: FacturaLibro): TramoCorto[] {
  const conRecargo = c100(f.recargo) !== 0
  const m = new Map<number, { base: number; cuota: number; rp: number }>()
  for (const l of f.lineas) {
    const pct = Number(l.ivaPct)
    const x = m.get(pct) ?? { base: 0, cuota: 0, rp: 0 }
    x.base += c100(l.base); x.cuota += c100(l.cuota)
    const rp = conRecargo ? Number(l.recargoPct ?? 0) : 0
    if (rp) x.rp = rp
    m.set(pct, x)
  }
  const ts: TramoCorto[] = [...m].map(([pct, x]) => ({ base: x.base, pct: Math.round(pct * 100), cuota: x.cuota, recargo: x.rp ? Math.round((x.base * x.rp) / 100) : 0 }))
  // El recargo de la factura es el que vale: el céntimo de redondeo va al primer tramo que lo lleva (como la salida).
  const dif = c100(f.recargo) - ts.reduce((s, t) => s + t.recargo, 0)
  const primero = ts.find((t) => t.recargo !== 0)
  if (conRecargo && dif !== 0 && primero) primero.recargo += dif
  return ordenarTramos(ts)
}

/** La retención de una factura de Sumied: la base de las líneas que la llevan, su % y la cuota de la factura. */
export function retencionDeFactura(f: FacturaLibro): DocCuadre['retencion'] {
  let base = 0
  let pct: number | null = null
  for (const l of f.lineas) if (l.retencionPct != null) { base += c100(l.base); pct ??= Number(l.retencionPct) }
  const cuota = c100(f.retencion)
  if (cuota === 0 && base === 0) return null
  return { base, pct: Math.round((pct ?? 0) * 100), cuota }
}

/** Una emitida de Sumied como la lee el libro (FacturaParaLibro). Igual que `leerEmitidas` del servicio del navegador. */
export function paraElLibro(f: FacturaLibro): FacturaParaLibro {
  return {
    id: f.id, fecha: f.fecha, numero: numeroLibro(f), serie: f.serie, tercero: f.nombre ?? '', nif: f.nif ?? '',
    base: c100(f.base), iva: c100(f.iva), retencion: c100(f.retencion), total: c100(f.total),
    concepto: f.lineas.map((l) => l.concepto).filter(Boolean).join(' · '),
    ivas: [...f.lineas.reduce((m, l) => {
      const x = m.get(l.ivaPct) ?? { pct: l.ivaPct, base: 0, cuota: 0 }
      x.base += c100(l.base); x.cuota += c100(l.cuota); m.set(l.ivaPct, x); return m
    }, new Map<number, { pct: number; base: number; cuota: number }>()).values()].sort((a, b) => b.pct - a.pct),
    retencionPct: f.lineas.find((l) => l.retencionPct != null)?.retencionPct ?? null,
    conceptos: f.lineas.map((l) => l.concepto).filter(Boolean), importada: f.importada === true,
    suplido: c100(f.suplidos),
  }
}

/** Una emitida traída de ERP10 (fila de conta_estimacion_emitida), como la lee el libro (IMP2). Igual que `leerEmitidasErp10`. */
export function traidaParaElLibro(f: Fila): FacturaParaLibro {
  const tramos = (Array.isArray(f.tramos) ? f.tramos : []) as { base?: number; pct?: number; cuota?: number }[]
  return {
    id: String(f.id), fecha: String(f.fecha), numero: txt(f.factura) ?? String(f.numero), serie: '', tercero: txt(f.cliente_nombre) ?? '', nif: txt(f.cliente_nif) ?? '',
    base: c100(f.base), iva: c100(f.iva), retencion: c100(f.retencion), total: c100(f.total), concepto: txt(f.concepto) ?? '',
    ivas: tramos.map((t) => ({ pct: Number(t.pct ?? 0), base: c100(t.base ?? 0), cuota: c100(t.cuota ?? 0) })).sort((a, b) => b.pct - a.pct),
    retencionPct: f.retencion_pct == null ? null : Number(f.retencion_pct),
    emitida: { origen: 'erp10' as const, erp10: { ejercicio: Number(f.ejercicio), actividad: Number(f.actividad_erp10), numero: Number(f.numero) } },
    ...(f.suplido_no_computa === true ? { suplidoFuera: c100(f.suplido) } : { suplido: c100(f.suplido) }),
    ...(f.iva_ingreso != null ? { ivaIngreso: c100(f.iva_ingreso) } : {}),   // VEN1
  }
}

export interface ClaveVinculo {
  ejercicio: number; actividad: number; numero: number; origen: 'sumied' | 'erp10'
  /** A1 · Lo que tiene ERP10 cuando no es lo de Sumied y no se puede corregir allí (las 57 de diciembre de Anny, 0/0). Sin él, lo de Sumied (1). */
  tipoFactura?: number; clave340?: number
}

export interface EntradaEmitidas {
  ejercicio: number
  facturas: readonly FacturaLibro[]
  /** Filas de conta_estimacion_emitida del ejercicio. */
  traidas: readonly Fila[]
  puestos: ReadonlyMap<string, GrupoPuesto>
  /** documento (customer_invoice.id) → su clave de ERP10, del vínculo SYN1 (solo los que tienen número). */
  vinculos: ReadonlyMap<string, ClaveVinculo>
  actividades: readonly ActividadLibro[]
  reglas: ReglasGrupo
  grupos: readonly Grupo[]
  /** La actividad de ERP10 de la empresa (la de la salida): para los documentos sin clave, que la llevan solo para identificarse. */
  actividadPorDefecto: number
}

/** Las emitidas de Sumied de un ejercicio en la forma corta del cuadre, con el grupo del libro (puesto a mano, GRP1, serie, actividad). */
export function docsEmitidasSumied(e: EntradaEmitidas): DocCuadre[] {
  const paraLibro = [...e.facturas.map(paraElLibro), ...e.traidas.map(traidaParaElLibro)]
  // El libro, como lo arma el 130: acumulado del 1 de enero al fin de cada trimestre, y de cada factura se toma lo del armado de SU
  // trimestre (la actividad propuesta depende del historial de lo que entra en el libro: con el año entero saldría otra).
  const anotaciones = new Map<string, Anotacion[]>()
  for (const t of [1, 2, 3, 4] as const) {
    const { hasta } = limitesTrimestre(e.ejercicio, t, 'acumulado')
    const libro = armarLibro({ tipo: 'ingresos', facturas: paraLibro.filter((f) => f.fecha <= hasta), otros: [], puestos: e.puestos, actividades: e.actividades, reglas: e.reglas, grupos: e.grupos })
    for (const a of libro.anotaciones) {
      if (trimestreDe(a.fecha) !== t) continue
      const k = a.id.split('#')[0]
      anotaciones.set(k, [...(anotaciones.get(k) ?? []), a])
    }
  }
  const gruposDe = (id: string): Pick<DocCuadre, 'grupo' | 'grupos'> => {
    const as = anotaciones.get(id) ?? []
    const conImporte = as.filter((a) => a.base !== 0)
    const rep = gruposRepartidos(as.map((a) => ({ g: a.grupo, imp: a.base / 100 })))
    return {
      grupo: conImporte[0]?.grupo ?? as[0]?.grupo ?? null,
      ...(rep ? { grupos: rep.map((r) => ({ grupo: r.grupo, importe: c100(r.importe) })).sort((a, b) => a.grupo.localeCompare(b.grupo)) } : {}),
    }
  }
  const out: DocCuadre[] = []
  for (const f of e.facturas) {
    const k = e.vinculos.get(f.id)
    const ret = retencionDeFactura(f)
    out.push({
      libro: 'emitida', ejercicio: k?.ejercicio ?? Number(f.fecha.slice(0, 4)), actividad: k?.actividad ?? e.actividadPorDefecto, numero: k?.numero ?? null,
      fecha: f.fecha, nif: nifLimpio(f.nif), factura: facturaDe(numeroLibro(f)), tramos: tramosDeFactura(f), retencion: ret, total: c100(f.total),
      suplido: paraElLibro(f).suplido ?? 0, ...gruposDe(f.id), tipoFactura: k?.tipoFactura ?? 1, clave340: k?.clave340 ?? 1, ...(k?.origen === 'erp10' ? { sinMarcas: true } : {}), docId: f.id, origen: k?.origen ?? 'sumied',
    })
  }
  for (const t of e.traidas.filter((x) => Number(x.ejercicio) === e.ejercicio)) {
    const id = String(t.id)
    const f = traidaParaElLibro(t)
    const tramos = ordenarTramos(((Array.isArray(t.tramos) ? t.tramos : []) as { base?: number; pct?: number; cuota?: number; recargo?: number }[])
      .map((x) => ({ base: c100(x.base ?? 0), pct: Math.round(Number(x.pct ?? 0) * 100), cuota: c100(x.cuota ?? 0), recargo: c100(x.recargo ?? 0) })))
    const cuota = c100(t.retencion), pctRet = Math.round(Number(t.retencion_pct ?? 0) * 100)
    out.push({
      libro: 'emitida', ejercicio: Number(t.ejercicio), actividad: Number(t.actividad_erp10), numero: Number(t.numero),
      fecha: f.fecha, nif: nifLimpio(f.nif), factura: facturaDe(f.numero), tramos,
      // A1 · También la que lleva su % y 0 € (una anulada a 0 con el 15 %): ERP10 la lleva igual (deFilaErp10).
      retencion: cuota !== 0 || pctRet !== 0 ? { base: tramos.reduce((s, x) => s + x.base, 0), pct: pctRet, cuota } : null,
      total: c100(t.total), suplido: f.suplido ?? f.suplidoFuera ?? 0, ...(f.suplidoFuera ? { suplidoNoComputa: true as const } : {}), ...(f.ivaIngreso !== undefined ? { ivaIngreso: f.ivaIngreso } : {}), ...gruposDe(id), tipoFactura: null, clave340: null, sinMarcas: true, sinBaseRetencion: true, docId: id, origen: 'erp10',
    })
  }
  return out
}

// ── Lectora ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const COLUMNAS_TRAIDA = 'id, ejercicio, numero, factura, fecha, actividad_id, actividad_erp10, cliente_nombre, cliente_nif, grupo, concepto, tramos, base, iva, retencion_pct, retencion, total, cobro_fecha, cobro_importe, cobro_datos, creado_por_nombre, creado_en, suplido, suplido_no_computa, iva_ingreso'

// deno-lint-ignore no-explicit-any
type Srv = any

/** Los ids, de 100 en 100 (lo que cabe en la dirección de una petición), cada trozo por páginas. */
export async function porTrozos(ids: readonly string[], que: string, pedir: (trozo: string[]) => (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Fila[]> {
  const out: Fila[] = []
  for (let i = 0; i < ids.length; i += 100) out.push(...await todas(pedir(ids.slice(i, i + 100)) as Parameters<typeof todas>[0], que))
  return out
}

export const lineasDe = async (srv: Srv, accountId: string, companyId: string, por: 'grupo_id' | 'emitida_id', ids: readonly string[]): Promise<Map<string, LineaGuardada[]>> => {
  const fuera = new Map<string, LineaGuardada[]>()
  const filas = await porTrozos(ids, 'las líneas de las facturas guardadas', (trozo) => (a, b) => srv.from('conta_estimacion_linea')
    .select(`id, ${por}, posicion, grupo, concepto, base, iva, recargo, retencion`).eq('account_id', accountId).eq('company_id', companyId).in(por, trozo)
    .order(por).order('posicion').order('id').range(a, b))
  for (const x of filas) {
    const k = String(x[por])
    fuera.set(k, [...(fuera.get(k) ?? []), { grupo: String(x.grupo), concepto: txt(x.concepto), base: c100(x.base), iva: c100(x.iva), recargo: c100(x.recargo), retencion: c100(x.retencion) }])
  }
  return fuera
}

/** Lo que las emitidas de un ejercicio necesitan del libro (actividades, series, catálogo, grupos), de la base con el servicio. */
export async function leerReglasEmitidas(srv: Srv, accountId: string, companyId: string): Promise<{ modo: ModoSalida; actividades: ActividadLibro[]; reglas: ReglasGrupo; grupos: Grupo[] }> {
  const { data: mo, error: em } = await srv.from('conta_erp10_libro_ingresos').select('modo, actividad, grupos').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (em) throw new Error(`no se ha podido leer cómo lleva ERP10 la contabilidad: ${em.message}`)
  const modo = aModoSalida(mo)
  const { data: acts, error: ea } = await srv.from('company_activity').select('*').eq('account_id', accountId).eq('company_id', companyId).order('is_main', { ascending: false }).order('started_on')
  if (ea) throw new Error(`no se han podido leer las actividades: ${ea.message}`)
  const fichas = ((acts ?? []) as Fila[]).map((a) => ({
    id: String(a.id), numero: a.erp10_number == null ? null : Number(a.erp10_number), descripcion: String(a.description ?? ''),
    grupoIngresos: txt(a.income_group), grupoGastos: txt(a.expense_group), kind: String(a.kind ?? ''), principal: a.is_main === true, viva: !a.ended_on,
    inicio: txt(a.started_on), fin: txt(a.ended_on),
  }))
  const [ss, cs, gs] = await Promise.all([
    srv.from('invoice_series').select('code, actividad_id').eq('account_id', accountId).eq('company_id', companyId).not('actividad_id', 'is', null),
    srv.from('conta_servicio').select('nombre, actividad_id').eq('account_id', accountId).eq('company_id', companyId).not('actividad_id', 'is', null),
    srv.from('conta_grupo_estimacion').select('codigo, descripcion, tipo_oficial, casilla_130, no_computa').eq('tipo', 'ingresos').order('codigo'),
  ])
  for (const r of [ss, cs, gs]) if (r.error) throw new Error(`no se han podido leer las series, el catálogo o los grupos: ${r.error.message}`)
  const porSerie: Record<string, string> = {}
  for (const x of (ss.data ?? []) as Fila[]) if (txt(x.code)) porSerie[String(x.code).trim()] = String(x.actividad_id)
  const catalogo = ((cs.data ?? []) as Fila[]).filter((x) => txt(x.nombre)).map((x) => ({ nombre: String(x.nombre), actividadId: String(x.actividad_id) }))
  const contexto: ContextoActividad = { actividades: fichas, porSerie, catalogo }
  const principal = actividadPrincipal(fichas)
  const conNumero = principal && principal.numero == null && modo.actividad ? { ...principal, numero: Number(modo.actividad) } : principal
  return {
    modo, actividades: fichas,
    reglas: { porSerie: modo.grupos, actividadPorDefecto: conNumero, contexto },
    grupos: ((gs.data ?? []) as Fila[]).map((g) => ({ codigo: String(g.codigo), descripcion: String(g.descripcion ?? ''), tipoOficial: String(g.tipo_oficial ?? ''), casilla130: txt(g.casilla_130), noComputa: g.no_computa === true })),
  }
}

/**
 * ALT6 · La actividad de ERP10 con la que se cuadra una empresa. Con el libro de ingresos en su Salida a ERP10 (la de Anny), la que dice
 * ese libro. Sin ninguna fila de libro (el 22 y el 78, dados de alta desde ERP10: no emiten desde Sumied), la actividad principal viva
 * con su número de ERP10 (sin ninguna viva, la principal de baja: 20/12). Una fila que dice «plan general» (sociedad) o una fila sin actividad NO cuadra: null.
 */
export function actividadDelCuadre(ctx: { modo: ModoSalida; reglas: { actividadPorDefecto: { numero: number | null } | null } }): number | null {
  const m = ctx.modo
  if (m.modo === 'libro_ingresos') { const a = Number(m.actividad); return Number.isInteger(a) && a > 0 ? a : null }
  if (m.cambiadoEn != null || m.cambiadoPor != null) return null
  const n = ctx.reglas.actividadPorDefecto?.numero
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null
}

/** Las emitidas de Sumied de un ejercicio (nacidas aquí y traídas de ERP10), con lo guardado en los libros y su clave de ERP10. */
export async function leerEmitidasSumied(srv: Srv, accountId: string, companyId: string, ejercicio: number, ctx: { actividades: ActividadLibro[]; reglas: ReglasGrupo; grupos: Grupo[]; modo: ModoSalida }): Promise<DocCuadre[]> {
  const facturas: FacturaLibro[] = []
  for (let m = 1; m <= 12; m++) facturas.push(...await facturasDelMes(srv, accountId, companyId, `${ejercicio}-${String(m).padStart(2, '0')}-01`))
  const traidas = await todas((a, b) => srv.from('conta_estimacion_emitida').select(COLUMNAS_TRAIDA).eq('account_id', accountId).eq('company_id', companyId)
    .gte('fecha', `${ejercicio}-01-01`).lte('fecha', `${ejercicio}-12-31`).order('fecha').order('id').range(a, b), 'las emitidas traídas de ERP10')

  // Lo guardado en los libros: el grupo, la actividad y las líneas (GRP1) de las de Sumied; las traídas llevan lo suyo en su fila.
  const idsF = facturas.map((f) => f.id)
  const guardadas = await porTrozos(idsF, 'las facturas guardadas en los libros', (trozo) => (a, b) => srv.from('conta_estimacion_grupo')
    .select('id, documento_id, actividad_id, grupo, cambiado_por_nombre, cambiado_en, numero').eq('account_id', accountId).eq('company_id', companyId).eq('documento', 'emitida')
    .in('documento_id', trozo).order('id').range(a, b))
  const puestos = new Map<string, GrupoPuesto>(guardadas.map((x) => [String(x.documento_id), {
    grupo: String(x.grupo), actividadId: txt(x.actividad_id), quien: txt(x.cambiado_por_nombre), cuando: txt(x.cambiado_en), numero: x.numero == null ? null : Number(x.numero),
  } as GrupoPuesto]))
  const deGuardada = new Map(guardadas.filter((x) => txt(x.id)).map((x) => [String(x.id), String(x.documento_id)]))
  for (const [padre, ls] of await lineasDe(srv, accountId, companyId, 'grupo_id', [...deGuardada.keys()])) {
    const p = puestos.get(deGuardada.get(padre) ?? '')
    if (p) p.lineas = ls
  }
  for (const x of traidas) puestos.set(String(x.id), { grupo: String(x.grupo), actividadId: txt(x.actividad_id), quien: txt(x.creado_por_nombre), cuando: txt(x.creado_en), numero: Number(x.numero) })
  for (const [id, ls] of await lineasDe(srv, accountId, companyId, 'emitida_id', traidas.map((x) => String(x.id)))) {
    const p = puestos.get(id)
    if (p) p.lineas = ls
  }

  // Su clave de ERP10: el vínculo SYN1 (solo los que ya tienen número).
  const vs = await todas((a, b) => srv.from('conta_erp10_vinculo').select('doc_id, ejercicio, actividad, numero, origen, tipo_factura_erp10, clave340_erp10').eq('account_id', accountId).eq('company_id', companyId)
    .eq('modo', 'estimacion').eq('clase', 'emitida').eq('ejercicio', ejercicio).not('numero', 'is', null).not('actividad', 'is', null).order('id').range(a, b), 'los vínculos con ERP10')
  const vinculos = new Map<string, ClaveVinculo>(vs.map((v) => [String(v.doc_id), { ejercicio: Number(v.ejercicio), actividad: Number(v.actividad), numero: Number(v.numero), origen: v.origen === 'erp10' ? 'erp10' : 'sumied',
    ...(v.tipo_factura_erp10 != null ? { tipoFactura: Number(v.tipo_factura_erp10) } : {}), ...(v.clave340_erp10 != null ? { clave340: Number(v.clave340_erp10) } : {}) }]))

  return docsEmitidasSumied({
    ejercicio, facturas, traidas, puestos, vinculos, actividades: ctx.actividades, reglas: ctx.reglas, grupos: ctx.grupos,
    actividadPorDefecto: Number(ctx.modo.actividad) > 0 ? Number(ctx.modo.actividad) : 0,
  })
}

export { actividadPrincipal }
