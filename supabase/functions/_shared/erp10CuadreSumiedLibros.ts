// supabase/functions/_shared/erp10CuadreSumiedLibros.ts
//
// CN2b (19/12) · EL LADO SUMIED DEL CUADRE NOCTURNO para los otros tres libros: RECIBIDAS, OTROS GASTOS y OTROS INGRESOS. Como en las
// emitidas (erp10CuadreSumied.ts), se compara ERP10 contra el LIBRO de Sumied —lo que suman el 303 y el 130—, no contra lo que se mandó.
// REGLA 1 de Julio: al céntimo y sin «diferencias explicadas»; solo se comparan los campos que los DOS lados guardan de verdad.
//
// RECIBIDAS. Entran las del libro de gastos: las GUARDADAS (conta_estimacion_grupo, documento 'recibida'); las propuestas sin guardar no
// son anotaciones del libro (armarLibro) y no se comparan. De cada una:
//   · fecha, N.I.F. (el de la factura o, sin él, el del proveedor, como el libro) y n.º de factura con los 20 caracteres que van a ERP10
//     (numeroFacturaErp10, SYN2c);
//   · tramos de supplier_invoice_tax (base, % y cuota), con el signo del libro: un abono RESTA (ABO1, conSignoDeAbono);
//   · el recargo, por FACTURA (supplier_invoice.surcharge_total): las traídas de ERP10 no lo reparten por tramos;
//   · si la base o la cuota del libro (tax_base_total / tax_total, lo que suma el 303) no son la suma de esos tramos, también ellas
//     («base_total», «cuota_total»), frente a la suma de los tramos de ERP10;
//   · la retención: la cuota siempre; la base solo si Sumied la guarda (withholding_base); el % del tipo de retención guardado o, sin él,
//     cuota ÷ base como lo manda la salida; si no hay de dónde sacarlo, el % no se compara;
//   · el total; el grupo (y el reparto GRP1, partesDeFactura, como el libro);
//   · el TipoFactura: el que usa el 303 de Sumied (conta_impuesto_303_apuntes, IVA1b y CUA1): 1 si no es autoliquidada; si lo es, 5 o 7
//     según su propio TipoFactura de ERP10 (conta_estimacion_erp10_tipo), o el de la última recibida de ERP10 del mismo N.I.F., o el país.
// OTROS (gastos e ingresos, conta_otro_movimiento): fecha, importe (la suma de sus líneas), grupo (y su reparto) y, en los gastos, el
// N.I.F. En los ingresos el N.I.F. NO se compara: ERP10 no lo documenta (CN0) y deFilaErp10 lo deja vacío.
// La clave de ERP10: el vínculo SYN1 (conta_erp10_vinculo) o, si no, lo traído (conta_estimacion_erp10). Sin clave: «sin_numero».
//
// Dos partes: PURA (`docsRecibidasSumied`, `docsOtrosSumied`, `tipoFacturaRecibida`), probada en tests/conta/cuadre/erp10CuadreSumiedLibros.test.ts
// con datos inventados; y LECTORA (`leerRecibidasSumied`, `leerOtrosSumied`), la base con el servicio. Nada en consola.

import { cent as c100, conSignoDeAbono, partesDeFactura, repartida, type ActividadLibro, type GrupoPuesto } from './estimacion/libro.ts'
import { gruposRepartidos } from './erp10EstimacionTraer.ts'
import { facturaDe, nifLimpio, ordenarTramos, type DocCuadre, type LibroCuadre, type TramoCorto } from './erp10Cuadre.ts'
import { fechaGasto130, fechaRecibida130 } from './estimacion/modelo130.ts'
import { numeroFacturaErp10 } from './erp10RecibidaApi.ts'
import { ivaAlGasto } from './erp10RecibidasLeer.ts'
import { lineasDe, porTrozos, type ClaveVinculo } from './erp10CuadreSumied.ts'
import { todas, txt, type Fila } from './erp10LibroLeer.ts'

// ── Pura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const UE = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'GR', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI'])

/** Una recibida de ERP10 autoliquidada (TipoFactura 5 o 7) ya traída a Sumied: su documento, el N.I.F. de la factura y su fecha. */
export interface AutoliquidadaErp10 { documentoId: string; nif: string | null; fecha: string | null; tipo: 5 | 7 }

