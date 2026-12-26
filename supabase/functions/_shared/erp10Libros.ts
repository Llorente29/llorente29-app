// supabase/functions/_shared/erp10Libros.ts
//
// IMP2 (13/12) · LOS LIBROS DE ESTIMACIÓN DEL .ZIP DE ERP10, EN LA FORMA DEL REC1. «Importación empresa» traía la empresa
// de un autónomo sin sus libros. Aquí se leen las tablas del .SDB (SDMEST) y se dejan en la MISMA forma corta que la API
// («Traer de ERP10», _shared/erp10EstimacionTraer.ts): las recibidas y los otros gastos pasan por recibidaCorta y la misma
// función de la base (conta_estimacion_traer_erp10); las emitidas y los otros ingresos, por su hermana
// (conta_estimacion_traer_erp10_ingresos). La clave es la de ERP10 (ejercicio, actividad, número): fichero y API nunca se
// duplican.
//
// Lo medido en la muestra SDMEST del 05/12 (solo leyendo, sin copiarla; los nombres de columna son los de ERP10):
//   · 010 recibidas: ANO, ACT, NUM, FEC, PRO (código del proveedor de la 112), NOM, CIF, NUMFAC, BAS1..8, IVA1..8, CUO1..8,
//     CUORE1..8 (recargo), BASRET, PORRET, CUORET, TOT, GAS (grupo) con IMPG1 y GAS2..5 con IMPG2..5, CON1 (concepto),
//     FECPAG, FACPAG, IMPCOB. En la muestra, NOM y CIF van vacíos y el proveedor sale de PRO → 112.
//   · 009 emitidas: lo mismo con CLI (→ 111), ING con IMPI1 e ING2..5 con IMPI2..5.
//   · 019 otros gastos: ANO, ACT, NUM, TIPGAS (grupo) con IMP1 y TIPGA2..5 con IMP2..5, CON, IMP, FEC, PRO, NOMPRO, NIFPRO,
//     FECPAG, FACPAG. 024 otros ingresos: TIPING/TIPIN2..5, CLI, NOMCLI, NIFCLI.
//   · 002 actividades: COD (el número que llevan los documentos en ACT), NOM, EPI («849.5»), TIP, FECINI, FECFIN, GRUING,
//     GRUGAS. 040 los pagos: TIP, ANO, ACT, NUM, FECPAG, IMPPAG. En la muestra hay una sola fila, de TIP 4, y es de un otro
//     gasto (mismo año, actividad, número e importe). Los demás TIP no se han visto: no se aplican, se cuentan.
// GRP1 (14/12) · Lo repartido en varios grupos ya no espera: cada documento lleva sus grupos con su importe («grupos» en
// recibidas y emitidas; «lineas» en otros gastos y otros ingresos) y entra con todas sus líneas.
// Puro: sin red ni base. Lo prueba tests/conta/imp2/libros.test.ts con tablas inventadas de la misma forma.

import { recibidaCorta, sinIvaEnIngresos, gastoErp10, grupoSumied, fechaIso, gruposRepartidos, type GrupoImporte, type RecibidaCorta } from './erp10EstimacionTraer.ts'

type Fila = Record<string, unknown>
export type T = (n: string, columnas?: readonly string[]) => Fila[]

const txt = (x: unknown) => (x == null ? '' : String(x)).replace(/\s+/g, ' ').trim()
const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }
const e2 = (n: number) => Math.round(n * 100) / 100
const c100 = (n: number) => Math.round(n * 100)
const marcado = (x: unknown) => x === true || x === 1 || txt(x) === '*' || txt(x).toUpperCase() === 'S'

export type Libro = 'recibida' | 'otro_gasto' | 'emitida' | 'otro_ingreso'
export const NOMBRE_LIBRO: Record<Libro, { uno: string; varios: string }> = {
  recibida: { uno: 'recibida', varios: 'recibidas' },
  otro_gasto: { uno: 'otro gasto', varios: 'otros gastos' },
  emitida: { uno: 'emitida', varios: 'emitidas' },
  otro_ingreso: { uno: 'otro ingreso', varios: 'otros ingresos' },
}
export const clave = (l: Libro, ej: number, act: number, n: number) => `${l}/${ej}/${act}/${n}`

