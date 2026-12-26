// supabase/functions/_shared/erp10EstimacionTraer.ts
//
// REC1 (13/12) · TRAER DE ERP10 LO DE UN AUTÓNOMO EN ESTIMACIÓN: las facturas recibidas y los otros gastos de su
// contabilidad de estimación, leídos de apiCON (la misma API y el mismo cliente que el resto de ERP10: lista cerrada, NIF
// comprobado y solo GET), en la forma corta que guarda conta_estimacion_traer_erp10 (20261213T1305).
//
// Lo que dice el Swagger de apiCON (https://apicon.diezsoftware.com/swagger/docs/v1, leído el 13/12):
//   · GET /api/facturasestimaciones/recibidas → RespuestaPaginada[FacturaRecibida]: Ejercicio, Empresa, Actividad, Numero,
//     Fecha (AAAAMMDD), NombreProveedor (40), CifProveedor (14), NumeroFactura (20), GrupoGastos (3), Base1..4, Iva1..4,
//     Cuota1..4, CuotaRecargo1..4, BaseRetencion, PorcentajeRetencion, CuotaRetencion, Total, FechaPago, FacturaPagada,
//     ImporteCobrado, y hasta cuatro grupos más (GrupoGastos2..5 con ImporteGasto1..5).
//   · GET /api/otros/gastos → RespuestaPaginada[OtroGasto]: Ejercicio, Empresa, Actividad, Numero, TipoGasto (3, el grupo),
//     Concepto (40), Importe, Fecha, NombreProveedor, NifProveedor (15), FechaPago, FacturaPagada.
// El token va por empresa (cod_empresa): lo que devuelven es de la empresa abierta. Se piden con $filter por ejercicio; si
// ERP10 no filtra, se filtra aquí igual (nunca entra otro año).
//
// La clave de cada documento es la de ERP10: ejercicio, actividad y número. Se trae TODO el histórico (Julio, 13/12 14:18):
// todos los ejercicios que tenga la empresa en ERP10, y «Mirar qué entraría» lo cuenta por ejercicio.
// GRP1 (14/12) · Una factura de ERP10 REPARTIDA EN VARIOS GRUPOS se trae con todas sus líneas (Julio, 13/12 14:18: Sumied
// admite varios grupos por factura, como ERP10): «grupos» lleva cada grupo con su importe (la base de ese grupo:
// ImporteGasto1..5). La base reparte el I.V.A., el recargo y la retención en proporción, y si los importes no suman la base
// de la factura no la trae y lo dice. Ninguna entra a medias. Hasta el GRP1 esperaban (contadas aparte): como nunca
// llegaron a tener su clave de ERP10, entran en la siguiente traída, una sola vez.
//
// Puro: sin red ni base. Lo prueba tests/conta/rec1/estimacionTraer.test.ts.

export const RUTAS_TRAER_ESTIMACION = {
  recibidas: '/api/facturasestimaciones/recibidas',
  otrosGastos: '/api/otros/gastos',
  actividades: '/api/actividades',
} as const

type Fila = Record<string, unknown>

/** GRP1 · Un grupo de una factura repartida, con su importe (la base de ese grupo), en euros. */
export interface GrupoImporte { grupo: string; importe: number }

