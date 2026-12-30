// supabase/functions/_shared/erp10Salida.ts (antes src/modules/conta/erp10/salida.ts)
//
// X10c (19/11): aquí, sin nada del navegador, para que el servidor (conta-erp10-escribir) arme
// lo que escribe en ERP10 con el MISMO armarSalida que la pantalla y el Excel. Lo que baja los
// libros y los PDF (prepararDescarga, comprimirPdfs) se queda en src/modules/conta/erp10/salida.ts.
//
// X04 · Lo que la pantalla «Salida a ERP10» enseña y baja, sin red ni base:
// junta lo que sale del mes (conta_erp10_por_salir), las recibidas y (X05) las
// emitidas con lo que necesita su fila (conta_erp10_recibidas_por_salir,
// conta_erp10_emitidas_por_salir) y el módulo del X03 (ficheros.ts). De aquí
// salen las filas de «Qué sale», los avisos de «Qué mirar antes de sacarlo», las
// comprobaciones que se pueden afirmar, los tres ficheros con sus huellas, la
// lista de PDF y cómo se reparten en ficheros comprimidos.
//
// Salen las cuentas nuevas, las facturas recibidas, (X05) las emitidas, (X07) los
// asientos sin I.V.A. y (X08) los días de ventas del TPV: cada día, una factura expedida
// (el resumen del día, en dias-tpv.xlsx) y su cobro, un asiento más (en asientos.xlsx).
// Un día se apunta una vez, como «emitida», con la huella de su fila y la de su cobro.
// Lo que no puede salir se cuenta y se dice por qué (regla 7).

import { columnas } from './diezExcel.ts'
import { XML_EXPEDIDAS, XML_RECIBIDAS } from './erp10Configuracion.ts'
import {
  columnasAsientos, convertirCuentas, filaSubcuenta,
  prepararAsientos, prepararDiasTpv, prepararExpedidas, prepararRecibidas, repartirCobro, type AsientoParaApi, type DiaParaApi, type EmitidaParaApi, type Fila, type NoSale, type RecibidaParaApi,
} from './erp10Ficheros.ts'
import { SIN_ASIENTOS, SIN_DIAS, type AsientosPorSalir, type DiasPorSalir, type CuentaDeLaBase, type Corregida, type EmitidasPorSalir, type PartidaPorSalir, type PorSalir, type RecibidasPorSalir } from './erp10Lectura.ts'

export type Estado = 'Listo' | 'Mira esto' | 'Todavía no sale por aquí' | 'Nada'
export type IdFila = 'cuentas' | 'recibidas' | 'emitidas' | 'asientos' | 'tpv' | 'pdf'
export interface FilaQueSale { id: IdFila; que: string; cuantos: number; importe: number | null; estado: Estado; texto: string; sale: boolean }

export type Clase = 'recibida' | 'emitida' | 'asiento'
export interface FacturaQueSale { entryId: string; clase: Clase; fecha: string; tercero: string; numero: string; importe: number; deOtroMes: boolean; pdf: string | null }
/** X08 · «dia»: un día de ventas del TPV (sale como emitida; en pantalla, en su fila). */
export interface NoPuedeSalir { entryId: string; clase: Clase | 'dia'; fecha: string; quien: string; numero: string; porque: string }
/** X08 · Un día del TPV que sale: su factura del día. */
export interface DiaQueSale {
  entryId: string; fecha: string; local: string | null; rango: string; facturas: number; importe: number
  /** R16 · Repartido como su libro de IVA: cada factura (serie, con NIF o devolución), a quién y cuánto. Null: una sola factura. */
  partes: { clase: 'serie' | 'nif' | 'devolucion'; numero: string; cliente: string; nif: string | null; total: number }[] | null
  /** R16b · Alguna de sus facturas no cabe en el Excel (más de cuatro cuentas de ventas): sale solo por la conexión con ERP10. */
  soloConexion: boolean
}