/**
 * El TipoFactura de una recibida de Sumied, el que usa su 303 (conta_impuesto_303_apuntes): autoliquidada = hay cuota y el total es la
 * base menos la retención (diferencia de menos de 2 céntimos). Si no, 1. Si lo es: su propio TipoFactura de ERP10 (5 o 7); si no, el de la
 * última por fecha de las traídas de ERP10 con el MISMO N.I.F. de factura; si no, por las dos letras del N.I.F. (UE → 5; si no, 7).
 */
export function tipoFacturaRecibida(f: Fila, autoliquidadas: readonly AutoliquidadaErp10[], propios?: ReadonlyMap<string, number>): number {
  const auto = c100(f.tax_total) !== 0 && Math.abs(c100(f.grand_total) - (c100(f.tax_base_total) - c100(f.withholding_amount))) < 2
  // ALT8/ALT8d · El TipoFactura guardado de la traída: sin cuota no entra en el 303 y vale el suyo; con cuota, el 303 de Sumied lo sigue
  // como ERP10 (1 normal, 3/5 intra, 7 ISP). Sin él (u otro), lo que hace el 303 por los totales, el N.I.F. y el país.
  const suyo = propios?.get(String(f.id))
  if (suyo != null && c100(f.tax_total) === 0) return suyo
  // A1 (21/12) · Un TipoFactura de ERP10 que el 303 no distingue (p. ej. el 6): es una marca de ERP10 y Sumied la lleva tal cual (el 303 de
  // Sumied la trata como interior, igual que ERP10: sus casillas ya cuadran). Antes salía 1 frente al 6 de ERP10 (Anny n.º 19 de 2025, Orrat n.º 61).
  if (suyo != null && suyo !== 1 && suyo !== 3 && suyo !== 5 && suyo !== 7) return suyo
  // ALT8d (303 4T 2025 del 22 y 2T 2026 del 462): el 303 de Sumied sigue el TipoFactura guardado como ERP10: 1 normal, 3/5 intra, 7 ISP.
  if (suyo === 1 || suyo === 3 || suyo === 5 || suyo === 7) return suyo
  if (!auto) return 1
  const id = String(f.id)
  const nif = typeof f.issuer_tax_id === 'string' ? f.issuer_tax_id : null
  const propia = autoliquidadas.find((a) => a.documentoId === id)
  const delNif = nif && nif.trim()
    ? autoliquidadas.filter((a) => a.nif === nif).sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || (a.fecha == null ? 1 : 0) - (b.fecha == null ? 1 : 0))[0]
    : undefined
  const t = (propia ?? delNif)?.tipo
  const dos = (nif ?? '').slice(0, 2).toUpperCase()
  const pais = /^[A-Z]{2}$/.test(dos) ? dos : 'ES'
  return t === 5 || t === 7 ? t : UE.has(pais) ? 5 : 7
}

export interface EntradaRecibidas {
  ejercicio: number
  /** Filas de supplier_invoice (vivas o no: aquí se quitan las descartadas y anuladas). */
  facturas: readonly Fila[]
  /** supplier_invoice.id → sus filas de supplier_invoice_tax. */
  tramos: ReadonlyMap<string, readonly Fila[]>
  /** Las guardadas en el libro de gastos (con sus líneas GRP1). Las que no están aquí no son del libro. */
  puestos: ReadonlyMap<string, GrupoPuesto>
  /** documento → su clave de ERP10 (vínculo SYN1 o lo traído). */
  claves: ReadonlyMap<string, ClaveVinculo>
  /** supplier.id → su N.I.F. (para la que no lo lleva en la factura). */
  nifProveedor: ReadonlyMap<string, string>
  /** withholding_rate.id → su % (21, 15…). */
  pctRetencion: ReadonlyMap<string, number>
  autoliquidadas: readonly AutoliquidadaErp10[]
  /** ALT8 · documento → su TipoFactura de ERP10 guardado al traerla (todos los valores). */
  tiposPropios?: ReadonlyMap<string, number>
  /** REQ3 · Por documento traído de ERP10: su marca de recargo y lo que ERP10 lleva al gasto si no es la base (en euros). */
  marcas?: ReadonlyMap<string, { recargoEq: boolean; prorrata?: boolean; criterioCaja?: boolean; gasto: number | null; ivaGasto?: number | null }>
  /** A1 · Las que ERP10 guarda SIN N.I.F. (2025 de Anny, no se tocan allí: Julio 21/12): el cuadre las lee sin N.I.F., como ERP10. */
  sinNifErp10?: ReadonlySet<string>
  actividades: readonly ActividadLibro[]
  actividadPorDefecto: number
  /** CN3b · Para la fecha con la que cuenta en el 130: lo presentado («ejercicio-trimestre» → presentado_en) y el primer guardado de cada recibida. */
  para130?: Para130
}