export interface RecibidaCorta {
  ejercicio: number; actividad: number; numero: number; fecha: string | null
  proveedor: string; nif: string; factura: string; grupo: string | null
  /** GRP1 · Repartida en varios grupos: cada uno con su importe (la base de ese grupo). Solo si son dos o más. */
  grupos?: GrupoImporte[]
  tramos: { base: number; pct: number; cuota: number }[]
  recargo: number
  retencion: { base: number; pct: number; cuota: number } | null
  total: number | null
  pagada: string | null
  importe_pagado: number | null
  /** ALT8 · El TipoFactura de ERP10 (1 normal, 3, 5 intracomunitaria, 7 inversión del sujeto pasivo…): Sumied lo guarda tal cual. */
  tipo_factura?: number | null
  /** REQ3 · La marca RecargoEquivalencia de ERP10 (compra de un minorista en recargo): su I.V.A. y su recargo no se deducen (303). */
  recargo_eq?: boolean
  /** REQ3 · Lo que ERP10 lleva al gasto (ImporteGasto1..5), solo si no es la base: el 130 cuenta eso, como ERP10 (p. ej. base + I.V.A. +
   *  recargo de una compra en recargo). null o ausente = la base. */
  gasto?: number | null
  /** COM1 · El I.V.A. (y el recargo) que ERP10 lleva al gasto en su propio grupo, el 19 «IVA soportado»: es parte de `gasto`, y no se
   *  deduce en el 303 (no puede ser gasto y deducirse a la vez). null o ausente = no lo lleva. */
  iva_gasto?: number | null
  /** PRO1 · La marca ProrrataIva de ERP10: con prorrata especial, deduce el % del año (303). */
  prorrata?: boolean
  /** CAJ1 · La marca CriterioCaja de ERP10: el proveedor está en el criterio de caja y su I.V.A. se deduce al pagarla (303). */
  criterio_caja?: boolean
  /** TRE1 · Las demás recibidas que ERP10 tiene con su mismo proveedor, número y total («2026|1|31» y su fecha), miradas entre TODAS las
   *  leídas y no solo en su lote. Vacía: ERP10 no tiene otra. Ausente: sin NIF o sin número, no se compara. */
  iguales?: { clave: string; fecha: string | null }[]
  /** TRE1 · Las que coinciden en dos de esas tres cosas: ERP10 las sigue teniendo (corregidas), así que no son una renumerada. */
  vivas?: string[]
}

export interface OtroCorto {
  ejercicio: number; actividad: number; numero: number; fecha: string | null
  proveedor: string; nif: string; grupo: string | null; concepto: string; importe: number | null; pagada: string | null
}

const num = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null
  const n = typeof x === 'number' ? x : Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const cero = (x: unknown) => num(x) ?? 0
const txt = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim())
/** Dos decimales, sin el ruido del double de ERP10 (0.1 + 0.2). */
const e2 = (n: number) => Math.round(n * 100) / 100
const c100 = (n: number) => Math.round(n * 100)
const ent = (x: unknown) => { const n = num(x); return n != null && Number.isInteger(n) ? n : null }

/** 20261004 → «2026-10-04»; 0, vacío o una fecha que no existe → null. */
export function fechaIso(x: unknown): string | null {
  const s = txt(x)
  if (!/^\d{8}$/.test(s)) return null
  const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso
}