export interface EmitidaCorta {
  ejercicio: number; actividad: number; numero: number; fecha: string | null; cliente: string; nif: string; factura: string
  grupo: string | null; /** GRP1 · Repartida: sus grupos con su importe. */ grupos?: GrupoImporte[]; concepto: string
  /** REQ1 · `recargo` del tramo (CUOREn), solo si lo lleva: el 303 pone cada recargo en la casilla de su tipo. */
  tramos: { base: number; pct: number; cuota: number; recargo?: number }[]; recargo: number
  retencion: { base: number; pct: number; cuota: number; tipo?: number | null } | null; total: number | null; cobrada: string | null; importe_cobrado: number | null
  /** IMP4 · El suplido (SUPLI): fuera de la base, dentro del total; no es ingreso. 0 si no lleva. */
  suplido: number
  /** DIF10 · ERP10 lleva ese suplido en un grupo que no computa (el 10): no va a la 01 del 130. Solo si es así. */
  suplido_no_computa?: true
  /** VEN1 · El I.V.A. (y el recargo) que ERP10 cuenta como ingreso en su propio grupo, el 06 «IVA devengado». Va también al 303, como siempre. Solo si es así. */
  iva_ingreso?: number
  /** UEV1 · El TipoFactura de ERP10 (5 = venta a la UE: al 0 % y sin cuota, a la [59]). Solo por la API; del fichero, no viene. */
  tipo_factura?: number | null
}
export interface OtroGastoCorto { ejercicio: number; actividad: number; numero: number; fecha: string | null; proveedor: string; nif: string; grupo: string | null; /** GRP1 · Repartido: sus líneas. */ lineas?: GrupoImporte[]; concepto: string; importe: number | null; pagada: string | null }
export interface OtroIngresoCorto { ejercicio: number; actividad: number; numero: number; fecha: string | null; cliente: string; nif: string; grupo: string | null; /** GRP1 · Repartido: sus líneas. */ lineas?: GrupoImporte[]; concepto: string; importe: number | null; cobrada: string | null }
export interface ActividadDelFichero {
  numero: number; seccion: string | null
  /** La clave del catálogo del I.A.E. de Sumied (solo cifras: «8495»), para atarla a su epígrafe. No es lo que se enseña. */
  epigrafe: string
  /** FIX2 · El epígrafe TAL COMO VIENE DE ERP10 («849.5»): se guarda así (company_activity.erp10_epigrafe) y se enseña así. */
  epigrafe_erp10: string
  nombre: string; inicio: string | null; fin: string | null; grupo_ingresos: string | null; grupo_gastos: string | null
}
/** Un documento del fichero, para la comprobación: su clave, su fecha y su total (el mismo que guarda Sumied). */
export interface DocFichero { libro: Libro; ejercicio: number; actividad: number; numero: number; fecha: string | null; total: number }
/** Lo que no se manda a la base, con su porqué (sin clave, no se ha podido leer…). */
export interface Fuera { clave: string | null; libro: Libro; ejercicio: number | null; total: number; porque: string }

export interface LibrosDelFichero {
  actividades: ActividadDelFichero[]
  recibidas: RecibidaCorta[]
  otrosGastos: OtroGastoCorto[]
  emitidas: EmitidaCorta[]
  otrosIngresos: OtroIngresoCorto[]
  documentos: DocFichero[]
  fuera: Fuera[]
  /** Pagos de la 040 aplicados (TIP 4, a otros gastos) y los que no se aplican por su tipo, contados. */
  pagos: { aplicados: number; sinAplicar: Record<string, number> }
}

/**
 * El epígrafe de ERP10 en solo cifras, que es la CLAVE del catálogo del I.A.E. de Sumied (iae_heading.code, «1_8495»):
 * «849.5» → «8495», «722.0» → «722». Sirve para atar la actividad a su epígrafe del catálogo; lo que se guarda y se enseña es
 * el epígrafe tal como viene de ERP10 (epigrafeTalCual). FIX2 (14/12): antes solo se guardaba esto y la ficha enseñaba «8495».
 */
export function epigrafeCifras(e: unknown): string {
  return txt(e).replace(/[.,]0+$/, '').replace(/\D/g, '')
}

/** FIX2 · El epígrafe tal como viene de ERP10 («849.5», «722», «799»): solo sin los espacios de los lados. */
export function epigrafeTalCual(e: unknown): string {
  return txt(e)
}

/** La clave de un documento del fichero, o null. */
function claveDe(r: Fila): { ejercicio: number; actividad: number; numero: number } | null {
  const ejercicio = Math.trunc(num(r.ANO)), actividad = Math.trunc(num(r.ACT)), numero = Math.trunc(num(r.NUM))
  if (ejercicio < 2000 || ejercicio > 2100 || actividad < 0 || numero <= 0) return null
  return { ejercicio, actividad, numero }
}