export interface Salida {
  filas: FilaQueSale[]
  /** Las listas de cada fila, enteras (regla 7). */
  listas: {
    cuentas: { codigo: string; codigoErp10: string; nombre: string; nif: string | null }[]
    recibidas: FacturaQueSale[]
    emitidas: FacturaQueSale[]
    asientos: PartidaPorSalir[]
    tpv: DiaQueSale[]
    pdf: { nombre: string; ruta: string; factura: string }[]
  }
  /** «Qué mirar antes de sacarlo». */
  sinPdf: FacturaQueSale[]
  noPuedenSalir: NoPuedeSalir[]
  /** Las emitidas que salieron y después se corrigieron (ERP10 tiene la de antes). */
  corregidas: Corregida[]
  /** Las comprobaciones que se pueden afirmar de verdad de lo que sale. */
  comprobaciones: string[]
  /**
   * X38 · TODAS las cuentas que usa lo que sale (las nuevas y las que ya salieron), con su código de ERP10, su nombre y su
   * NIF. La conexión mira en ERP10 cada una antes de escribir y da de alta la que falte: una empresa de pruebas no tiene el
   * plan de la sociedad. No va a ningún fichero.
   */
  cuentasUsadas?: { codigo: string; codigoErp10: string; nombre: string; nif: string | null }[]
  /** Lo que va a los ficheros. */
  ficheros: {
    subcuentas: Fila[]
    /** X10c · Con la emitida para la conexión con ERP10 y su PDF (ruta guardada y nombre). */
    expedidas: { entryId: string; fila: Fila; api?: EmitidaParaApi; pdf?: { ruta: string; nombre: string } | null; soloConexion?: boolean }[]
    /** X10b · Con la recibida para la conexión con ERP10 y su PDF (ruta guardada y nombre). */
    recibidas: { entryId: string; fila: Fila; api?: RecibidaParaApi; pdf?: { ruta: string; nombre: string } | null; soloConexion?: boolean }[]
    /** X07 · Cada asiento, con sus filas (una por apunte, numeradas en A). X08: también el cobro de cada día. */
    asientos: { entryId: string; filas: Fila[]; api?: AsientoParaApi }[]
    /** X08 · Cada día del TPV, su fila de expedidas (el resumen del día). R07: con el asiento de su cobro, si va en dos.
     *  X10e · Con la factura del día para la conexión (`api`) y su cobro: el asiento armado (mismo asiento que el día)
     *  o el del cobro del día (`cobroId`), con su forma para la conexión y sus filas. */
    dias: { entryId: string; filas: Fila[]; cobroId?: string; api?: DiaParaApi; cobro?: { entryId: string; api: AsientoParaApi; filas: Fila[] }
      /** R16b · En un día de dos asientos, lo que la factura del día lleva a gasto (una invitación), en su asiento; y si solo sale por la conexión. */
      gasto?: { api: AsientoParaApi; filas: Fila[] }; soloConexion?: boolean }[]
    pdfs: { nombre: string; ruta: string; entryId: string }[]
  }
  /** Lo que suma lo que sale (para la confirmación). */
  totalRecibidas: number
  totalEmitidas: number
  totalAsientos: number
  totalDias: number
}

const c = (x: number) => Math.round(x * 100)

/**
 * Junta lo que sale. `carpeta`: la carpeta del ordenador de ERP10 donde se
 * descomprimen los PDF (la de la ficha, o C:\Sumied\<código>\).
 */
