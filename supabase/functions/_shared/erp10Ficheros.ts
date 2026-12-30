// supabase/functions/_shared/erp10Ficheros.ts (antes src/modules/conta/erp10/ficheros.ts)
//
// X10c (19/11): aquí, sin nada del navegador, para que el servidor (conta-erp10-escribir) arme
// lo que escribe en ERP10 desde la base con las MISMAS reglas que el Excel. El libro .xlsx
// (libroErp10) se queda en src/modules/conta/erp10/ficheros.ts, que vuelve a exportar esto.
//
// X03 · LO QUE ESCRIBE LOS FICHEROS DE LA SALIDA A ERP10: subcuentas.xlsx y
// recibidas.xlsx (encargo X03, 17/11); X05, expedidas.xlsx. Puro: sin red ni
// base. Lo usa la pantalla «Salida a ERP10» con lo que lee de
// conta_erp10_por_salir y de cada asiento.
//
//   · Las columnas salen de la configuración de ERP10 (configuracion.ts), no se
//     escriben a mano: las de recibidas, con columnas() de Diez tal cual; las de
//     subcuentas, con una copia mínima (su XML usa <Configuracion_Subcuentas>,
//     que el lector de Diez no busca). Nada de Diez se toca.
//   · La forma del fichero que entró en ERP10 el 15-16/11: una hoja, sin fila de
//     títulos, una fila por factura; fechas como fecha; subcuentas, número de
//     factura y NIF como texto; importes como número, con su signo (un abono, en
//     negativo entero); el % de IVA, entero.
//   · Cada fila cumple su regla de cuadre, o no sale:
//       OI:        total = bases + cuotas − cuota de la retención;
//       ISP y AIS: total = bases − cuota de la retención (la cuota va, pero no suma);
//       siempre:   las cuentas de gasto suman las bases.
//   · Lo que no puede salir no entra en el fichero y se dice antes, con una frase
//     para un administrativo («Qué mirar antes de sacarlo»).

import { colocar, columnas, type Celda } from './diezExcel.ts'
import { COLUMNA_SERIE_EXPEDIDAS, XML_ASIENTOS, XML_EXPEDIDAS, XML_EXPEDIDAS_ERP10, XML_RECIBIDAS, XML_SUBCUENTAS } from './erp10Configuracion.ts'

export type Fila = (string | number)[]

// ── Las cuentas, al largo de ERP10 ───────────────────────────────────────────────

/**
 * El código de una subcuenta de Sumied en ERP10: la misma regla que
 * public.conta_erp10_subcuenta (X02), para hacerlo en el navegador sin ir a la
 * base por cada cuenta. Igual si ya tiene el largo; si no, la plantilla y lo de
 * detrás sin sus ceros, rellenando con ceros por el medio. Nulo si no cabe.
 */
export function subcuentaErp10(codigo: string, plantilla: string, largo: number): string | null {
  if (!/^[0-9]+$/.test(codigo) || !plantilla || !codigo.startsWith(plantilla)) return null
  if (codigo.length === largo) return codigo
  const resto = codigo.slice(plantilla.length).replace(/^0+/, '')
  if (plantilla.length + resto.length > largo) return null
  return plantilla + resto.padStart(largo - plantilla.length, '0')
}

/** El plan de la empresa: código de Sumied → su plantilla (company_account.template_code). */
export type Plan = ReadonlyMap<string, string>

/**
 * Las cuentas de una salida, convertidas, con las que no caben y las que chocan
 * (dos de Sumied que darían la misma en ERP10, entre ellas o con una que ya
 * salió). Ninguna de las que chocan sale.
 */
export function convertirCuentas(codigos: Iterable<string>, plan: Plan, largo: number, yaSalidas: ReadonlyMap<string, string> = new Map()) {
  const erp = new Map<string, string>()
  const noCaben = new Map<string, string>()
  const porErp = new Map<string, string[]>()
  for (const c of new Set(codigos)) {
    const plantilla = plan.get(c)
    const x = plantilla === undefined ? null : subcuentaErp10(c, plantilla, largo)
    if (x === null) {
      noCaben.set(c, plantilla === undefined ? `La cuenta ${c} no está en el plan de la empresa.` : `La cuenta ${c} no cabe en ERP10, que usa ${largo} cifras.`)
      continue
    }
    erp.set(c, x)
    porErp.set(x, [...(porErp.get(x) ?? []), c])
  }
  for (const [x, cs] of porErp) {
    const salida = yaSalidas.get(x)
    const todas = [...new Set([...cs, ...(salida !== undefined ? [salida] : [])])].sort((a, b) => a.length - b.length || a.localeCompare(b))
    if (todas.length < 2) continue
    for (const c of cs) {
      erp.delete(c)
      noCaben.set(c, `Las cuentas ${todas.join(' y ')} quedarían en ERP10 como la misma, ${x}: no sale ninguna de las dos hasta que se cambie una.`)
    }
  }
  return { erp, noCaben }
}

// ── Las recibidas ────────────────────────────────────────────────────────────────

/** Una línea del asiento de una recibida: lo de conta_recibida_envio, más lo que dice de IVA y retención la línea. */
export type LineaRecibida = {
  cuenta: string
  debe: number
  haber: number
  /** % del IVA y su base (en las líneas de IVA). */
  tipoIva: number | null
  baseIva: number | null
  /** journal_line.vat_deductible: «no» o «prorrata» no salen. */
  deducible?: 'yes' | 'no' | 'prorrata' | null
  /** % de recargo de equivalencia del tipo de la línea, si lo lleva. */
  recargo?: number | null
  /** journal_line.withholding_model de la línea de retención: 115 alquiler, 111 profesional. */
  modeloRetencion?: '111' | '115' | '123' | null
  /** RET4 · journal_line.withholding_base de la línea de retención: sobre qué parte del gasto retiene. Nulo, sobre todo él. */
  baseRetencion?: number | null
}

/**
 * De qué es la compra. Sumied no separa una intracomunitaria de servicios de una
 * de bienes (las dos con el tipo «ue_compra»): lo dice quien la monta.
 */
export type Operacion = 'interior' | 'isp' | 'intra_servicios' | 'intra_bienes' | 'importacion' | 'otra'

export type RecibidaParaErp10 = {
  entryId: string
  /** AAAA-MM-DD: la del asiento de Sumied (fecha contable, fiscal y de introducción). */
  fecha: string
  factura: { numero: string | null; fecha: string }
  proveedor: { nombre: string; nif: string | null }
  lineas: LineaRecibida[]
  operacion: Operacion
  /** Si Sumied tiene su PDF. */
  tienePdf: boolean
  /**
   * A30 · En una inversión del sujeto pasivo (operacion «isp»), si es la de España (clase isp_nacional: el tipo de operación
   * «isp_interior» de la factura, o el régimen de IVA de su ficha) y no la de fuera de la UE, que va con el mismo tipo de IVA.
   * Lo pone quien lee la base (erp10Lectura.ts, marcarIspInterior). Sin saberlo, no sale por la conexión.
   */
  ispInterior?: boolean | null
}

export type NoSale = { entryId: string; numero: string; porque: string }