/** Los grupos de un documento con importe: el principal y hasta cuatro más. */
function grupos(r: Fila, principal: string, importe1: string, otros: string, importes: string): { g: string; imp: number }[] {
  const xs = [{ g: grupoSumied(r[principal]), imp: num(r[importe1]) }, ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(r[`${otros}${i}`]), imp: num(r[`${importes}${i}`]) }))]
  return xs.filter((x): x is { g: string; imp: number } => !!x.g)
}

/** Los tramos de I.V.A. de una fila. REQ1 · `conRecargo` (emitidas): cada tramo lleva su recargo (CUOREn) si no es 0. */
function tramosDe(r: Fila, desde = 1, conRecargo = false): { base: number; pct: number; cuota: number; recargo?: number }[] {
  const out: { base: number; pct: number; cuota: number; recargo?: number }[] = []
  for (let i = desde; i <= 8; i++) {
    const t: { base: number; pct: number; cuota: number; recargo?: number } = { base: e2(num(r[`BAS${i}`])), pct: e2(num(r[`IVA${i}`])), cuota: e2(num(r[`CUO${i}`])) }
    const rec = conRecargo ? e2(num(r[`CUORE${i}`])) : 0
    if (rec !== 0) t.recargo = rec
    if (t.base !== 0 || t.cuota !== 0 || rec !== 0) out.push(t)
  }
  return out
}

/** Una recibida (010) con los nombres de la API (FacturaRecibida del Swagger), para pasar por recibidaCorta del REC1. */
export function recibidaComoApi(r: Fila, prov: Map<number, Fila>): Fila {
  const p = prov.get(Math.trunc(num(r.PRO)))
  return {
    Ejercicio: r.ANO, Actividad: r.ACT, Numero: r.NUM, Fecha: r.FEC,
    NombreProveedor: txt(r.NOM) || txt(p?.NOM), CifProveedor: txt(r.CIF) || txt(p?.NIF), NumeroFactura: r.NUMFAC,
    GrupoGastos: r.GAS, ImporteGasto1: r.IMPG1 ?? r.TOTBAS,
    GrupoGastos2: r.GAS2, ImporteGasto2: r.IMPG2, GrupoGastos3: r.GAS3, ImporteGasto3: r.IMPG3,
    GrupoGastos4: r.GAS4, ImporteGasto4: r.IMPG4, GrupoGastos5: r.GAS5, ImporteGasto5: r.IMPG5,
    Base1: r.BAS1, Base2: r.BAS2, Base3: r.BAS3, Base4: r.BAS4, Iva1: r.IVA1, Iva2: r.IVA2, Iva3: r.IVA3, Iva4: r.IVA4,
    Cuota1: r.CUO1, Cuota2: r.CUO2, Cuota3: r.CUO3, Cuota4: r.CUO4,
    CuotaRecargo1: r.CUORE1, CuotaRecargo2: r.CUORE2, CuotaRecargo3: r.CUORE3, CuotaRecargo4: r.CUORE4,
    BaseRetencion: r.BASRET, PorcentajeRetencion: r.PORRET, CuotaRetencion: r.CUORET, Total: r.TOT,
    FechaPago: r.FECPAG, FacturaPagada: marcado(r.FACPAG), ImporteCobrado: r.IMPCOB,
  }
}

const porCodigo = (fs: Fila[]) => new Map(fs.map((f) => [Math.trunc(num(f.COD)), f]))
const trimestre = (iso: string | null) => (iso ? Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1 : 0)

// ── IMP3 (14/12) · Por trozos ────────────────────────────────────────────────────────────────────────────────────────
// Con el fichero de la autónoma (21.176 emitidas de 2018 a 2026) leer los cuatro libros enteros en cada llamada pasaba de los
// 2 s de CPU de la función («CPU Time exceeded»). Ahora cada libro se lee en trozos de filas (librosDeFilas), cada uno en su
// llamada; la comprobación lee solo las columnas de la clave y el total (documentosDelFichero). librosDelFichero junta los
// trozos de un libro entero y sigue dando lo mismo que antes (las pruebas del IMP2 no cambian).

