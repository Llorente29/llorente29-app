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
// Puro: sin red ni base. Lo prueba tests/conta/imp2/libros.test.ts con tablas inventadas de la misma forma.

import { recibidaCorta, grupoSumied, fechaIso, type RecibidaCorta, type RecibidaQueEspera } from './erp10EstimacionTraer.ts'

type Fila = Record<string, unknown>
export type T = (n: string) => Fila[]

const txt = (x: unknown) => (x == null ? '' : String(x)).replace(/\s+/g, ' ').trim()
const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }
const e2 = (n: number) => Math.round(n * 100) / 100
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
  grupo: string | null; concepto: string; tramos: { base: number; pct: number; cuota: number }[]; recargo: number
  retencion: { base: number; pct: number; cuota: number } | null; total: number | null; cobrada: string | null; importe_cobrado: number | null
}
export interface OtroGastoCorto { ejercicio: number; actividad: number; numero: number; fecha: string | null; proveedor: string; nif: string; grupo: string | null; concepto: string; importe: number | null; pagada: string | null }
export interface OtroIngresoCorto { ejercicio: number; actividad: number; numero: number; fecha: string | null; cliente: string; nif: string; grupo: string | null; concepto: string; importe: number | null; cobrada: string | null }
export interface ActividadDelFichero { numero: number; seccion: string | null; epigrafe: string; nombre: string; inicio: string | null; fin: string | null; grupo_ingresos: string | null; grupo_gastos: string | null }
/** Un documento del fichero, para la comprobación: su clave, su fecha y su total (el mismo que guarda Sumied). */
export interface DocFichero { libro: Libro; ejercicio: number; actividad: number; numero: number; fecha: string | null; total: number }
/** Lo que no se manda a la base, con su porqué (repartida en varios grupos, sin clave…). */
export interface Fuera { clave: string | null; libro: Libro; ejercicio: number | null; total: number; porque: string }

export interface LibrosDelFichero {
  actividades: ActividadDelFichero[]
  recibidas: RecibidaCorta[]
  otrosGastos: OtroGastoCorto[]
  emitidas: EmitidaCorta[]
  otrosIngresos: OtroIngresoCorto[]
  documentos: DocFichero[]
  fuera: Fuera[]
  /** Las recibidas repartidas en varios grupos (como las del REC1). */
  esperan: RecibidaQueEspera[]
  /** Pagos de la 040 aplicados (TIP 4, a otros gastos) y los que no se aplican por su tipo, contados. */
  pagos: { aplicados: number; sinAplicar: Record<string, number> }
}