export function armarSalida(ps: PorSalir, rs: RecibidasPorSalir, em: EmitidasPorSalir, carpeta: string, as: AsientosPorSalir = SIN_ASIENTOS, ds: DiasPorSalir = SIN_DIAS): Salida {
  const yaSalidas = new Map([...rs.yaSalidas, ...em.yaSalidas, ...as.yaSalidas, ...ds.yaSalidas])
  const plan = new Map([...rs.cuentas, ...em.cuentas, ...as.cuentas, ...ds.cuentas, ...ds.contado].map((x) => [x.codigo, x.plantilla]))
  for (const d of ds.dias) for (const l of d.lineas) plan.set(l.cuenta, l.plantilla)
  for (const r of rs.recibidas) for (const l of r.lineas) plan.set(l.cuenta, l.plantilla)
  for (const r of em.emitidas) for (const l of r.lineas) plan.set(l.cuenta, l.plantilla)
  for (const r of as.asientos) for (const l of r.lineas) plan.set(l.cuenta, l.plantilla)
  // Los PDF de las dos van en el mismo zip: los nombres, sin repetirse entre las dos.
  const usados = new Set<string>()
  const prepE = prepararExpedidas(em.emitidas, { plan, largo: ps.largo, carpetaPdf: carpeta, yaSalidas, usados })
  const prepR = prepararRecibidas(rs.recibidas, { plan, largo: ps.largo, carpetaPdf: carpeta, yaSalidas, usados })
  const porId = new Map<string, { fecha: string; tercero: string; pdf: { ruta: string } | null; clase: Clase }>([
    ...rs.recibidas.map((r) => [r.entryId, { fecha: r.factura.fecha, tercero: r.proveedor.nombre, pdf: r.pdf, clase: 'recibida' as const }] as const),
    ...em.emitidas.map((r) => [r.entryId, { fecha: r.factura.fecha, tercero: r.cliente.nombre, pdf: r.pdf, clase: 'emitida' as const }] as const),
  ])
  const partida = new Map(ps.partidas.map((p) => [p.entryId, p]))

  // Las cuentas de las facturas no se cruzan entre ellas (las recibidas usan las 2, 6, 40, 41 y 4751; las emitidas, las 7,
  // 43, 44 y 473, y la conversión guarda la plantilla). Los asientos (X07) usan de todo: dos cuentas de Sumied que darían la
  // misma en ERP10, una de un asiento y otra de una factura, no salen ninguna de las dos.
  // X08 · Los días del TPV: su factura del día y su cobro, que va con los asientos.
  const prepD0 = prepararDiasTpv(ds.dias, ds.contado, { plan, largo: ps.largo, yaSalidas })
  // R16 · Un día repartido con facturas con NIF: su cobro del diario (R07) descarga a cada cliente lo suyo y a «Clientes de
  // contado» el resto. Si no se puede repartir, el día no sale (y se dice).
  const aRepartir = new Map(prepD0.dias.filter((d) => d.cobroId && d.clientes.length).map((d) => [d.cobroId!, d]))
  const sinRepartir: NoSale[] = []
  const asDelDiario = as.asientos.flatMap((a) => {
    const d = aRepartir.get(a.entryId)
    if (!d) return [a]
    const r = repartirCobro(a, d.contado, d.clientes)
    if ('porque' in r) { sinRepartir.push({ entryId: d.entryId, numero: d.numero, porque: `${r.porque} No sale.` }); return [a] }
    // Cada línea con su plantilla (la de la cuenta del cliente, del plan de la salida).
    return [{ ...a, lineas: r.lineas.map((l) => ({ ...l, plantilla: (l as { plantilla?: string }).plantilla ?? plan.get(l.cuenta) ?? '' })) }]
  })
  const prepD = { dias: prepD0.dias.filter((d) => !sinRepartir.some((x) => x.entryId === d.entryId)), noSalen: [...prepD0.noSalen, ...sinRepartir] }
  as = { ...as, asientos: asDelDiario }
  // R07 · Un día en dos asientos: su cobro es un asiento del diario (origen «sales_day_payment»), que llega con los
  // asientos y sale solo con su factura del día. Como el cobro armado de antes, va con los días, no cuenta como asiento.
  const cobrosDelDiario = new Set(as.asientos.filter((a) => a.origen === 'sales_day_payment').map((a) => a.entryId))
  const esDia = new Set([...ds.dias.map((d) => d.entryId), ...cobrosDelDiario])
  const armados = (xs: typeof prepD.dias) => xs.flatMap((d) => (d.cobro ? [d.cobro] : []))
  const prepA0 = prepararAsientos([...as.asientos, ...armados(prepD.dias)], { plan, largo: ps.largo, yaSalidas })
  const cruce = convertirCuentas([...prepE.filas, ...prepR.filas, ...prepA0.asientos, ...prepD.dias].flatMap((f) => f.usa), plan, ps.largo, yaSalidas).noCaben
  const chocan: { entryId: string; numero: string; porque: string }[] = []
  const sinCruce = <T extends { entryId: string; numero: string; usa: string[] }>(fs: T[]) => fs.filter((f) => {
    const mala = f.usa.find((k) => cruce.has(k))
    if (mala) chocan.push({ entryId: f.entryId, numero: f.numero, porque: cruce.get(mala)! })
    return !mala
  })
  const filasE = sinCruce(prepE.filas)
  const filasR = sinCruce(prepR.filas)
  const filasD0 = sinCruce(prepD.dias)
  // Los asientos, numerados otra vez (desde 1) sin los que chocan; con el cobro de cada día que sale.
  const prepA1 = cruce.size ? prepararAsientos([...as.asientos, ...armados(filasD0)], { plan, largo: ps.largo, yaSalidas, noCaben: cruce }) : prepA0
  // Un día sale con su cobro o no sale (si su cobro no pudiera ir al fichero de asientos).
  const conCobro = new Set(prepA1.asientos.map((a) => a.entryId))
  const filasD = filasD0.filter((d) => conCobro.has(d.cobroId ?? d.entryId) && (!d.cobro || conCobro.has(d.entryId)))
  // R07 · Y un cobro del día no sale sin su factura del día (se dice, regla 7): los asientos se numeran otra vez sin él.
  const salenCobros = new Set(filasD.map((d) => d.cobroId).filter((k): k is string => !!k))
  const cobrosSolos = prepA1.asientos.filter((a) => cobrosDelDiario.has(a.entryId) && !salenCobros.has(a.entryId)).map((a) => a.entryId)
  const prepA = cobrosSolos.length
    ? prepararAsientos([...as.asientos.filter((a) => !cobrosSolos.includes(a.entryId)), ...armados(filasD0)], { plan, largo: ps.largo, yaSalidas, noCaben: cruce })
    : prepA1

  const total = (xml: string) => columnas(xml)['045'] - 1
  const aFactura = (f: { entryId: string; numero: string; fila: Fila; pdf: string | null }, col: number): FacturaQueSale => {
    const x = porId.get(f.entryId)!
    return { entryId: f.entryId, clase: x.clase, fecha: x.fecha, tercero: x.tercero, numero: f.numero, importe: Number(f.fila[col]), deOtroMes: partida.get(f.entryId)?.deOtroMes ?? false, pdf: f.pdf }
  }
  const recibidas = filasR.map((f) => aFactura(f, total(XML_RECIBIDAS)))
  const emitidas = filasE.map((f) => aFactura(f, total(XML_EXPEDIDAS)))
  const suma = (xs: { importe: number }[]) => xs.reduce((t, x) => t + c(x.importe), 0) / 100
  const totalRecibidas = suma(recibidas)
  const totalEmitidas = suma(emitidas)

  // Las cuentas nuevas: las que usan las filas que salen y no han salido nunca.
  const salidas = new Set(yaSalidas.values())
  const usadas = new Set([...filasE, ...filasR, ...prepA.asientos, ...filasD].flatMap((f) => f.usa))
  const nuevas = [...usadas].filter((k) => !salidas.has(k)).sort()
  // De cada cuenta, los datos de su ficha (el de la ficha con NIF si las dos lo traen).
  const datos = new Map<string, CuentaDeLaBase>()
  for (const x of [...rs.cuentas, ...em.cuentas, ...as.cuentas, ...ds.cuentas]) { const y = datos.get(x.codigo); if (!y || (!y.nif && x.nif)) datos.set(x.codigo, { ...y, ...x, gastoHabitual: x.gastoHabitual ?? y?.gastoHabitual ?? null }) }
  // La cuenta de gasto habitual va en la ficha si ERP10 la va a tener: sale ahora o ya salió.
  const conGasto = [...new Set([...nuevas, ...nuevas.map((k) => datos.get(k)?.gastoHabitual).filter((g): g is string => !!g && plan.has(g))])]
  const { erp } = convertirCuentas(conGasto, plan, ps.largo, yaSalidas)
  for (const [x, k] of yaSalidas) erp.set(k, x)
  const cuentas = nuevas.map((k) => ({ codigo: k, codigoErp10: erp.get(k) ?? k, nombre: datos.get(k)?.nombre ?? k, nif: datos.get(k)?.nif ?? null }))
  const subcuentas = nuevas.map((k) => {
    const g = datos.get(k)?.gastoHabitual ?? null
    return filaSubcuenta({ codigo: k, nombre: datos.get(k)?.nombre ?? k, nif: datos.get(k)?.nif ?? null, gastoHabitual: g && erp.has(g) && (nuevas.includes(g) || salidas.has(g)) ? g : null }, erp)
  })

  // Lo que no puede salir: lo que la base ya dice que no sale (de las facturas) y lo que no pasa el módulo.
  const esTpv = (p: PartidaPorSalir) => p.clase === 'emitida' && p.origen === 'sales_day'
  const dia = new Map(ds.dias.map((d) => [d.entryId, d]))
  const quien = (p: PartidaPorSalir) => p.tercero ?? p.concepto
  const noPuedenSalir: NoPuedeSalir[] = [
    ...ps.partidas.filter((p) => !p.sale).map((p) => ({
      entryId: p.entryId, clase: esTpv(p) ? 'dia' as const : p.clase as Clase, fecha: p.fecha, quien: esTpv(p) ? (dia.get(p.entryId)?.local ?? 'Día de ventas') : quien(p),
      numero: p.numeroFactura ?? `${p.serie}/${p.numero ?? ''}`,
      porque: p.avisos.filter((a) => !a.startsWith('No tiene su PDF')).join(' '),
    })),
    // X08 · Un día que la base da por salible y no ha llegado con los días leídos: se cuenta (regla 7).
    ...ps.partidas.filter((p) => esTpv(p) && p.sale && !dia.has(p.entryId)).map((p) => ({
      entryId: p.entryId, clase: 'dia' as const, fecha: p.fecha, quien: 'Día de ventas', numero: `${p.serie}/${p.numero ?? ''}`,
      porque: 'No se ha leído el día del TPV: vuelve a cargar la página.',
    })),
    // R07 · Un día en dos asientos cuyo cobro no está para salir (no ha llegado con los asientos): no sale sin él.
    ...filasD0.filter((d) => d.cobroId && !conCobro.has(d.cobroId) && !prepA1.noSalen.some((x) => x.entryId === d.cobroId)).map((d) => ({
      entryId: d.entryId, clase: 'dia' as const, fecha: d.fecha, quien: d.local ?? 'Día de ventas', numero: d.numero,
      porque: 'Su cobro del día no está para salir este mes: la factura del día sale junto a él.',
    })),
    // R07 · El cobro de un día que no sale.
    ...cobrosSolos.map((k) => {
      const a = as.asientos.find((x) => x.entryId === k)!
      return { entryId: k, clase: 'dia' as const, fecha: a.fecha, quien: a.concepto, numero: `${a.serie}/${a.numero ?? ''}`,
        porque: 'Es el cobro de un día de ventas: sale junto a su factura del día, y esa no sale.' }
    }),
    ...[...prepE.noSalen, ...prepR.noSalen, ...prepD.noSalen,
      ...prepA.noSalen.filter((x) => (!cruce.size || !chocan.some((y) => y.entryId === x.entryId)) && (!esDia.has(x.entryId) || !chocan.some((y) => y.entryId === x.entryId))),
      ...chocan].map((x) => {
      const r = porId.get(x.entryId)
      const p = partida.get(x.entryId)
      const d = dia.get(x.entryId)
      return r
        ? { entryId: x.entryId, clase: r.clase, fecha: r.fecha, quien: r.tercero, numero: x.numero, porque: x.porque }
        : d
          ? { entryId: x.entryId, clase: 'dia' as const, fecha: d.fecha, quien: d.local ?? 'Día de ventas', numero: x.numero, porque: x.porque }
          : { entryId: x.entryId, clase: 'asiento' as const, fecha: p?.fecha ?? '', quien: p?.concepto ?? '', numero: x.numero, porque: x.porque }
    }),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero))

  const sinPdf = [...emitidas, ...recibidas].filter((x) => !x.pdf)
  const conPdf = [...filasE, ...filasR].filter((f) => f.pdf)
  const pdfs = conPdf.map((f) => ({ nombre: f.pdf!, ruta: porId.get(f.entryId)!.pdf!.ruta, entryId: f.entryId }))
  // X07 · Los asientos que salen (en el orden del fichero) y lo que suman.
  const salenA = new Set(prepA.asientos.filter((a) => !esDia.has(a.entryId)).map((a) => a.entryId))
  const asientos = prepA.asientos.filter((a) => !esDia.has(a.entryId)).map((a) => partida.get(a.entryId)).filter((p): p is PartidaPorSalir => !!p)
  const sumaP = (xs: PartidaPorSalir[]) => xs.reduce((t, p) => t + c(p.importe), 0) / 100
  const totalAsientos = sumaP(asientos)
  const npA = noPuedenSalir.filter((x) => x.clase === 'asiento').length
  // X08 · Los días del TPV que salen, y lo que suman.
  const tpv: DiaQueSale[] = filasD.map((d) => ({ entryId: d.entryId, fecha: d.fecha, local: d.local, rango: d.numero, facturas: d.facturas, importe: d.total, partes: d.partes, soloConexion: d.soloConexion }))
  const totalDias = tpv.reduce((t, d) => t + c(d.importe), 0) / 100
  const facturasDias = tpv.reduce((t, d) => t + d.facturas, 0)
  const npD = noPuedenSalir.filter((x) => x.clase === 'dia').length

  const filaFacturas = (id: 'recibidas' | 'emitidas', que: string, clase: Clase, lista: FacturaQueSale[], importe: number): FilaQueSale => {
    const sp = sinPdf.filter((x) => x.clase === clase).length
    const np = noPuedenSalir.filter((x) => x.clase === clase).length
    return {
      id, que, cuantos: lista.length, importe, sale: true,
      estado: sp || np ? 'Mira esto' : lista.length ? 'Listo' : 'Nada',
      texto: [sp ? `${sp} sin PDF` : '', np ? `${np} no ${np === 1 ? 'puede' : 'pueden'} salir` : ''].filter(Boolean).join(' · ')
        || (lista.length ? 'Todas con su PDF' : 'Ninguna este mes'),
    }
  }
  const filas: FilaQueSale[] = [
    // R16c · Son las que Sumied no ha mandado nunca, no las que le faltan a ERP10: muchas ya las tiene (Frango, 23/12: 106, y le faltaban 78).
    { id: 'cuentas', que: 'Cuentas que usan', cuantos: nuevas.length, importe: null, sale: true,
      estado: nuevas.length ? 'Listo' : 'Nada', texto: nuevas.length ? 'Primera vez que salen; por la conexión, solo se crean las que falten en ERP10' : 'Todas han salido ya antes' },
    filaFacturas('recibidas', 'Facturas recibidas', 'recibida', recibidas, totalRecibidas),
    filaFacturas('emitidas', 'Facturas emitidas', 'emitida', emitidas, totalEmitidas),
    { id: 'asientos', que: 'Asientos', cuantos: asientos.length, importe: totalAsientos, sale: true,
      estado: npA ? 'Mira esto' : asientos.length ? 'Listo' : 'Nada',
      texto: npA ? `${npA} no ${npA === 1 ? 'puede' : 'pueden'} salir` : asientos.length ? 'Nóminas, pagos y cobros, bancos, traspasos' : 'Ninguno este mes' },
    { id: 'tpv', que: 'Días de ventas del TPV', cuantos: tpv.length, importe: totalDias, sale: true,
      estado: npD ? 'Mira esto' : tpv.length ? 'Listo' : 'Nada',
      texto: [tpv.length ? `${facturasDias} ${facturasDias === 1 ? 'factura' : 'facturas'} del TPV, ${tpv.some((d) => d.partes) ? 'cada día como su libro de IVA' : 'una factura por día'}` : '', npD ? `${npD} no ${npD === 1 ? 'puede' : 'pueden'} salir` : '']
        .filter(Boolean).join(' · ') || 'Ninguno este mes' },
    { id: 'pdf', que: 'Los PDF', cuantos: pdfs.length, importe: null, sale: true, estado: pdfs.length ? 'Listo' : 'Nada',
      texto: pdfs.length ? 'Con el nombre de su factura, para que ERP10 los pegue solo' : 'Ninguno' },
  ]

  // Se afirman de lo que sale: cada fila lleva su registro de IVA (la clase «recibida» o «emitida» es tenerlo),
  // ninguna repetida (la base las aparta) y todas cuadran (el módulo no deja salir ninguna que no).
  const comprobaciones = [
    ...(recibidas.length || emitidas.length ? ['Cada factura lleva su registro de IVA', 'Ninguna repetida', 'Todas cuadran'] : []),
    ...(salenA.size ? ['Cada asiento cuadra'] : []),
    ...(tpv.length ? ['Cada día lleva su rango de facturas', 'Cada cobro cuadra con su día'] : []),
  ]

  return {
    filas,
    listas: {
      cuentas, recibidas, emitidas, asientos, tpv,
      pdf: conPdf.map((f) => ({ nombre: f.pdf!, ruta: porId.get(f.entryId)!.pdf!.ruta, factura: f.numero })),
    },
    sinPdf, noPuedenSalir, corregidas: em.corregidas, comprobaciones,
    cuentasUsadas: [...usadas].sort().map((k) => ({ codigo: k, codigoErp10: erp.get(k) ?? k, nombre: datos.get(k)?.nombre ?? k, nif: datos.get(k)?.nif ?? null })),
    ficheros: {
      subcuentas,
      expedidas: filasE.map((f) => ({
        entryId: f.entryId, fila: f.fila, api: f.api, ...(f.soloConexion ? { soloConexion: true } : {}),
        pdf: f.pdf && porId.get(f.entryId)?.pdf ? { ruta: porId.get(f.entryId)!.pdf!.ruta, nombre: f.pdf } : null,
      })),
      recibidas: filasR.map((f) => ({
        entryId: f.entryId, fila: f.fila, api: f.api, ...(f.soloConexion ? { soloConexion: true } : {}),
        pdf: f.pdf && porId.get(f.entryId)?.pdf ? { ruta: porId.get(f.entryId)!.pdf!.ruta, nombre: f.pdf } : null,
      })),
      // X10d · El asiento para la conexión con ERP10; los cobros de los días del TPV, no sueltos: salen con su día (X10e).
      asientos: prepA.asientos.map((a) => ({ entryId: a.entryId, filas: a.filas, ...(esDia.has(a.entryId) ? {} : { api: a.api }) })),
      dias: filasD.map((d) => {
        const cobro = prepA.asientos.find((a) => a.entryId === (d.cobroId ?? d.entryId))
        const gasto = d.cobroId && d.cobro ? prepA.asientos.find((a) => a.entryId === d.entryId) : undefined
        return { entryId: d.entryId, filas: d.filas, ...(d.cobroId ? { cobroId: d.cobroId } : {}), api: d.api, ...(d.soloConexion ? { soloConexion: true } : {}),
          ...(gasto ? { gasto: { api: gasto.api, filas: gasto.filas } } : {}),
          ...(cobro ? { cobro: { entryId: cobro.entryId, api: cobro.api, filas: cobro.filas } } : {}) }
      }),
      pdfs,
    },
    totalRecibidas, totalEmitidas, totalAsientos, totalDias,
  }
}