/** CN3b · Lo que hace falta para la fecha de un gasto en el 130 (como la pantalla: fechaRecibida130 / fechaGasto130). */
export interface Para130 { presentados: ReadonlyMap<string, string>; llegadas: ReadonlyMap<string, string> }

const fechaDe = (f: Fila): string => (txt(f.invoice_date) ?? String(f.created_at ?? '').slice(0, 10))
const vivo = (f: Fila) => !f.discarded_at && f.status !== 'anulada' && f.status !== 'descartada'

/** El grupo (y el reparto GRP1) de lo guardado en el libro, con el signo del libro: lo mismo que anota armarLibro. */
function gruposDelLibro(p: GrupoPuesto, base: number, total: number): Pick<DocCuadre, 'grupo' | 'grupos'> {
  if (!repartida(p)) return { grupo: p.grupo }
  const partes = partesDeFactura({ base, total }, p.lineas ?? [])
  const rep = gruposRepartidos(partes.map((x) => ({ g: x.linea.grupo, imp: x.base / 100 })))
  return {
    grupo: partes.find((x) => x.base !== 0)?.linea.grupo ?? p.grupo,
    ...(rep ? { grupos: rep.map((r) => ({ grupo: r.grupo, importe: c100(r.importe) })).sort((a, b) => a.grupo.localeCompare(b.grupo)) } : {}),
  }
}