/** El grupo de ERP10 («15», «015», 15) como el de Sumied («15»); lo que no es un número de 1 a 99 → null. */
export function grupoSumied(x: unknown): string | null {
  const s = txt(x)
  if (!/^\d{1,3}$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= 99 ? String(n).padStart(2, '0') : null
}

/** La clave de ERP10 de un documento, o por qué no la tiene. */
export function clave(f: Fila): { ejercicio: number; actividad: number; numero: number } | string {
  const ejercicio = ent(f.Ejercicio), actividad = ent(f.Actividad), numero = ent(f.Numero)
  if (ejercicio == null || ejercicio < 2000 || ejercicio > 2100) return 'sin ejercicio'
  if (actividad == null || actividad < 0) return 'sin actividad'
  if (numero == null || numero <= 0) return 'sin número'
  return { ejercicio, actividad, numero }
}

/**
 * GRP1 · Los grupos de un documento con su importe, juntando los repetidos (en el orden de ERP10). Si hay dos o más grupos
 * distintos con importe, va repartido: devuelve la lista; si no, undefined (un grupo, el de siempre).
 */
export function gruposRepartidos(xs: readonly { g: string | null; imp: number }[]): GrupoImporte[] | undefined {
  const m = new Map<string, number>()
  for (const x of xs) if (x.g && x.imp !== 0) m.set(x.g, e2((m.get(x.g) ?? 0) + x.imp))
  const out = [...m].map(([grupo, importe]) => ({ grupo, importe })).filter((x) => x.importe !== 0)
  return out.length > 1 ? out : undefined
}

/**
 * ALT4 · Claves ejercicio/actividad/número REPETIDAS en lo leído. ERP10 pagina con $orderby=Numero (no único entre actividades y
 * ejercicios): una página puede repetir una fila y saltarse otra con el recuento cuadrado. Si sale una repetida, falta otra: no se manda nada.
 */
export function clavesRepetidas(filas: readonly Fila[]): number {
  const vistas = new Set<string>()
  let rep = 0
  for (const f of filas) {
    const k = clave(f)
    if (typeof k === 'string') continue
    const id = `${k.ejercicio}/${k.actividad}/${k.numero}`
    if (vistas.has(id)) rep++; else vistas.add(id)
  }
  return rep
}
export const TEXTO_REPETIDAS = 'ERP10 ha dado filas repetidas al paginar (así que puede faltar alguna): no se ha traído nada. Vuelve a intentarlo.'

/**
 * REQ3 · Lo que ERP10 lleva al gasto de una recibida: la suma de sus ImporteGasto1..5, si no es la suma de sus bases (medido el 21/12: en
 * las corrientes es la base; en compras de un minorista en recargo y de actividades sin derecho a deducir, base + I.V.A. + recargo). Si es
 * la base, o no lleva ninguno, null (el 130 cuenta la base, como siempre).
 */
export function gastoErp10(tramos: readonly { base: number }[], grupos: readonly { imp: number }[]): number | null {
  const g = Math.round(grupos.reduce((s, x) => s + x.imp, 0) * 100)
  const b = Math.round(tramos.reduce((s, t) => s + t.base, 0) * 100)
  return g === 0 || g === b ? null : g / 100
}

/** Los grupos de gastos de ERP10 que no van al 130: los que cada empresa numera desde el 29 (suplidos, bien de inversión). */
const NO_COMPUTA_GASTO = new Set(['29', '30'])

/** COM1 · El grupo de gastos «IVA SOPORTADO»: ERP10 lo cuenta en la 02 del 130 (deducible en las 20 empresas medidas el 24/12) y es la 0205 de la Renta. */
export const GRUPO_IVA_SOPORTADO = '19'

/** VEN1 (26/12) · Su pareja en las ventas: el grupo de ingresos «IVA DEVENGADO». ERP10 lo cuenta como ingreso (sin la marca «no deducible» en las 14
 *  empresas medidas el 26/12), y es la 0176 de la Renta. */
export const GRUPO_IVA_DEVENGADO = '06'

/**
 * COM1 (24/12) · Una recibida cuyo I.V.A. no se deduce: ERP10 la reparte en el grupo de su gasto (justo la base) y el 19 (justo sus cuotas,
 * con el recargo). Medido en las 245 que el alta no metió. El 19 no es base: se quita del reparto y se devuelve aparte, en céntimos. Solo si
 * cuadra al céntimo; si no, los grupos tal cual (la base dice que no suman y la factura no entra). Va antes de mirar el suplido.
 */
export function sinIvaAlGasto<G extends { g: string | null; imp: number }>(grupos: readonly G[], baseCent: number, cuotasCent: number, delIva: string = GRUPO_IVA_SOPORTADO): { grupos: G[]; ivaGasto: number | null } {
  const suma = (xs: readonly G[]) => xs.reduce((n, x) => n + c100(x.imp), 0)
  const resto = grupos.filter((x) => x.g !== delIva)
  const iva = suma(grupos) - suma(resto)
  if (iva === 0 || iva !== cuotasCent || suma(resto) !== baseCent || !resto.some((x) => x.imp !== 0)) return { grupos: [...grupos], ivaGasto: null }
  return { grupos: resto, ivaGasto: iva }
}

/** VEN1 · Lo mismo en una emitida de quien no deduce: su base en su grupo y su I.V.A. repercutido en el 06 (medido: 1522, n.º 27 de 2026, y otras 115). */
export function sinIvaEnIngresos<G extends { g: string | null; imp: number }>(grupos: readonly G[], baseCent: number, cuotasCent: number): { grupos: G[]; ivaIngreso: number | null } {
  const x = sinIvaAlGasto(grupos, baseCent, cuotasCent, GRUPO_IVA_DEVENGADO)
  return { grupos: x.grupos, ivaIngreso: x.ivaGasto }
}

/**
 * DIF10 (23/12) · Los grupos de INGRESOS que en ERP10 no computan y Sumied no tiene (su catálogo es el oficial, 01…09): el 10 «SUPLIDOS», no
 * deducible en ERP10 (medido en el 1357: 43 emitidas de 2025). Solo se admite para apuntar el suplido de una emitida: fuera de la 01 del 130.
 */
const SUPLIDO_NO_COMPUTA = new Set(['10'])

/**
 * DIF10 · El suplido que ERP10 lleva en los grupos que no computan, si los demás suman la base (en un abono, también con los grupos en
 * positivo). Lo dice el propio grupo: no hace falta que el total lo confirme. Devuelve el suplido en céntimos y los grupos sin él; una factura
 * solo de suplido queda en el 01 a 0 €. Si no lo hay, `suplido` null y los grupos tal cual.
 */
export function sinSuplidoQueNoComputa<G extends { g: string | null; imp: number }>(grupos: readonly G[], baseCent: number): { grupos: (G | { g: string; imp: number })[]; suplido: number | null } {
  const suma = (xs: readonly G[]) => xs.reduce((s, x) => s + c100(x.imp), 0)
  const quedan = grupos.filter((x) => !SUPLIDO_NO_COMPUTA.has(x.g ?? ''))
  const suplido = suma(grupos) - suma(quedan), resto = suma(quedan)
  if (suplido === 0 || Math.abs(resto) !== Math.abs(baseCent)) return { grupos: [...grupos], suplido: null }
  return { grupos: quedan.length ? quedan : [{ g: '01', imp: 0 }], suplido: resto === baseCent ? suplido : -suplido }
}

/**
 * DIF10 · El grupo de una emitida sin grupo en ERP10 y con todo a 0 (anulada; el 1371, n.º 40 de 2026): el 01, como las demás a 0 €, que
 * ERP10 sí lleva con su grupo. No mueve ninguna cifra. Con algún importe, null: sigue sin entrar y se dice.
 */
export const grupoDeAnulada = (importesCent: readonly number[]): string | null => (importesCent.every((x) => x === 0) ? '01' : null)

/** Lo que el total de una factura de ERP10 puede bailar por el redondeo de sus cuotas (medido: hasta 3 céntimos). */
const REDONDEO_TOTAL = 5

/**
 * LOTE22 · El SUPLIDO de una factura de ERP10, en céntimos: ERP10 lo apunta como un grupo más, así que sus grupos suman la base MÁS el suplido.
 * Manda lo que dicen los grupos, y solo vale si el total lo confirma (lo que le sobra: total − bases − cuotas − recargos + retención, salvo el
 * céntimo de redondeo). null = no se sabe: los grupos van sin importe, con el signo cambiado, o descuadrados. Lo usan el alta y el cuadre.
 */
export function suplidoDeErp10(baseCent: number, gruposCent: number, restoCent: number): number | null {
  if (gruposCent === 0) return null
  const s = gruposCent - baseCent
  // DIF10 (23/12) · Los grupos suman justo la base: no hay suplido, le sobre lo que le sobre al total. ERP10 cuenta los grupos, no el total
  // (medido: 388 n.º 45 y 57 de 2026, 530 n.º 24 de 2025 y 1344 n.º 17 de 2026, con el total mal puesto).
  if (s === 0) return 0
  return Math.abs(s - restoCent) <= REDONDEO_TOTAL ? s : null
}

/**
 * LOTE22 · Una recibida con un SUPLIDO (medido en el 388, n.º 122 de 2025: grupo 29 «SUPLIDOS», no deducible). Se quita ese grupo del reparto,
 * como el suplido de las emitidas (IMP4): lo demás suma la base. Lo que va al gasto (REQ3) no lo cuenta si su grupo no computa; si computa,
 * sí. Si no es ese caso, los grupos tal cual. Importes en céntimos.
 */
export function sinSuplidoRecibida<G extends { g: string | null; imp: number }>(grupos: readonly G[], baseCent: number, restoCent: number): { grupos: G[]; fueraDelGasto: number } {
  const igual = { grupos: [...grupos], fueraDelGasto: 0 }
  const s = suplidoDeErp10(baseCent, grupos.reduce((n, x) => n + c100(x.imp), 0), restoCent)
  if (!s || grupos.filter((x) => x.imp !== 0).length < 2) return igual
  // Si dos grupos llevan justo ese importe, el que no computa; si no, el último.
  const noComputa = (x: G) => NO_COMPUTA_GASTO.has(x.g ?? '')
  const suyos = grupos.flatMap((x, i) => (c100(x.imp) === s ? [i] : []))
  const quita = suyos.filter((i) => noComputa(grupos[i])).at(-1) ?? suyos.at(-1)
  if (quita === undefined) return igual
  return { grupos: grupos.filter((_, j) => j !== quita), fueraDelGasto: noComputa(grupos[quita]) ? s : 0 }
}

/** Una recibida de ERP10 en la forma corta, con sus avisos; si va repartida en varios grupos, con todos ellos. */
export function recibidaCorta(f: Fila): { fila: RecibidaCorta | null; aviso: string | null } {
  const k = clave(f)
  if (typeof k === 'string') return { fila: null, aviso: `Una recibida de ERP10 ${k}: no entra.` }
  const tramos = [1, 2, 3, 4]
    .map((i) => ({ base: e2(cero(f[`Base${i}`])), pct: e2(cero(f[`Iva${i}`])), cuota: e2(cero(f[`Cuota${i}`])) }))
    .filter((t) => t.base !== 0 || t.cuota !== 0)
  const recargo = e2([1, 2, 3, 4].reduce((s, i) => s + cero(f[`CuotaRecargo${i}`]), 0))
  const cuotaRet = e2(cero(f.CuotaRetencion))
  // ALT8 · También la que ERP10 lleva con su % y sin cuota (la 176 del 78: 15 % y 0 €): Sumied la guarda igual, con su tipo y 0 €.
  const pctRet = e2(cero(f.PorcentajeRetencion)), baseRet = e2(cero(f.BaseRetencion))
  const retencion = cuotaRet !== 0 || pctRet !== 0 || baseRet !== 0 ? { base: baseRet, pct: pctRet, cuota: cuotaRet } : null
  // Los grupos: el principal (GrupoGastos con ImporteGasto1) y hasta cuatro más.
  const todos = [
    { g: grupoSumied(f.GrupoGastos), imp: cero(f.ImporteGasto1) },
    ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(f[`GrupoGastos${i}`]), imp: cero(f[`ImporteGasto${i}`]) })),
  ].filter((x) => x.g)
  const baseCent = c100(tramos.reduce((s, t) => s + t.base, 0))
  const { grupos: sinIva, ivaGasto } = sinIvaAlGasto(todos, baseCent, c100(tramos.reduce((s, t) => s + t.cuota, 0)) + c100(recargo))
  const { grupos, fueraDelGasto } = sinSuplidoRecibida(sinIva, baseCent,
    c100(cero(f.Total)) - c100(tramos.reduce((s, t) => s + t.base + t.cuota, 0)) - c100(recargo) + c100(cuotaRet))
  const conImporte = grupos.filter((x) => x.imp !== 0)
  const repartida = gruposRepartidos(grupos)
  const grupo = conImporte[0]?.g ?? grupos[0]?.g ?? null
  const pagada = f.FacturaPagada === true || fechaIso(f.FechaPago) ? fechaIso(f.FechaPago) : null
  return {
    fila: {
      ...k, fecha: fechaIso(f.Fecha), proveedor: txt(f.NombreProveedor).slice(0, 120), nif: txt(f.CifProveedor), factura: txt(f.NumeroFactura),
      grupo, ...(repartida ? { grupos: repartida } : {}), tramos, recargo, retencion, total: num(f.Total) == null ? null : e2(cero(f.Total)), pagada,
      importe_pagado: pagada && num(f.ImporteCobrado) ? e2(cero(f.ImporteCobrado)) : null,
      tipo_factura: ent(f.TipoFactura),
      recargo_eq: f.RecargoEquivalencia === true || f.RecargoEquivalencia === 1 || f.RecargoEquivalencia === '1',
      gasto: gastoErp10(tramos, fueraDelGasto !== 0 ? grupos : todos),
      ...(ivaGasto !== null ? { iva_gasto: ivaGasto / 100 } : {}),
      prorrata: f.ProrrataIva === true || f.ProrrataIva === 1 || f.ProrrataIva === '1',
      criterio_caja: f.CriterioCaja === true || f.CriterioCaja === 1 || f.CriterioCaja === '1',
    },
    aviso: null,
  }
}