const c = (x: number) => Math.round(Number(x) * 100)
const e = (x: number) => x / 100
/** R16 · Céntimos en palabras, para los porqués: «1.099,00 €» (con los miles, también de cuatro cifras). */
const euros = (cent: number) => {
  const [ent, dec] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${cent < 0 ? '−' : ''}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec} €`
}
const fechaCelda = (aaaammdd: string) => `${aaaammdd}T12:00:00.000Z`
const TIPO_OPERACION: Partial<Record<Operacion, string>> = { interior: 'OI', isp: 'ISP', intra_servicios: 'AIS' }
const NO_VA_OPERACION: Record<Exclude<Operacion, 'interior' | 'isp' | 'intra_servicios'>, string> = {
  intra_bienes: 'Es una compra de bienes en otro país de la UE, y ERP10 solo la admite al importar si es de servicios. Métela a mano en ERP10.',
  importacion: 'Es una importación, y ERP10 no la admite al importar. Métela a mano en ERP10.',
  otra: 'Tiene un tipo de operación que ERP10 no admite al importar. Métela a mano en ERP10.',
}

/** Lo que se ha leído de una recibida, en céntimos, antes de ponerla en su fila. */
export type RecibidaLeida = {
  entryId: string
  numero: string
  fechaFactura: string
  fechaAsiento: string
  nif: string
  nombre: string
  proveedor: string
  tipoOperacion: string
  gastos: { cuenta: string; importe: number }[]
  iva: { pct: number; base: number; cuota: number }[]
  retencion: { tipo: 'ALQ' | 'PRO'; cuenta: string; base: number; pct: number; cuota: number } | null
  total: number
  tienePdf: boolean
  /** A30 · Una inversión del sujeto pasivo de España (no de fuera de la UE); null, sin saberlo. Solo con tipoOperacion «ISP». */
  ispInterior?: boolean | null
  /** ESP9 · Su IVA no se deduce y va entero al gasto: en ERP10, una línea al 0 % por el total. Solo por la conexión. */
  ivaAlGasto?: true
  /** EMC14 · Los suplidos que el proveedor pagó por la empresa (555 y 521), en céntimos: ni gasto ni base de IVA, y sí en el total. Solo por la conexión. */
  suplidos?: { cuenta: string; importe: number }[]
  /** RET4 · Solo retiene parte del gasto (retencion.base es esa parte). Solo por la conexión. */
  retencionParcial?: true
}

/** Lee el asiento de una recibida. Lo que no puede ir en el fichero de ERP10 devuelve su porqué. */
export function leerRecibida(r: RecibidaParaErp10): RecibidaLeida | NoSale {
  const numero = String(r.factura.numero ?? '').trim()
  const no = (porque: string): NoSale => ({ entryId: r.entryId, numero, porque })
  if (!numero) return no('No tiene número de factura.')
  const tipoOperacion = TIPO_OPERACION[r.operacion]
  if (!tipoOperacion) return no(NO_VA_OPERACION[r.operacion as keyof typeof NO_VA_OPERACION])

  const gastos = new Map<string, number>()
  const iva = new Map<number, { base: number; cuota: number }>()
  const prov = new Map<string, number>()
  const ret = new Map<string, { cuota: number; modelo: string | null; base: number | null }>()
  const sup = new Map<string, number>()
  let autoliquidada = 0
  // ESP9 (30/12) · Todo su IVA es gasto (no se deduce nada): ninguna línea de IVA soportado y la cuota, en una cuenta de gasto.
  const alGasto = r.operacion === 'interior' && r.lineas.some((l) => /^[26]/.test(l.cuenta) && l.tipoIva != null)
    && !r.lineas.some((l) => /^47[27]/.test(l.cuenta) && c(l.debe) !== c(l.haber))
  for (const l of r.lineas) {
    const neto = c(l.debe) - c(l.haber)
    if (/^[26]/.test(l.cuenta)) {
      if (l.tipoIva != null && !(alGasto && l.deducible === 'no')) return no('Lleva IVA no deducible, y ERP10 no lo admite al importar. Métela a mano en ERP10.')
      gastos.set(l.cuenta, (gastos.get(l.cuenta) ?? 0) + neto)
    } else if (/^472/.test(l.cuenta)) {
      if (l.deducible === 'no') return no('Lleva IVA no deducible, y ERP10 no lo admite al importar. Métela a mano en ERP10.')
      if (l.deducible === 'prorrata') return no('Lleva IVA con prorrata, y ERP10 no lo admite al importar. Métela a mano en ERP10.')
      if (l.recargo != null && Number(l.recargo) !== 0) return no('Lleva recargo de equivalencia, y ERP10 no lo admite al importar. Métela a mano en ERP10.')
      if (l.tipoIva == null || l.baseIva == null) return no(`La línea de IVA de la cuenta ${l.cuenta} no tiene su tipo y su base.`)
      const pct = Number(l.tipoIva)
      const x = iva.get(pct) ?? { base: 0, cuota: 0 }
      x.base += c(Math.abs(Number(l.baseIva))) * (neto < 0 ? -1 : 1); x.cuota += neto
      iva.set(pct, x)
    } else if (/^477/.test(l.cuenta)) {
      // La autoliquidación de la ISP o de la intracomunitaria: el repercutido que compensa el soportado.
      if (r.operacion === 'interior') return no(`Lleva IVA repercutido (cuenta ${l.cuenta}) sin ser una inversión del sujeto pasivo ni intracomunitaria.`)
      autoliquidada += -neto
    } else if (/^4[01]/.test(l.cuenta)) {
      prov.set(l.cuenta, (prov.get(l.cuenta) ?? 0) - neto)
    } else if (/^4751/.test(l.cuenta)) {
      const x = ret.get(l.cuenta) ?? { cuota: 0, modelo: null, base: 0 }
      x.cuota += -neto; x.modelo = x.modelo ?? l.modeloRetencion ?? null
      // RET4 · Con el signo de su cuota, como la del IVA. Si una de sus líneas no la dice, no se sabe.
      x.base = x.base == null || l.baseRetencion == null ? null : x.base + c(Math.abs(Number(l.baseRetencion))) * (neto > 0 ? -1 : 1)
      ret.set(l.cuenta, x)
    } else if (/^(555|521)/.test(l.cuenta)) {
      sup.set(l.cuenta, (sup.get(l.cuenta) ?? 0) + neto)
    } else {
      return no(`Lleva la cuenta ${l.cuenta}, que no es de gasto, IVA, proveedor ni retención. Métela a mano en ERP10.`)
    }
  }

  const gastosVivos = [...gastos].filter(([, v]) => v !== 0)
  if (gastosVivos.length === 0) return no('No lleva ninguna cuenta de gasto.')
  if (iva.size > 4) return no(`Esta factura lleva ${iva.size} tipos de IVA y ERP10 admite 4 al importar. Métela a mano en ERP10.`)
  if (prov.size !== 1) return no(prov.size === 0 ? 'No lleva la cuenta del proveedor.' : `Va a ${prov.size} cuentas de proveedor y tiene que ir a una.`)
  if (ret.size > 1) return no('Lleva más de una retención. Métela a mano en ERP10.')
  const [proveedor, total] = [...prov][0]
  if (total === 0) return no('El total de la factura es cero.')
  // EMC14 (30/12) · Con suplidos, solo una compra normal con su IVA deducido.
  const suplidos = [...sup].filter(([, v]) => v !== 0).map(([cuenta, importe]) => ({ cuenta, importe }))
  if (suplidos.some((s) => s.importe < 0)) return no(`Lleva la cuenta ${suplidos.find((s) => s.importe < 0)!.cuenta} al haber, y ahí solo se espera un suplido que pagó el proveedor. Métela a mano en ERP10.`)
  if (suplidos.length && (total < 0 || ret.size || alGasto || r.operacion !== 'interior')) {
    return no(`Es una compra con suplidos y además ${total < 0 ? 'un abono' : ret.size ? 'lleva retención' : alGasto ? 'su IVA va al gasto' : 'no es de España'}, y por la conexión no está medido. Métela a mano en ERP10.`)
  }

  const sumaGastos = gastosVivos.reduce((t, [, v]) => t + v, 0)
  const ivas = iva.size
    ? [...iva].sort(([a], [b]) => a - b).map(([pct, x]) => ({ pct, base: x.base, cuota: x.cuota }))
    // Sin IVA: una línea al 0 %, con la base de los gastos (como en Diez).
    : [{ pct: 0, base: sumaGastos, cuota: 0 }]
  for (const x of ivas) if (!Number.isInteger(x.pct)) return no(`Lleva un IVA del ${x.pct} %, que no es un tipo entero.`)
  if (tipoOperacion !== 'OI' && autoliquidada !== ivas.reduce((t, x) => t + x.cuota, 0)) {
    return no('El IVA autoliquidado no es igual al soportado: revisa el asiento.')
  }

  let retencion: RecibidaLeida['retencion'] = null, retencionParcial = false
  if (ret.size === 1) {
    const [cuenta, x] = [...ret][0]
    const tipo = x.modelo === '115' ? 'ALQ' : x.modelo === '111' ? 'PRO' : null
    if (!tipo) return no('Lleva una retención que no es de alquiler ni de profesional. Métela a mano en ERP10.')
    // RET4 (30/12) · Retiene solo sobre parte del gasto (la asesoría, sí; sus extras, no): esa parte la dice la línea. En una compra normal, en positivo y con su IVA deducido.
    // Si lo retenido sale con el mismo % de todo el gasto (la base difiere en céntimos), retiene sobre todo, como siempre.
    const pctDe = (b: number) => (b ? Math.round((x.cuota * 100) / b) : 0)
    const sobreTodo = Math.round((sumaGastos * pctDe(sumaGastos)) / 100) === x.cuota
    retencionParcial = x.base != null && x.base > 0 && x.base < sumaGastos && r.operacion === 'interior' && !alGasto && !(sobreTodo && pctDe(x.base) === pctDe(sumaGastos))
    const base = retencionParcial ? x.base! : sumaGastos
    const pct = pctDe(base)
    if (Math.round((base * pct) / 100) !== x.cuota) return no('La retención no es un tanto por ciento entero de la base.')
    retencion = { tipo, cuenta, base, pct, cuota: x.cuota }
  }

  return {
    entryId: r.entryId, numero, fechaFactura: r.factura.fecha, fechaAsiento: r.fecha,
    nif: String(r.proveedor.nif ?? '').trim(), nombre: r.proveedor.nombre, proveedor, tipoOperacion,
    gastos: gastosVivos.map(([cuenta, importe]) => ({ cuenta, importe })),
    iva: ivas, retencion, total, tienePdf: r.tienePdf, ...(alGasto ? { ivaAlGasto: true as const } : {}), ...(suplidos.length ? { suplidos } : {}),
    ...(retencionParcial ? { retencionParcial: true as const } : {}),
    ...(tipoOperacion === 'ISP' ? { ispInterior: typeof r.ispInterior === 'boolean' ? r.ispInterior : null } : {}),
  }
}

/** La regla de cuadre de cada fila (las 1.683 del fichero medido la cumplen todas). Nulo si cuadra; si no, por qué. */
export function cuadre(x: Pick<RecibidaLeida, 'tipoOperacion' | 'gastos' | 'iva' | 'retencion' | 'total' | 'suplidos'>): string | null {
  const bases = x.iva.reduce((t, i) => t + i.base, 0)
  const cuotas = x.iva.reduce((t, i) => t + i.cuota, 0)
  const ret = x.retencion?.cuota ?? 0
  if (x.gastos.reduce((t, g) => t + g.importe, 0) !== bases) return 'Las cuentas de gasto no suman las bases del IVA.'
  const sup = (x.suplidos ?? []).reduce((t, s) => t + s.importe, 0)
  const esperado = (x.tipoOperacion === 'OI' ? bases + cuotas - ret : bases - ret) + sup
  if (esperado !== x.total) {
    if (sup) return 'El total no es bases más cuotas más los suplidos.'
    return x.tipoOperacion === 'OI'
      ? 'El total no es bases más cuotas menos la retención.'
      : 'El total no es la base menos la retención (en una inversión del sujeto pasivo o intracomunitaria, la cuota no suma).'
  }
  return null
}

/**
 * El nombre de un PDF en la carpeta de la salida: AAAAMMDD_proveedor_numero.pdf,
 * solo con letras sin tilde, cifras, guion y guion bajo. Si se repite dentro de
 * la salida, lleva _2, _3… detrás.
 */
export function nombrePdf(o: { fechaFactura: string; proveedor: string; numero: string }, usados: Set<string>): string {
  const limpio = (s: string, max: number) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'sin-nombre'
  const base = `${o.fechaFactura.replace(/-/g, '')}_${limpio(o.proveedor, 30)}_${limpio(o.numero, 30)}`
  let n = `${base}.pdf`
  for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${base}_${i}.pdf`
  usados.add(n.toLowerCase())
  return n
}

/** La ruta del PDF en el ordenador donde se importa: la carpeta (de la ficha de la empresa) y el nombre. */
export function rutaPdf(carpeta: string, nombre: string): string {
  const sep = carpeta.includes('/') && !carpeta.includes('\\') ? '/' : '\\'
  return `${carpeta.replace(/[\\/]+$/, '')}${sep}${nombre}`
}

/** R16b · Cuántas cuentas de gasto caben en el fichero de recibidas. Con más, la factura solo sale por la conexión. */
export const GASTOS_EN_EL_EXCEL = 2

/**
 * La fila del fichero de recibidas: cada dato en la columna que dice la configuración de ERP10. R16b · Con más de dos cuentas de
 * gasto no va a ningún fichero (`soloConexion`, paraElExcel): las demás se ponen al final para que su huella las lleve todas.
 */
export function filaRecibida(x: RecibidaLeida, cuentas: ReadonlyMap<string, string>, ruta: string, xml = XML_RECIBIDAS): Fila {
  const cta = (k: string) => cuentas.get(k) ?? k
  const v: Record<string, Celda> = {
    '002': fechaCelda(x.fechaFactura), '004': cta(x.proveedor), '006': x.numero,
    '057': ruta, '045': e(x.total), '003': x.nif,
    '041': cta(x.gastos[0].cuenta), '043': e(x.gastos[0].importe),
    '092': x.gastos[1] ? cta(x.gastos[1].cuenta) : '', '094': x.gastos[1] ? e(x.gastos[1].importe) : '',
    '001': fechaCelda(x.fechaAsiento), '090': fechaCelda(x.fechaAsiento), '118': fechaCelda(x.fechaAsiento),
    '009': x.tipoOperacion,
  }
  // IVA 1 a 4: base, % y cuota (010-012, 013-015, 016-018, 019-021).
  x.iva.forEach((i, k) => {
    const b = 10 + k * 3
    v[String(b).padStart(3, '0')] = e(i.base); v[String(b + 1).padStart(3, '0')] = i.pct; v[String(b + 2).padStart(3, '0')] = e(i.cuota)
  })
  if (x.retencion) {
    v['038'] = cta(x.retencion.cuenta); v['035'] = e(x.retencion.base); v['036'] = x.retencion.pct
    v['037'] = e(x.retencion.cuota); v['034'] = x.retencion.tipo
  }
  // EMC14 · Los suplidos, al final: esa fila no va al Excel, y así su huella los lleva.
  return [...(colocar(v, columnas(xml)) as Fila), ...[...x.gastos.slice(GASTOS_EN_EL_EXCEL), ...(x.suplidos ?? [])].flatMap((g) => [cta(g.cuenta), e(g.importe)])]
}

/** Los tipos de operación que conoce la configuración de recibidas (Configuracion2 › Campo009). */
export function tiposOperacionDelXml(xml = XML_RECIBIDAS): string[] {
  const b = xml.match(/<Configuracion2>[\s\S]*?<Campo009>([\s\S]*?)<\/Campo009>/)?.[1] ?? ''
  return [...b.matchAll(/<Valor\d+>([^<]+)<\/Valor\d+>/g)].map((m) => m[1])
}
/** Los tipos de retención que conoce (Configuracion2 › Campo034). */
export function tiposRetencionDelXml(xml = XML_RECIBIDAS): string[] {
  const b = xml.match(/<Configuracion2>[\s\S]*?<Campo034>([\s\S]*?)<\/Campo034>/)?.[1] ?? ''
  return [...b.matchAll(/<Valor\d+>([^<]+)<\/Valor\d+>/g)].map((m) => m[1])
}

/**
 * X10b · La recibida para sacarla a ERP10 por la conexión (conta-erp10-escribir): lo mismo que
 * va a su fila del Excel (la leída, en céntimos), con las cuentas YA en ERP10. La factura la
 * arma el servidor (_shared/erp10Escribir.ts, RecibidaParaApi: la misma forma).
 */
export type RecibidaParaApi = Omit<RecibidaLeida, 'tienePdf' | 'gastos' | 'retencion'> & {
  gastos: { cuenta: string; importe: number }[]
  retencion: RecibidaLeida['retencion']
  /** ESP7 · En esta empresa los abonos de proveedor suben por la conexión (conta_erp10_salida_empresa.abonos_solos). Sin esto, con el Excel. */
  abonoPorApi?: boolean
}
export function recibidaParaApi(x: RecibidaLeida, erp: ReadonlyMap<string, string>): RecibidaParaApi {
  const a = (k: string) => erp.get(k) ?? k
  return {
    entryId: x.entryId, numero: x.numero, fechaFactura: x.fechaFactura, fechaAsiento: x.fechaAsiento, nif: x.nif, nombre: x.nombre,
    proveedor: a(x.proveedor), tipoOperacion: x.tipoOperacion, gastos: x.gastos.map((g) => ({ cuenta: a(g.cuenta), importe: g.importe })),
    iva: x.iva, retencion: x.retencion ? { ...x.retencion, cuenta: a(x.retencion.cuenta) } : null, total: x.total,
    ...(x.tipoOperacion === 'ISP' ? { ispInterior: x.ispInterior ?? null } : {}),
    ...(x.suplidos ? { suplidos: x.suplidos.map((s) => ({ cuenta: a(s.cuenta), importe: s.importe })) } : {}),
  }
}
/**
 * A28 (05/12) · Las retenciones de las RECIBIDAS que salen por la conexión: solo las medidas, cada una con su TipoRetencion de
 * FacturaData y la subcuenta (de ERP10) que pone ERP10 en el asiento por ese tipo (FacturaData no tiene campo para ella).
 * Medidas con «Mirar una factura de ERP10» en el ERP10 de QBO INTEGRITY (empresa 1000), solo leyendo:
 *   · 2026/2/385 (módulos, 1 %): TipoRetencion 5 · BaseRetencion 2300 · PorcentajeRetencion 1 · CuotaRetencion 23;
 *     TotalFactura 2760 = bases 2300 + cuotas 483 − retención 23; asiento 62300000 D 2300 · 47200021 D 483 ·
 *     47510001 H 23 · 40000333 H 2760.
 *   · 2026/2/368 (profesionales, 15 %): TipoRetencion 1 · BaseRetencion 3288,35 · PorcentajeRetencion 15 ·
 *     CuotaRetencion 493,25; TotalFactura 3485,65 = bases + cuotas − retención (su asiento, traído a Sumied: la 47510015).
 * Cada una por su modelo (el de la línea de la 4751: 111 → «PRO»), su % y su subcuenta. Otra (alquileres, 115; el 7 %; el
 * 19 %…) no sale por aquí hasta medirla: sale con el Excel, como siempre.
 */