/** Las recibidas del libro de gastos de un ejercicio en la forma corta del cuadre. */
export function docsRecibidasSumied(e: EntradaRecibidas): DocCuadre[] {
  const numeroAct = new Map(e.actividades.map((a) => [a.id, a.numero]))
  const out: DocCuadre[] = []
  for (const f of e.facturas) {
    const id = String(f.id)
    const p = e.puestos.get(id)
    if (!p || !vivo(f)) continue
    const k = e.claves.get(id)
    const fecha = fechaDe(f)
    const ejercicio = k?.ejercicio ?? Number(fecha.slice(0, 4))
    if (ejercicio !== e.ejercicio) continue
    const abono = f.doc_kind === 'credit_note'
    const s = (x: unknown) => conSignoDeAbono(abono, c100(x as number | string | null | undefined))
    // ABO2 · En un abono con tramos de los dos signos (una factura y su devolución en el mismo papel), se les da la vuelta a todos o a ninguno: con s(), los dos restarían.
    const vuelta = abono && c100((f.grand_total || f.tax_base_total) as number | string | null | undefined) > 0 ? -1 : 1
    const ts: TramoCorto[] = (e.tramos.get(id) ?? []).map((t) => ({
      base: vuelta * c100(t.base as number) || 0, pct: Math.round(Number(t.vat_pct ?? 0) * 100), cuota: vuelta * c100(t.vat_amount as number) || 0, recargo: 0,
    }))
    const recargo = s(f.surcharge_total)
    if (recargo !== 0) { if (ts.length) ts[0].recargo = recargo; else ts.push({ base: 0, pct: 0, cuota: 0, recargo }) }
    const base = s(f.tax_base_total), cuota = s(f.tax_total)
    const sumaBase = ts.reduce((x, t) => x + t.base, 0), sumaCuota = ts.reduce((x, t) => x + t.cuota, 0)
    // La retención: la cuota siempre; la base solo si se guarda; el % del tipo guardado o cuota ÷ base (como la salida).
    const ret = s(f.withholding_amount)
    const conBase = f.withholding_base != null && f.withholding_base !== ''
    const baseRet = conBase ? s(f.withholding_base) : 0
    const pctTipo = f.withholding_rate_id ? e.pctRetencion.get(String(f.withholding_rate_id)) : undefined
    const pct = pctTipo != null ? Math.round(pctTipo * 100) : conBase && baseRet !== 0 ? Math.round((Math.abs(ret) / Math.abs(baseRet)) * 10000) : null
    // REV2 · La nacida en Sumied cuyo I.V.A. no se deduce: su base y su I.V.A. van al gasto, como el grupo 19 de ERP10. De la leída de ERP10 manda su marca (COM1).
    const nacida = !e.marcas?.has(id) && ivaAlGasto(f)
    const nif = e.sinNifErp10?.has(id) ? null : txt(f.issuer_tax_id) ?? (f.supplier_id ? e.nifProveedor.get(String(f.supplier_id)) ?? null : null)
    out.push({
      libro: 'recibida', ejercicio, actividad: k?.actividad ?? (p.actividadId ? numeroAct.get(p.actividadId) : undefined) ?? e.actividadPorDefecto,
      numero: k?.numero ?? null, fecha, nif: nifLimpio(nif), factura: facturaDe(numeroFacturaErp10(String(f.invoice_number ?? ''))),
      tramos: ordenarTramos(ts),
      // ALT8 · También la de su tipo y 0 € (la retención con % y sin cuota de ERP10).
      retencion: ret !== 0 || pctTipo != null ? { base: baseRet, pct: pct ?? 0, cuota: ret } : null,
      ...((ret !== 0 || pctTipo != null) && !conBase ? { sinBaseRetencion: true } : {}),
      ...(ret !== 0 && pct == null ? { sinPctRetencion: true } : {}),
      ...(base !== sumaBase || cuota !== sumaCuota ? { totalesLibro: { base, cuota } } : {}),
      total: s(f.grand_total), ...gruposDelLibro(p, base, s(f.grand_total)),
      ...(e.para130 ? { fecha130: fechaRecibida130({ fecha, llegada: txt(f.created_at)?.slice(0, 10) ?? null, erp10: k?.origen === 'erp10', guardadaPrimeroEn: e.para130.llegadas.get(id) ?? null }, e.para130.presentados).fecha } : {}),
      tipoFactura: tipoFacturaRecibida(f, e.autoliquidadas, e.tiposPropios), clave340: null,
      // REQ3 · La marca de recargo y lo que va al gasto, los de ERP10 guardados al traerla.
      ...(e.marcas?.get(id)?.recargoEq ? { recargoEq: true } : {}),
      // PRO1 · La de prorrata: la de ERP10 o la casilla «Prorrata I.V.A.» de Sumied.
      ...(e.marcas?.get(id)?.prorrata || f.vat_prorrata === true ? { prorrata: true } : {}),
      ...(e.marcas?.get(id)?.criterioCaja ? { criterioCaja: true } : {}),   // CAJ1
      ...(e.marcas?.get(id)?.gasto != null ? { gasto: s(Math.abs(e.marcas.get(id)!.gasto!)) } : {}),
      ...(e.marcas?.get(id)?.ivaGasto != null ? { ivaGasto: s(e.marcas.get(id)!.ivaGasto!) } : {}),   // COM1; VEN1: con su signo
      ...(nacida ? { gasto: base + cuota + recargo, ivaGasto: cuota + recargo } : {}),
      docId: id, origen: k?.origen ?? 'sumied',
    })
  }
  return out
}

export interface EntradaOtros {
  ejercicio: number
  tipo: 'gasto' | 'ingreso'
  /** Filas de conta_otro_movimiento de ese tipo. */
  movimientos: readonly Fila[]
  /** movimiento → sus líneas (grupo, importe), en orden. */
  lineas: ReadonlyMap<string, readonly Fila[]>
  claves: ReadonlyMap<string, ClaveVinculo>
  actividades: readonly ActividadLibro[]
  actividadPorDefecto: number
  para130?: Para130
}