/** La tabla de cada libro (E<código>010…) y el orden en que se traen: los gastos, luego los ingresos. */
export const TABLA_LIBRO: Record<Libro, string> = { recibida: '010', otro_gasto: '019', emitida: '009', otro_ingreso: '024' }
export const ORDEN_LIBROS: readonly Libro[] = ['recibida', 'otro_gasto', 'emitida', 'otro_ingreso']
/** La columna del total de cada libro (lo que guarda Sumied y cruza la comprobación). */
const COLUMNA_TOTAL: Record<Libro, string> = { recibida: 'TOT', otro_gasto: 'IMP', emitida: 'TOT', otro_ingreso: 'IMP' }
/** Las columnas de la clave y el total: lo único que lee la comprobación. */
export const COLUMNAS_DOCUMENTO = (l: Libro) => ['ANO', 'ACT', 'NUM', 'FEC', COLUMNA_TOTAL[l]]
/** El orden de las filas de un libro, fijo entre llamadas (el trozo N es siempre el mismo). */
export const ORDEN_FILAS = ['ANO', 'ACT', 'NUM']

/** Proveedores (112 y 012) y clientes (111 y 011), por su código: solo lo que leen los libros. */
export interface TercerosDelFichero { prov: Map<number, Fila>; cli: Map<number, Fila> }
export function tercerosDelFichero(t: T): TercerosDelFichero {
  const c = ['COD', 'NOM', 'NIF']
  return { prov: porCodigo([...t('112', c), ...t('012', c)]), cli: porCodigo([...t('111', c), ...t('011', c)]) }
}

/** Las actividades (002). */
export function actividadesDelFichero(t: T): ActividadDelFichero[] {
  return t('002').map((a) => ({
    numero: Math.trunc(num(a.COD)), seccion: ['1', '2', '3'].includes(txt(a.TIP)) ? txt(a.TIP) : null, epigrafe: epigrafeCifras(a.EPI), epigrafe_erp10: epigrafeTalCual(a.EPI),
    nombre: txt(a.NOM), inicio: fechaIso(a.FECINI), fin: fechaIso(a.FECFIN), grupo_ingresos: grupoSumied(a.GRUING), grupo_gastos: grupoSumied(a.GRUGAS),
  })).filter((a) => a.numero > 0).sort((a, b) => a.numero - b.numero)
}

/** Un documento del fichero (para la comprobación) o, sin clave, lo que va fuera con su porqué. */
function documentoDe(libro: Libro, r: Fila): { doc: DocFichero } | { fuera: Fuera } {
  const k = claveDe(r)
  const total = e2(num(r[COLUMNA_TOTAL[libro]]))
  if (!k) return { fuera: { clave: null, libro, ejercicio: Math.trunc(num(r.ANO)) || null, total, porque: 'en ERP10 no tiene año, actividad o número' } }
  return { doc: { libro, ...k, fecha: fechaIso(r.FEC), total } }
}

/** Lo que sale de un trozo de filas de un libro: lo que va a la base, sus documentos y lo que va fuera. */
export interface LibrosDeUnTrozo {
  recibidas: RecibidaCorta[]; otrosGastos: OtroGastoCorto[]; emitidas: EmitidaCorta[]; otrosIngresos: OtroIngresoCorto[]
  documentos: DocFichero[]; fuera: Fuera[]
}

/**
 * Un trozo de filas de un libro (las de su tabla, enteras), en la forma corta del REC1. Los pagos de la 040 (si se dan) ponen la
 * fecha de pago a los otros gastos del trozo que no la tienen (TIP 4, medido: otros gastos).
 */