/**
 * X06 · «Volver a sacar solo esa»: la salida con una sola factura (su fila y su PDF).
 * Sin subcuentas: sus cuentas ya salieron con ella la primera vez. Nulo si esa factura
 * no está en lo que sale (no se puede preparar su fila).
 */
export function soloUna(x: Salida, entryId: string): Salida | null {
  const expedidas = x.ficheros.expedidas.filter((f) => f.entryId === entryId)
  const recibidas = x.ficheros.recibidas.filter((f) => f.entryId === entryId)
  // X07 · Un asiento solo: el primero (y único) del fichero, con el 1 en A.
  const colA = columnasAsientos()['001'] - 1
  const dias = x.ficheros.dias.filter((f) => f.entryId === entryId)
  // R07 · Un día en dos asientos vuelve a salir con el asiento de su cobro.
  const suyos = new Set([entryId, ...dias.flatMap((d) => (d.cobroId ? [d.cobroId] : []))])
  const asientos = x.ficheros.asientos.filter((f) => suyos.has(f.entryId)).map((a) => ({ entryId: a.entryId, filas: a.filas.map((f) => f.map((v, i) => (i === colA ? 1 : v))) }))
  if (!expedidas.length && !recibidas.length && !asientos.length && !dias.length) return null
  const emitidas = x.listas.emitidas.filter((f) => f.entryId === entryId)
  const rec = x.listas.recibidas.filter((f) => f.entryId === entryId)
  const suma = (xs: FacturaQueSale[]) => xs.reduce((t, f) => t + c(f.importe), 0) / 100
  return {
    ...x,
    listas: { ...x.listas, cuentas: [], emitidas, recibidas: rec, asientos: x.listas.asientos.filter((p) => p.entryId === entryId), tpv: x.listas.tpv.filter((d) => d.entryId === entryId),
      pdf: x.listas.pdf.filter((p) => x.ficheros.pdfs.some((q) => q.entryId === entryId && q.nombre === p.nombre)) },
    ficheros: { subcuentas: [], expedidas, recibidas, asientos, dias, pdfs: x.ficheros.pdfs.filter((p) => p.entryId === entryId) },
    totalEmitidas: suma(emitidas), totalRecibidas: suma(rec), totalAsientos: x.listas.asientos.filter((p) => p.entryId === entryId).reduce((t, p) => t + c(p.importe), 0) / 100,
    totalDias: x.listas.tpv.filter((d) => d.entryId === entryId).reduce((t, d) => t + c(d.importe), 0) / 100,
  }
}