/** Los otros gastos o ingresos de un ejercicio en la forma corta: uno por movimiento, su importe = la suma de sus líneas. */
export function docsOtrosSumied(e: EntradaOtros): DocCuadre[] {
  const libro: LibroCuadre = e.tipo === 'gasto' ? 'otro_gasto' : 'otro_ingreso'
  const numeroAct = new Map(e.actividades.map((a) => [a.id, a.numero]))
  const out: DocCuadre[] = []
  for (const m of e.movimientos) {
    if (m.tipo !== e.tipo) continue
    const id = String(m.id)
    const k = e.claves.get(id)
    const ejercicio = k?.ejercicio ?? Number(m.ejercicio)
    if (ejercicio !== e.ejercicio) continue
    const ls = e.lineas.get(id) ?? []
    const rep = gruposRepartidos(ls.map((l) => ({ g: txt(l.grupo), imp: Number(l.importe ?? 0) })))
    const primera = ls.find((l) => c100(l.importe) !== 0) ?? ls[0]
    out.push({
      libro, ejercicio, actividad: k?.actividad ?? (m.actividad_id ? numeroAct.get(String(m.actividad_id)) : undefined) ?? e.actividadPorDefecto,
      numero: k?.numero ?? null, fecha: txt(m.fecha), nif: e.tipo === 'gasto' ? nifLimpio(m.tercero_nif) : '', factura: '', tramos: [], retencion: null,
      total: ls.reduce((s, l) => s + c100(l.importe), 0), grupo: primera ? txt(primera.grupo) : null,
      ...(rep ? { grupos: rep.map((r) => ({ grupo: r.grupo, importe: c100(r.importe) })).sort((a, b) => a.grupo.localeCompare(b.grupo)) } : {}),
      tipoFactura: null, clave340: null, docId: id, origen: k?.origen ?? 'sumied',
      ...(e.para130 && e.tipo === 'gasto' && txt(m.fecha)
        ? { fecha130: k?.origen === 'erp10' ? txt(m.fecha) as string : fechaGasto130(txt(m.fecha) as string, txt(m.creado_en), e.para130.presentados).fecha } : {}),
    })
  }
  return out
}

// ── Lectora ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any

/**
 * Las claves de ERP10 de una clase de documento (ejercicios ej−1 a ej+1: un documento fechado un año puede estar en el ejercicio de
 * ERP10 del de al lado): primero lo traído (conta_estimacion_erp10), encima el vínculo SYN1, que manda.
 */
async function leerClaves(srv: Srv, accountId: string, companyId: string, clase: 'recibida' | 'otro_gasto' | 'otro_ingreso', ej: number): Promise<Map<string, ClaveVinculo>> {
  const [traidas, vs] = await Promise.all([
    todas((a, b) => srv.from('conta_estimacion_erp10').select('documento_id, ejercicio, actividad, numero').eq('account_id', accountId).eq('company_id', companyId)
      .eq('tipo', clase).gte('ejercicio', ej - 1).lte('ejercicio', ej + 1).order('id').range(a, b), 'lo traído de ERP10'),
    todas((a, b) => srv.from('conta_erp10_vinculo').select('doc_id, ejercicio, actividad, numero, origen').eq('account_id', accountId).eq('company_id', companyId)
      .eq('modo', 'estimacion').eq('clase', clase).gte('ejercicio', ej - 1).lte('ejercicio', ej + 1).not('numero', 'is', null).not('actividad', 'is', null).order('id').range(a, b), 'los vínculos con ERP10'),
  ])
  const m = new Map<string, ClaveVinculo>()
  for (const t of traidas) m.set(String(t.documento_id), { ejercicio: Number(t.ejercicio), actividad: Number(t.actividad), numero: Number(t.numero), origen: 'erp10' })
  for (const v of vs) m.set(String(v.doc_id), { ejercicio: Number(v.ejercicio), actividad: Number(v.actividad), numero: Number(v.numero), origen: v.origen === 'erp10' ? 'erp10' : 'sumied' })
  return m
}

const COLUMNAS_RECIBIDA = 'id, status, doc_kind, invoice_number, invoice_date, created_at, issuer_tax_id, supplier_id, tax_base_total, tax_total, surcharge_total, grand_total, withholding_amount, withholding_base, withholding_rate_id, discarded_at, vat_prorrata, vat_non_deductible, vat_non_deductible_reason'