/** Un otro gasto de ERP10 en la forma corta. */
export function otroCorto(o: Fila): { fila: OtroCorto | null; aviso: string | null } {
  const k = clave(o)
  if (typeof k === 'string') return { fila: null, aviso: `Un otro gasto de ERP10 ${k}: no entra.` }
  const pagada = o.FacturaPagada === true || fechaIso(o.FechaPago) ? fechaIso(o.FechaPago) : null
  return {
    fila: {
      ...k, fecha: fechaIso(o.Fecha), proveedor: txt(o.NombreProveedor), nif: txt(o.NifProveedor), grupo: grupoSumied(o.TipoGasto),
      concepto: txt(o.Concepto), importe: num(o.Importe) == null ? null : e2(cero(o.Importe)), pagada,
    },
    aviso: null,
  }
}

/** El n.º de factura y el NIF para comparar, como conta_clave_numero y _conta_nif_clave en la base. */
const soloLetras = (x: string) => x.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
const claveNumero = (x: string) => { const k = soloLetras(x); return /^(SN|SINNUMERO|SINNMERO|SINNUM|0+)$/.test(k) ? '' : k }
const claveNif = (x: string) => soloLetras(x).replace(/^(EUVAT|NIFIVA|VATNO|VAT|NIF|CIF|TVA)/, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '')