/**
 * ESP5 · Lo que va al Excel: todo menos lo que solo sale por la conexión. `fuera`, lo que se queda, para decirlo:
 *   · las rectificativas (el Excel de ERP10 no tiene columna para la factura que corrigen);
 *   · ESP9 · las ventas exentas y las que llevan suplidos, y las recibidas con todo su IVA al gasto;
 *   · R16b · lo que lleva más cuentas de las que caben en su fila: una recibida con más de dos de gasto y un día de ventas con
 *     más de cuatro de ventas en una factura, con su cobro. Los asientos que quedan se numeran otra vez desde el 1.
 */
export type FueraDelExcel = { rectificativas: string[]; recibidas: string[]; dias: string[]; /** ESP9 · Exentas o con suplidos. */ ventas?: string[] }
export const cuantosFuera = (f: FueraDelExcel) => f.rectificativas.length + f.recibidas.length + f.dias.length + (f.ventas?.length ?? 0)
export function paraElExcel(x: Salida): { salida: Salida; fuera: FueraDelExcel } {
  const rect = x.ficheros.expedidas.filter((f) => f.api?.rectifica)
  const ven = x.ficheros.expedidas.filter((f) => f.soloConexion && !f.api?.rectifica)
  const rec = x.ficheros.recibidas.filter((f) => f.soloConexion)
  const dias = x.ficheros.dias.filter((d) => d.soloConexion)
  const fuera: FueraDelExcel = { rectificativas: rect.map((f) => f.api!.numero), recibidas: rec.map((f) => f.api!.numero), dias: dias.map((d) => d.api!.fechaFactura), ...(ven.length ? { ventas: ven.map((f) => f.api!.numero) } : {}) }
  if (!cuantosFuera(fuera)) return { salida: x, fuera }
  const ids = new Set([...rect, ...ven, ...rec, ...dias].map((f) => f.entryId).concat(dias.flatMap((d) => (d.cobroId ? [d.cobroId] : []))))
  const quedan = <T extends { entryId: string }>(fs: readonly T[]) => fs.filter((f) => !ids.has(f.entryId))
  const nombres = new Set(x.ficheros.pdfs.filter((p) => ids.has(p.entryId)).map((p) => p.nombre))
  const colA = columnasAsientos()['001'] - 1
  const asientos = quedan(x.ficheros.asientos)
  const suma = (fs: readonly { importe: number }[]) => fs.reduce((t, f) => t + c(f.importe), 0) / 100
  const emitidas = quedan(x.listas.emitidas), recibidas = quedan(x.listas.recibidas), tpv = quedan(x.listas.tpv)
  return {
    salida: {
      ...x,
      listas: { ...x.listas, emitidas, recibidas, tpv, pdf: x.listas.pdf.filter((p) => !nombres.has(p.nombre)) },
      ficheros: {
        ...x.ficheros, expedidas: quedan(x.ficheros.expedidas), recibidas: quedan(x.ficheros.recibidas), dias: quedan(x.ficheros.dias), pdfs: quedan(x.ficheros.pdfs),
        asientos: asientos.length === x.ficheros.asientos.length ? asientos
          : asientos.map((a, n) => ({ ...a, filas: a.filas.map((f) => f.map((v, i) => (i === colA ? n + 1 : v))) })),
      },
      totalEmitidas: suma(emitidas), totalRecibidas: suma(recibidas), totalDias: suma(tpv),
    },
    fuera,
  }
}