export const RETENCIONES_RECIBIDAS: readonly { tipo: 'PRO' | 'ALQ'; pct: number; cuenta: string; tipoRetencion: number; que: string }[] = [
  { tipo: 'PRO', pct: 1, cuenta: '47510001', tipoRetencion: 5, que: 'actividades en módulos (1 %)' },
  { tipo: 'PRO', pct: 15, cuenta: '47510015', tipoRetencion: 1, que: 'profesionales (15 %)' },
]
/** A28 · La retención medida que corresponde a la de una recibida (con las cuentas de ERP10); o null (sin medir). */
export function retencionMedida(r: NonNullable<RecibidaLeida['retencion']>) {
  return RETENCIONES_RECIBIDAS.find((m) => m.tipo === r.tipo && m.pct === r.pct && m.cuenta === r.cuenta) ?? null
}
/**
 * X10b · ¿Sale por la conexión? Lo medido: operación interior, hasta tres tipos de IVA y, A28, sin retención o con una de las
 * medidas. A30, también la inversión del sujeto pasivo de España (ISP interior), sin retención; FRC2, y la de fuera de la UE. ESP9, y la
 * intracomunitaria de servicios. Lo demás (una autoliquidada con retención, otra retención, más de tres tipos), con el Excel.
 */
export function salePorLaConexion(x: RecibidaParaApi): boolean {
  const comun = x.iva.length >= 1 && x.iva.length <= 3 && !!x.numero.trim()
  if (x.tipoOperacion === 'ISP') return comun && x.ispInterior != null && !x.retencion
  if (x.tipoOperacion === 'AIS') return comun && !x.retencion
  return x.tipoOperacion === 'OI' && (!x.retencion || !!retencionMedida(x.retencion)) && comun
}

export type SalidaRecibidas = {
  /** `usa`: las cuentas de Sumied de la fila (para ver, con las emitidas, las que chocan entre las dos). `api`: X10b. */
  filas: { entryId: string; numero: string; fila: Fila; pdf: string | null; usa: string[]; api: RecibidaParaApi; soloConexion: boolean }[]
  noSalen: NoSale[]
  /** Las cuentas de Sumied que usan las filas que salen (para el fichero de subcuentas). */
  cuentas: Set<string>
}

/**
 * Las recibidas de una salida: las que van al fichero, con su fila y el nombre de
 * su PDF, y las que no, con su porqué. Las cuentas se convierten todas juntas,
 * para ver las que chocan entre sí o con las que ya salieron.
 */
export function prepararRecibidas(lista: readonly RecibidaParaErp10[], o: {
  plan: Plan; largo: number; carpetaPdf: string; yaSalidas?: ReadonlyMap<string, string>; xml?: string
  /** Los nombres de PDF ya usados en la misma salida (X05: las emitidas van en el mismo zip). */
  usados?: Set<string>
}): SalidaRecibidas {
  const xml = o.xml ?? XML_RECIBIDAS
  const operaciones = tiposOperacionDelXml(xml); const retenciones = tiposRetencionDelXml(xml)
  const noSalen: NoSale[] = []
  const leidas: RecibidaLeida[] = []
  for (const r of lista) {
    const x = leerRecibida(r)
    if ('porque' in x) { noSalen.push(x); continue }
    if (!operaciones.includes(x.tipoOperacion)) { noSalen.push({ entryId: x.entryId, numero: x.numero, porque: `La configuración de ERP10 no conoce el tipo de operación «${x.tipoOperacion}».` }); continue }
    if (x.retencion && !retenciones.includes(x.retencion.tipo)) { noSalen.push({ entryId: x.entryId, numero: x.numero, porque: `La configuración de ERP10 no conoce la retención «${x.retencion.tipo}».` }); continue }
    const mal = cuadre(x)
    if (mal) { noSalen.push({ entryId: x.entryId, numero: x.numero, porque: `${mal} No sale.` }); continue }
    leidas.push(x)
  }
  const usadasPor = (x: RecibidaLeida) => [x.proveedor, ...x.gastos.map((g) => g.cuenta), ...(x.suplidos ?? []).map((s) => s.cuenta), ...(x.retencion ? [x.retencion.cuenta] : [])]
  const { erp, noCaben } = convertirCuentas(leidas.flatMap(usadasPor), o.plan, o.largo, o.yaSalidas)
  const filas: SalidaRecibidas['filas'] = []
  const cuentas = new Set<string>()
  const usados = o.usados ?? new Set<string>()
  for (const x of leidas) {
    const malas = usadasPor(x).filter((k) => noCaben.has(k))
    if (malas.length) { noSalen.push({ entryId: x.entryId, numero: x.numero, porque: noCaben.get(malas[0])! }); continue }
    const api = recibidaParaApi(x, erp)
    // R16b · Con más de dos cuentas de gasto no cabe en el Excel: sale por la conexión, si es de las que salen por ella.
    const soloConexion = x.gastos.length > GASTOS_EN_EL_EXCEL || !!x.ivaAlGasto || !!x.suplidos || !!x.retencionParcial
    if (x.ivaAlGasto && (x.total < 0 || !salePorLaConexion(api))) {
      noSalen.push({ entryId: x.entryId, numero: x.numero, porque: 'Lleva IVA no deducible y es un abono o lleva retención, y eso por la conexión no está medido. Métela a mano en ERP10.' }); continue
    }
    if (x.suplidos && !salePorLaConexion(api)) {
      noSalen.push({ entryId: x.entryId, numero: x.numero, porque: 'Lleva suplidos y más tipos de IVA de los que salen por la conexión. Métela a mano en ERP10.' }); continue
    }
    // RET4 · La que retiene sobre parte de la base, solo por la conexión: con una retención de las medidas.
    if (x.retencionParcial && !salePorLaConexion(api)) {
      noSalen.push({ entryId: x.entryId, numero: x.numero, porque: 'Retiene solo sobre parte de su base, y con esa retención o esos tipos de IVA no está medido por la conexión. Métela a mano en ERP10.' }); continue
    }
    if (soloConexion && (x.total < 0 || !salePorLaConexion(api))) {
      noSalen.push({ entryId: x.entryId, numero: x.numero, porque: `Esta factura reparte el gasto en ${x.gastos.length} cuentas y ERP10 admite ${GASTOS_EN_EL_EXCEL} al importar. Métela a mano en ERP10.` })
      continue
    }
    const pdf = x.tienePdf ? nombrePdf({ fechaFactura: x.fechaFactura, proveedor: x.nombre, numero: x.numero }, usados) : null
    filas.push({ entryId: x.entryId, numero: x.numero, fila: filaRecibida(x, erp, pdf ? rutaPdf(o.carpetaPdf, pdf) : '', xml), pdf, usa: usadasPor(x), api, soloConexion })
    for (const k of usadasPor(x)) cuentas.add(k)
  }
  return { filas, noSalen, cuentas }
}

// ── Las emitidas (X05) ───────────────────────────────────────────────────────────────
//
// La configuración de expedidas medida en ERP10 el 17/11 (XML_EXPEDIDAS) pone:
// las tres fechas en una columna (la de la factura), número, subcuenta del
// cliente, total, IVA 1 a 4 (base, % y cuota), ruta del PDF y contrapartidas de
// ingreso 1 a 4 (subcuenta e importe). Los campos 124 a 126 tienen columna, pero
// qué son está sin medir: no se escriben. No pone NIF (va en la ficha de la
// subcuenta), tipo de operación, exención, retención, recargo, resumen de
// facturas ni factura rectificada. Lo que necesitaría una de esas columnas no
// sale, y se dice qué hacer en ERP10.

/** Una línea del asiento de una emitida (conta_erp10_emitidas_por_salir). */
export type LineaEmitida = {
  cuenta: string
  debe: number
  haber: number
  /** % del IVA y su base (en las líneas de IVA). */
  tipoIva: number | null
  baseIva: number | null
}

/** La operación, decidida en la base con el tratamiento del IVA de sus tipos. */
export type OperacionEmitida = 'interior' | 'intra' | 'isp' | 'exenta' | 'no_sujeta'

/** ESP5 · La factura que corrige una rectificativa. `espera`: aún no está en ERP10, y la rectificativa no sale hasta que entre. */
export type Rectificada = { numero: string; fecha: string; espera?: boolean }

export type EmitidaParaErp10 = {
  entryId: string
  /** AAAA-MM-DD: la del asiento de Sumied. */
  fecha: string
  /** btgor2 · `operacion`: la fecha de operación de la factura (AAAA-MM-DD), si no es la de expedición. */
  factura: { numero: string | null; fecha: string; operacion?: string | null }
  cliente: { nombre: string; nif: string | null }
  /** Una rectificativa (la factura de venta lo dice, o su tipo en el libro es R1 a R5). */
  rectificativa: boolean
  /**
   * ESP5 · La factura que corrige: su número y su fecha (AAAA-MM-DD). La base solo la da si las rectificativas de esa empresa
   * salen por la conexión; sin ella, una rectificativa no sale.
   */
  rectifica?: Rectificada | null
  /** El tipo de factura del libro de expedidas: F1, F2, F3, F4 (resumen)… */
  tipoFactura: string | null
  operacion: OperacionEmitida
  /** Lo que lleva de recargo de equivalencia y de retención (0 si nada). */
  recargo: number
  retencion: number
  /** X36c · Su serie de Sumied (1, 3, 4, S…), la misma que en Cegid. */
  serie?: string | null
  /** X36c · Si lleva retención: la base de las líneas que la llevan y su % (el de su libro de IVA). */
  retencionBase?: number | null
  retencionPct?: number | null
  lineas: LineaEmitida[]
  tienePdf: boolean
}

/** Lo que se ha leído de una emitida, en céntimos, antes de ponerla en su fila. */
export type EmitidaLeida = {
  entryId: string
  numero: string
  fechaFactura: string
  nombre: string
  cliente: string
  ingresos: { cuenta: string; importe: number }[]
  iva: { pct: number; base: number; cuota: number }[]
  /** X36c · La retención que le hace el cliente (la 473), en céntimos; null si no lleva. */
  retencion?: { cuenta: string; base: number; pct: number; cuota: number } | null
  total: number
  tienePdf: boolean
  /** btgor2 · La fecha de operación (AAAA-MM-DD), solo si no es la de la factura. */
  fechaOperacion?: string | null
  /** ESP5 · Es una rectificativa por diferencias: la factura que corrige. Sus importes van con su signo (en negativo si baja). */
  rectifica?: Rectificada | null
  /** ESP9 · Una venta exenta de IVA: su única línea de `iva` es la base, al 0 %. Solo por la conexión. */
  exenta?: true
  /** ESP9 · Los suplidos que paga el cliente (555 y 521), en céntimos: ni ingreso ni base de IVA, y sí en el total. Solo por la conexión. */
  suplidos?: { cuenta: string; importe: number }[]
}

/** ESP5 · Una rectificativa sin la factura que corrige, o en una empresa donde aún no salen por la conexión. */
export const RECTIFICATIVA_NO_SALE = 'Es una rectificativa, y ERP10 no la admite al importar. Métela a mano en ERP10.'

/** Las contrapartidas de ingreso de la configuración: subcuenta e importe, de la 1 a la 4. */
const CONTRAPARTIDAS = [['041', '043'], ['092', '094'], ['095', '097'], ['098', '100']] as const
const RETENCION = ['034', '035', '036', '037', '038']

const NO_VA_EMITIDA: Record<Exclude<OperacionEmitida, 'interior' | 'exenta'>, string> = {
  intra: 'Es una entrega a otro país de la UE, y ERP10 no la admite al importar con esta configuración. Métela a mano en ERP10.',
  isp: 'Es una venta con inversión del sujeto pasivo, y ERP10 no la admite al importar con esta configuración. Métela a mano en ERP10.',
  no_sujeta: 'Es una venta no sujeta a IVA, y ERP10 no la admite al importar con esta configuración. Métela a mano en ERP10.',
}

/** Cuántas contrapartidas de ingreso tiene puestas la configuración (las que tienen subcuenta e importe). */
export function contrapartidasDelXml(xml = XML_EXPEDIDAS): number {
  const col = columnas(xml)
  return CONTRAPARTIDAS.filter(([cta, imp]) => cta in col && imp in col).length
}