export function librosDeFilas(libro: Libro, filas: readonly Fila[], ter: TercerosDelFichero, pagos040: readonly Fila[] = []): LibrosDeUnTrozo {
  const out: LibrosDeUnTrozo = { recibidas: [], otrosGastos: [], emitidas: [], otrosIngresos: [], documentos: [], fuera: [] }
  for (const r of filas) {
    const d = documentoDe(libro, r)
    if ('fuera' in d) { out.fuera.push(d.fuera); continue }
    const k = { ejercicio: d.doc.ejercicio, actividad: d.doc.actividad, numero: d.doc.numero }
    const total = d.doc.total
    out.documentos.push(d.doc)
    if (libro === 'recibida') {
      // Por recibidaCorta (la del REC1); los tipos 5 a 8 del fichero, añadidos (la API solo da 4).
      const x = recibidaCorta(recibidaComoApi(r, ter.prov))
      if (!x.fila) { out.fuera.push({ clave: clave('recibida', k.ejercicio, k.actividad, k.numero), libro: 'recibida', ejercicio: k.ejercicio, total, porque: x.aviso ?? 'no se ha podido leer' }); continue }
      const extra = tramosDe(r, 5)
      const recargoExtra = [5, 6, 7, 8].reduce((s, i) => s + num(r[`CUORE${i}`]), 0)
      // REQ3 · Lo que va al gasto, frente a la base de TODOS sus tramos (también los 5 a 8).
      // Solo los grupos que lleva (como la API); sin ningún importe, la base (sin gasto aparte).
      const impGasto = [['GAS', 1], ['GAS2', 2], ['GAS3', 3], ['GAS4', 4], ['GAS5', 5]].reduce((s, [g, i]) => s + (txt(r[g as string]) ? num(r[`IMPG${i}`]) : 0), 0)
      const tramos = [...x.fila.tramos, ...extra]
      out.recibidas.push({ ...x.fila, tramos, recargo: e2(x.fila.recargo + recargoExtra), gasto: gastoErp10(tramos, [{ imp: impGasto }]) })
    } else if (libro === 'otro_gasto') {
      // Un grupo, o repartido en varios (TIPGAS/TIPGA2..5 con IMP1..5), con sus líneas.
      const gs = grupos(r, 'TIPGAS', 'IMP1', 'TIPGA', 'IMP').filter((g) => g.imp !== 0)
      const lineas = gruposRepartidos(gs)
      const p = ter.prov.get(Math.trunc(num(r.PRO)))
      out.otrosGastos.push({ ...k, fecha: fechaIso(r.FEC), proveedor: txt(r.NOMPRO) || txt(p?.NOM), nif: txt(r.NIFPRO) || txt(p?.NIF), grupo: gs[0]?.g ?? grupoSumied(r.TIPGAS),
        ...(lineas ? { lineas } : {}), concepto: txt(r.CON), importe: total, pagada: fechaIso(r.FECPAG) })
    } else if (libro === 'emitida') {
      const tramos = tramosDe(r, 1, true), recargo = e2([1, 2, 3, 4, 5, 6, 7, 8].reduce((s, i) => s + num(r[`CUORE${i}`]), 0))
      // VEN1 · Quien no deduce lleva su I.V.A. repercutido al ingreso, en el grupo 06: sale del reparto y va aparte (como en la API).
      const { grupos: gs, ivaIngreso } = sinIvaEnIngresos(grupos(r, 'ING', 'IMPI1', 'ING', 'IMPI').filter((g) => g.imp !== 0),
        c100(tramos.reduce((s, t) => s + t.base, 0)), c100(tramos.reduce((s, t) => s + t.cuota, 0)) + c100(recargo))
      const distintos = [...new Set(gs.map((g) => g.g))]
      const repartida = gruposRepartidos(gs)
      const c = ter.cli.get(Math.trunc(num(r.CLI)))
      const cuotaRet = e2(num(r.CUORET))
      out.emitidas.push({ ...k, fecha: fechaIso(r.FEC), cliente: txt(r.NOM) || txt(c?.NOM), nif: txt(r.CIF) || txt(c?.NIF), factura: txt(r.NUMFAC),
        grupo: distintos[0] ?? grupoSumied(r.ING), ...(repartida ? { grupos: repartida } : {}), concepto: txt(r.CON1), tramos, recargo, ...(ivaIngreso !== null ? { iva_ingreso: ivaIngreso / 100 } : {}),
        retencion: cuotaRet !== 0 ? { base: e2(num(r.BASRET)), pct: e2(num(r.PORRET)), cuota: cuotaRet } : null, total,
        suplido: e2(num(r.SUPLI)),
        cobrada: fechaIso(r.FECPAG), importe_cobrado: fechaIso(r.FECPAG) && num(r.IMPCOB) ? e2(num(r.IMPCOB)) : null })
    } else {
      const gs = grupos(r, 'TIPING', 'IMP1', 'TIPIN', 'IMP').filter((g) => g.imp !== 0)
      const distintos = [...new Set(gs.map((g) => g.g))]
      const lineas = gruposRepartidos(gs)
      const c = ter.cli.get(Math.trunc(num(r.CLI)))
      out.otrosIngresos.push({ ...k, fecha: fechaIso(r.FEC), cliente: txt(r.NOMCLI) || txt(c?.NOM), nif: txt(r.NIFCLI) || txt(c?.NIF), grupo: distintos[0] ?? grupoSumied(r.TIPING),
        ...(lineas ? { lineas } : {}), concepto: txt(r.CON), importe: total, cobrada: fechaIso(r.FECPAG) })
    }
  }
  if (out.otrosGastos.length && pagos040.length) aplicarPagos(pagos040, out.otrosGastos)
  return out
}