/** Las recibidas del libro de gastos de un ejercicio (nacidas aquí y traídas de ERP10), con su clave de ERP10. */
export async function leerRecibidasSumied(srv: Srv, accountId: string, companyId: string, ejercicio: number, ctx: { actividades: ActividadLibro[]; actividadPorDefecto: number; para130?: Para130 }): Promise<DocCuadre[]> {
  const desde = `${ejercicio - 1}-01-01`, hasta = `${ejercicio + 1}-12-31`
  const q = () => srv.from('supplier_invoice').select(COLUMNAS_RECIBIDA).eq('account_id', accountId).eq('company_id', companyId)
  const [conFecha, sinFecha, claves] = await Promise.all([
    todas((a, b) => q().gte('invoice_date', desde).lte('invoice_date', hasta).order('id').range(a, b), 'las facturas recibidas'),
    todas((a, b) => q().is('invoice_date', null).gte('created_at', `${desde}T00:00:00`).lte('created_at', `${hasta}T23:59:59`).order('id').range(a, b), 'las recibidas sin fecha'),
    leerClaves(srv, accountId, companyId, 'recibida', ejercicio),
  ])
  const facturas = [...new Map([...conFecha, ...sinFecha].map((f) => [String(f.id), f])).values()]
  const ids = facturas.map((f) => String(f.id))
  if (!ids.length) return []

  // Lo guardado en el libro de gastos y sus líneas (GRP1).
  const guardadas = await porTrozos(ids, 'las recibidas guardadas en los libros', (trozo) => (a, b) => srv.from('conta_estimacion_grupo')
    .select('id, documento_id, actividad_id, grupo, numero').eq('account_id', accountId).eq('company_id', companyId).eq('documento', 'recibida')
    .in('documento_id', trozo).order('id').range(a, b))
  const puestos = new Map<string, GrupoPuesto>(guardadas.map((x) => [String(x.documento_id), { grupo: String(x.grupo), actividadId: txt(x.actividad_id), quien: null, numero: x.numero == null ? null : Number(x.numero) }]))
  const deGuardada = new Map(guardadas.map((x) => [String(x.id), String(x.documento_id)]))
  for (const [padre, ls] of await lineasDe(srv, accountId, companyId, 'grupo_id', [...deGuardada.keys()])) {
    const p = puestos.get(deGuardada.get(padre) ?? '')
    if (p) p.lineas = ls
  }
  const delLibro = ids.filter((id) => puestos.has(id))

  const provIds = [...new Set(facturas.map((f) => txt(f.supplier_id)).filter((x): x is string => !!x))]
  const tiposRet = [...new Set(facturas.map((f) => txt(f.withholding_rate_id)).filter((x): x is string => !!x))]
  const [impuestos, provs, rets] = await Promise.all([
    porTrozos(delLibro, 'los tipos de I.V.A. de las recibidas', (trozo) => (a, b) => srv.from('supplier_invoice_tax')
      .select('id, supplier_invoice_id, vat_pct, base, vat_amount').eq('account_id', accountId).in('supplier_invoice_id', trozo).order('id').range(a, b)),
    porTrozos(provIds, 'los proveedores', (trozo) => (a, b) => srv.from('supplier').select('id, tax_id').eq('account_id', accountId).in('id', trozo).order('id').range(a, b)),
    porTrozos(tiposRet, 'los tipos de retención', (trozo) => (a, b) => srv.from('withholding_rate').select('id, rate').in('id', trozo).order('id').range(a, b)),
  ])
  const tramos = new Map<string, Fila[]>()
  for (const t of impuestos) tramos.set(String(t.supplier_invoice_id), [...(tramos.get(String(t.supplier_invoice_id)) ?? []), t])

  // Las autoliquidadas traídas de ERP10 (todos los años, como el 303): su TipoFactura y el N.I.F. y la fecha de su factura.
  const [todasTraidas, tipos] = await Promise.all([
    todas((a, b) => srv.from('conta_estimacion_erp10').select('documento_id, ejercicio, actividad, numero, como').eq('account_id', accountId).eq('company_id', companyId)
      .eq('tipo', 'recibida').order('id').range(a, b), 'las recibidas traídas de ERP10'),
    todas((a, b) => srv.from('conta_estimacion_erp10_tipo').select('ejercicio, actividad, numero, tipo_factura, recargo_eq, prorrata, criterio_caja, gasto, iva_gasto, sin_nif_erp10').eq('account_id', accountId).eq('company_id', companyId)
      .order('ejercicio').order('actividad').order('numero').range(a, b), 'el TipoFactura de ERP10'),
  ])
  const clave = (x: Fila) => `${x.ejercicio}/${x.actividad}/${x.numero}`
  const tipoTodas = new Map(tipos.map((t) => [clave(t), Number(t.tipo_factura)]))
  // ALT8 · El suyo, sea cual sea; para el mismo N.I.F. sin tipo propio, solo las autoliquidadas (5 o 7), como hasta ahora.
  const tiposPropios = new Map(todasTraidas.filter((x) => tipoTodas.has(clave(x))).map((x) => [String(x.documento_id), tipoTodas.get(clave(x))!]))
  // A1 · Sin N.I.F. en ERP10: solo la que Sumied creó de esa clave (la casada con otra no: es de la otra).
  const sinNifClave = new Set(tipos.filter((t) => t.sin_nif_erp10 === true).map(clave))
  const sinNifErp10 = new Set(todasTraidas.filter((x) => x.como === 'nueva' && sinNifClave.has(clave(x))).map((x) => String(x.documento_id)))
  const tipoClave = new Map([...tipoTodas].filter(([, t]) => t === 5 || t === 7) as [string, 5 | 7][])
  const conTipo = todasTraidas.filter((x) => tipoClave.has(clave(x)))
  const suyas = await porTrozos(conTipo.map((x) => String(x.documento_id)), 'las facturas de las autoliquidadas', (trozo) => (a, b) => srv.from('supplier_invoice')
    .select('id, issuer_tax_id, invoice_date').eq('account_id', accountId).eq('company_id', companyId).in('id', trozo).order('id').range(a, b))
  const factura = new Map(suyas.map((s) => [String(s.id), s]))
  const autoliquidadas: AutoliquidadaErp10[] = conTipo.map((x) => {
    const s = factura.get(String(x.documento_id))
    return { documentoId: String(x.documento_id), nif: typeof s?.issuer_tax_id === 'string' ? s.issuer_tax_id : null, fecha: txt(s?.invoice_date), tipo: tipoClave.get(`${x.ejercicio}/${x.actividad}/${x.numero}`)! }
  })

  // REQ3 · La marca de recargo y el gasto de ERP10 de cada traída (en euros, como los guarda la tabla).
  const marcaClave = new Map(tipos.map((t) => [clave(t), { recargoEq: t.recargo_eq === true, prorrata: t.prorrata === true, criterioCaja: t.criterio_caja === true, gasto: t.gasto == null ? null : Number(t.gasto), ivaGasto: t.iva_gasto == null ? null : Number(t.iva_gasto) }]))
  const marcas = new Map(todasTraidas.filter((x) => marcaClave.has(clave(x))).map((x) => [String(x.documento_id), marcaClave.get(clave(x))!]))
  return docsRecibidasSumied({
    ejercicio, facturas, tramos, puestos, claves, autoliquidadas, tiposPropios, marcas, sinNifErp10, actividades: ctx.actividades, actividadPorDefecto: ctx.actividadPorDefecto, para130: ctx.para130,
    nifProveedor: new Map(provs.filter((p) => txt(p.tax_id)).map((p) => [String(p.id), String(p.tax_id)])),
    pctRetencion: new Map(rets.map((r) => [String(r.id), Number(r.rate)])),
  })
}