/** Cuántos tipos de IVA tiene puestos la configuración (base, % y cuota). */
export function tiposIvaDelXml(xml = XML_EXPEDIDAS): number {
  const col = columnas(xml)
  let n = 0
  while (n < 4 && [0, 1, 2].every((k) => String(10 + n * 3 + k).padStart(3, '0') in col)) n++
  return n
}

/** btgor2 · El trimestre de una fecha AAAA-MM-DD («2026-4T»). */
export const trimestre = (iso: string) => `${iso.slice(0, 4)}-${Math.ceil(Number(iso.slice(5, 7)) / 3)}T`

/** Lee el asiento de una emitida. Lo que no puede ir en el fichero de ERP10 devuelve su porqué. */
export function leerEmitida(r: EmitidaParaErp10, xml = XML_EXPEDIDAS): EmitidaLeida | NoSale {
  const numero = String(r.factura.numero ?? '').trim()
  const no = (porque: string): NoSale => ({ entryId: r.entryId, numero, porque })
  const col = columnas(xml)
  if (!numero) return no('No tiene número de factura.')
  const esRectificativa = r.rectificativa || /^R/.test(r.tipoFactura ?? '')
  const rectifica = esRectificativa && r.rectifica?.numero.trim() && r.rectifica.fecha ? { ...r.rectifica, numero: r.rectifica.numero.trim() } : null
  if (esRectificativa && !rectifica) return no(RECTIFICATIVA_NO_SALE)
  if (r.tipoFactura === 'F4') return no('Es un resumen de varias facturas, y ERP10 no lo admite al importar con esta configuración. Métela a mano en ERP10.')
  // ESP9 (30/12) · Una venta exenta sale, solo por la conexión: en ERP10, una base sin tipo ni cuota y TipoFactura 1 (medido en QBO).
  const exenta = r.operacion === 'exenta'
  if (r.operacion !== 'interior' && r.operacion !== 'exenta') return no(NO_VA_EMITIDA[r.operacion])
  if (Number(r.recargo) !== 0) return no('Lleva recargo de equivalencia, y ERP10 no lo admite al importar. Métela a mano en ERP10.')

  const ingresos = new Map<string, number>()
  // ESP9 · Los suplidos (555 y 521): no son ingreso ni llevan IVA, y se los paga el cliente en la factura.
  const sup = new Map<string, number>()
  const iva = new Map<number, { base: number; cuota: number }>()
  const cli = new Map<string, number>()
  // X36c · La retención, la de su asiento (la 473). Antes se sumaba también la de la cabecera: habría salido el doble.
  const ret = new Map<string, number>()
  for (const l of r.lineas) {
    const neto = c(l.haber) - c(l.debe)
    if (/^7/.test(l.cuenta)) {
      ingresos.set(l.cuenta, (ingresos.get(l.cuenta) ?? 0) + neto)
    } else if (/^477/.test(l.cuenta)) {
      if (l.tipoIva == null || l.baseIva == null) return no(`La línea de IVA de la cuenta ${l.cuenta} no tiene su tipo y su base.`)
      const pct = Number(l.tipoIva)
      const x = iva.get(pct) ?? { base: 0, cuota: 0 }
      x.base += c(Math.abs(Number(l.baseIva))) * (neto < 0 ? -1 : 1); x.cuota += neto
      iva.set(pct, x)
    } else if (/^(555|521)/.test(l.cuenta)) {
      sup.set(l.cuenta, (sup.get(l.cuenta) ?? 0) + neto)
    } else if (/^4[34]/.test(l.cuenta)) {
      cli.set(l.cuenta, (cli.get(l.cuenta) ?? 0) - neto)
    } else if (/^473/.test(l.cuenta)) {
      ret.set(l.cuenta, (ret.get(l.cuenta) ?? 0) - neto)
    } else {
      return no(`Lleva la cuenta ${l.cuenta}, que no es de ingreso, IVA, cliente ni retención. Métela a mano en ERP10.`)
    }
  }
  const retenida = [...ret.values()].reduce((t, v) => t + v, 0)
  const cabecera = c(r.retencion ?? 0)
  // ESP5 · Cómo guarda ERP10 la retención de una rectificativa está sin medir.
  if (rectifica && (retenida !== 0 || cabecera !== 0)) return no('Es una rectificativa con retención, y por la conexión no está medido. Métela a mano en ERP10.')
  if ((retenida !== 0 || cabecera !== 0) && !RETENCION.every((k) => k in col)) {
    return no('Lleva retención, y ERP10 no la admite al importar en las emitidas con esta configuración. Métela a mano en ERP10.')
  }
  let retencion: EmitidaLeida['retencion'] = null
  if (retenida !== 0 || cabecera !== 0) {
    if (retenida !== cabecera) return no('La retención de la factura no es la de su asiento. No sale.')
    if (ret.size !== 1) return no('Lleva la retención en más de una cuenta. Métela a mano en ERP10.')
    const base = c(r.retencionBase ?? 0)
    const pct = Number(r.retencionPct ?? 0)
    if (retenida < 0 || base <= 0 || !(pct > 0)) return no('Lleva retención sin su base o su %. No sale.')
    // Cada línea redondea la suya: la cuota es el % de la base, con un céntimo de margen por línea como mucho.
    if (Math.abs(Math.round((base * pct) / 100) - retenida) > Math.max(1, r.lineas.length)) return no(`La retención no es el ${pct} % de su base. No sale.`)
    retencion = { cuenta: [...ret.keys()][0], base, pct, cuota: retenida }
  }

  const vivos = [...ingresos].filter(([, v]) => v !== 0)
  const maxIngresos = contrapartidasDelXml(xml)
  const maxIva = tiposIvaDelXml(xml)
  if (vivos.length === 0) return no('No lleva ninguna cuenta de ingreso.')
  if (vivos.length > maxIngresos) return no(`Esta factura reparte el ingreso en ${vivos.length} cuentas y ERP10 admite ${maxIngresos} al importar. Métela a mano en ERP10.`)
  if (exenta && iva.size > 0) return no('Lleva a la vez ventas exentas y ventas con IVA, y por la conexión no está medido. Métela a mano en ERP10.')
  if (iva.size === 0 && !exenta) return no('No lleva IVA, y ERP10 necesita saber por qué al importar. Métela a mano en ERP10.')
  if (iva.size > maxIva) return no(`Esta factura lleva ${iva.size} tipos de IVA y ERP10 admite ${maxIva} al importar. Métela a mano en ERP10.`)
  if (cli.size !== 1) return no(cli.size === 0 ? 'No lleva la cuenta del cliente.' : `Va a ${cli.size} cuentas de cliente y tiene que ir a una.`)
  const [cliente, total] = [...cli][0]
  if (rectifica ? total === 0 : total <= 0) return no(rectifica ? 'Es una rectificativa de importe cero. Métela a mano en ERP10.' : 'El total de la factura no es positivo.')
  const ivas = exenta ? [{ pct: 0, base: vivos.reduce((t, [, v]) => t + v, 0), cuota: 0 }]
    : [...iva].sort(([a], [b]) => a - b).map(([pct, x]) => ({ pct, base: x.base, cuota: x.cuota }))
  for (const x of ivas) if (!Number.isInteger(x.pct)) return no(`Lleva un IVA del ${x.pct} %, que no es un tipo entero.`)
  const suplidos = [...sup].filter(([, v]) => v !== 0).map(([cuenta, importe]) => ({ cuenta, importe }))
  if (suplidos.some((s) => s.importe < 0)) return no(`Lleva la cuenta ${suplidos.find((s) => s.importe < 0)!.cuenta} al debe, y ahí solo se espera un suplido que paga el cliente. Métela a mano en ERP10.`)
  // Medidas de una en una: ni con retención, ni en una rectificativa, ni las dos juntas.
  if ((exenta || suplidos.length) && (retencion || rectifica || (exenta && suplidos.length))) {
    return no(`Es una venta ${exenta ? 'exenta de IVA' : 'con suplidos'} y además ${rectifica ? 'una rectificativa' : retencion ? 'lleva retención' : 'lleva suplidos'}, y por la conexión no está medido. Métela a mano en ERP10.`)
  }

  // btgor2 · Con fecha de operación, su IVA es del trimestre de esa fecha. El Excel de ERP10 lleva las tres fechas (factura,
  // contable y fiscal) en la misma columna: si la operación es de otro trimestre, ERP10 la declararía en el de la factura.
  const op = r.factura.operacion && r.factura.operacion !== r.factura.fecha ? r.factura.operacion : null
  if (op && trimestre(op) !== trimestre(r.factura.fecha)) {
    return no(`Su fecha de operación (${op.split('-').reverse().join('/')}) es de otro trimestre que la de la factura, y el Excel de ERP10 la declararía en el de la factura. Métela a mano en ERP10 con su fecha de operación.`)
  }
  const leida: EmitidaLeida = {
    entryId: r.entryId, numero, fechaFactura: r.factura.fecha, nombre: r.cliente.nombre, cliente,
    ingresos: vivos.map(([cuenta, importe]) => ({ cuenta, importe })), iva: ivas, retencion, total, tienePdf: r.tienePdf,
    ...(op ? { fechaOperacion: op } : {}), ...(rectifica ? { rectifica } : {}),
    ...(exenta ? { exenta: true as const } : {}), ...(suplidos.length ? { suplidos } : {}),
  }
  const mal = cuadreEmitida(leida)
  return mal ? no(`${mal} No sale.`) : leida
}

/**
 * La regla de cuadre de una emitida: los ingresos suman las bases, y el total es bases más cuotas menos la retención
 * (X36c: la de la autónoma; sin retención, bases más cuotas, como siempre). Nulo si cuadra.
 */
export function cuadreEmitida(x: Pick<EmitidaLeida, 'ingresos' | 'iva' | 'total'> & Partial<Pick<EmitidaLeida, 'retencion' | 'suplidos'>>): string | null {
  const bases = x.iva.reduce((t, i) => t + i.base, 0)
  const cuotas = x.iva.reduce((t, i) => t + i.cuota, 0)
  const ret = x.retencion?.cuota ?? 0
  if (x.ingresos.reduce((t, g) => t + g.importe, 0) !== bases) return 'Las cuentas de ingreso no suman las bases del IVA.'
  const sup = (x.suplidos ?? []).reduce((t, s) => t + s.importe, 0)
  if (bases + cuotas - ret + sup !== x.total) return ret ? 'El total no es bases más cuotas menos la retención.' : sup ? 'El total no es bases más cuotas más los suplidos.' : 'El total no es bases más cuotas.'
  return null
}

/** La fila del fichero de expedidas: cada dato en la columna que dice la configuración de ERP10. */
export function filaExpedida(x: EmitidaLeida, cuentas: ReadonlyMap<string, string>, ruta: string, xml = XML_EXPEDIDAS): Fila {
  const cta = (k: string) => cuentas.get(k) ?? k
  // Las tres fechas (factura, contable y fiscal) van en la misma columna: la de la factura.
  const v: Record<string, Celda> = {
    '002': fechaCelda(x.fechaFactura), '001': fechaCelda(x.fechaFactura), '118': fechaCelda(x.fechaFactura),
    '004': cta(x.cliente), '006': x.numero, '045': e(x.total), '057': ruta,
  }
  x.ingresos.forEach((g, k) => { const [s, i] = CONTRAPARTIDAS[k]; v[s] = cta(g.cuenta); v[i] = e(g.importe) })
  // IVA 1 a 4: base, % y cuota (010-012, 013-015, 016-018, 019-021).
  x.iva.forEach((i, k) => {
    const b = 10 + k * 3
    v[String(b).padStart(3, '0')] = e(i.base); v[String(b + 1).padStart(3, '0')] = i.pct; v[String(b + 2).padStart(3, '0')] = e(i.cuota)
  })
  // X36c · La retención que le hace el cliente: profesional (PRO), su base, su %, su cuota y su subcuenta (la 473).
  if (x.retencion) {
    v['034'] = 'PRO'; v['035'] = e(x.retencion.base); v['036'] = x.retencion.pct; v['037'] = e(x.retencion.cuota); v['038'] = cta(x.retencion.cuenta)
  }
  // ESP9 · Los suplidos, al final: esta fila no va al Excel, y así su huella los lleva.
  return [...(colocar(v, columnas(xml)) as Fila), ...(x.suplidos ?? []).flatMap((s) => [cta(s.cuenta), e(s.importe)])]
}

/**
 * X36c · Lo que va SOLO en el libro que se baja (la fila con la que se apunta lo que sale, y su huella, no cambia: lo ya
 * salido no se ve como distinto): «Url documento» (AM), la serie (AN, sin campo en la configuración), el NIF (AO) y el
 * nombre (AP) de la ficha del cliente. Las columnas, las de XML_EXPEDIDAS_ERP10.
 */
export function conColumnasDelLibro(fila: Fila, x: { url?: string | null; serie?: string | null; nif?: string | null; nombre?: string | null }): Fila {
  const col = columnas(XML_EXPEDIDAS_ERP10)
  const f = [...fila]
  const ancho = Math.max(...Object.values(col), COLUMNA_SERIE_EXPEDIDAS)
  while (f.length < ancho) f.push('')
  const poner = (i: number, v: string | null | undefined) => { f[i - 1] = (v ?? '').trim() }
  poner(col['056'], x.url); poner(COLUMNA_SERIE_EXPEDIDAS, x.serie); poner(col['003'], x.nif); poner(col['005'], x.nombre)
  return f
}