/** El epígrafe de ERP10 en solo cifras, como lo guarda Sumied: «849.5» → «8495», «722.0» → «722». */
export function epigrafeCifras(e: unknown): string {
  return txt(e).replace(/[.,]0+$/, '').replace(/\D/g, '')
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

function tramosDe(r: Fila, desde = 1): { base: number; pct: number; cuota: number }[] {
  const out: { base: number; pct: number; cuota: number }[] = []
  for (let i = desde; i <= 8; i++) {
    const t = { base: e2(num(r[`BAS${i}`])), pct: e2(num(r[`IVA${i}`])), cuota: e2(num(r[`CUO${i}`])) }
    if (t.base !== 0 || t.cuota !== 0) out.push(t)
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

/** Los libros de un autónomo, de las tablas del .SDB (t('010') es la tabla E<código>010). */
export function librosDelFichero(t: T): LibrosDelFichero {
  const prov = porCodigo([...t('112'), ...t('012')])
  const cli = porCodigo([...t('111'), ...t('011')])
  const documentos: DocFichero[] = []
  const fuera: Fuera[] = []
  const esperan: RecibidaQueEspera[] = []
  const sinClave = (libro: Libro, r: Fila, total: number) => fuera.push({ clave: null, libro, ejercicio: Math.trunc(num(r.ANO)) || null, total, porque: 'en ERP10 no tiene año, actividad o número' })

  // Las actividades.
  const actividades: ActividadDelFichero[] = t('002').map((a) => ({
    numero: Math.trunc(num(a.COD)), seccion: ['1', '2', '3'].includes(txt(a.TIP)) ? txt(a.TIP) : null, epigrafe: epigrafeCifras(a.EPI),
    nombre: txt(a.NOM), inicio: fechaIso(a.FECINI), fin: fechaIso(a.FECFIN), grupo_ingresos: grupoSumied(a.GRUING), grupo_gastos: grupoSumied(a.GRUGAS),
  })).filter((a) => a.numero > 0).sort((a, b) => a.numero - b.numero)

  // Las recibidas: por recibidaCorta (la del REC1); los tipos 5 a 8 del fichero, añadidos (la API solo da 4).
  const recibidas: RecibidaCorta[] = []
  for (const r of t('010')) {
    const k = claveDe(r)
    const total = e2(num(r.TOT))
    if (!k) { sinClave('recibida', r, total); continue }
    documentos.push({ libro: 'recibida', ...k, fecha: fechaIso(r.FEC), total })
    const x = recibidaCorta(recibidaComoApi(r, prov))
    if (x.espera) { esperan.push(x.espera); fuera.push({ clave: clave('recibida', k.ejercicio, k.actividad, k.numero), libro: 'recibida', ejercicio: k.ejercicio, total, porque: `repartida en los grupos ${x.espera.grupos.join(' y ')}: espera a que Sumied admita varios grupos` }); continue }
    if (!x.fila) { fuera.push({ clave: clave('recibida', k.ejercicio, k.actividad, k.numero), libro: 'recibida', ejercicio: k.ejercicio, total, porque: x.aviso ?? 'no se ha podido leer' }); continue }
    const extra = tramosDe(r, 5)
    const recargoExtra = [5, 6, 7, 8].reduce((s, i) => s + num(r[`CUORE${i}`]), 0)
    recibidas.push({ ...x.fila, tramos: [...x.fila.tramos, ...extra], recargo: e2(x.fila.recargo + recargoExtra) })
  }

  // Los otros gastos (019): un grupo; repartido en varios, espera (como las recibidas).
  const otrosGastos: OtroGastoCorto[] = []
  for (const r of t('019')) {
    const k = claveDe(r)
    const total = e2(num(r.IMP))
    if (!k) { sinClave('otro_gasto', r, total); continue }
    documentos.push({ libro: 'otro_gasto', ...k, fecha: fechaIso(r.FEC), total })
    const gs = grupos(r, 'TIPGAS', 'IMP1', 'TIPGA', 'IMP').filter((g) => g.imp !== 0)
    if (new Set(gs.map((g) => g.g)).size > 1) { fuera.push({ clave: clave('otro_gasto', k.ejercicio, k.actividad, k.numero), libro: 'otro_gasto', ejercicio: k.ejercicio, total, porque: `repartido en los grupos ${[...new Set(gs.map((g) => g.g))].join(' y ')}: espera a que Sumied admita varios grupos` }); continue }
    const p = prov.get(Math.trunc(num(r.PRO)))
    otrosGastos.push({ ...k, fecha: fechaIso(r.FEC), proveedor: txt(r.NOMPRO) || txt(p?.NOM), nif: txt(r.NIFPRO) || txt(p?.NIF), grupo: gs[0]?.g ?? grupoSumied(r.TIPGAS),
      concepto: txt(r.CON), importe: total, pagada: fechaIso(r.FECPAG) })
  }

  // Las emitidas (009).
  const emitidas: EmitidaCorta[] = []
  for (const r of t('009')) {
    const k = claveDe(r)
    const total = e2(num(r.TOT))
    if (!k) { sinClave('emitida', r, total); continue }
    documentos.push({ libro: 'emitida', ...k, fecha: fechaIso(r.FEC), total })
    const gs = grupos(r, 'ING', 'IMPI1', 'ING', 'IMPI').filter((g) => g.imp !== 0)
    const distintos = [...new Set(gs.map((g) => g.g))]
    if (distintos.length > 1) { fuera.push({ clave: clave('emitida', k.ejercicio, k.actividad, k.numero), libro: 'emitida', ejercicio: k.ejercicio, total, porque: `repartida en los grupos ${distintos.join(' y ')}: espera a que Sumied admita varios grupos` }); continue }
    const c = cli.get(Math.trunc(num(r.CLI)))
    const cuotaRet = e2(num(r.CUORET))
    emitidas.push({ ...k, fecha: fechaIso(r.FEC), cliente: txt(r.NOM) || txt(c?.NOM), nif: txt(r.CIF) || txt(c?.NIF), factura: txt(r.NUMFAC),
      grupo: distintos[0] ?? grupoSumied(r.ING), concepto: txt(r.CON1), tramos: tramosDe(r), recargo: e2([1, 2, 3, 4, 5, 6, 7, 8].reduce((s, i) => s + num(r[`CUORE${i}`]), 0)),
      retencion: cuotaRet !== 0 ? { base: e2(num(r.BASRET)), pct: e2(num(r.PORRET)), cuota: cuotaRet } : null, total,
      cobrada: fechaIso(r.FECPAG), importe_cobrado: fechaIso(r.FECPAG) && num(r.IMPCOB) ? e2(num(r.IMPCOB)) : null })
  }

  // Los otros ingresos (024).
  const otrosIngresos: OtroIngresoCorto[] = []
  for (const r of t('024')) {
    const k = claveDe(r)
    const total = e2(num(r.IMP))
    if (!k) { sinClave('otro_ingreso', r, total); continue }
    documentos.push({ libro: 'otro_ingreso', ...k, fecha: fechaIso(r.FEC), total })
    const gs = grupos(r, 'TIPING', 'IMP1', 'TIPIN', 'IMP').filter((g) => g.imp !== 0)
    const distintos = [...new Set(gs.map((g) => g.g))]
    if (distintos.length > 1) { fuera.push({ clave: clave('otro_ingreso', k.ejercicio, k.actividad, k.numero), libro: 'otro_ingreso', ejercicio: k.ejercicio, total, porque: `repartido en los grupos ${distintos.join(' y ')}: espera a que Sumied admita varios grupos` }); continue }
    const c = cli.get(Math.trunc(num(r.CLI)))
    otrosIngresos.push({ ...k, fecha: fechaIso(r.FEC), cliente: txt(r.NOMCLI) || txt(c?.NOM), nif: txt(r.NIFCLI) || txt(c?.NIF), grupo: distintos[0] ?? grupoSumied(r.TIPING),
      concepto: txt(r.CON), importe: total, cobrada: fechaIso(r.FECPAG) })
  }

  // Los pagos de la 040: TIP 4 (medido: otros gastos) pone la fecha de pago al otro gasto que no la tiene.
  let aplicados = 0
  const sinAplicar: Record<string, number> = {}
  for (const p of t('040')) {
    const tip = txt(p.TIP)
    const f = fechaIso(p.FECPAG)
    if (tip === '4' && f) {
      const o = otrosGastos.find((x) => x.ejercicio === Math.trunc(num(p.ANO)) && x.actividad === Math.trunc(num(p.ACT)) && x.numero === Math.trunc(num(p.NUM)))
      if (o) { if (!o.pagada) { o.pagada = f; aplicados++ } continue }
    }
    sinAplicar[tip || '?'] = (sinAplicar[tip || '?'] ?? 0) + 1
  }

  return { actividades, recibidas, otrosGastos, emitidas, otrosIngresos, documentos, fuera, esperan, pagos: { aplicados, sinAplicar } }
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
  const deAviso = (d: DocFichero) => {
    const marca = `n.º ${d.numero} del ${d.ejercicio} (actividad ${d.actividad})`
    const a = avisos.find((x) => x.includes(marca) && x.toLowerCase().startsWith(NOMBRE_LIBRO[d.libro].uno))
    if (a) return a.slice(a.indexOf(':') + 1).trim().replace(/\.$/, '')
    const sin = avisos.find((x) => new RegExp(`^Actividad ${d.actividad} de ERP10: .*no (entra|entran) porque`).test(x))
    return sin ? `su actividad (${d.actividad}) no está atada a ninguna de Sumied` : null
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