/** Los pagos de la 040 de TIP 4 ponen la fecha de pago al otro gasto (mismo año, actividad y número) que no la tiene. */
function aplicarPagos(pagos: readonly Fila[], otros: OtroGastoCorto[]): number {
  const porClave = new Map(otros.map((o) => [`${o.ejercicio}/${o.actividad}/${o.numero}`, o]))
  let aplicados = 0
  for (const p of pagos) {
    const f = fechaIso(p.FECPAG)
    if (txt(p.TIP) !== '4' || !f) continue
    const o = porClave.get(`${Math.trunc(num(p.ANO))}/${Math.trunc(num(p.ACT))}/${Math.trunc(num(p.NUM))}`)
    if (o && !o.pagada) { o.pagada = f; aplicados++ }
  }
  return aplicados
}

/**
 * Los pagos de la 040, contados contra los otros gastos del fichero (sus claves): los de TIP 4 con su otro gasto se aplican (lo
 * hace cada trozo); los demás no, y se cuentan por su tipo. `yaPagados`: las claves de los otros gastos que ya traían su fecha.
 */
export function pagosDelFichero(pagos: readonly Fila[], otros: readonly { ejercicio: number; actividad: number; numero: number; pagada?: string | null }[]): { aplicados: number; sinAplicar: Record<string, number> } {
  const porClave = new Map(otros.map((o) => [`${o.ejercicio}/${o.actividad}/${o.numero}`, { pagada: o.pagada ?? null }]))
  let aplicados = 0
  const sinAplicar: Record<string, number> = {}
  for (const p of pagos) {
    const tip = txt(p.TIP)
    const f = fechaIso(p.FECPAG)
    if (tip === '4' && f) {
      const o = porClave.get(`${Math.trunc(num(p.ANO))}/${Math.trunc(num(p.ACT))}/${Math.trunc(num(p.NUM))}`)
      if (o) { if (!o.pagada) { o.pagada = f; aplicados++ } continue }
    }
    sinAplicar[tip || '?'] = (sinAplicar[tip || '?'] ?? 0) + 1
  }
  return { aplicados, sinAplicar }
}

/**
 * Los documentos del fichero para la comprobación, leyendo SOLO la clave, la fecha y el total de cada libro (y los que no
 * tienen clave, fuera). Da lo mismo que `documentos` y los «sin clave» de librosDelFichero, sin montar los libros.
 */
export function documentosDelFichero(t: T): { documentos: DocFichero[]; fuera: Fuera[] } {
  const documentos: DocFichero[] = []
  const fuera: Fuera[] = []
  for (const libro of ORDEN_LIBROS) {
    for (const r of t(TABLA_LIBRO[libro], COLUMNAS_DOCUMENTO(libro))) {
      const d = documentoDe(libro, r)
      if ('fuera' in d) fuera.push(d.fuera); else documentos.push(d.doc)
    }
  }
  return { documentos, fuera }
}

/** Los libros de un autónomo, de las tablas del .SDB (t('010') es la tabla E<código>010): cada libro, de una vez. */
export function librosDelFichero(t: T): LibrosDelFichero {
  const ter = tercerosDelFichero(t)
  const out: LibrosDeUnTrozo = { recibidas: [], otrosGastos: [], emitidas: [], otrosIngresos: [], documentos: [], fuera: [] }
  // El orden de antes: recibidas, otros gastos, emitidas, otros ingresos.
  for (const libro of ORDEN_LIBROS) {
    const x = librosDeFilas(libro, t(TABLA_LIBRO[libro]), ter)
    out.recibidas.push(...x.recibidas); out.otrosGastos.push(...x.otrosGastos); out.emitidas.push(...x.emitidas); out.otrosIngresos.push(...x.otrosIngresos)
    out.documentos.push(...x.documentos); out.fuera.push(...x.fuera)
  }
  const pagos = pagosDelFichero(t('040'), out.otrosGastos)
  // Los pagos aplicados, también en los otros gastos que van a la base.
  aplicarPagos(t('040'), out.otrosGastos)
  return { actividades: actividadesDelFichero(t), ...out, pagos }
}

// ── La comprobación: el fichero contra Sumied ─────────────────────────────────────────────────────────────────────────