/**
 * X10c · La emitida para sacarla a ERP10 por la conexión: lo mismo que va a su fila de
 * expedidas (la leída, en céntimos), con las cuentas YA en ERP10, el NIF del cliente y la
 * fecha del asiento. La factura la arma el servidor (_shared/erp10Escribir.ts).
 */
export type EmitidaParaApi = {
  entryId: string; numero: string; fechaFactura: string; fechaAsiento: string; nif: string; nombre: string
  /** La cuenta del cliente, en ERP10. */
  cliente: string
  ingresos: { cuenta: string; importe: number }[]
  iva: { pct: number; base: number; cuota: number }[]
  total: number
  /** X36c · Su serie de Sumied: para el libro (AN) y para repartir el fichero por serie. X38: y la serie de ERP10 por la conexión. */
  serie?: string
  /** X38 · La retención que le hace el cliente (la 473), con su cuenta YA en ERP10; en céntimos. Lo mismo que AQ a AU del Excel. */
  retencion?: { cuenta: string; base: number; pct: number; cuota: number } | null
  /** btgor2 · La fecha de operación (AAAA-MM-DD), solo si no es la de la factura. */
  fechaOperacion?: string | null
  /** ESP5 · Es una rectificativa por diferencias: la factura que corrige. Sale solo por la conexión (el Excel no tiene su columna). */
  rectifica?: Rectificada | null
  /** R16b · Una devolución del TPV: en negativo y sin la factura que corrige, que el TPV no dice (no se inventa). */
  devolucion?: true
  /** ESP9 · Una venta exenta de IVA, y los suplidos que paga el cliente (con sus cuentas YA en ERP10). Solo por la conexión. */
  exenta?: true
  suplidos?: { cuenta: string; importe: number }[]
}
export function emitidaParaApi(x: EmitidaLeida, r: Pick<EmitidaParaErp10, 'fecha' | 'cliente' | 'serie'>, erp: ReadonlyMap<string, string>): EmitidaParaApi {
  const a = (k: string) => erp.get(k) ?? k
  return {
    entryId: x.entryId, numero: x.numero, fechaFactura: x.fechaFactura, fechaAsiento: r.fecha, nif: r.cliente.nif ?? '', nombre: x.nombre,
    cliente: a(x.cliente), ingresos: x.ingresos.map((g) => ({ cuenta: a(g.cuenta), importe: g.importe })), iva: x.iva, total: x.total,
    ...(r.serie ? { serie: r.serie } : {}),
    ...(x.retencion ? { retencion: { ...x.retencion, cuenta: a(x.retencion.cuenta) } } : {}),
    ...(x.fechaOperacion ? { fechaOperacion: x.fechaOperacion } : {}),
    ...(x.rectifica ? { rectifica: x.rectifica } : {}),
    ...(x.exenta ? { exenta: true as const } : {}), ...(x.suplidos ? { suplidos: x.suplidos.map((s) => ({ cuenta: a(s.cuenta), importe: s.importe })) } : {}),
  }
}

export type SalidaExpedidas = {
  /** `api`: X10c, la emitida para la conexión con ERP10. */
  filas: { entryId: string; numero: string; fila: Fila; pdf: string | null; usa: string[]; api: EmitidaParaApi; /** ESP9 · Exenta o con suplidos: no va en el Excel. */ soloConexion: boolean }[]
  noSalen: NoSale[]
  /** Las cuentas de Sumied que usan las filas que salen (para el fichero de subcuentas). */
  cuentas: Set<string>
}

/**
 * Las emitidas de una salida: las que van al fichero, con su fila y el nombre de
 * su PDF, y las que no, con su porqué. Como las recibidas.
 */
export function prepararExpedidas(lista: readonly EmitidaParaErp10[], o: {
  plan: Plan; largo: number; carpetaPdf: string; yaSalidas?: ReadonlyMap<string, string>; xml?: string; usados?: Set<string>
}): SalidaExpedidas {
  const xml = o.xml ?? XML_EXPEDIDAS
  // X36c · Una con retención se lee y se coloca con la configuración que la lleva (XML_EXPEDIDAS_ERP10); las demás, con la
  // de siempre: su fila (y su huella) no cambia.
  const conRet = o.xml ?? XML_EXPEDIDAS_ERP10
  const llevaRet = (r: EmitidaParaErp10) => Number(r.retencion ?? 0) !== 0 || r.lineas.some((l) => /^473/.test(l.cuenta))
  const noSalen: NoSale[] = []
  const leidas: EmitidaLeida[] = []
  for (const r of lista) {
    const x = leerEmitida(r, llevaRet(r) ? conRet : xml)
    if ('porque' in x) noSalen.push(x); else leidas.push(x)
  }
  const usadasPor = (x: EmitidaLeida) => [x.cliente, ...x.ingresos.map((g) => g.cuenta), ...(x.suplidos ?? []).map((s) => s.cuenta), ...(x.retencion ? [x.retencion.cuenta] : [])]
  const delAsiento = new Map(lista.map((r) => [r.entryId, r]))
  const { erp, noCaben } = convertirCuentas(leidas.flatMap(usadasPor), o.plan, o.largo, o.yaSalidas)
  const filas: SalidaExpedidas['filas'] = []
  const cuentas = new Set<string>()
  const usados = o.usados ?? new Set<string>()
  for (const x of leidas) {
    const malas = usadasPor(x).filter((k) => noCaben.has(k))
    if (malas.length) { noSalen.push({ entryId: x.entryId, numero: x.numero, porque: noCaben.get(malas[0])! }); continue }
    const pdf = x.tienePdf ? nombrePdf({ fechaFactura: x.fechaFactura, proveedor: x.nombre, numero: x.numero }, usados) : null
    filas.push({ entryId: x.entryId, numero: x.numero, fila: filaExpedida(x, erp, pdf ? rutaPdf(o.carpetaPdf, pdf) : '', x.retencion ? conRet : xml), pdf, usa: usadasPor(x), api: emitidaParaApi(x, delAsiento.get(x.entryId)!, erp), soloConexion: !!x.exenta || !!x.suplidos })
    for (const k of usadasPor(x)) cuentas.add(k)
  }
  return { filas, noSalen, cuentas }
}

// ── Los asientos (X07) ──────────────────────────────────────────────────────────────
//
// La forma medida (erp10_formatos_de_salida.md, sección 15: los asientos que entraron en
// ERP10 en el traspaso de octubre): una fila por apunte, sin títulos; cada fila lleva un
// solo lado relleno, el debe (C subcuenta, D denominación, E concepto, F importe) o el
// haber (G, H, I, J); las filas de un mismo asiento llevan el mismo número en A (1, 1,
// 2, 2…, desde 1 en cada fichero); B, la fecha, repetida; L, la serie, como número;
// subcuentas como texto de 8 cifras e importes siempre en positivo. Las columnas salen de
// XML_ASIENTOS (su bloque es <Configuracion_Asientos>, que el lector de Diez no busca).
// Lo no visto: un asiento de tres apuntes o más (en octubre todos eran de dos). Por la
// forma, son tantas filas como apuntes con el mismo número en A.

/** Código de la configuración → columna (1 = A), de <Configuracion_Asientos>. */
export function columnasAsientos(xml = XML_ASIENTOS): Record<string, number> {
  const bloque = xml.match(/<Configuracion_Asientos>([\s\S]*?)<\/Configuracion_Asientos>/)?.[1]
  if (!bloque) throw new Error('La configuración de asientos no trae <Configuracion_Asientos>.')
  const m: Record<string, number> = {}
  for (const [, cod, col] of bloque.matchAll(/<Campo(\d{3})>(\d+)<\/Campo\1>/g)) m[cod] = Number(col)
  return m
}

/** Un apunte de un asiento (conta_erp10_asientos_por_salir). */
export type LineaAsiento = { cuenta: string; nombre: string; concepto: string | null; debe: number; haber: number }
export type AsientoParaErp10 = {
  entryId: string
  /** A21b · La serie de ERP10 donde va (Ajustes de la salida; QBO: la 3, Tesorería). Sin ella, la de siempre. */
  serieErp10?: string | null
  serie: number
  numero: number | null
  /** AAAA-MM-DD. */
  fecha: string
  concepto: string
  lineas: LineaAsiento[]
}

/** Lo que se ha leído de un asiento, en céntimos, con sus apuntes vivos. */
export type AsientoLeido = { entryId: string; fecha: string; serie: number; numero: number | null; serieErp10?: string | null; apuntes: { cuenta: string; nombre: string; concepto: string; debe: number; haber: number }[] }

/** Lee un asiento. Lo que no puede ir en el fichero de ERP10 devuelve su porqué. */
export function leerAsiento(a: AsientoParaErp10): AsientoLeido | NoSale {
  const numero = `${a.serie}/${a.numero ?? ''}`
  const no = (porque: string): NoSale => ({ entryId: a.entryId, numero, porque })
  const apuntes = a.lineas
    .map((l) => ({ cuenta: l.cuenta, nombre: (l.nombre || l.cuenta).trim(), concepto: (l.concepto || a.concepto || '').trim(), debe: c(l.debe), haber: c(l.haber) }))
    .filter((l) => l.debe !== 0 || l.haber !== 0)
  if (apuntes.length < 2) return no('No tiene dos apuntes con importe. Míralo en Sumied.')
  if (apuntes.some((l) => l.debe < 0 || l.haber < 0)) return no('Lleva un importe en negativo, y ERP10 los quiere en positivo. Métela a mano en ERP10.')
  const d = apuntes.reduce((t, l) => t + l.debe, 0), h = apuntes.reduce((t, l) => t + l.haber, 0)
  if (d !== h) return no(`No cuadra: ${e(d)} al debe y ${e(h)} al haber.`)
  return { entryId: a.entryId, fecha: a.fecha, serie: a.serie, numero: a.numero, serieErp10: a.serieErp10 ?? null, apuntes }
}

/**
 * Las filas de un asiento: una por apunte, con el número `n` en A. Un apunte con debe
 * y haber a la vez (no debería) va en dos filas, cada una con su lado.
 */
export function filasAsiento(x: AsientoLeido, n: number, cuentas: ReadonlyMap<string, string>, serieErp10 = 1, xml = XML_ASIENTOS): Fila[] {
  const col = columnasAsientos(xml)
  const ancho = Math.max(...Object.values(col))
  const fila = (v: Record<string, Celda>) => {
    const f: Fila = Array(ancho).fill('')
    for (const [cod, val] of Object.entries(v)) {
      if (val === '' || val === null || val === undefined) continue
      if (!(cod in col)) throw new Error(`La configuración de asientos no tiene columna para el campo ${cod}.`)
      f[col[cod] - 1] = val as string | number
    }
    return f
  }
  const cta = (k: string) => cuentas.get(k) ?? k
  const comun = { '001': n, '002': fechaCelda(x.fecha), '003': serieErp10 }
  const filas: Fila[] = []
  for (const l of x.apuntes) {
    if (l.debe) filas.push(fila({ ...comun, '005': cta(l.cuenta), '006': l.nombre, '007': l.concepto, '008': e(l.debe) }))
    if (l.haber) filas.push(fila({ ...comun, '010': cta(l.cuenta), '011': l.nombre, '012': l.concepto, '013': e(l.haber) }))
  }
  return filas
}

/**
 * X10d · El asiento para sacarlo a ERP10 por la conexión: lo mismo que va a sus filas del Excel
 * (el leído, en céntimos), con las cuentas YA en ERP10. El asiento lo arma el servidor
 * (_shared/erp10Escribir.ts, asientoErp10).
 */
export type AsientoParaApi = {
  entryId: string
  /** «serie/número» de Sumied. */
  numero: string
  /** AAAA-MM-DD */
  fecha: string
  /** A21b · La serie de ERP10 (sin ella, la de siempre). */
  serieErp10?: string | null
  apuntes: { cuenta: string; nombre: string; concepto: string; debe: number; haber: number }[]
}
export function asientoParaApi(x: AsientoLeido, erp: ReadonlyMap<string, string>): AsientoParaApi {
  return {
    entryId: x.entryId, numero: `${x.serie}/${x.numero ?? ''}`, fecha: x.fecha, serieErp10: x.serieErp10 ?? null,
    apuntes: x.apuntes.map((l) => ({ ...l, cuenta: erp.get(l.cuenta) ?? l.cuenta })),
  }
}

export type SalidaAsientos = {
  /** En el orden del fichero: por fecha y, dentro de la fecha, por serie y número de Sumied. `api`: X10d. */
  asientos: { entryId: string; numero: string; filas: Fila[]; usa: string[]; api: AsientoParaApi }[]
  noSalen: NoSale[]
  cuentas: Set<string>
}