/** TRE1 · A cada recibida, las otras de ERP10 con su proveedor, número y total. Con eso la base no une dos facturas distintas. */
export function conIguales(rs: readonly RecibidaCorta[]): RecibidaCorta[] {
  const clave = (r: RecibidaCorta) => `${r.ejercicio}|${r.actividad}|${r.numero}`
  const partes = rs.map((r) => ({ nif: claveNif(r.nif), n: claveNumero(r.factura), t: r.total == null ? null : c100(r.total) }))
  // Por parejas de datos: NIF y número, NIF y total, número y total.
  const de = (p: (typeof partes)[number]) => [`a|${p.nif}|${p.n}`, `b|${p.nif}|${p.t}`, `c|${p.n}|${p.t}`]
  const grupos = new Map<string, number[]>()
  partes.forEach((p, i) => { for (const k of de(p)) { const g = grupos.get(k); if (g) g.push(i); else grupos.set(k, [i]) } })
  return rs.map((r, i) => {
    const p = partes[i]
    if (!p.nif || !p.n || p.t == null) return r
    const otras = [...new Set(de(p).flatMap((k) => grupos.get(k)!))].filter((x) => x !== i)
    const igual = (x: number) => partes[x].nif === p.nif && partes[x].n === p.n && partes[x].t === p.t
    const vivas = otras.filter((x) => !igual(x)).map((x) => clave(rs[x]))
    return { ...r, iguales: otras.filter(igual).map((x) => ({ clave: clave(rs[x]), fecha: rs[x].fecha })), ...(vivas.length ? { vivas } : {}) }
  })
}