export interface DocSumied { tipo: Libro; ejercicio: number; actividad: number; numero: number; fecha: string | null; total: number }
export interface LineaComprobacion {
  libro: Libro; ejercicio: number; trimestre: number
  fichero: { n: number; total: number }
  sumied: { n: number; total: number }
  /** Lo que está en el fichero y no en Sumied, con su porqué; y lo que está en los dos con otro total. */
  faltan: { numero: string; total: number; porque: string }[]
  distintos: { numero: string; fichero: number; sumied: number }[]
  cuadra: boolean
}
export interface Comprobacion { lineas: LineaComprobacion[]; cuadra: boolean; porLibro: { libro: Libro; fichero: { n: number; total: number }; sumied: { n: number; total: number } }[] }

/**
 * Cruza los documentos del fichero con los que hay en Sumied (conta_importar_empresa_erp10_comprobar), por su clave de ERP10.
 * El porqué de lo que falta sale de `fuera` (lo que no se mandó) o de los avisos de la base (que nombran «n.º N del AAAA
 * (actividad A)»); si no hay ninguno, «no está en Sumied y no sé por qué» (en rojo: nunca se calla).
 */
export function comprobar(fichero: readonly DocFichero[], sumied: readonly DocSumied[], fuera: readonly Fuera[], avisos: readonly string[]): Comprobacion {
  const enS = new Map(sumied.map((d) => [clave(d.tipo, d.ejercicio, d.actividad, d.numero), d]))
  const porqueDe = new Map(fuera.filter((f) => f.clave).map((f) => [f.clave as string, f.porque]))
  // IMP3 · Los avisos, indexados UNA vez por libro y «n.º N del AAAA (actividad A)» (antes, cada documento que faltaba los
  // recorría todos: con 21.176 emitidas y 2.000 avisos, 7 s de CPU al comprobar). El primero que lo nombra, como antes.
  const porAviso = new Map<string, string>()
  const actividadSinAtar = new Set<number>()
  const libroDeAviso = (x: string): Libro | null => {
    const l = x.toLowerCase()
    return (['otro_gasto', 'otro_ingreso', 'recibida', 'emitida'] as Libro[]).find((k) => l.startsWith(NOMBRE_LIBRO[k].uno)) ?? null
  }
  for (const a of avisos) {
    const sin = /^Actividad (\d+) de ERP10: .*no (entra|entran) porque/.exec(a)
    if (sin) actividadSinAtar.add(Number(sin[1]))
    const libro = libroDeAviso(a)
    if (!libro) continue
    const porque = a.slice(a.indexOf(':') + 1).trim().replace(/\.$/, '')
    for (const m of a.matchAll(/n\.º (\d+) del (\d+) \(actividad (\d+)\)/g)) {
      const k = `${libro}|${m[0]}`
      if (!porAviso.has(k)) porAviso.set(k, porque)
    }
  }
  const deAviso = (d: DocFichero) => {
    const a = porAviso.get(`${d.libro}|n.º ${d.numero} del ${d.ejercicio} (actividad ${d.actividad})`)
    if (a) return a
    return actividadSinAtar.has(d.actividad) ? `su actividad (${d.actividad}) no está atada a ninguna de Sumied` : null
  }
  const lineas = new Map<string, LineaComprobacion>()
  const linea = (libro: Libro, ejercicio: number, tri: number) => {
    const k = `${libro}/${ejercicio}/${tri}`
    let l = lineas.get(k)
    if (!l) { l = { libro, ejercicio, trimestre: tri, fichero: { n: 0, total: 0 }, sumied: { n: 0, total: 0 }, faltan: [], distintos: [], cuadra: true }; lineas.set(k, l) }
    return l
  }
  for (const d of fichero) {
    const l = linea(d.libro, d.ejercicio, trimestre(d.fecha))
    l.fichero.n++; l.fichero.total = e2(l.fichero.total + d.total)
    const k = clave(d.libro, d.ejercicio, d.actividad, d.numero)
    const s = enS.get(k)
    const numero = `n.º ${d.numero} del ${d.ejercicio}${d.actividad ? `, actividad ${d.actividad}` : ''}`
    if (!s) { l.faltan.push({ numero, total: d.total, porque: porqueDe.get(k) ?? deAviso(d) ?? 'no está en Sumied y no se sabe por qué' }); l.cuadra = false; continue }
    l.sumied.n++; l.sumied.total = e2(l.sumied.total + Number(s.total))
    if (Math.round(Number(s.total) * 100) !== Math.round(d.total * 100)) { l.distintos.push({ numero, fichero: d.total, sumied: e2(Number(s.total)) }); l.cuadra = false }
    enS.delete(k)
  }
  // Lo que está en Sumied traído de ERP10 con una clave que el fichero no tiene (de otra traída): se cuenta, no descuadra el fichero.
  const xs = [...lineas.values()].sort((a, b) => a.libro.localeCompare(b.libro) || a.ejercicio - b.ejercicio || a.trimestre - b.trimestre)
  const libros: Libro[] = ['emitida', 'otro_ingreso', 'recibida', 'otro_gasto']
  const porLibro = libros.map((libro) => {
    const ls = xs.filter((l) => l.libro === libro)
    return { libro, fichero: { n: ls.reduce((s, l) => s + l.fichero.n, 0), total: e2(ls.reduce((s, l) => s + l.fichero.total, 0)) }, sumied: { n: ls.reduce((s, l) => s + l.sumied.n, 0), total: e2(ls.reduce((s, l) => s + l.sumied.total, 0)) } }
  }).filter((p) => p.fichero.n > 0)
  return { lineas: xs, cuadra: xs.every((l) => l.cuadra), porLibro }
}