/**
 * Los asientos de una salida: los que van al fichero (numerados desde 1, en orden) y
 * los que no, con su porqué. `noCaben`: cuentas que ya se sabe que no pueden salir
 * (por ejemplo, porque chocan con una de las facturas), además de las que no caben.
 */
export function prepararAsientos(lista: readonly AsientoParaErp10[], o: {
  plan: Plan; largo: number; yaSalidas?: ReadonlyMap<string, string>; serie?: number; xml?: string; noCaben?: ReadonlyMap<string, string>
}): SalidaAsientos {
  const noSalen: NoSale[] = []
  const leidos: AsientoLeido[] = []
  const orden = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.serie - b.serie || (a.numero ?? 0) - (b.numero ?? 0) || a.entryId.localeCompare(b.entryId))
  for (const a of orden) {
    const x = leerAsiento(a)
    if ('porque' in x) noSalen.push(x); else leidos.push(x)
  }
  const usadasPor = (x: AsientoLeido) => [...new Set(x.apuntes.map((l) => l.cuenta))]
  const conv = convertirCuentas(leidos.flatMap(usadasPor), o.plan, o.largo, o.yaSalidas)
  const asientos: SalidaAsientos['asientos'] = []
  const cuentas = new Set<string>()
  for (const x of leidos) {
    const usa = usadasPor(x)
    const mala = usa.find((k) => conv.noCaben.has(k) || o.noCaben?.has(k))
    if (mala) { noSalen.push({ entryId: x.entryId, numero: `${x.serie}/${x.numero ?? ''}`, porque: (conv.noCaben.get(mala) ?? o.noCaben!.get(mala))! }); continue }
    asientos.push({ entryId: x.entryId, numero: `${x.serie}/${x.numero ?? ''}`, filas: filasAsiento(x, asientos.length + 1, conv.erp, o.serie ?? 1, o.xml ?? XML_ASIENTOS), usa, api: asientoParaApi(x, conv.erp) })
    for (const k of usa) cuentas.add(k)
  }
  return { asientos, noSalen, cuentas }
}

// ── Los días del TPV (X08) ──────────────────────────────────────────────────────────
//
// La decisión de Julio (respuestas X08 · 3 y X08 · 4, 19/11): un día del TPV sale como
// UNA factura expedida por día y local, el asiento resumen del Reglamento del IVA (art.
// 63.4), y su cobro aparte, como un asiento más:
//   · la expedida: el cliente es la cuenta genérica «Clientes de contado» de la sociedad
//     (una 430 que lo dice en su nombre; no se inventa); las bases y cuotas, una línea de
//     I.V.A. por tipo; las ventas, en sus contrapartidas de ingreso; el rango seguido del
//     día en «Resumen de facturas» (N.º facturas, Campo069; Primer número, 070; Último
//     número, 071; medidos por Julio en su ERP10). La I (Nº factura) va vacía: ERP10 no la
//     pide (en «Configurar Excel» solo la fecha y el total llevan asterisco);
//   · el cobro: cada cuenta a la que va lo cobrado (la de cada forma de pago, como la
//     eligió «A qué cuenta va cada forma de pago») al debe, contra «Clientes de contado» al
//     haber por el total, el mismo día.
// Todo sale del asiento validado del día: lo que tiene Sumied en su diario.
//
// No sale (y se dice por qué): sin rango, con dos contadores del TPV (dos rangos), con
// varios asientos el mismo día y local (uno por plataforma), sin «Clientes de contado» o
// con más de una, y lo que no cabe en la configuración.
//
// R07 (respuesta R07 · 1, 20/11): desde que la empresa elige la cuenta de la factura del día,
// Sumied ya guarda el día en DOS asientos unidos: la factura del día («Clientes de contado» al
// debe, contra ventas e I.V.A.) y su cobro (lo cobrado contra «Clientes de contado»). Entonces
// la factura sale igual que antes, de su propio asiento, y el cobro no se arma: es el asiento
// del cobro del día (`cobroId`), que sale con los asientos, y solo junto a su factura. Los días
// de antes, de un solo asiento, salen como siempre.

/** Un apunte del asiento de un día (conta_erp10_dias_tpv_por_salir). */
export type LineaDia = {
  cuenta: string; plantilla: string; nombre: string; debe: number; haber: number
  /** % y base del I.V.A., en las líneas del libro de expedidas. */
  tipoIva: number | null; baseIva: number | null; libro: string | null
}
export type DiaParaErp10 = {
  entryId: string
  serie: number
  numero: number | null
  /** AAAA-MM-DD. */
  fecha: string
  concepto: string
  /** revo: un TPV de fuera (conta_tpv_dia); folvy: el TPV de Folvy (sales_day_summary). */
  origen: 'revo' | 'folvy' | null
  local: string | null
  localId: string | null
  /** El rango seguido de facturas del día y cuántas (nulo si no lo guarda). */
  primero: string | null
  ultimo: string | null
  facturas: number | null
  /** Revo: cuántos contadores (series del TPV) lleva el día. */
  contadores: number | null
  lineas: LineaDia[]
  /** R07 · El asiento del cobro del día, si el día va en dos (la factura del día y su cobro). */
  cobroId?: string | null
  /**
   * R16 · Las filas de su libro de IVA (R15b: por serie, cada factura con NIF y cada devolución), con la 430 del cliente de
   * cada factura con NIF (conta_erp10_dias_tpv_libro). Con más de una factura, el día sale repartido como su libro.
   */
  libro?: FilaLibroErp10[] | null
  /** R16b · Una salida por la conexión se cortó con parte de sus facturas ya en ERP10: en el Excel se repetirían. */
  aMedias?: boolean
  /** R16b · Su libro de I.V.A. no ha llegado: sin él no se sabe si son varias facturas. */
  sinLibro?: boolean
}
export type CuentaContado = { codigo: string; plantilla: string; nombre: string }

/** R16 · Una fila del libro de IVA de un día: su tipo (F4, F2, F1, R5), su serie y su número (o rango), su NIF y su cliente. */
export type FilaLibroErp10 = {
  tipo: string; serie: string | null; numero: string | null; hasta: string | null; documentos: number
  nif: string | null; nombre: string | null; pct: number; base: number; cuota: number; total: number
  /** La 430 del cliente de una factura con NIF (null si aún no la tiene). */
  cliente: string | null
  /** R16b · Las ventas de esa factura por cuenta (conta_erp10_dias_tpv_ventas); las mismas en todas las filas de la factura. */
  ventas?: { cuenta: string; importe: number }[] | null
  /** R16b · Los tickets de esa serie en el día (con dos tipos de I.V.A., los de cada fila no se pueden sumar). */
  tickets?: number | null
}

/**
 * R16 · Una factura del día en ERP10: una serie (a Clientes de contado, con su primer y su último número), una factura con NIF
 * (a su cliente, con su número) o una devolución (a Clientes de contado, en negativo, con su número: ERP10 no admite
 * rectificativas al importar; Julio, 22/11). En céntimos.
 */
export type ParteDia = {
  clase: 'serie' | 'nif' | 'devolucion'
  /** R16b · El contador del TPV de su número. */
  tpv: string
  numero: string; primero: string | null; ultimo: string | null; facturas: number
  cliente: { codigo: string; nombre: string; nif: string | null }
  ingresos: { cuenta: string; importe: number }[]
  iva: { pct: number; base: number; cuota: number }[]
  total: number
}

/** Lo que se ha leído de un día, en céntimos. */
export type DiaLeido = {
  entryId: string; serie: number; numero: number | null; fecha: string; local: string | null
  primero: string; ultimo: string; facturas: number
  contado: CuentaContado
  ingresos: { cuenta: string; importe: number }[]
  iva: { pct: number; base: number; cuota: number }[]
  /** Lo cobrado a cada cuenta (con su signo: una devolución en caja resta). */
  cobros: { cuenta: string; nombre: string; importe: number }[]
  /** R16b · En un día de dos asientos, lo que la propia factura del día lleva a gasto (una invitación): va en un asiento aparte. */
  gastos: { cuenta: string; nombre: string; importe: number }[]
  total: number
  /** R07 · El cobro va en su propio asiento (el día en dos): no se arma con `cobroDia`. */
  cobroId: string | null
  /** R16 · El día repartido como su libro de IVA (null: una sola factura, como siempre). */
  partes: ParteDia[] | null
}

export const FRASE_SIN_RANGO = 'Falta el rango de facturas del día.'
export const FRASE_SIN_CONTADO = 'Falta la cuenta de Clientes de contado: ponla en A qué cuenta va cada forma de pago.'

/** El rango, como se enseña: «5001–5048». */
export const rangoDe = (d: Pick<DiaParaErp10, 'primero' | 'ultimo'>) => (d.primero && d.ultimo ? (d.primero === d.ultimo ? d.primero : `${d.primero}–${d.ultimo}`) : '')

/** Lee un día del TPV. Lo que no puede ir al fichero devuelve su porqué. */
export function leerDia(d: DiaParaErp10, contado: readonly CuentaContado[], xml = XML_EXPEDIDAS): DiaLeido | NoSale {
  const no = (porque: string): NoSale => ({ entryId: d.entryId, numero: rangoDe(d) || `${d.serie}/${d.numero ?? ''}`, porque })
  if (d.sinLibro) return no('No se ha podido leer su libro de I.V.A., y sin él no se sabe qué facturas lleva. No sale.')
  const primero = String(d.primero ?? '').trim(), ultimo = String(d.ultimo ?? '').trim()
  if (!primero || !ultimo) return no(FRASE_SIN_RANGO)
  const repartir = seReparte(d.libro)
  if ((d.contadores ?? 1) > 1 && !repartir) return no(`Lleva facturas de ${d.contadores} contadores del TPV, con un rango cada uno, y la factura del día lleva uno: no se juntan. No sale.`)
  if (contado.length === 0) return no(FRASE_SIN_CONTADO)
  if (contado.length > 1) return no(`Hay ${contado.length} cuentas de Clientes de contado (${contado.map((x) => x.codigo).join(', ')}): deja una. No sale.`)
  const col = columnas(xml)
  if (!['069', '070', '071'].every((k) => k in col)) return no('La configuración de expedidas no tiene el resumen de facturas (N.º facturas, primer y último número). No sale.')

  const ingresos = new Map<string, number>()
  const iva = new Map<number, { base: number; cuota: number }>()
  const cobros = new Map<string, { nombre: string; importe: number }>()
  // R07 · La factura del día en su asiento: lo que va a «Clientes de contado» es su total.
  const cobroId = d.cobroId ? String(d.cobroId) : null
  let enContado = 0
  for (const l of d.lineas) {
    const neto = c(l.haber) - c(l.debe)
    if (neto === 0) continue
    if (/^7/.test(l.cuenta)) {
      ingresos.set(l.cuenta, (ingresos.get(l.cuenta) ?? 0) + neto)
    } else if (/^477/.test(l.cuenta)) {
      if (l.tipoIva == null || l.baseIva == null) return no(`La línea de I.V.A. de la cuenta ${l.cuenta} no tiene su tipo y su base. No sale.`)
      const pct = Number(l.tipoIva)
      const x = iva.get(pct) ?? { base: 0, cuota: 0 }
      x.base += c(Math.abs(Number(l.baseIva))) * (neto < 0 ? -1 : 1); x.cuota += neto
      iva.set(pct, x)
    } else if (cobroId && l.cuenta === contado[0].codigo) {
      enContado -= neto
    } else {
      // Lo cobrado: la cuenta de cada forma de pago (caja, banco, la 430 de una plataforma…).
      const x = cobros.get(l.cuenta) ?? { nombre: (l.nombre || l.cuenta).trim(), importe: 0 }
      x.importe -= neto
      cobros.set(l.cuenta, x)
    }
  }
  const vivos = [...ingresos].filter(([, v]) => v !== 0)
  const maxIva = tiposIvaDelXml(xml)
  if (vivos.length === 0) return no('No lleva ninguna cuenta de ventas. No sale.')
  if (iva.size === 0) return no('No lleva I.V.A. No sale.')
  if (iva.size > maxIva) return no(`Lleva ${iva.size} tipos de I.V.A. y ERP10 admite ${maxIva} al importar. No sale.`)
  const ivas = [...iva].sort(([a], [b]) => a - b).map(([pct, x]) => ({ pct, base: x.base, cuota: x.cuota }))
  for (const x of ivas) if (!Number.isInteger(x.pct)) return no(`Lleva un I.V.A. del ${x.pct} %, que no es un tipo entero. No sale.`)
  const pagado = [...cobros].filter(([, x]) => x.importe !== 0).map(([cuenta, x]) => ({ cuenta, nombre: x.nombre, importe: x.importe }))
  // R16b · En la factura del día (dos asientos), lo que va a una cuenta de gasto no es cobro: es una invitación de la casa. La
  // factura sale por su total, y ese gasto, contra «Clientes de contado», en su asiento.
  const esGasto = (x: { cuenta: string; importe: number }) => !!cobroId && /^6/.test(x.cuenta) && x.importe > 0
  const gastos = pagado.filter(esGasto)
  const cobrado = pagado.filter((x) => !esGasto(x))
  if (cobrado.some((x) => x.cuenta === contado[0].codigo)) return no(`Cobra en la propia cuenta de Clientes de contado (${contado[0].codigo}). No sale.`)
  if (cobroId && cobrado.length) {
    return no(`La factura del día lleva, además de Clientes de contado (${contado[0].codigo}), lo cobrado en ${cobrado.map((x) => x.cuenta).join(', ')}: lo cobrado va en su cobro. No sale.`)
  }
  if (cobroId && enContado === 0) return no(`La factura del día no lleva Clientes de contado (${contado[0].codigo}). No sale.`)
  const total = cobroId ? enContado + gastos.reduce((t, x) => t + x.importe, 0) : cobrado.reduce((t, x) => t + x.importe, 0)
  if (total <= 0) return no(cobroId ? 'La factura del día no es positiva. No sale.' : 'Lo cobrado el día no es positivo. No sale.')
  const leido: DiaLeido = {
    entryId: d.entryId, serie: d.serie, numero: d.numero, fecha: d.fecha, local: d.local, primero, ultimo,
    facturas: Number(d.facturas ?? 0), contado: contado[0], ingresos: vivos.map(([cuenta, importe]) => ({ cuenta, importe })), iva: ivas, cobros: cobrado, gastos, total, cobroId,
    partes: null,
  }
  if (!Number.isInteger(leido.facturas) || leido.facturas <= 0) return no('No dice cuántas facturas lleva el día. No sale.')
  const mal = cuadreEmitida(leido)
  if (mal) return no(`${mal} No sale.`)
  if (!repartir) return leido
  // R16 · El día como su libro de IVA: las partes suman, al céntimo, lo que el día (regla 31), o no sale.
  const partes = partesDelDia(d.libro!, leido)
  if ('porque' in partes) return no(`${partes.porque} No sale.`)
  return { ...leido, partes }
}