/** Los otros gastos o ingresos de un ejercicio, con sus líneas y su clave de ERP10. */
export async function leerOtrosSumied(srv: Srv, accountId: string, companyId: string, ejercicio: number, tipo: 'gasto' | 'ingreso', ctx: { actividades: ActividadLibro[]; actividadPorDefecto: number; para130?: Para130 }): Promise<DocCuadre[]> {
  const [movimientos, claves] = await Promise.all([
    todas((a, b) => srv.from('conta_otro_movimiento').select('id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nif, creado_en').eq('account_id', accountId).eq('company_id', companyId)
      .eq('tipo', tipo).gte('ejercicio', ejercicio - 1).lte('ejercicio', ejercicio + 1).order('id').range(a, b), `los otros ${tipo}s`),
    leerClaves(srv, accountId, companyId, tipo === 'gasto' ? 'otro_gasto' : 'otro_ingreso', ejercicio),
  ])
  const ls = await porTrozos(movimientos.map((m) => String(m.id)), 'las líneas de los otros movimientos', (trozo) => (a, b) => srv.from('conta_otro_movimiento_linea')
    .select('id, movimiento_id, posicion, grupo, importe').eq('account_id', accountId).in('movimiento_id', trozo).order('movimiento_id').order('posicion').order('id').range(a, b))
  const lineas = new Map<string, Fila[]>()
  for (const l of ls) lineas.set(String(l.movimiento_id), [...(lineas.get(String(l.movimiento_id)) ?? []), l])
  return docsOtrosSumied({ ejercicio, tipo, movimientos, lineas, claves, actividades: ctx.actividades, actividadPorDefecto: ctx.actividadPorDefecto, para130: ctx.para130 })
}