/**
 * Lo leído de ERP10 → lo que se manda a la base: en la forma corta (de todos los ejercicios, o solo del pedido), con los
 * avisos. GRP1: las repartidas en varios grupos también se mandan, con sus grupos.
 */
export function paraLaBase(recibidas: readonly Fila[], otros: readonly Fila[], ejercicio: number | null = null):
  { recibidas: RecibidaCorta[]; otros: OtroCorto[]; avisos: string[]; deOtroAnio: number } {
  const avisos: string[] = []
  let deOtroAnio = 0
  const rs: RecibidaCorta[] = []
  for (const f of recibidas) {
    if (ejercicio != null && ent(f.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = recibidaCorta(f)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) rs.push(x.fila)
  }
  const os: OtroCorto[] = []
  for (const o of otros) {
    if (ejercicio != null && ent(o.Ejercicio) !== ejercicio) { deOtroAnio++; continue }
    const x = otroCorto(o)
    if (x.aviso) avisos.push(x.aviso)
    if (x.fila) os.push(x.fila)
  }
  return { recibidas: conIguales(rs), otros: os, avisos, deOtroAnio }
}

/** Lo que «Mirar qué entraría» enseña año a año: lo de la base. */
export interface PorEjercicio {
  ejercicio: number
  recibidas: { nuevas: number; casadas: number; ya: number; no_entran: number; sin_actividad: number }
  otros: { nuevos: number; casados: number; ya: number; no_entran: number; sin_actividad: number }
}
export function porEjercicio(deLaBase: Record<string, Record<string, number>> | null | undefined): PorEjercicio[] {
  const anios = new Set<number>(Object.keys(deLaBase ?? {}).map(Number).filter(Number.isFinite))
  return [...anios].sort((a, b) => b - a).map((a) => {
    const b = (deLaBase ?? {})[String(a)] ?? {}
    const n = (k: string) => Number(b[k] ?? 0)
    return {
      ejercicio: a,
      recibidas: { nuevas: n('recibidas_nuevas'), casadas: n('recibidas_casadas'), ya: n('recibidas_ya'), no_entran: n('recibidas_no_entran'), sin_actividad: n('recibidas_sin_actividad') },
      otros: { nuevos: n('otros_nuevos'), casados: n('otros_casados'), ya: n('otros_ya'), no_entran: n('otros_no_entran'), sin_actividad: n('otros_sin_actividad') },
    }
  })
}

/** La ruta de un listado del ejercicio, ordenada (para que las páginas salgan siempre en el mismo orden), con la misma
 *  forma de los parámetros que el resto de ERP10 (la clave tal cual, el valor con encodeURIComponent). */
export function rutaDelEjercicio(ruta: string, ejercicio: number, conFiltro: boolean): string {
  const p: [string, string][] = [...(conFiltro ? [['$filter', `Ejercicio eq ${ejercicio}`] as [string, string]] : []), ['$orderby', 'Numero']]
  return `${ruta}?${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}

// ── Las actividades: las de ERP10 atadas a las de Sumied por su epígrafe ─────────────────────────────────────────────
//
// GET /api/actividades → RespuestaPaginada[Actividad]: Codigo (el número que llevan las facturas en «Actividad»),
// NombreFiscal (40), Epigrafe (6), FechaInicio, FechaFin, TipoActividad… (Swagger, 13/12). En Sumied, company_activity
// guarda el epígrafe como «<sección>_<epígrafe>» (1 empresarial, 2 profesional: «2_799», «1_722»). Se atan por epígrafe y
// solo con las actividades VIVAS de Sumied (una dada de baja no recibe nada por epígrafe; con su número de ERP10, sí). Una actividad de ERP10 que no se puede atar
// (ninguna o más de una de Sumied con su epígrafe, o la de Sumied ya atada a otro número) NO se ata: lo suyo no se trae y
// se dice por qué. Nada va a la principal por defecto.

export interface ActividadSumied { id: string; iae: string | null; descripcion: string; viva: boolean; numeroErp10: number | null }
export interface ActividadAtada { numero: number; epigrafe: string; nombre: string; actividad_id: string | null; sumied: string | null; porque: string | null }

/** «2_799» → { seccion: '2', epigrafe: '799' }; «721.2» → { seccion: null, epigrafe: '7212' }. Solo cifras. */
export function epigrafeSumied(iae: string | null | undefined): { seccion: string | null; epigrafe: string } {
  const t = String(iae ?? '').trim()
  const m = /^([123])_(.+)$/.exec(t)
  return { seccion: m ? m[1] : null, epigrafe: (m ? m[2] : t).replace(/\D/g, '') }
}

/** ¿El epígrafe de ERP10 es el de esta actividad de Sumied? El mismo número, o con la sección delante («2799»). */
export function mismoEpigrafe(erp10: string, s: string | null | undefined): boolean {
  // «722.0» es el 722; «721.2» se queda como 7212, igual que en Sumied.
  const e = String(erp10 ?? '').trim().replace(/[.,]0+$/, '').replace(/\D/g, '')
  const { seccion, epigrafe } = epigrafeSumied(s)
  if (!e || !epigrafe) return false
  return e === epigrafe || (!!seccion && e === seccion + epigrafe)
}

/** Ata cada actividad de ERP10 a una de Sumied. Primero, la que ya tiene ese número (viva o de baja); si no, la única viva con su epígrafe. */
export function atarActividades(erp10: readonly Fila[], sumied: readonly ActividadSumied[]): ActividadAtada[] {
  const usadas = new Map<string, number>()
  const fuera: ActividadAtada[] = []
  const vivas = sumied.filter((a) => a.viva)
  const lista = erp10.map((a) => ({ numero: ent(a.Codigo), epigrafe: txt(a.Epigrafe), nombre: txt(a.NombreFiscal) }))
    .filter((a): a is { numero: number; epigrafe: string; nombre: string } => a.numero != null && a.numero >= 0)
    .sort((a, b) => a.numero - b.numero)
  for (const a of lista) {
    const nombreS = (x: ActividadSumied) => `${epigrafeSumied(x.iae).epigrafe} ${x.descripcion}`.trim()
    // 20/12 · Con su número de ERP10, aunque esté de baja: es ESA actividad, y lo de cuando estuvo de alta es suyo (la base ya lo
    // admite desde IMP4). Sin esto, el alta de un autónomo con actividades de baja en el año dejaba fuera sus documentos (el 462, el 841).
    // Si dos tienen el número (una viva atada por epígrafe y la de baja que ya lo tenía), manda la viva.
    const ya = vivas.find((x) => x.numeroErp10 === a.numero) ?? sumied.find((x) => x.numeroErp10 === a.numero)
    if (ya) { usadas.set(ya.id, a.numero); fuera.push({ ...a, actividad_id: ya.id, sumied: nombreS(ya), porque: null }); continue }
    const cand = vivas.filter((x) => mismoEpigrafe(a.epigrafe, x.iae))
    let porque: string | null = null
    if (!a.epigrafe) porque = 'ERP10 no dice su epígrafe'
    else if (cand.length === 0) porque = `ninguna actividad viva de Sumied tiene el epígrafe ${a.epigrafe}`
    else if (cand.length > 1) porque = `hay ${cand.length} actividades vivas en Sumied con el epígrafe ${a.epigrafe}`
    else if (cand[0].numeroErp10 != null && cand[0].numeroErp10 !== a.numero) porque = `la de Sumied con ese epígrafe ya es la actividad ${cand[0].numeroErp10} de ERP10`
    else if (usadas.has(cand[0].id)) porque = `la de Sumied con ese epígrafe ya está atada a la actividad ${usadas.get(cand[0].id)} de ERP10`
    if (porque) { fuera.push({ ...a, actividad_id: null, sumied: null, porque }); continue }
    usadas.set(cand[0].id, a.numero)
    fuera.push({ ...a, actividad_id: cand[0].id, sumied: nombreS(cand[0]), porque: null })
  }
  return fuera
}

/** Una línea por actividad, para la pantalla: «Actividad 1 de ERP10 (799 …) → 799 Gestorías» o por qué no se ata. */
export function textoActividad(a: ActividadAtada): string {
  const de = `Actividad ${a.numero} de ERP10 (epígrafe ${a.epigrafe || '—'}${a.nombre ? `, ${a.nombre}` : ''})`
  return a.actividad_id ? `${de} → ${a.sumied}.` : `${de}: no se ata porque ${a.porque}; lo suyo no se trae.`
}