/** R16 · ¿El día va en más de una factura en su libro (una serie más, una factura con NIF o una devolución)? */
export function seReparte(libro: readonly FilaLibroErp10[] | null | undefined): boolean {
  if (!libro?.length) return false
  return new Set(libro.map(claveFactura)).size > 1 || libro.some((f) => f.tipo === 'F1' || /^R/.test(f.tipo))
}
const claseDe = (f: FilaLibroErp10): ParteDia['clase'] => (f.tipo === 'F1' ? 'nif' : /^R/.test(f.tipo) ? 'devolucion' : 'serie')
// R16b · Por su clase y no por su tipo: con dos tipos de I.V.A., los tickets de una misma serie vienen en una fila F4 y otra F2.
const claveFactura = (f: FilaLibroErp10) => `${claseDe(f)}|${f.serie ?? ''}|${f.numero ?? ''}|${f.hasta ?? ''}`

/**
 * R16 · Las facturas del día en ERP10, como su libro de IVA: cada serie, cada factura con NIF (a su cliente) y cada devolución
 * (en negativo). La cuenta de ventas es la del día o, si son varias (R16b), las de cada factura (`ventas`, por el canal de cada
 * ticket). Lo que suman tiene que ser el total, el I.V.A. y las ventas de cada cuenta del día, al céntimo.
 */
export function partesDelDia(libro: readonly FilaLibroErp10[], x: Pick<DiaLeido, 'contado' | 'ingresos' | 'iva' | 'total'>): ParteDia[] | { porque: string } {
  const varias = x.ingresos.length !== 1
  if (varias && libro.some((f) => !f.ventas?.length)) return { porque: `Reparte las ventas en ${x.ingresos.length} cuentas y el día va en varias facturas: no se sabe qué cuenta lleva cada una.` }
  const grupos = new Map<string, FilaLibroErp10[]>()
  for (const f of libro) { const k = claveFactura(f); grupos.set(k, [...(grupos.get(k) ?? []), f]) }
  const partes: ParteDia[] = []
  for (const fs of grupos.values()) {
    const f = fs[0]
    const clase = claseDe(f)
    if (clase === 'nif' && !f.cliente) return { porque: `La factura ${f.numero ?? ''} (${f.nombre ?? 'sin nombre'}, ${f.nif ?? 'sin NIF'}) no tiene la cuenta de su cliente: abre otra vez la salida para darlo de alta.` }
    const ivaPorPct = new Map<number, { base: number; cuota: number }>()
    for (const y of fs) { const v = ivaPorPct.get(Number(y.pct)) ?? { base: 0, cuota: 0 }; v.base += c(y.base); v.cuota += c(y.cuota); ivaPorPct.set(Number(y.pct), v) }
    const iva = [...ivaPorPct].sort(([a], [b]) => a - b).map(([pct, v]) => ({ pct, ...v }))
    const base = iva.reduce((t, v) => t + v.base, 0)
    const total = fs.reduce((t, y) => t + c(y.total), 0)
    const numero = f.hasta && f.hasta !== f.numero ? `${f.numero}-${f.hasta}` : String(f.numero ?? '')
    const ingresos = varias ? f.ventas!.map((g) => ({ cuenta: g.cuenta, importe: c(g.importe) })).filter((g) => g.importe !== 0) : [{ cuenta: x.ingresos[0].cuenta, importe: base }]
    const ventas = ingresos.reduce((t, g) => t + g.importe, 0)
    if (ventas !== base) return { porque: `La factura ${numero} vende ${euros(ventas)} según sus tickets y ${euros(base)} según el libro.` }
    partes.push({
      clase, tpv: f.serie ?? '', numero, primero: clase === 'serie' ? f.numero : null, ultimo: clase === 'serie' ? (f.hasta ?? f.numero) : null,
      facturas: clase === 'serie' ? Math.max(1, f.tickets ?? Math.max(...fs.map((y) => Number(y.documentos) || 1))) : 1,
      cliente: clase === 'nif' ? { codigo: f.cliente!, nombre: (f.nombre ?? '').trim() || f.cliente!, nif: f.nif } : { codigo: x.contado.codigo, nombre: x.contado.nombre, nif: null },
      ingresos, iva, total,
    })
  }
  // R16b · ERP10 conoce una factura por su número y su cliente: dos iguales (de dos contadores del TPV) no caben las dos.
  const vistas = new Set<string>()
  for (const p of partes) {
    const k = `${p.cliente.codigo}|${p.numero.replace(/[^0-9A-Za-z]/g, '').toUpperCase()}`
    if (vistas.has(k)) return { porque: `Dos facturas del día llevan el mismo número, ${p.numero}, a ${p.cliente.nombre} (de dos contadores del TPV), y ERP10 no admite las dos.` }
    vistas.add(k)
  }
  // Regla 31: el total y el I.V.A. de cada tipo, los del día.
  const suma = partes.reduce((t, p) => t + p.total, 0)
  if (suma !== x.total) return { porque: `Sus facturas del libro suman ${euros(suma)} y el día ${euros(x.total)}.` }
  for (const v of x.iva) {
    const q = partes.reduce((t, p) => t + (p.iva.find((y) => y.pct === v.pct)?.cuota ?? 0), 0)
    const b = partes.reduce((t, p) => t + (p.iva.find((y) => y.pct === v.pct)?.base ?? 0), 0)
    if (q !== v.cuota || b !== v.base) return { porque: `Sus facturas del libro dan, al ${v.pct} %, ${euros(b)} de base y ${euros(q)} de I.V.A., y el día ${euros(v.base)} y ${euros(v.cuota)}.` }
  }
  const porCuenta = new Map<string, number>()
  for (const p of partes) for (const g of p.ingresos) porCuenta.set(g.cuenta, (porCuenta.get(g.cuenta) ?? 0) + g.importe)
  for (const cuenta of new Set([...x.ingresos.map((g) => g.cuenta), ...porCuenta.keys()])) {
    const delDia = x.ingresos.find((g) => g.cuenta === cuenta)?.importe ?? 0, delLibro = porCuenta.get(cuenta) ?? 0
    if (delDia !== delLibro) return { porque: `Sus facturas venden ${euros(delLibro)} en la cuenta ${cuenta}, y el día ${euros(delDia)}.` }
  }
  const peso = { serie: 1, nif: 2, devolucion: 3 } as const
  return partes.sort((a, b) => peso[a.clase] - peso[b.clase] || Number(a.primero ?? a.numero.split('-')[0]) - Number(b.primero ?? b.numero.split('-')[0]))
}

/** R16 · Lo que cada cliente con NIF del día debe en ERP10 (para repartir el cobro): su cuenta, su nombre y su total, en céntimos. */
export function clientesDelDia(x: Pick<DiaLeido, 'partes'>): { cuenta: string; nombre: string; importe: number }[] {
  const m = new Map<string, { nombre: string; importe: number }>()
  for (const p of x.partes ?? []) if (p.clase === 'nif') { const y = m.get(p.cliente.codigo) ?? { nombre: p.cliente.nombre, importe: 0 }; y.importe += p.total; m.set(p.cliente.codigo, y) }
  return [...m].map(([cuenta, y]) => ({ cuenta, ...y }))
}

/**
 * R16 · El cobro del día, repartido para ERP10: «Clientes de contado» descarga lo que no es de un cliente con NIF y cada
 * cliente con NIF, lo suyo (cobrado en el TPV). En ERP10 todo queda a cero; el diario de Sumied no cambia.
 */
export function repartirCobro(a: AsientoParaErp10, contado: string, clientes: readonly { cuenta: string; nombre: string; importe: number }[]): AsientoParaErp10 | { porque: string } {
  if (!clientes.length) return a
  const suyos = clientes.reduce((t, k) => t + k.importe, 0)
  const i = a.lineas.findIndex((l) => l.cuenta === contado && c(l.haber) > 0)
  if (i < 0) return { porque: `Su cobro no descarga Clientes de contado (${contado}): no se puede repartir entre sus clientes con NIF.` }
  const l = a.lineas[i]
  const resto = c(l.haber) - suyos
  if (resto < 0) return { porque: `Sus facturas con NIF (${euros(suyos)}) pasan de lo que descarga su cobro en Clientes de contado (${euros(c(l.haber))}).` }
  const lineas = [...a.lineas.slice(0, i), ...(resto ? [{ ...l, haber: e(resto) }] : []),
    ...clientes.map((k) => ({ cuenta: k.cuenta, nombre: k.nombre, concepto: l.concepto, debe: 0, haber: e(k.importe) })), ...a.lineas.slice(i + 1)]
  return { ...a, lineas }
}

/** La fila del día en el fichero de expedidas: como una emitida, con el resumen de facturas y sin número ni PDF. */
export function filaDia(x: DiaLeido, cuentas: ReadonlyMap<string, string>, xml = XML_EXPEDIDAS): Fila {
  const cta = (k: string) => cuentas.get(k) ?? k
  const v: Record<string, Celda> = {
    '002': fechaCelda(x.fecha), '001': fechaCelda(x.fecha), '118': fechaCelda(x.fecha),
    '004': cta(x.contado.codigo), '045': e(x.total),
    '069': x.facturas, '070': x.primero, '071': x.ultimo,
  }
  const sobran = ventasEnLaFila(v, x.ingresos, cta, xml)
  x.iva.forEach((i, k) => {
    const b = 10 + k * 3
    v[String(b).padStart(3, '0')] = e(i.base); v[String(b + 1).padStart(3, '0')] = i.pct; v[String(b + 2).padStart(3, '0')] = e(i.cuota)
  })
  return [...(colocar(v, columnas(xml)) as Fila), ...sobran]
}

/**
 * R16 · Las filas del día en el fichero de expedidas: una (la de siempre) o, repartido, una por factura de su libro. Una serie,
 * con el resumen de facturas (069 a 071); una factura con NIF o una devolución, con su número (006), sin resumen.
 */
export function filasDia(x: DiaLeido, cuentas: ReadonlyMap<string, string>, xml = XML_EXPEDIDAS): Fila[] {
  if (!x.partes) return [filaDia(x, cuentas, xml)]
  const cta = (k: string) => cuentas.get(k) ?? k
  return x.partes.map((p) => {
    const v: Record<string, Celda> = {
      '002': fechaCelda(x.fecha), '001': fechaCelda(x.fecha), '118': fechaCelda(x.fecha),
      '004': cta(p.cliente.codigo), '045': e(p.total),
      ...(p.clase === 'serie' ? { '069': p.facturas, '070': p.primero ?? '', '071': p.ultimo ?? '' } : { '006': p.numero }),
    }
    const sobran = ventasEnLaFila(v, p.ingresos, cta, xml)
    p.iva.forEach((i, k) => {
      const b = 10 + k * 3
      v[String(b).padStart(3, '0')] = e(i.base); v[String(b + 1).padStart(3, '0')] = i.pct; v[String(b + 2).padStart(3, '0')] = e(i.cuota)
    })
    return [...(colocar(v, columnas(xml)) as Fila), ...sobran]
  })
}