/** 1234.5 → «1.234,50». */
export function euros(n: number): string {
  const c = Math.round(n * 100), a = Math.abs(c)
  return `${c < 0 ? '-' : ''}${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(a % 100).padStart(2, '0')}`
}

/** «Importada: 10 recibidas · 1.234,56 €, igual que en ERP10 · …» o, si no cuadra, lo que falta. */
export function fraseComprobacion(c: Comprobacion): string {
  if (!c.porLibro.length) return 'Sin libros de estimación en el fichero.'
  const partes = c.porLibro.map((p) => {
    const n = (x: number) => `${x} ${x === 1 ? NOMBRE_LIBRO[p.libro].uno : NOMBRE_LIBRO[p.libro].varios}`
    return p.sumied.n === p.fichero.n && p.sumied.total === p.fichero.total
      ? `${n(p.sumied.n)} · ${euros(p.sumied.total)} €, igual que en ERP10`
      : `${n(p.sumied.n)} de ${p.fichero.n} · ${euros(p.sumied.total)} € de ${euros(p.fichero.total)} €`
  })
  return `${c.cuadra ? 'Importada' : 'Importada con diferencias'}: ${partes.join(' · ')}.`
}

// ── M130 (14/12) · Los modelos 130 presentados en ERP10 (casilla 05 de una empresa importada) ────────────────────────

/** Un 130 de ERP10 en la forma de conta_modelo_traer_erp10: casillas en euros con punto («01»…«19»). */
export interface Modelo130DelFichero { ejercicio: number; trimestre: number; casillas: Record<string, number>; presentado_el: string | null; justificante: string | null; csv: string | null }

/**
 * Los 130 de la tabla de modelos de la contabilidad de estimación de ERP10: la 192 (ANO, PER, TIPDEC, CAS1…CAS19, FECEMI,
 * JUS, CSV, FECENV, EST…), la del 130 desde 2019 (sus 19 casillas, con la 13 añadida al final, como el modelo). Presentado
 * = con fecha de envío o de emisión. Si un trimestre sale dos veces (una complementaria), el de la fecha más reciente.
 * OJO (14/12): la muestra que se ha podido mirar trae la 192 vacía; las columnas se leen por su nombre (CAS7 = casilla 07,
 * PER «1T» o 1), sin un 130 de verdad con el que comprobarlo.
 */
export function modelos130DelFichero(t: T): Modelo130DelFichero[] {
  const porTrimestre = new Map<string, Modelo130DelFichero>()
  for (const r of t('192')) {
    const ejercicio = Math.trunc(num(r.ANO))
    const per = txt(r.PER).toUpperCase()
    const trimestre = Number((per.match(/^0?([1-4])T?$/) ?? [])[1] ?? 0)
    if (ejercicio < 2000 || ejercicio > 2100 || !trimestre) continue
    const casillas: Record<string, number> = {}
    for (let i = 1; i <= 19; i++) casillas[String(i).padStart(2, '0')] = Math.round(num(r[`CAS${i}`]) * 100) / 100
    const presentado = fechaIso(r.FECENV) ?? fechaIso(r.FECEMI)
    const m: Modelo130DelFichero = { ejercicio, trimestre, casillas, presentado_el: presentado, justificante: txt(r.JUS) || null, csv: txt(r.CSV) || null }
    const k = `${ejercicio}-${trimestre}`
    const ya = porTrimestre.get(k)
    if (!ya || (m.presentado_el ?? '') >= (ya.presentado_el ?? '')) porTrimestre.set(k, m)
  }
  return [...porTrimestre.values()].sort((a, b) => a.ejercicio - b.ejercicio || a.trimestre - b.trimestre)
}