/** R16b · Lo que no va en el Excel, en palabras: «la rectificativa R-1, las recibidas A y B y 3 días de ventas». */
export function fueraEnPalabras(f: FueraDelExcel): string {
  const lista = (uno: string, varios: string, xs: string[]) => (!xs.length ? [] : [xs.length === 1 ? `${uno} ${xs[0]}` : `${varios} ${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`])
  const dma = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  const t = [...lista('la rectificativa', 'las rectificativas', f.rectificativas), ...lista('la venta', 'las ventas', f.ventas ?? []), ...lista('la recibida', 'las recibidas', f.recibidas), ...lista('las ventas del', 'las ventas del', f.dias.map(dma))]
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] ?? ''
}

/** El mes en palabras: «noviembre de 2026». */
export function mesEnPalabras(aaaamm01: string): string {
  const [a, m] = aaaamm01.split('-').map(Number)
  return `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1]} de ${a}`
}

/** Importe con punto de miles y coma decimal, siempre con dos decimales («20.730,65»). */
export function importe(n: number): string {
  const c = Math.round(Math.abs(n) * 100)
  return `${n < 0 ? '−' : ''}${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(c % 100).padStart(2, '0')}`
}

/** Los meses desde el primero que sale hasta el de hoy, del más nuevo al más viejo. */
export function mesesDesde(desde: string, hoy: string): string[] {
  const out: string[] = []
  let [a, m] = desde.slice(0, 7).split('-').map(Number)
  const [ah, mh] = hoy.slice(0, 7).split('-').map(Number)
  if (a * 12 + m > ah * 12 + mh) [a, m] = [ah, mh]
  while (a * 12 + m <= ah * 12 + mh) { out.push(`${a}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; a++ } }
  return out.reverse()
}

/**
 * El paso 2, fila de dias-tpv.xlsx: lo que lleva, con la misma verdad que el paso 1 («Qué sale»). Desde el R16 (#780), un
 * día con más de una factura en su libro de IVA sale como su libro: los tickets a «Clientes de contado» (con su primer y su
 * último número), cada factura con NIF a su cliente y cada devolución. Un día sin nada de eso es una sola factura.
 */
export function queLlevanLosDias(dias: number, comoLibro: boolean) {
  const n = `${dias} ${dias === 1 ? 'día' : 'días'} de ventas`
  const que = comoLibro
    ? (dias === 1 ? 'sale como su libro de IVA' : 'cada día como su libro de IVA')
      + ': los tickets de cada serie a «Clientes de contado», con su primer y su último número; cada factura con NIF, a su cliente; y cada devolución'
    : 'una factura por día, con su primera y su última factura del TPV'
  return `${n}: ${que}. Antes, carga otra vez ConfiguracionExpedidas.XML (lleva cuántas facturas, la primera y la última)`
}