/**
 * Las ventas en las contrapartidas de la fila. R16b · Las que no caben (el fichero admite cuatro) van al final: ese día no va a
 * ningún fichero (`soloConexion`, paraElExcel), y así su huella las lleva todas.
 */
function ventasEnLaFila(v: Record<string, Celda>, ingresos: DiaLeido['ingresos'], cta: (k: string) => string, xml: string): Fila {
  const caben = contrapartidasDelXml(xml)
  ingresos.slice(0, caben).forEach((g, k) => { const [s, i] = CONTRAPARTIDAS[k]; v[s] = cta(g.cuenta); v[i] = e(g.importe) })
  return ingresos.slice(caben).flatMap((g) => [cta(g.cuenta), e(g.importe)])
}

/**
 * R16b · Lo que la factura del día lleva a gasto (una invitación), en su asiento: el gasto al debe y «Clientes de contado» al haber.
 * La factura sale por su total, y con esto «Clientes de contado» queda debiendo solo lo que descarga su cobro.
 */
export function gastoDia(x: DiaLeido): AsientoParaErp10 {
  const dma = `${x.fecha.slice(8, 10)}/${x.fecha.slice(5, 7)}/${x.fecha.slice(0, 4)}`
  const concepto = `Invitaciones del ${dma}${x.local ? ` · ${x.local}` : ''}`
  return {
    entryId: x.entryId, serie: x.serie, numero: x.numero, fecha: x.fecha, concepto,
    lineas: [...x.gastos.map((g) => ({ cuenta: g.cuenta, nombre: g.nombre, concepto, debe: e(g.importe), haber: 0 })),
      { cuenta: x.contado.codigo, nombre: x.contado.nombre, concepto, debe: 0, haber: e(x.gastos.reduce((t, g) => t + g.importe, 0)) }],
  }
}

/** El asiento del cobro del día: lo cobrado a cada cuenta, contra «Clientes de contado». Va con los asientos. R16: repartido entre sus clientes con NIF. */
export function cobroDia(x: DiaLeido): AsientoParaErp10 {
  const dma = `${x.fecha.slice(8, 10)}/${x.fecha.slice(5, 7)}/${x.fecha.slice(0, 4)}`
  const concepto = `Cobro de las ventas del ${dma}${x.local ? ` · ${x.local}` : ''}`
  const clientes = clientesDelDia(x)
  const suyos = clientes.reduce((t, k) => t + k.importe, 0)
  return {
    entryId: x.entryId, serie: x.serie, numero: x.numero, fecha: x.fecha, concepto,
    lineas: [
      ...x.cobros.map((k) => ({ cuenta: k.cuenta, nombre: k.nombre, concepto, debe: k.importe > 0 ? e(k.importe) : 0, haber: k.importe < 0 ? e(-k.importe) : 0 })),
      ...(x.total - suyos ? [{ cuenta: x.contado.codigo, nombre: x.contado.nombre, concepto, debe: 0, haber: e(x.total - suyos) }] : []),
      ...clientes.map((k) => ({ cuenta: k.cuenta, nombre: k.nombre, concepto, debe: 0, haber: e(k.importe) })),
    ],
  }
}

/**
 * X10e · La factura del día para la conexión con ERP10: una emitida (EmitidaParaApi) con «Clientes de
 * contado» de cliente y, además, el resumen de facturas del día (cuántas, la primera y la última), que
 * en el Excel son las columnas 069, 070 y 071. Su número, el rango («5001-5048»): ERP10 busca por él.
 */
export type DiaParaApi = EmitidaParaApi & {
  facturas: number; primero: string; ultimo: string
  /** R16b · El día como su libro de IVA: cada una de sus facturas. Sin esto, el día es una sola factura (la de arriba). */
  partes?: ParteParaApi[]
  /** R16b · Lo que la factura del día lleva a gasto (una invitación), en su asiento. */
  gasto?: AsientoParaApi
}
/** R16b · Una factura del día para la conexión: la de los tickets de una serie (con su resumen), una con NIF o una devolución. */
export type ParteParaApi = EmitidaParaApi & { clase: ParteDia['clase']; tpv: string; facturas: number; primero: string; ultimo: string }
export function diaParaApi(x: DiaLeido, erp: ReadonlyMap<string, string>): DiaParaApi {
  const a = (k: string) => erp.get(k) ?? k
  const partes = x.partes?.map((p): ParteParaApi => ({
    entryId: x.entryId, fechaFactura: x.fecha, fechaAsiento: x.fecha, clase: p.clase, tpv: p.tpv, numero: p.numero,
    nif: p.cliente.nif ?? '', nombre: p.cliente.nombre, cliente: a(p.cliente.codigo),
    ingresos: p.ingresos.map((g) => ({ cuenta: a(g.cuenta), importe: g.importe })), iva: p.iva, total: p.total,
    facturas: p.facturas, primero: p.primero ?? '', ultimo: p.ultimo ?? '', ...(p.clase === 'devolucion' ? { devolucion: true as const } : {}),
  }))
  const numero = x.primero === x.ultimo ? x.primero : `${x.primero}-${x.ultimo}`
  const entero = {
    entryId: x.entryId, numero, fechaFactura: x.fecha, fechaAsiento: x.fecha,
    nif: '', nombre: x.contado.nombre, cliente: a(x.contado.codigo), ingresos: x.ingresos.map((g) => ({ cuenta: a(g.cuenta), importe: g.importe })),
    iva: x.iva, total: x.total, facturas: x.facturas, primero: x.primero, ultimo: x.ultimo,
  }
  // Un día de una sola factura con una invitación también va por partes: así su número queda apuntado antes que el asiento del gasto.
  return { ...entero, ...(partes ? { partes } : x.gastos.length ? { partes: [{ ...entero, clase: 'serie' as const, tpv: '' }] } : {}) }
}

export type SalidaDias = {
  /**
   * En orden de fecha. Cada día, su fila de expedidas y su asiento de cobro: armado del asiento
   * del día (`cobro`), o, con el día en dos asientos (R07), el del cobro del día (`cobroId`).
   */
  dias: {
    entryId: string; numero: string; fecha: string; local: string | null; facturas: number; total: number
    /** R16 · Sus filas en el fichero de expedidas: una, o una por factura de su libro. */
    filas: Fila[]
    /** R16 · Repartido: sus facturas (número, a quién y cuánto), para enseñarlas; los clientes con NIF, para repartir su cobro. */
    partes: { clase: ParteDia['clase']; numero: string; cliente: string; nif: string | null; total: number }[] | null
    contado: string; clientes: { cuenta: string; nombre: string; importe: number }[]
    /** El asiento que se arma del propio asiento del día: su cobro o, en un día de dos asientos (R16b), lo que lleva a gasto. */
    cobro: AsientoParaErp10 | null; cobroId: string | null; usa: string[]
    /** Para la conexión con ERP10: una factura o, repartido (R16b), cada una de las de su libro. */
    api: DiaParaApi
    /** R16b · Alguna de sus facturas lleva más cuentas de ventas de las que caben en el fichero: solo sale por la conexión. */
    soloConexion: boolean
  }[]
  noSalen: NoSale[]
}

/**
 * Los días del TPV de una salida: los que van al fichero de expedidas (con su cobro, que
 * va al de asientos) y los que no, con su porqué. Un mismo día y local en varios asientos
 * (uno por plataforma) no sale: la factura del día es una por día y local.
 */
export function prepararDiasTpv(lista: readonly DiaParaErp10[], contado: readonly CuentaContado[], o: {
  plan: Plan; largo: number; yaSalidas?: ReadonlyMap<string, string>; xml?: string; noCaben?: ReadonlyMap<string, string>
}): SalidaDias {
  const xml = o.xml ?? XML_EXPEDIDAS
  const noSalen: NoSale[] = []
  const leidos: DiaLeido[] = []
  const clave = (d: DiaParaErp10) => `${d.fecha}|${d.origen ?? ''}|${d.localId ?? d.local ?? ''}`
  const veces = new Map<string, number>()
  for (const d of lista) veces.set(clave(d), (veces.get(clave(d)) ?? 0) + 1)
  const orden = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.serie - b.serie || (a.numero ?? 0) - (b.numero ?? 0) || a.entryId.localeCompare(b.entryId))
  for (const d of orden) {
    const n = veces.get(clave(d))!
    if (n > 1) { noSalen.push({ entryId: d.entryId, numero: rangoDe(d) || `${d.serie}/${d.numero ?? ''}`, porque: `Ese día y ese local van en ${n} asientos (uno por plataforma), y la factura del día es una por día y local. No sale.` }); continue }
    const x = leerDia(d, contado, xml)
    if ('porque' in x) noSalen.push(x); else leidos.push(x)
  }
  const usadasPor = (x: DiaLeido) => [...new Set([x.contado.codigo, ...x.ingresos.map((g) => g.cuenta), ...x.cobros.map((k) => k.cuenta), ...x.gastos.map((k) => k.cuenta), ...(x.partes ?? []).map((p) => p.cliente.codigo)])]
  const conv = convertirCuentas(leidos.flatMap(usadasPor), o.plan, o.largo, o.yaSalidas)
  const aMedias = new Set(lista.filter((d) => d.aMedias).map((d) => d.entryId))
  const dias: SalidaDias['dias'] = []
  for (const x of leidos) {
    const usa = usadasPor(x)
    const mala = usa.find((k) => conv.noCaben.has(k) || o.noCaben?.has(k))
    const numero = rangoDe(x)
    if (mala) { noSalen.push({ entryId: x.entryId, numero, porque: (conv.noCaben.get(mala) ?? o.noCaben!.get(mala))! }); continue }
    dias.push({ entryId: x.entryId, numero, fecha: x.fecha, local: x.local, facturas: x.facturas, total: e(x.total), filas: filasDia(x, conv.erp, xml),
      partes: x.partes ? x.partes.map((p) => ({ clase: p.clase, numero: p.numero, cliente: p.cliente.nombre, nif: p.cliente.nif, total: e(p.total) })) : null,
      contado: x.contado.codigo, clientes: clientesDelDia(x),
      cobro: !x.cobroId ? cobroDia(x) : x.gastos.length ? gastoDia(x) : null, cobroId: x.cobroId, usa,
      api: diaParaApi(x, conv.erp), soloConexion: aMedias.has(x.entryId) || (x.partes ?? [x]).some((p) => p.ingresos.length > contrapartidasDelXml(xml)) })
  }
  return { dias, noSalen }
}

// ── Las subcuentas ─────────────────────────────────────────────────────────────────

/** Código de la configuración → columna (1 = A). Copia mínima de columnas() de Diez para <Configuracion_Subcuentas>. */
export function columnasSubcuentas(xml = XML_SUBCUENTAS): Record<string, number> {
  const bloque = xml.match(/<Configuracion_Subcuentas>([\s\S]*?)<\/Configuracion_Subcuentas>/)?.[1]
  if (!bloque) throw new Error('La configuración de subcuentas no trae <Configuracion_Subcuentas>.')
  const m: Record<string, number> = {}
  for (const [, cod, col] of bloque.matchAll(/<Campo(\d{3})>(\d+)<\/Campo\1>/g)) m[cod] = Number(col)
  return m
}

export type CuentaNueva = {
  codigo: string
  nombre: string
  /** El NIF, si es de un tercero. */
  nif?: string | null
  /** La cuenta de gasto habitual de un proveedor, si la tiene. */
  gastoHabitual?: string | null
}

/** La fila de una cuenta nueva: subcuenta convertida, nombre, NIF y cuenta de gasto habitual (convertida). */
export function filaSubcuenta(x: CuentaNueva, cuentas: ReadonlyMap<string, string>, xml = XML_SUBCUENTAS): Fila {
  const col = columnasSubcuentas(xml)
  const v: Record<string, string> = {
    '001': cuentas.get(x.codigo) ?? x.codigo, '002': x.nombre.trim(), '004': String(x.nif ?? '').trim(),
    '023': x.gastoHabitual ? cuentas.get(x.gastoHabitual) ?? '' : '',
  }
  const fila: Fila = Array(Math.max(...Object.values(col))).fill('')
  for (const [cod, val] of Object.entries(v)) {
    if (!val) continue
    if (!(cod in col)) throw new Error(`La configuración de subcuentas no tiene columna para el campo ${cod}.`)
    fila[col[cod] - 1] = val
  }
  return fila
}

// ── Los libros y las huellas ─────────────────────────────────────────────────────────

/** La huella de una fila: la que se apunta en el lote (conta_erp10_lote_apuntar) y dice si después ha cambiado. */
export async function huellaFila(fila: Fila): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(fila))
  const h = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const FICHERO_SUBCUENTAS = 'subcuentas.xlsx'
export const FICHERO_RECIBIDAS = 'recibidas.xlsx'
export const FICHERO_EXPEDIDAS = 'expedidas.xlsx'
export const FICHERO_ASIENTOS = 'asientos.xlsx'
/** X08 · Los días del TPV: facturas expedidas (el resumen del día), en su fichero para importarlas aparte. */
export const FICHERO_DIAS = 'dias-tpv.xlsx'
