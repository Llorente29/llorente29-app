// supabase/functions/_shared/erp10Escribir.ts
//
// X10b (19/11) · ERP10 POR LA API, FASE 2: ESCRIBIR LAS RECIBIDAS. Lo que decide, contra un
// puerto (la base y el ERP10 los pone conta-erp10-escribir; las pruebas, uno simulado):
// tests/conta/erp10/escribir.test.ts.
//
// La recibida llega como la lee la salida a ERP10 (ficheros.ts, leerRecibida), con las
// cuentas YA CONVERTIDAS a las de ERP10: las mismas que el Excel, para que el paso 3 case
// cuenta a cuenta. La factura es la de la serie 2 medida en Diez (la misma API,
// _shared/diezRecibida.ts): TipoAsiento 2, TipoFactura 1, el proveedor con su NIF y su
// nombre, hasta tres tipos de IVA y los gastos en Apuntes, que suman las bases.
// Lo que no está medido por aquí no sale por aquí (sale por el Excel, que no cambia):
// más de tres tipos de IVA, y una retención de un tipo sin medir.
// ESP9 (30/12) · La intracomunitaria (TipoFactura 7), la venta exenta, la que lleva suplidos y la compra con el IVA al gasto, medidas en QBO y en la C0009, sí.
// FRC2 (26/12) · La inversión del sujeto pasivo de fuera de la UE, sí; y el asiento de un abono y el de una ISP, que ERP10 hace mal, se corrigen al entrar (mirarAsiento).
// A30 (05/12) · La inversión del sujeto pasivo de España, medida en el ERP10 de QBO, sí (TipoFactura 6).
// A28 (05/12) · La retención medida en el ERP10 de QBO («Mirar una factura de ERP10»), sí: RETENCIONES_RECIBIDAS.
// ESP7 (22/12) · El abono de proveedor, medido en el ERP10 de QBO en dos metidos a mano (2026/2/97 y 2026/2/102): la misma factura
// de siempre (TipoAsiento 2, TipoFactura 1, sin campos de rectificativa) con todos los importes en negativo.
//
// LO QUE ENTRA EN ERP10 NO SE PUEDE BORRAR (no hay DELETE en la API). Por eso, nada sale
// dos veces aunque se pulse dos veces o se corte a la mitad:
//   1. Se coge el asiento (conta_erp10_envio_tomar: una sola sentencia). Si está en ERP10
//      o en marcha, no se toca.
//   2. Se busca en ERP10 la factura por su número y su proveedor, desde el mes del asiento
//      hasta hoy. Una: se enlaza (el corte fue después de escribir, o alguien la metió).
//      Más de una: no se toca nada. Ninguna: se escribe.
//   3. Lo que pasa se apunta en el acto: en ERP10 con su número, o no pudo con su motivo.
//   4. El PDF, después: si no se sube, la factura sigue en ERP10 y se dice.

import { descripcionRecibida, textoDiez } from './diezTexto.ts'
import { pdfLigero } from './pdfLigero.ts'
import type { AsientoParaApi, DiaParaApi, EmitidaParaApi, ParteParaApi, RecibidaParaApi } from './erp10Ficheros.ts'
import { RETENCIONES_RECIBIDAS, retencionMedida } from './erp10Ficheros.ts'

// X10c: la recibida y la emitida, como las lee la salida a ERP10 (erp10Ficheros.ts), con las cuentas
// de ERP10 y los importes en céntimos. Las arma el servidor desde la base (erp10DesdeLaBase.ts).
export type { AsientoParaApi, DiaParaApi, EmitidaParaApi, RecibidaParaApi }

/** Una cuenta que la salida da por nueva (ERP10 no la tiene): se da de alta si falta. */
export type CuentaNueva = { codigo: string; nombre: string; nif: string | null }

export const SERIE_RECIBIDAS = '2'
/** X10c · Las emitidas: la serie 1 de Diez (C04b R13, medida en la C0009: TipoAsiento 1, TipoFactura 1). */
export const SERIE_EMITIDAS = '1'
/** X10d · Los asientos: la serie 1, la misma que lleva el fichero de asientos del Excel (X07, filasAsiento). */
export const SERIE_ASIENTOS = '1'
/**
 * X38 · El TipoRetencion de FacturaData (Swagger: un entero del 1 al 6, sin documentar) de la retención de profesionales
 * (la «PRO» del Excel, AQ). SIN MEDIR: es lo más probable (el 1, el primero de la lista, como en el modelo 111). Lo compara
 * Julio con «Mirar una factura de ERP10» sobre una emitida con retención metida a mano en ERP10, antes de la de verdad.
 */
export const TIPO_RETENCION_PROFESIONALES = 1
// A28 · Las retenciones de recibidas medidas (con su TipoRetencion), en erp10Ficheros.ts: una sola lista para lo que decide si
// sale (salePorLaConexion) y para lo que se escribe.
export { RETENCIONES_RECIBIDAS, retencionMedida }
/**
 * A28 · Lo que sale por la conexión por primera vez en una sociedad sale solo y se comprueba en el paso 3 antes de los
 * demás, como las clases (la primera recibida, la primera emitida…). Una recibida con retención es su propia clase de
 * prueba: aunque ya hayan salido recibidas, la primera con retención sale sola.
 */
export type Subclase = 'recibida_retencion' | 'recibida_isp' | 'recibida_intra'
/** A30 · Y una recibida con inversión del sujeto pasivo (ISP interior), otra: la primera, sola, aunque ya hayan salido recibidas. */
export function subclaseDe(x: { clase: string; api?: unknown }): Subclase | null {
  if (x.clase !== 'recibida') return null
  const a = x.api as RecibidaParaApi | undefined
  if (a?.retencion) return 'recibida_retencion'
  if (a?.tipoOperacion === 'ISP') return 'recibida_isp'
  // ESP9 · Y una intracomunitaria de servicios, por su lado: lleva otro TipoFactura.
  if (a?.tipoOperacion === 'AIS') return 'recibida_intra'
  return null
}
export const PRIMERA_SUBCLASE: Record<Subclase, string> = {
  recibida_retencion: 'No se ha mandado: la primera factura recibida con retención de esta sociedad sale sola, para probar. Comprueba esa en el paso 3 (con su 4751) y después saca esta.',
  recibida_isp: 'No se ha mandado: la primera factura recibida con inversión del sujeto pasivo de esta sociedad sale sola, para probar. Comprueba esa en el paso 3 (con su 472 y su 477) y después saca esta.',
  recibida_intra: 'No se ha mandado: la primera factura recibida intracomunitaria de esta sociedad sale sola, para probar. Comprueba esa en el paso 3 (con su 472 y su 477) y después saca esta.',
}
export const SIN_COMPROBAR_SUBCLASE: Record<Subclase, string> = {
  recibida_retencion: 'No se ha mandado: antes de sacar más facturas recibidas con retención, comprueba en el paso 3 la de prueba (con su 4751) y dala por igualada.',
  recibida_isp: 'No se ha mandado: antes de sacar más facturas recibidas con inversión del sujeto pasivo, comprueba en el paso 3 la de prueba (con su 472 y su 477) y dala por igualada.',
  recibida_intra: 'No se ha mandado: antes de sacar más facturas recibidas intracomunitarias, comprueba en el paso 3 la de prueba (con su 472 y su 477) y dala por igualada.',
}

/** ESP5 · El TipoRectificativa de FacturaData de una rectificativa por diferencias (el de las 3341, 3342 y 3343 de QBO). */
export const TIPO_RECTIFICATIVA_DIFERENCIAS = 2

/** X38 · Una serie de ERP10 tiene como mucho 5 letras o números (Swagger, Serie.Codigo). */
export const serieValida = (x: string) => /^[A-Za-z0-9]{1,5}$/.test(x)
const MESES_BUSQUEDA = 13
const e = (cent: number) => Math.round(cent) / 100
const aaaammdd = (iso: string) => Number(iso.slice(0, 10).replaceAll('-', ''))
/** El número de factura para comparar: sin espacios, en mayúsculas. */
export const numeroComparable = (x: unknown) => String(x ?? '').replace(/\s+/g, '').toUpperCase()

/** A30 · El TipoFactura de una recibida con inversión del sujeto pasivo: de España (medido en la 2026/2/372 del ERP10 de QBO) y, FRC2, de fuera de la UE (las de la 1557). */
export const TIPO_FACTURA_ISP = 6
/** ESP9 (30/12) · Y el de una intracomunitaria de servicios (GoCardless…): el 7, medido en Diez (I01f: 6 de 6 metidas a mano, y la inventada de la C0009, documento 3176). */
export const TIPO_FACTURA_INTRA = 7
/** ESP9 · La que lleva el IVA autoliquidado (472 y 477 por lo mismo): el proveedor cobra solo la base. */
const autoliquidada = (x: Pick<RecibidaParaApi, 'tipoOperacion'>) => x.tipoOperacion === 'ISP' || x.tipoOperacion === 'AIS'

/** La factura (FacturaData) de una recibida; o por qué no sale por aquí. */
export function facturaRecibidaErp10(x: RecibidaParaApi): { factura: Record<string, unknown> } | { porque: string } {
  const numero = x.numero.trim()
  if (!numero) return { porque: 'No tiene número de factura, y por él se busca en ERP10 para no meterla dos veces.' }
  const ret = x.retencion ?? null
  // ESP7 · Un abono, solo como los medidos: de España, sin retención ni inversión del sujeto pasivo.
  const abono = x.total < 0
  if (abono && x.abonoPorApi && (ret || x.tipoOperacion !== 'OI')) return { porque: `Es un abono ${ret ? 'con retención' : 'con inversión del sujeto pasivo o de fuera de España'}, y por aquí no está medido. Sácalo con el Excel.` }
  const medida = ret ? retencionMedida(ret) : null
  if (ret && !medida) {
    return { porque: `Lleva una retención del ${ret.pct} % (cuenta ${ret.cuenta}), y cómo la guarda ERP10 por aquí solo está medido para ${RETENCIONES_RECIBIDAS.map((m) => `${m.que}, en la ${m.cuenta}`).join(' y ')}. Sácala con el Excel.` }
  }
  if (ret && (ret.cuota <= 0 || ret.base <= 0)) return { porque: 'Lleva retención sin su base o su cuota. Sácala con el Excel.' }
  // A30 · La inversión del sujeto pasivo de España, sí: medida el 05/12 con «Mirar una factura de ERP10» en la 2026/2/372 del
  // ERP10 de QBO (HUB, 07/10/2026, metida a mano): TipoFactura 6, el IVA autoliquidado en BaseImponible1/PorcentajeIVA1/CuotaIVA1
  // (40 · 21 · 8,4), TotalFactura 40 = las bases, sin la cuota, y en Apuntes solo el gasto (62900003 40); el 472/477 lo pone
  // ERP10 (asiento 62900003 D 40 · 47200021 D 8,4 · 47700021 H 8,4 · 40000017 H 40).
  // ESP9 (30/12) · La intracomunitaria de servicios, con esa misma forma y su TipoFactura (7).
  // FRC2 (26/12) · La de fuera de la UE, con el mismo TipoFactura 6: así están en la 1557 las de fuera metidas a mano (2026/2/284, 286 y 303), con su 477.
  if (x.tipoOperacion === 'ISP' && x.ispInterior == null) return { porque: 'Es de inversión del sujeto pasivo y no se ha podido leer si es de España o de fuera de la UE. Sácala con el Excel.' }
  if (x.tipoOperacion !== 'OI' && !autoliquidada(x)) return { porque: `Su tipo de operación («${x.tipoOperacion}») no sale por aquí. Sácala con el Excel.` }
  const isp = autoliquidada(x), intra = x.tipoOperacion === 'AIS'
  if (isp && ret) return { porque: `Es ${intra ? 'intracomunitaria' : 'de inversión del sujeto pasivo'} y lleva retención, y eso por aquí no está medido. Sácala con el Excel.` }
  if (!x.nombre.trim()) return { porque: 'Le falta el nombre del proveedor.' }
  if (!x.iva.length) return { porque: 'No lleva IVA, y ERP10 la guarda con su registro de IVA.' }
  if (x.iva.length > 3) return { porque: `Lleva ${x.iva.length} tipos de IVA, y por aquí salen hasta tres. Sácala con el Excel.` }
  const gastos = x.gastos.filter((g) => g.importe !== 0)
  if (!gastos.length) return { porque: 'No lleva ninguna cuenta de gasto.' }
  const bases = x.iva.reduce((t, i) => t + i.base, 0)
  const cuotas = x.iva.reduce((t, i) => t + i.cuota, 0)
  const sumaGastos = gastos.reduce((t, g) => t + g.importe, 0)
  if (sumaGastos !== bases) return { porque: `El gasto (${e(sumaGastos)}) no es la suma de las bases (${e(bases)}): ERP10 lo exige.` }
  // A28 · Con retención, TotalFactura es lo que se paga al proveedor: bases + cuotas − retención (medido: 2760 = 2300 + 483 − 23).
  const retenido = ret?.cuota ?? 0
  // EMC14 (30/12) · Con suplidos, como la venta (ESP9): en Apuntes con el gasto, sin base de IVA; TotalFactura los suma y TotalGastosIngresos es el total menos la
  // cuota. Probada en la C0009 (scripts/conta/diez/prueba-c0009-paradas.ts).
  const suplidos = (x.suplidos ?? []).filter((s) => s.importe !== 0), sup = suplidos.reduce((t, s) => t + s.importe, 0)
  if (suplidos.some((s) => s.importe < 0)) return { porque: 'Lleva un suplido en negativo, y por aquí no está medido. Métela a mano en ERP10.' }
  if (sup && (ret || isp || abono)) return { porque: 'Es una compra con suplidos que además lleva retención, se autoliquida o es un abono, y por aquí no está medido. Métela a mano en ERP10.' }
  // RET4 (30/12) · Puede retener solo sobre parte de las bases (la asesoría, sí; sus extras, no): BaseRetencion es esa parte y lo demás va igual, como en autónomos
  // (RET3, 32 medidas). Probada en la C0009 (documento 3375, scripts/conta/diez/prueba-c0009-paradas.ts). Nunca sobre más.
  if (ret && ret.base > bases) return { porque: `La base de la retención (${e(ret.base)}) es mayor que la suma de las bases (${e(bases)}). Míralo en Sumied.` }
  if (ret && Math.round((ret.base * ret.pct) / 100) !== ret.cuota) return { porque: `La retención (${e(ret.cuota)}) no es el ${ret.pct} % de su base (${e(ret.base)}). Míralo en Sumied.` }
  if (isp) {
    // A30 · En la ISP el proveedor cobra la base: el total son las bases; la cuota la autoliquidas tú (472/477).
    if (cuotas <= 0) return { porque: `Es ${intra ? 'intracomunitaria' : 'de inversión del sujeto pasivo'} y no lleva el IVA que autoliquidas (472/477). Míralo en Sumied.` }
    if (bases !== x.total) return { porque: `No cuadra: en una ${intra ? 'intracomunitaria' : 'inversión del sujeto pasivo'} el total (${e(x.total)}) son las bases (${e(bases)}), sin la cuota.` }
  } else if (bases + cuotas - retenido + sup !== x.total) {
    return { porque: ret ? `No cuadra: bases ${e(bases)} + cuotas ${e(cuotas)} − retención ${e(retenido)} no son el total ${e(x.total)}.` : `No cuadra: bases ${e(bases)} + cuotas ${e(cuotas)}${sup ? ` + suplidos ${e(sup)}` : ''} no son el total ${e(x.total)}.` }
  }
  if (x.total === 0 || (abono && !x.abonoPorApi)) return { porque: 'Es un abono (total negativo o cero), y por aquí no está medido. Sácalo con el Excel.' }
  if (abono && (x.iva.some((i) => i.base > 0 || i.cuota > 0) || gastos.some((g) => g.importe > 0))) return { porque: 'Es un abono que mezcla importes a favor y en contra, y por aquí no está medido. Sácalo con el Excel.' }

  const descripcion = descripcionRecibida(numero, x.nombre)
  const fecha = aaaammdd(x.fechaAsiento)
  const tipos: Record<string, number> = {}
  ;[...x.iva].sort((a, b) => b.pct - a.pct).forEach((i, n) => {
    tipos[`BaseImponible${n + 1}`] = e(i.base)
    tipos[`PorcentajeIVA${n + 1}`] = i.pct
    tipos[`CuotaIVA${n + 1}`] = e(i.cuota)
  })
  const factura: Record<string, unknown> = {
    // A30 · ISP interior: TipoFactura 6 (medido en la 2026/2/372).
    // A30b (05/12): la 2026/2/418 (HUB, la primera ISP por la conexión) quedó en ERP10 sin la 47700021 (asiento de 3 líneas,
    // debe 48,40 · haber 40). La 2/372, metida a mano, lleva ProrrataIva true y sus 4 líneas; es el único dato que las
    // distingue. Va ProrrataIva true en la ISP. FRC2 (26/12, C0009, documento 3370): no basta, tampoco pone la 477; se la pone
    // Sumied al entrar (mirarAsiento). En la de fuera de la UE no va: las de la 1557 no lo llevan.
    Ejercicio: x.fechaAsiento.slice(0, 4), Serie: SERIE_RECIBIDAS, TipoAsiento: 2, TipoFactura: intra ? TIPO_FACTURA_INTRA : isp ? TIPO_FACTURA_ISP : 1,
    // A29 (medido el 05/12 en el ERP10 de QBO): en las recibidas, ERP10 apunta el asiento en la «Fecha introducción»
    // (FechaIntroduccionFactura), no en `Fecha`. Con la de hoy, las 6 de noviembre quedaron con asiento del 05/12.
    // Va la fecha del asiento de Sumied, la misma que pone QBO a mano.
    Fecha: fecha, FechaFactura: aaaammdd(x.fechaFactura), FechaIntroduccionFactura: fecha,
    CuentaCliente: x.proveedor, ...(x.nif.trim() ? { CifCliente: x.nif.trim() } : {}), NombreCliente: x.nombre.trim().slice(0, NOMBRE_MAX),
    NumeroFactura: numero, Descripcion: descripcion,
    ...tipos,
    // A28 · La retención, como la guarda ERP10 (medido): su TipoRetencion, base, % y cuota. La subcuenta la pone ERP10 por el tipo.
    ...(ret && medida ? { TipoRetencion: medida.tipoRetencion, BaseRetencion: e(ret.base), PorcentajeRetencion: ret.pct, CuotaRetencion: e(ret.cuota) } : {}),
    // ESP9 · La intracomunitaria también lo lleva: así están las de QBO metidas a mano (TipoFactura 7).
    ...(intra || (isp && x.ispInterior) ? { ProrrataIva: true } : {}),
    TotalFactura: e(x.total), TotalGastosIngresos: e(bases + sup),
    Apuntes: [...gastos, ...suplidos].sort((a, b) => a.cuenta.localeCompare(b.cuenta)).map((g, i) => ({ Linea: i + 1, Cuenta: g.cuenta, Concepto: descripcion, Fecha: fecha, Importe: e(g.importe) })),
  }
  return { factura }
}

/**
 * X10c · La factura (FacturaData) de una emitida; o por qué no sale por aquí. La forma de la serie 1
 * medida en Diez (_shared/diezFactura.ts): el cliente con su NIF y su nombre, hasta tres tipos de
 * IVA, y los ingresos en Apuntes, que suman las bases. ERP10 hace el asiento (430 D, 7 H, 477 H).
 */
export function facturaEmitidaErp10(x: EmitidaParaApi, o: { hoy: string }): { factura: Record<string, unknown> } | { porque: string } {
  const numero = x.numero.trim()
  if (!numero) return { porque: 'No tiene número de factura, y por él se busca en ERP10 para no meterla dos veces.' }
  // X38 · Cada factura en su serie de Sumied (la misma que en Cegid); sin serie, la 1 de siempre.
  const serie = (x.serie ?? '').trim() || SERIE_EMITIDAS
  if (!serieValida(serie)) return { porque: `Su serie («${serie}») no cabe en ERP10, que admite hasta 5 letras o números.` }
  const ret = x.retencion ?? null
  if (ret && (ret.cuota <= 0 || ret.base <= 0 || !(ret.pct > 0))) return { porque: 'Lleva retención sin su base, su % o su cuota. No sale.' }
  if (!x.nombre.trim()) return { porque: 'Le falta el nombre del cliente.' }
  if (!x.iva.length) return { porque: 'No lleva IVA, y ERP10 la guarda con su registro de IVA.' }
  if (x.iva.length > 3) return { porque: `Lleva ${x.iva.length} tipos de IVA, y por aquí salen hasta tres. Sácala con el Excel.` }
  const ingresos = x.ingresos.filter((g) => g.importe !== 0)
  if (!ingresos.length) return { porque: 'No lleva ninguna cuenta de ingreso.' }
  const bases = x.iva.reduce((t, i) => t + i.base, 0)
  const cuotas = x.iva.reduce((t, i) => t + i.cuota, 0)
  const suma = ingresos.reduce((t, g) => t + g.importe, 0)
  // ESP9 (30/12) · Exenta (medido en QBO: una base sin tipo ni cuota, TipoFactura 1) y con suplidos (medido en QBO: van en Apuntes con
  // los ingresos, TotalFactura los suma y TotalGastosIngresos es el total menos la cuota).
  const suplidos = (x.suplidos ?? []).filter((s) => s.importe !== 0), sup = suplidos.reduce((t, s) => t + s.importe, 0)
  if (x.exenta && (cuotas !== 0 || x.iva.length !== 1)) return { porque: 'Es una venta exenta y lleva IVA. Míralo en Sumied.' }
  if (suplidos.some((s) => s.importe < 0)) return { porque: 'Lleva un suplido en negativo, y por aquí no está medido. Métela a mano en ERP10.' }
  if ((x.exenta || sup) && (ret || x.rectifica || x.devolucion || (x.exenta && sup))) return { porque: `Es una venta ${x.exenta ? 'exenta' : 'con suplidos'} que además lleva retención, suplidos o corrige otra, y por aquí no está medido. Métela a mano en ERP10.` }
  if (suma !== bases) return { porque: `Los ingresos (${e(suma)}) no son la suma de las bases (${e(bases)}): ERP10 lo exige.` }
  // X38 · Con retención, el total es lo que paga el cliente: bases + cuotas − retención (como el Excel, X36c).
  const retenido = ret?.cuota ?? 0
  if (bases + cuotas - retenido + sup !== x.total) {
    return { porque: ret ? `No cuadra: bases ${e(bases)} + cuotas ${e(cuotas)} − retención ${e(retenido)} no son el total ${e(x.total)}.` : `No cuadra: bases ${e(bases)} + cuotas ${e(cuotas)}${sup ? ` + suplidos ${e(sup)}` : ''} no son el total ${e(x.total)}.` }
  }
  const rec = x.rectifica ?? null
  if (rec && (!rec.numero.trim() || !/^\d{4}-\d{2}-\d{2}/.test(rec.fecha))) return { porque: 'Es una rectificativa sin el número o la fecha de la factura que corrige. No sale.' }
  if (rec && ret) return { porque: 'Es una rectificativa con retención, y por aquí no está medido. Métela a mano en ERP10.' }
  // R16b · Una devolución del TPV: en negativo, sin la factura que corrige (el TPV no la dice y no se inventa). Medida en la C0009
  // (1/1969, 23/12): la acepta, guarda igual los importes y su asiento cuadra (43 al haber, ventas y 477 al debe).
  if (x.devolucion && (rec || ret || x.total >= 0)) return { porque: 'Es una devolución del TPV y no está en negativo, o lleva lo que una devolución no lleva. No sale.' }
  if (x.devolucion ? false : rec ? x.total === 0 : x.total <= 0) return { porque: rec ? 'Es una rectificativa de importe cero. Métela a mano en ERP10.' : 'El total no es positivo, y por aquí no está medido. Sácala con el Excel.' }
  const descripcion = descripcionRecibida(numero, x.nombre)
  const fecha = aaaammdd(x.fechaAsiento)
  const tipos: Record<string, number> = {}
  ;[...x.iva].sort((a, b) => b.pct - a.pct).forEach((i, n) => {
    tipos[`BaseImponible${n + 1}`] = e(i.base)
    tipos[`PorcentajeIVA${n + 1}`] = i.pct
    tipos[`CuotaIVA${n + 1}`] = e(i.cuota)
  })
  return {
    factura: {
      Ejercicio: x.fechaAsiento.slice(0, 4), Serie: serie, TipoAsiento: 1, TipoFactura: 1,
      Fecha: fecha, FechaFactura: aaaammdd(x.fechaFactura), FechaIntroduccionFactura: aaaammdd(o.hoy),
      // btgor2 · La fecha de operación, si no es la de la factura: el mismo campo que ya lleva la recibida autoliquidada
      // (diezRecibida.ts, medido en lectura: FechaOperacion de FacturaData). En una emitida, SIN MEDIR en ERP10.
      ...(x.fechaOperacion && x.fechaOperacion !== x.fechaFactura ? { FechaOperacion: aaaammdd(x.fechaOperacion) } : {}),
      CuentaCliente: x.cliente, ...(x.nif.trim() ? { CifCliente: x.nif.trim() } : {}), NombreCliente: x.nombre.trim().slice(0, NOMBRE_MAX),
      NumeroFactura: numero, Descripcion: descripcion,
      ...tipos,
      // X38 · La retención (AQ a AT del Excel). La subcuenta (AU, la 473) no tiene campo en FacturaData: la pone ERP10 por
      // el tipo. SIN MEDIR: TipoRetencion y si TotalFactura es lo que paga el cliente (aquí, sí: como el Excel).
      ...(ret ? { TipoRetencion: TIPO_RETENCION_PROFESIONALES, BaseRetencion: e(ret.base), PorcentajeRetencion: ret.pct, CuotaRetencion: e(ret.cuota) } : {}),
      // ESP5 · Una rectificativa por diferencias, como las guarda ERP10 (medido en las 3341, 3342 y 3343 de QBO, metidas a mano
      // el 22/12): tipo 2, el número y la fecha de la que corrige, y todos los importes con su signo. Lo demás, como cualquier otra.
      ...(rec ? { TipoRectificativa: TIPO_RECTIFICATIVA_DIFERENCIAS, NumeroFacturaRectificativa: rec.numero.trim(), FechaFacturaRectificativa: aaaammdd(rec.fecha) } : {}),
      TotalFactura: e(x.total), TotalGastosIngresos: e(bases + sup),
      Apuntes: [...ingresos, ...suplidos].sort((a, b) => a.cuenta.localeCompare(b.cuenta)).map((g, i) => ({ Linea: i + 1, Cuenta: g.cuenta, Concepto: descripcion, Fecha: fecha, Importe: e(g.importe) })),
    },
  }
}

/** Los meses (AAAAMM) desde el del asiento hasta hoy. */
/** A20z · ERP10 guarda el nombre del cliente o proveedor de una factura en 40 letras: con más, contesta 500 sin decir por
 *  qué (QBO, 04/12: las 2026/1/2786 y 2915, de 43 y 44 letras). Se corta como lo corta ERP10 en su ficha. */
export const NOMBRE_MAX = 40

export function mesesDeBusqueda(desde: string, hoy: string): string[] {
  const r: string[] = []
  let [a, m] = desde.slice(0, 7).split('-').map(Number)
  const [ah, mh] = hoy.slice(0, 7).split('-').map(Number)
  while ((a < ah || (a === ah && m <= mh)) && r.length < 60) { r.push(`${a}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; a++ } }
  return r
}

/** FRC5 · El mes anterior al de una fecha: «2027-01-04» → «2026-12». */
function mesAnterior(fecha: string): string {
  const [a, m] = fecha.slice(0, 7).split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

// ── El envío, contra un puerto ──────────────────────────────────────────────────────

/**
 * X31 · 2 · Lo que ya está en ERP10 y espera a que una persona diga si es lo mismo (antes de enviar, mirar). Nunca se
 * enlaza ni se manda solo. De una factura, su número y los dos totales (ERP10 no admite dos con el mismo número del mismo
 * tercero: no hay «Es otra»); de un asiento, su día (con «Es otro, mándalo»).
 */
export type DudaErp10 = {
  que: 'factura' | 'asiento'; ejercicio: string; serie: string; documento: number
  /** Cuántos encajan en ERP10 (el primero, el que se enseña). */
  cuantos: number
  numero?: string | null; fecha?: string | null
  /** En céntimos: el de ERP10 y el de Sumied (una factura). */
  totalErp10Cent?: number | null; totalSumiedCent?: number | null
}

export type Envio = {
  id: string; entry_id: string; estado: 'enviando' | 'en_erp10' | 'no_pudo' | 'duda'
  erp10_ejercicio: string | null; erp10_serie: string | null; erp10_documento: number | null
  enlazada: boolean; pdf: 'subido' | 'fallo' | null; motivo: string | null; intentos: number; lote_id: string | null
  /** X10e · Es de un día del TPV; y el número del cobro de un día de un solo asiento. */
  dia?: boolean | null; cobro_serie?: string | null; cobro_documento?: number | null
  /** X10f · Cómo salió: «sola» (la cola), «a_mano» (el botón) o «excel» (no sale por la conexión). */
  como?: 'sola' | 'a_mano' | 'excel' | null
  /** X31 · 2 · Lo que ya estaba en ERP10 (estado «duda») y lo que dijo la persona. */
  duda?: DudaErp10 | null; decision?: 'la_misma' | 'otro' | null
  /**
   * X31 · 2 · Cuándo pidió Sumied el alta en ERP10 (justo antes de escribir). Si un envío cortado a la mitad vuelve y
   * encuentra en ERP10 lo que encaja, es lo suyo y se enlaza; sin esto, lo que encaja lo metió alguien: en duda.
   */
  alta_pedida_en?: string | null
  /** ESP5 · Lo que ERP10 no guardó como se mandó en una rectificativa: hasta que se mire y se dé el mes por igualado, no sale otra. */
  por_mirar?: string | null
  /** R16b · Un día que va como su libro de IVA: cada una de sus facturas en ERP10, apuntada en cuanto entra. */
  partes?: ParteEnviada[] | null
  /** FRC1 · Cuándo leyó Sumied en ERP10 el asiento que hizo de la factura y vio que es el suyo (las de una subclase: subclaseDe). */
  asiento_visto_en?: string | null
}

/**
 * R16b · Una factura de un día repartido: su número y, cuando ha entrado, el que le dio ERP10. Se apunta antes de pedir el alta
 * (`pedida_en`): si se corta a la mitad, al volver las que ya entraron no se repiten, y la que quedó en el aire se busca y se enlaza.
 */
/** `total`, en céntimos; `mal`, si ERP10 la guardó mal; `leida`, que una devolución ya se ha leído de vuelta. */
export type ParteEnviada = { clase: 'serie' | 'nif' | 'devolucion'; tpv: string; numero: string; total: number; leida?: true; pedida_en: string; ejercicio?: string; serie?: string; documento?: number; mal?: string }

/** X31 · 2 · Lo que la búsqueda en ERP10 necesita del envío: si ya pidió el alta antes (es lo suyo) y apuntarlo antes de escribir. */
/** `exacta`: una propia solo se enlaza si su total y su fecha son los que se mandaron (R16b). */
type DelEnvio = { propia: boolean; exacta?: true; entryId: string; antes: () => Promise<void> }
const delEnvio = (v: Envio, p: PuertoEscribir): DelEnvio => ({ propia: !!v.alta_pedida_en, entryId: v.entry_id, antes: () => p.poner(v.id, { alta_pedida_en: new Date().toISOString() }) })

/** Un número de ERP10, con su ejercicio: la numeración empieza de nuevo cada año, y el 3/20 de 2027 no es el 3/20 de 2026. */
export const numeroErp10 = (ejercicio: unknown, serie: unknown, documento: unknown) => `${ejercicio ?? ''}|${serie ?? ''}/${documento ?? ''}`

export interface PuertoEscribir {
  /**
   * EMC13 · Las facturas del despacho a su cliente, que nadie mira al salir. De toda recibida que entra se lee el asiento que ha hecho ERP10 (no solo de los
   * abonos y las subclases): si no es el suyo o no se puede leer, queda por mirar y no sale ninguna más. Y su proveedor tiene que ser el de esa subcuenta allí.
   */
  comprobarAsiento?: boolean
  /** EMC13 · Los números de ERP10 que Sumied ya conoce de esa empresa (los que mandó y los que trajo), como los da numeroErp10. Uno del mismo proveedor que no esté aquí puede ser esta misma. */
  conocidos?(entryId: string): Promise<Set<string>>
  /** conta_erp10_envio_tomar: coge el asiento (una sola sentencia). */
  tomar(entryId: string, clase: 'recibida' | 'emitida' | 'asiento'): Promise<{ tomado: boolean; envio: Envio }>
  /** Apunta lo que ha pasado en la fila del asiento. */
  poner(id: string, cambios: Partial<Envio>): Promise<void>
  /** El PDF de la factura (lo guardado en Sumied). */
  pdf(ruta: string): Promise<Uint8Array>
  erp10: {
    tieneSubcuenta(codigo: string): Promise<boolean>
    /** EMC13 · De quién es una subcuenta de ERP10; null si no lo dice. */
    fichaSubcuenta?(codigo: string): Promise<{ nif: string; nombre: string } | null>
    crearSubcuenta(sc: { Codigo: string; Descripcion: string; NIF?: string | null }): Promise<void>
    facturasDelMes(aaaa_mm: string): Promise<Record<string, unknown>[]>
    altaFactura(fd: Record<string, unknown>): Promise<Record<string, unknown>>
    /** ESP5 · Una factura de ERP10 por su número (para leer de vuelta la rectificativa que acaba de entrar). */
    facturaSuelta?(ejercicio: string, serie: string, documento: number): Promise<Record<string, unknown> | null>
    /** FRC1 · El asiento del diario de ERP10 por su número: el que ERP10 hace solo de una factura. Nulo si no lo da. */
    asientoSuelto?(ejercicio: string, serie: string, documento: number): Promise<AsientoLeido | null>
    /** FRC2 · Corrige ese asiento (PUT). Solo del 01/10/2026 en adelante y si cuadra. */
    corregirAsiento?(ap: AsientoCorregido): Promise<void>
    /**
     * X38 · Las series que tiene la empresa de ERP10 (GET /api/series: sus códigos), o null si no se han podido leer
     * (entonces decide ERP10 al escribir). Se mira antes de escribir: una factura no entra en una serie que no está.
     */
    series?(): Promise<string[] | null>
    subirDocumento(d: { Ejercicio: string; Serie: string; Documento: number; NombreArchivo: string; Archivo: string }): Promise<{ status: number; motivo: string | null }>
    /** X10d · Los apuntes (asientos) de un mes, y el alta de un asiento. */
    apuntesDelMes?(aaaa_mm: string): Promise<{ Ejercicio?: string; Serie?: string; Documento?: number; TipoAsiento?: number; Fecha?: number; Detalles?: { Cuenta?: string; Debe?: number; Haber?: number }[] }[]>
    altaApunte?(ap: Record<string, unknown>): Promise<Record<string, unknown>>
    /**
     * A21c · Los apuntes de un solo día (AAAA-MM-DD). Para ver si un asiento ya está, basta su día: leer el mes entero
     * por cada asiento se hacía eterno con el mes ya lleno (QBO, 04/12: 600 asientos en noviembre; 46 de 74 cortados
     * por «Signal timed out» y 400 al paginar /api/apuntes).
     */
    apuntesDelDia?(aaaa_mm_dd: string): Promise<{ Ejercicio?: string; Serie?: string; Documento?: number; TipoAsiento?: number; Fecha?: number; Detalles?: { Cuenta?: string; Debe?: number; Haber?: number }[] }[]>
  }
  /** X10d · Los números de ERP10 que ya son de otro asiento de Sumied (para no enlazar un asiento a su gemelo), como los da numeroErp10. */
  usados?(entryId: string): Promise<Set<string>>
  hoy: string
  /** X38 · La empresa de ERP10 a la que se escribe (su código): para decirlo en palabras. */
  empresa?: string
}

/** FRC1 · Un asiento del diario de ERP10, como lo lee la API. */
export type AsientoLeido = { Fecha?: number; Descripcion?: string; Detalles?: { Cuenta?: string; Debe?: number; Haber?: number; Descripcion?: string }[] }
/** FRC2 · Y como se manda para corregirlo (ApunteSimplificado, con su número). */
export type AsientoCorregido = { Ejercicio: string; Serie: string; Documento: number; Fecha: number; Descripcion?: string; Detalles: { Linea: number; Cuenta: string; Debe: number; Haber: number; Descripcion?: string }[] }

/** X38 · Las series de la empresa de ERP10, leídas una vez por puerto. */
const seriesVistas = new WeakMap<PuertoEscribir, Promise<string[] | null>>()
async function serieEnErp10(serie: string, p: PuertoEscribir): Promise<void> {
  if (!p.erp10.series) return
  let v = seriesVistas.get(p)
  if (!v) { v = p.erp10.series().catch(() => null); seriesVistas.set(p, v) }
  const hay = await v
  if (!hay) return
  if (!hay.some((x) => x.trim().toUpperCase() === serie.toUpperCase())) {
    throw new Error(`En la empresa ${p.empresa ?? ''} de ERP10 no está la serie ${serie}: créala allí (Series) con ese código y vuelve a enviar.`.replace('empresa  de', 'empresa de'))
  }
}

export type Resultado = {
  entryId: string; numero: string
  /** X10c; X10d, también asiento; X10e, el día del TPV. */
  clase?: 'recibida' | 'emitida' | 'asiento' | 'dia'
  /** X10e · El cobro del día (en un día de un solo asiento, en la misma fila). */
  cobro?: { serie: string; documento: number; enlazado: boolean }
  /** X10e · Es el cobro (aparte) del día con este entryId: la pantalla lo cuenta con su día, no como un asiento más. */
  cobroDe?: string
  /**
   * en_erp10: ha entrado ahora (o se ha enlazado); ya_estaba: entró antes; en_marcha: otro envío la tiene; no_pudo: con su
   * porqué; X31 · duda: ya hay en ERP10 algo que encaja y espera a una persona (no se ha mandado).
   */
  estado: 'en_erp10' | 'ya_estaba' | 'en_marcha' | 'no_pudo' | 'duda'
  duda?: DudaErp10
  ejercicio?: string; serie?: string; documento?: number; enlazada?: boolean
  pdf?: 'subido' | 'fallo' | null
  /** Sin apuntar todavía en la salida de Sumied (hay que apuntarla). */
  sinApuntar?: boolean
  /** X38 · ERP10 no ha respetado la serie pedida: no se manda ninguna más en esta salida. */
  parar?: boolean
  /** ESP5 · ERP10 no ha guardado bien una rectificativa: no se manda ninguna otra rectificativa (las facturas siguen). */
  pararRectificativas?: boolean
  /** ESP7 · Lo mismo con un abono de proveedor: no se manda ningún otro abono (las facturas siguen). */
  pararAbonos?: boolean
  /** FRC2 · ERP10 ha hecho mal el asiento de una de esta subclase: no se manda ninguna otra de ella (lo demás sigue). */
  pararSubclase?: Subclase
  /** ESP4 · No sale por la conexión y no se ha llegado a coger su envío: reintentarlo da lo mismo. */
  noSale?: boolean
  porque?: string
}

const base64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
const mensaje = (x: unknown) => (x instanceof Error ? x.message : String(x))
/** R16b · ERP10 ha contestado que no (un dato malo): no ha guardado nada. Un corte, un 5xx o un «vuelve luego» no lo aseguran. */
const rechazada = (x: unknown) => {
  const n = Number((x as { status?: unknown } | null)?.status)
  return n >= 400 && n < 500 && ![401, 403, 408, 409, 425, 429].includes(n)
}

/** Saca una recibida a ERP10, sin que pueda salir dos veces. */
export function sacarRecibida(x: RecibidaParaApi, cuentasNuevas: readonly CuentaNueva[], pdf: { ruta: string; nombre: string } | null, p: PuertoEscribir): Promise<Resultado> {
  const subclase = subclaseDe({ clase: 'recibida', api: x })
  return sacarFactura({ clase: 'recibida', entryId: x.entryId, numero: x.numero, fechaAsiento: x.fechaAsiento, hecha: facturaRecibidaErp10(x), usa: [x.proveedor, ...x.gastos.map((g) => g.cuenta), ...(x.suplidos ?? []).map((s) => s.cuenta), ...(x.retencion ? [x.retencion.cuenta] : [])],
    subclase, tercero: { cuenta: x.proveedor, nif: x.nif, nombre: x.nombre }, ...(x.total < 0 || subclase || x.suplidos?.length || p.comprobarAsiento ? { asiento: asientoEsperado(x) } : {}) }, cuentasNuevas, pdf, p)
}
/** X10c · Saca una emitida a ERP10, con las mismas protecciones. */
export function sacarEmitida(x: EmitidaParaApi, cuentasNuevas: readonly CuentaNueva[], pdf: { ruta: string; nombre: string } | null, p: PuertoEscribir): Promise<Resultado> {
  return sacarFactura({ clase: 'emitida', entryId: x.entryId, numero: x.numero, fechaAsiento: x.fechaAsiento, hecha: facturaEmitidaErp10(x, { hoy: p.hoy }), usa: [x.cliente, ...x.ingresos.map((g) => g.cuenta), ...(x.suplidos ?? []).map((s) => s.cuenta), ...(x.retencion ? [x.retencion.cuenta] : [])],
    // ESP9 · De una exenta o con suplidos, se lee el asiento que ha hecho ERP10 (sin corregir nada).
    ...(x.exenta || x.suplidos?.length ? { asiento: asientoEsperadoEmitida(x) } : {}) }, cuentasNuevas, pdf, p)
}

type Pedida = {
  clase: 'recibida' | 'emitida'; entryId: string; numero: string; fechaAsiento: string
  hecha: { factura: Record<string, unknown> } | { porque: string }
  /** Las cuentas (de ERP10) que usa la factura. */
  usa: string[]
  /** FRC1 · El asiento que tiene que hacer ERP10, si es de las que se comprueban al entrar (asientoEsperado). */
  asiento?: AsientoEsperado
  subclase?: Subclase | null
  /** EMC13 · El proveedor, para ver que su subcuenta de ERP10 es la suya. */
  tercero?: { cuenta: string; nif: string; nombre: string }
}

/**
 * FRC1 (26/12) · El asiento que ERP10 tiene que hacer de una recibida: por cuenta, debe menos haber, en céntimos. El IVA, por su
 * familia (la 472 y la 477: la subcuenta la elige ERP10); lo demás, por su cuenta.
 * FRC2 · Con `corrige`, los que se sabe que ERP10 hace mal: el de un abono (los tres apuntes al debe en positivo) y el de una
 * inversión del sujeto pasivo (sin su 477). `alHaber`: las cuentas que van en el haber (en un abono, en negativo, como los
 * metidos a mano: 2026/2/97 y 102 de QBO, 2/170 y 2/273 de la 1557).
 */
export type AsientoEsperado = { netos: ReadonlyMap<string, number>; alHaber: ReadonlySet<string>; corrige: 'abono' | 'isp' | null }
export function asientoEsperado(x: RecibidaParaApi): AsientoEsperado {
  const netos = new Map<string, number>()
  const suma = (k: string, n: number) => netos.set(k, (netos.get(k) ?? 0) + n)
  const cuotas = x.iva.reduce((t, i) => t + i.cuota, 0)
  for (const g of [...x.gastos, ...(x.suplidos ?? [])]) suma(g.cuenta, g.importe)
  suma('472', cuotas)
  if (autoliquidada(x)) suma('477', -cuotas)
  if (x.retencion) suma(x.retencion.cuenta, -x.retencion.cuota)
  suma(x.proveedor, -x.total)
  return { netos, alHaber: new Set([x.proveedor, '477', ...(x.retencion ? [x.retencion.cuenta] : [])]), corrige: x.total < 0 ? 'abono' : autoliquidada(x) ? 'isp' : null }
}
/** ESP9 · El asiento que ERP10 tiene que hacer de una venta: el cliente al debe; ingresos, suplidos e IVA al haber. Nunca se corrige solo. */
export function asientoEsperadoEmitida(x: EmitidaParaApi): AsientoEsperado {
  const netos = new Map<string, number>()
  const suma = (k: string, n: number) => { if (n) netos.set(k, (netos.get(k) ?? 0) + n) }
  suma(x.cliente, x.total)
  for (const g of [...x.ingresos, ...(x.suplidos ?? [])]) suma(g.cuenta, -g.importe)
  suma('477', -x.iva.reduce((t, i) => t + i.cuota, 0))
  return { netos, alHaber: new Set([...netos].filter(([, n]) => n < 0).map(([k]) => k)), corrige: null }
}
const cuentaOFamilia = (cuenta: unknown) => { const c = String(cuenta ?? '').trim(); return /^47[27]/.test(c) ? c.slice(0, 3) : c }
/** FRC1 · En qué se aparta el asiento de ERP10 del esperado, en palabras; vacío si es el mismo. */
export function asientoDistinto(esperado: ReadonlyMap<string, number>, detalles: readonly { Cuenta?: string; Debe?: number; Haber?: number }[]): string[] {
  const hay = new Map<string, number>()
  for (const l of detalles) {
    const k = cuentaOFamilia(l.Cuenta)
    hay.set(k, (hay.get(k) ?? 0) + cent(l.Debe) - cent(l.Haber))
  }
  const lado = (n: number) => (n === 0 ? 'nada' : `${e(Math.abs(n))} al ${n > 0 ? 'debe' : 'haber'}`)
  return [...new Set([...esperado.keys(), ...hay.keys()])].sort()
    .filter((k) => (esperado.get(k) ?? 0) !== (hay.get(k) ?? 0))
    .map((k) => `la ${k} lleva ${lado(hay.get(k) ?? 0)} y tiene que llevar ${lado(esperado.get(k) ?? 0)}`)
}
/**
 * FRC2 · Las líneas del asiento, corregidas: las mismas que ha puesto ERP10 (sus cuentas), cada una con su importe en su lado
 * (en un abono, en negativo), y en una inversión del sujeto pasivo la 477 que le falta, con la misma terminación que su 472
 * (47200021 → 47700021). Nulo si con eso no queda exactamente el esperado: entonces no se toca.
 */
export function lineasCorregidas(x: AsientoEsperado, detalles: NonNullable<AsientoLeido['Detalles']>): AsientoCorregido['Detalles'] | null {
  if (!x.corrige) return null
  // En un abono, todo en negativo; en una inversión del sujeto pasivo, lo que ya tiene (un descuento va al debe en negativo).
  const ls = detalles.map((l) => {
    const cuenta = String(l.Cuenta ?? '').trim(), neto = cent(l.Debe) - cent(l.Haber)
    return { cuenta, n: x.corrige === 'abono' ? -Math.abs(neto) : x.alHaber.has(cuentaOFamilia(cuenta)) ? -neto : neto, que: l.Descripcion }
  })
  if (x.corrige === 'isp' && !ls.some((l) => l.cuenta.startsWith('477'))) {
    for (const l of ls.filter((q) => q.cuenta.startsWith('472'))) ls.push({ ...l, cuenta: `477${l.cuenta.slice(3)}` })
  }
  const bien = ls.map((l, i) => {
    const haber = x.alHaber.has(cuentaOFamilia(l.cuenta))
    return { Linea: i + 1, Cuenta: l.cuenta, Debe: haber ? 0 : e(l.n), Haber: haber ? e(l.n) : 0, ...(l.que ? { Descripcion: textoDiez(l.que) } : {}) }
  })
  return asientoDistinto(x.netos, bien).length ? null : bien
}
/** FRC2 · Lo que dice el aviso de un abono (y no el de otra recibida): por él se sabe qué para a los demás abonos (rectificativaSinMirar). */
export const OTRO_ABONO = 'ningún otro abono'
/** FRC2 · Lo que tiene el registro de IVA de una factura y quién es: lo que no puede cambiar al corregir su asiento. */
const REGISTRO_IVA = ['NumeroFactura', 'CuentaCliente', 'CifCliente', 'FechaFactura', 'Fecha', 'TipoAsiento', 'TipoFactura', 'TotalFactura', 'TotalGastosIngresos',
  'BaseImponible1', 'PorcentajeIVA1', 'CuotaIVA1', 'BaseImponible2', 'PorcentajeIVA2', 'CuotaIVA2', 'BaseImponible3', 'PorcentajeIVA3', 'CuotaIVA3'] as const

/**
 * FRC1 · Lee en ERP10 el asiento que acaba de hacer y lo compara: sus cambios para el envío. Igual, visto (y las demás de su
 * subclase ya salen solas: subclaseProbada). Distinto, por mirar. Si ERP10 no lo da (el cliente ya repite los fallos pasajeros),
 * ni una cosa ni la otra: vale el paso 3.
 * FRC2 (26/12, medido en la C0009: documentos 3367, 3368 y 3370) · El de un abono y el de una inversión del sujeto pasivo, que
 * ERP10 hace mal, se corrige con su mismo número, y se vuelven a leer los dos: el asiento, para ver que ya es el suyo, y la
 * factura, para ver que su registro de IVA no ha cambiado. Solo se corrige lo que acaba de escribir este envío, nunca lo de una persona (`hallada`: ya estaba al ir a mandarla),
 * y el cliente no corrige nada de antes del 01/10/2026. Lo que no se pueda leer o corregir, por mirar: se sabe que está mal.
 */
async function mirarAsiento(x: AsientoEsperado, numero: string, d: { ejercicio: string; serie: string; documento: number; hallada?: boolean }, p: PuertoEscribir): Promise<Partial<Envio>> {
  const visto = () => ({ asiento_visto_en: new Date().toISOString() })
  const donde = `la ${numero} (serie ${d.serie}, asiento ${d.documento})`
  const otra = `No sale ${x.corrige === 'abono' ? OTRO_ABONO : 'sola ninguna otra como ella'} hasta que lo corrijas en ERP10 y des el mes por igualado en el paso 3.`
  const leer = async () => (await p.erp10.asientoSuelto?.(d.ejercicio, d.serie, d.documento).catch(() => null)) ?? null
  const a = await leer()
  if (!a?.Detalles?.length) {
    if (!x.corrige) return p.comprobarAsiento ? { por_mirar: `No se ha podido leer en ERP10 el asiento de ${donde}. ${otra}` } : {}
    return { por_mirar: `No se ha podido leer en ERP10 el asiento de ${donde}, y ERP10 no los hace bien solo. ${otra}` }
  }
  const fuera = asientoDistinto(x.netos, a.Detalles)
  if (!fuera.length) return visto()
  const mal = (porque = '') => ({ por_mirar: `ERP10 no ha hecho bien el asiento de ${donde}: ${fuera.join('; ')}.${porque} ${otra}` })
  if (d.hallada) return mal(' No se ha corregido solo: al ir a mandarla ya estaba en ERP10.')
  const lineas = lineasCorregidas(x, a.Detalles)
  if (!lineas || !p.erp10.corregirAsiento || !p.erp10.facturaSuelta) return mal()
  const factura = async () => (await p.erp10.facturaSuelta!(d.ejercicio, d.serie, d.documento).catch(() => null)) ?? null
  const antes = await factura()
  if (!antes || numeroComparable(antes.NumeroFactura) !== numeroComparable(numero)) return mal(' No se ha corregido solo: no se ha podido leer la factura.')
  let corte = ''
  try {
    await p.erp10.corregirAsiento({ Ejercicio: d.ejercicio, Serie: d.serie, Documento: d.documento, Fecha: Number(a.Fecha), ...(a.Descripcion ? { Descripcion: textoDiez(a.Descripcion) } : {}), Detalles: lineas })
  } catch (err) {
    corte = ` No se ha podido corregir solo: ${mensaje(err)}`
    // Un «no» de ERP10 (o un freno, que no llega a salir) no ha cambiado nada; un corte no se sabe: se vuelve a leer, como si hubiera ido bien.
    if (rechazada(err) || (err as Error | null)?.name === 'FrenoErp10') return mal(corte)
  }
  const b = await leer(), despues = await factura()
  if (!b?.Detalles?.length || !despues) return { por_mirar: `Se ha corregido en ERP10 el asiento de ${donde}, y no se ha podido volver a leer para comprobarlo. ${otra}` }
  const sigue = asientoDistinto(x.netos, b.Detalles)
  if (sigue.length && corte) return mal(corte)
  if (sigue.length) return { por_mirar: `ERP10 no ha dejado bien el asiento de ${donde} al corregirlo: ${sigue.join('; ')}. ${otra}` }
  const cambia = REGISTRO_IVA.filter((k) => String(antes[k] ?? '') !== String(despues[k] ?? ''))
  if (cambia.length) return { por_mirar: `Al corregir el asiento de ${donde}, ERP10 ha cambiado su registro de IVA (${cambia.join(', ')}). ${otra}` }
  return visto()
}

/** Saca una factura (recibida o emitida) a ERP10, sin que pueda salir dos veces. */
async function sacarFactura(x: Pedida, cuentasNuevas: readonly CuentaNueva[], pdf: { ruta: string; nombre: string } | null, p: PuertoEscribir): Promise<Resultado> {
  const base = { entryId: x.entryId, numero: x.numero, clase: x.clase }
  const hecha = x.hecha
  // ESP4 · No cabe por la conexión (un abono, una retención sin medir…): reintentarlo da lo mismo. La cola lo deja parado con su porqué.
  if ('porque' in hecha) return { ...base, estado: 'no_pudo', porque: hecha.porque, noSale: true }

  // 1 · Coger el asiento.
  const t = await p.tomar(x.entryId, x.clase)
  const v = t.envio
  if (!t.tomado) {
    if (v.estado === 'en_erp10') {
      // A20v · La que entró y se quedó sin su PDF (lo escribió Sumied: no enlazada), con el PDF otra vez. A20y: también la que
      // se cortó antes de subirlo (pdf sin poner).
      let pdfYa = v.pdf
      let porquePdf: string | undefined
      // ESP5 · A la que metió una persona a mano en ERP10 («excel») no se le sube nada: solo se apunta.
      if (v.pdf !== 'subido' && pdf && !v.enlazada && v.como !== 'excel' && v.erp10_ejercicio && v.erp10_serie && v.erp10_documento) {
        const r = await subirPdf(pdf, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, p)
        await p.poner(v.id, { pdf: r.estado, motivo: r.motivo })
        pdfYa = r.estado
        porquePdf = r.motivo ?? undefined
      }
      // ESP5 · Se cortó antes de comprobarla y de apuntarla: se compara ahora (la metida a mano, no: no la escribió Sumied).
      if (seLeeDeVuelta(x.clase, hecha.factura) && !v.lote_id && !v.por_mirar && v.como !== 'excel' && !v.enlazada && v.erp10_ejercicio && v.erp10_serie && v.erp10_documento) {
        const mal = await rectificativaMal(hecha.factura, x.numero, { ejercicio: v.erp10_ejercicio, serie: v.erp10_serie, documento: v.erp10_documento }, p)
        if (mal) { await p.poner(v.id, { por_mirar: mal }); return { ...base, estado: 'ya_estaba', ejercicio: v.erp10_ejercicio, serie: v.erp10_serie, documento: v.erp10_documento, enlazada: v.enlazada, pdf: pdfYa, sinApuntar: true, porque: mal, ...parar(x.clase) } }
      }
      // FRC1 · Y su asiento, si se cortó antes de mirarlo. FRC2: también el de la que pidió este envío y encontró al volver (solo se mira).
      if (x.asiento && !v.lote_id && !v.por_mirar && !v.asiento_visto_en && v.como !== 'excel' && (!v.enlazada || (v.alta_pedida_en && (x.asiento.corrige || p.comprobarAsiento))) && v.erp10_ejercicio && v.erp10_serie && v.erp10_documento) {
        const visto = await mirarAsiento(x.asiento, x.numero, { ejercicio: v.erp10_ejercicio, serie: v.erp10_serie, documento: v.erp10_documento, hallada: v.enlazada }, p)
        if (Object.keys(visto).length) await p.poner(v.id, visto)
        if (visto.por_mirar) {
          return { ...base, estado: 'ya_estaba', ejercicio: v.erp10_ejercicio, serie: v.erp10_serie, documento: v.erp10_documento, enlazada: v.enlazada, pdf: pdfYa, sinApuntar: true, porque: visto.por_mirar, ...pararPorAsiento(x, p) }
        }
      }
      return { ...base, estado: 'ya_estaba', ejercicio: v.erp10_ejercicio ?? undefined, serie: v.erp10_serie ?? undefined, documento: v.erp10_documento ?? undefined, enlazada: v.enlazada, pdf: pdfYa, sinApuntar: !v.lote_id, ...(porquePdf ? { porque: porquePdf } : {}) }
    }
    if (v.estado === 'duda') return { ...base, estado: 'duda', porque: v.motivo ?? undefined, ...(v.duda ? { duda: v.duda } : {}) }
    return { ...base, estado: 'en_marcha', porque: 'Otro envío la está metiendo en ERP10 ahora mismo (otra pestaña u otro clic). Espera un momento y vuelve a mirar.' }
  }

  const fd = hecha.factura
  const e = delEnvio(v, p)
  let ejercicio: string, serie: string, documento: number, enlazada: boolean
  try {
    // X38 · La serie de la factura tiene que estar en la empresa de ERP10.
    await serieEnErp10(String(hecha.factura.Serie), p)
    // 2 · Las cuentas que ERP10 no tiene, antes de la factura que las usa.
    await altasDeCuentas(x.usa, cuentasNuevas, p)
    if (p.comprobarAsiento && x.tercero) await esSuSubcuenta(x.tercero, p)
    // 3 · ¿Ya está en ERP10? X31 · 2: no se enlaza sola; queda en duda para una persona. Si no, la escribe.
    const r = await facturaEnErp10(fd, x, p, e)
    if ('duda' in r) return await enDuda(v.id, base, r.duda, p)
    ;({ ejercicio, serie, documento, enlazada } = r)
  } catch (err) {
    const porque = mensaje(err)
    // EMC13 · Un «no» de ERP10 a la que se acaba de pedir: no está dentro, y la próxima vez se vuelve a comprobar entera.
    await p.poner(v.id, { estado: 'no_pudo', motivo: porque, ...(p.comprobarAsiento && !v.alta_pedida_en && rechazada(err) ? { alta_pedida_en: null } : {}) })
    return { ...base, estado: 'no_pudo', porque }
  }
  // X38 · ¿En su serie? Si ERP10 la ha guardado en otra, la API no deja elegirla: queda apuntada donde está, y no sale ninguna más.
  const pedida = String(fd.Serie)
  const otraSerie = !enlazada && serie.trim().toUpperCase() !== pedida.trim().toUpperCase()
    ? `ERP10 ha guardado la ${x.numero} en la serie ${serie} (asiento ${documento}), y se pidió la ${pedida}: no se manda ninguna más. Corrígela a mano en ERP10 y dilo.`
    : null
  // En el acto: en ERP10, con su número.
  await p.poner(v.id, { estado: 'en_erp10', erp10_ejercicio: ejercicio, erp10_serie: serie, erp10_documento: documento, enlazada, motivo: otraSerie, ...(otraSerie && p.comprobarAsiento ? { por_mirar: otraSerie } : {}) })
  // ESP5 · Una rectificativa (ESP7: o un abono de proveedor), leída de vuelta: si ERP10 no la ha guardado como se mandó, queda dicho en su envío y no sale otra.
  const mal = seLeeDeVuelta(x.clase, fd) && !otraSerie ? await rectificativaMal(fd, x.numero, { ejercicio, serie, documento }, p) : null
  if (mal) await p.poner(v.id, { por_mirar: mal })
  // FRC1 · Y de las que se prueban (con retención, con inversión del sujeto pasivo) y los abonos, el asiento que ha hecho ERP10 (FRC2: corregido).
  const visto = x.asiento && !mal && !otraSerie && (!enlazada || x.asiento.corrige || p.comprobarAsiento) ? await mirarAsiento(x.asiento, x.numero, { ejercicio, serie, documento, hallada: enlazada }, p) : {}
  if (Object.keys(visto).length) await p.poner(v.id, visto)

  // 4 · El PDF, a la que acaba de entrar o a la que escribió este mismo envío antes de cortarse (es la suya). A una que
  // metió otro en ERP10 nunca se le sube el de Sumied (X31 · 2: esas no se enlazan aquí; las enlaza una persona).
  let estadoPdf: 'subido' | 'fallo' | null = null
  let motivoPdf: string | null = null
  if (pdf && (!enlazada || e.propia)) {
    const r = await subirPdf(pdf, ejercicio, serie, documento, p)
    estadoPdf = r.estado; motivoPdf = r.motivo
    await p.poner(v.id, { pdf: estadoPdf, motivo: motivoPdf })
  }
  if (otraSerie) return { ...base, estado: 'en_erp10', ejercicio, serie, documento, enlazada, pdf: estadoPdf, sinApuntar: true, porque: otraSerie, parar: true }
  if (mal) return { ...base, estado: 'en_erp10', ejercicio, serie, documento, enlazada, pdf: estadoPdf, sinApuntar: true, porque: mal, ...parar(x.clase) }
  return { ...base, estado: 'en_erp10', ejercicio, serie, documento, enlazada, pdf: estadoPdf, sinApuntar: true, ...(visto.por_mirar || motivoPdf ? { porque: visto.por_mirar ?? motivoPdf ?? undefined } : {}), ...(visto.por_mirar ? pararPorAsiento(x, p) : {}) }
}

/** ESP5 y ESP7 · Lo que se lee de vuelta al entrar: una rectificativa de venta o un abono de proveedor (una recibida en negativo). */
const seLeeDeVuelta = (clase: Pedida['clase'], fd: Record<string, unknown>) => fd.TipoRectificativa != null || (clase === 'recibida' && Number(fd.TotalFactura) < 0)
/** FRC2 · Y con el asiento mal: los demás abonos, o las demás de su subclase. */
const pararPorAsiento = (x: Pedida, p: PuertoEscribir): Partial<Resultado> => (p.comprobarAsiento ? { parar: true } : x.asiento?.corrige === 'abono' ? parar(x.clase) : x.subclase ? { pararSubclase: x.subclase } : {})
const parar = (clase: Pedida['clase']): Partial<Resultado> => (clase === 'recibida' ? { pararAbonos: true } : { pararRectificativas: true })

/** ESP5 · Lee de vuelta la rectificativa que acaba de entrar y la compara con lo que se mandó. Nulo si está igual. */
async function rectificativaMal(fd: Record<string, unknown>, numero: string, d: { ejercicio: string; serie: string; documento: number }, p: PuertoEscribir): Promise<string | null> {
  // Una lectura corta (la función tiene su tope). Si no se deja leer, no se sabe si está mal: no se para nada (la mira el cuadre de la noche).
  const f = (await p.erp10.facturaSuelta?.(d.ejercicio, d.serie, d.documento).catch(() => null)) ?? null
  if (!f) return null
  const fuera: string[] = []
  for (const k of ['TotalFactura', 'BaseImponible1', 'CuotaIVA1', 'TotalGastosIngresos']) if (cent(f[k]) !== cent(fd[k])) fuera.push(`${k} ${String(f[k] ?? 'vacío')} en vez de ${String(fd[k])}`)
  // Las fechas, por sus cifras: ERP10 las da como aaaammdd o como aaaa-mm-dd.
  const cifras = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 8)
  const rect = fd.TipoRectificativa != null, venta = fd.TipoAsiento === 1
  if (rect) for (const k of ['TipoRectificativa', 'FechaFacturaRectificativa']) if (cifras(f[k]) !== cifras(fd[k])) fuera.push(`${k} ${String(f[k] ?? 'vacío')} en vez de ${String(fd[k])}`)
  if (rect && numeroComparable(f.NumeroFacturaRectificativa) !== numeroComparable(fd.NumeroFacturaRectificativa)) fuera.push(`la factura que corrige, ${String(f.NumeroFacturaRectificativa || 'vacía')} en vez de ${String(fd.NumeroFacturaRectificativa)}`)
  return fuera.length ? `ERP10 no ha guardado bien ${rect ? 'la rectificativa' : venta ? 'la devolución' : 'el abono'} ${numero} (serie ${d.serie}, asiento ${d.documento}): ${fuera.join('; ')}. No sale ${venta ? 'ninguna otra rectificativa hasta que la' : 'ningún otro abono hasta que lo'} corrijas en ERP10 y des el mes por igualado en el paso 3.` : null
}

/** El PDF de una factura a su asiento de ERP10. A20v · La copia que sube, comprimida sin perder nada (el logo sin comprimir
 *  dejaba el PDF de QBO en 3,9 MB y ERP10 no lo guarda: 500). Nunca lanza: dice cómo ha ido. */
export async function subirPdf(pdf: { ruta: string; nombre: string }, ejercicio: string, serie: string, documento: number, p: PuertoEscribir): Promise<{ estado: 'subido' | 'fallo'; motivo: string | null }> {
  try {
    const bytes = await p.pdf(pdf.ruta)
    const r = await p.erp10.subirDocumento({ Ejercicio: ejercicio, Serie: serie, Documento: documento, NombreArchivo: pdf.nombre, Archivo: base64(await pdfLigero(bytes)) })
    return r.status === 200 ? { estado: 'subido', motivo: null } : { estado: 'fallo', motivo: `ERP10 no ha guardado el PDF (${r.status}): ${r.motivo ?? 'sin motivo'}` }
  } catch (err) { return { estado: 'fallo', motivo: `No se ha subido el PDF: ${mensaje(err)}` } }
}

/** Las cuentas que ERP10 no tiene, de las que usa lo que va a entrar, antes de escribirlo. */
// X38 · Las que ya se han visto en ERP10 en esta salida (por puerto): no se vuelven a mirar en cada factura.
const yaEnErp10 = new WeakMap<PuertoEscribir, Set<string>>()
async function altasDeCuentas(usa: Iterable<string>, cuentasNuevas: readonly CuentaNueva[], p: PuertoEscribir): Promise<void> {
  const u = new Set(usa)
  const vistas = yaEnErp10.get(p) ?? new Set<string>()
  yaEnErp10.set(p, vistas)
  for (const c of cuentasNuevas.filter((k) => u.has(k.codigo))) {
    if (vistas.has(c.codigo)) continue
    if (!(await p.erp10.tieneSubcuenta(c.codigo))) await p.erp10.crearSubcuenta({ Codigo: c.codigo, Descripcion: c.nombre, NIF: c.nif })
    vistas.add(c.codigo)
  }
}

/** EMC13 · La subcuenta que ERP10 ya tenía, ¿es de este proveedor? Por su NIF; si allí no lo lleva, por su nombre entero (sin las palabras que lleva cualquiera). Si no, no se escribe en la cuenta de otro. */
async function esSuSubcuenta(t: { cuenta: string; nif: string; nombre: string }, p: PuertoEscribir): Promise<void> {
  const f = (await p.erp10.fichaSubcuenta?.(t.cuenta)) ?? null
  if (!f) throw new Error(`ERP10 no dice de quién es la subcuenta ${t.cuenta}: no se manda.`)
  const palabras = (x: string) => x.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').toUpperCase().split(/\s+/).filter((w) => w.length >= 3 && !/^(SLU|SLP|SOCIEDAD|LIMITADA|GESTORIA|ASESORIA|ASESORES|CONSULTING|SERVICIOS|DEL|LOS|LAS)$/.test(w))
  const nif = nifComparable(f.nif)
  if (nif ? nif === nifComparable(t.nif) : palabras(t.nombre).length > 0 && palabras(t.nombre).every((w) => palabras(f.nombre).includes(w))) return
  throw new Error(`La subcuenta ${t.cuenta} es en ERP10 de otro («${f.nombre}»): no se manda. Cambia en Sumied la subcuenta del proveedor.`)
}

type EnErp10 = { ejercicio: string; serie: string; documento: number; enlazada: boolean }

/** X31 · 2 · «Ya está en ERP10 (asiento N)»: lo que dice la fila en duda. */
export const textoDuda = (d: Pick<DudaErp10, 'documento' | 'cuantos'>) =>
  `Ya está en ERP10 (asiento ${d.documento})${d.cuantos > 1 ? ` y ${d.cuantos - 1} más que encajan` : ''}.`

/** Deja la fila en duda (no se manda nada) y lo dice. */
async function enDuda(id: string, base: { entryId: string; numero: string; clase: Resultado['clase'] }, duda: DudaErp10, p: PuertoEscribir, extra?: Partial<Envio>): Promise<Resultado> {
  const porque = textoDuda(duda)
  await p.poner(id, { estado: 'duda', duda, motivo: porque, ...(extra ?? {}) })
  return { ...base, estado: 'duda', duda, porque }
}

const nifComparable = (x: unknown) => String(x ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase().replace(/^ES/, '')

/**
 * ¿Ya está la factura en ERP10? Por su número y su tercero (su cuenta o su NIF), desde el mes del asiento hasta hoy.
 * X31 · 2: si hay una, no se enlaza sola: vuelve en duda, con los dos totales; si hay más de una, no se toca nada. Si no
 * hay ninguna, la escribe (ERP10 no admite otra con el mismo número del mismo tercero).
 */
async function facturaEnErp10(fd: Record<string, unknown>, x: { clase: 'recibida' | 'emitida'; numero: string; fechaAsiento: string }, p: PuertoEscribir, e: DelEnvio): Promise<EnErp10 | { duda: DudaErp10 }> {
  const meses = mesesDeBusqueda(x.fechaAsiento, p.hoy)
  if (meses.length > MESES_BUSQUEDA) throw new Error(`Es de hace más de ${MESES_BUSQUEDA - 1} meses: no sale sola, mírala a mano en ERP10.`)
  const vistas = new Map<string, Record<string, unknown>>()
  // ESP7 · Un abono de proveedor metido a mano con otro número («AB12» por «AB-12»): el del mismo tercero e importe. FRC5 (26/12) · Y con
  // cualquier fecha, desde el mes anterior al del asiento hasta hoy: quien lo teclea puede poner otro número y otro día, y por la conexión no se borra.
  const gemelas: Record<string, unknown>[] = []
  // EMC13 · Las del mismo proveedor que pueden ser esta con otro número: con su importe, o con las últimas cifras de su número.
  const parecidas: Record<string, unknown>[] = []
  const cifrasFinales = (v: unknown) => /(\d+)\D*$/.exec(String(v ?? ''))?.[1]?.replace(/^0+/, '') ?? ''
  const esAbono = x.clase === 'recibida' && cent(fd.TotalFactura) < 0
  const dia = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 8)
  const anterior = esAbono ? mesAnterior(x.fechaAsiento) : null
  for (const m of anterior ? [anterior, ...meses] : meses) {
    for (const f of await p.erp10.facturasDelMes(m)) {
      const mismoTercero = String(f.CuentaCliente ?? '') === String(fd.CuentaCliente)
        || (!!nifComparable(fd.CifCliente) && nifComparable(f.CifCliente) === nifComparable(fd.CifCliente))
      if (esAbono && mismoTercero && cent(f.TotalFactura) === cent(fd.TotalFactura)) gemelas.push(f)
      if (p.conocidos && mismoTercero && (cent(f.TotalFactura) === cent(fd.TotalFactura) || cifrasFinales(f.NumeroFactura) === cifrasFinales(fd.NumeroFactura))) parecidas.push(f)
      // Del mes anterior, solo el abono igual: por su número se busca donde siempre.
      if (m === anterior) continue
      if (numeroComparable(f.NumeroFactura) !== numeroComparable(fd.NumeroFactura) || !mismoTercero || (f.Serie != null && String(f.Serie) !== String(fd.Serie))) continue
      vistas.set(`${f.Ejercicio ?? ''}|${f.Serie ?? ''}|${f.Documento ?? ''}`, f)
    }
  }
  const ya = [...vistas.values()]
  if (ya.length > 1) throw new Error(`Hay ${ya.length} facturas ${x.numero} de este ${x.clase === 'recibida' ? 'proveedor' : 'cliente'} en ERP10: no se toca nada. Míralo en ERP10.`)
  // La que escribió este mismo envío antes de cortarse: es la suya, se enlaza.
  const igual = () => cent(ya[0].TotalFactura) === cent(fd.TotalFactura) && dia(ya[0].FechaFactura ?? ya[0].Fecha) === dia(fd.FechaFactura)
  if (ya.length === 1 && e.propia && (!e.exacta || igual())) return { ejercicio: String(ya[0].Ejercicio ?? fd.Ejercicio), serie: String(ya[0].Serie ?? fd.Serie), documento: Number(ya[0].Documento), enlazada: true }
  if (ya.length === 1) {
    return { duda: { que: 'factura', ejercicio: String(ya[0].Ejercicio ?? fd.Ejercicio), serie: String(ya[0].Serie ?? fd.Serie), documento: Number(ya[0].Documento), cuantos: 1,
      numero: x.numero, fecha: ya[0].Fecha != null ? String(ya[0].Fecha) : null, totalErp10Cent: cent(ya[0].TotalFactura), totalSumiedCent: cent(fd.TotalFactura) } }
  }
  const conocidos = p.conocidos && (parecidas.length || gemelas.length) ? await p.conocidos(e.entryId) : null
  // EMC13 · Una que Sumied no ha traído todavía: puede ser esta, tecleada con otro número. Las que ya conoce, las miró la base antes de mandarla.
  const nueva = conocidos && parecidas.find((f) => !conocidos.has(numeroErp10(f.Ejercicio ?? fd.Ejercicio, String(f.Serie ?? '').trim(), f.Documento)))
  if (nueva) throw new Error(`En ERP10 hay otra de este proveedor que Sumied aún no ha traído («${String(nueva.NumeroFactura ?? '').trim()}», serie ${nueva.Serie}, asiento ${nueva.Documento}) y puede ser esta: no se manda.`)
  if (gemelas.length) {
    const usados = conocidos ?? (p.usados ? await p.usados(e.entryId) : new Set<string>())
    const g = gemelas.find((f) => !usados.has(numeroErp10(f.Ejercicio ?? fd.Ejercicio, f.Serie, f.Documento)))
    if (g) {
      const d = dia(g.FechaFactura ?? g.Fecha)
      throw new Error(`En ERP10 ya hay un abono de este proveedor por el mismo importe («${String(g.NumeroFactura ?? '').trim()}»${d.length === 8 ? `, del ${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : ''}, serie ${g.Serie}, asiento ${g.Documento}). Si es el mismo, márcalo como metido a mano; si es otro, mételo tú en ERP10. Así no se repite.`)
    }
  }
  // EMC13 · Ya se pidió una vez y se cortó: si está, se ha enlazado arriba. Si no aparece, no se pide otra vez sola.
  if (p.comprobarAsiento && e.propia) throw new Error('Se pidió a ERP10 y se cortó antes de saber si entró. No aparece allí: no se manda otra vez hasta que se mire.')
  await e.antes()
  const creada = await p.erp10.altaFactura(fd)
  return { ejercicio: String(creada.Ejercicio ?? fd.Ejercicio), serie: String(creada.Serie ?? fd.Serie), documento: Number(creada.Documento), enlazada: false }
}

// ── X10d · Los asientos ─────────────────────────────────────────────────────────────

const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)

/**
 * El asiento de ERP10 (ApunteSimplificado, POST /api/apuntes/add) de un asiento de Sumied; o por
 * qué no sale por aquí. Una línea por apunte (un apunte con debe y haber a la vez, en dos, como el
 * Excel), con las cuentas de ERP10, la serie de asientos del Excel y el concepto en 40 caracteres.
 */
export function asientoErp10(x: AsientoParaApi): { apunte: Record<string, unknown> } | { porque: string } {
  const vivos = x.apuntes.filter((l) => l.debe !== 0 || l.haber !== 0)
  if (vivos.length < 2) return { porque: 'No tiene dos apuntes con importe. Míralo en Sumied.' }
  if (vivos.some((l) => l.debe < 0 || l.haber < 0)) return { porque: 'Lleva un importe en negativo, y ERP10 los quiere en positivo. Métela a mano en ERP10.' }
  const d = vivos.reduce((t, l) => t + l.debe, 0), h = vivos.reduce((t, l) => t + l.haber, 0)
  if (d !== h) return { porque: `No cuadra: ${e(d)} al debe y ${e(h)} al haber.` }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.fecha)) return { porque: 'El asiento no tiene fecha.' }
  const concepto = textoDiez(vivos.find((l) => l.concepto.trim())?.concepto ?? `Asiento ${x.numero}`)
  const lineas = vivos.flatMap((l) => [
    ...(l.debe ? [{ Cuenta: l.cuenta, Debe: e(l.debe), Haber: 0, Descripcion: textoDiez(l.concepto || concepto) }] : []),
    ...(l.haber ? [{ Cuenta: l.cuenta, Debe: 0, Haber: e(l.haber), Descripcion: textoDiez(l.concepto || concepto) }] : []),
  ])
  return {
    apunte: {
      // A21b · En la serie de ERP10 que diga la salida (QBO: la 3, Tesorería, como siempre); si no dice, la 1.
      Ejercicio: x.fecha.slice(0, 4), Serie: (x.serieErp10 ?? '').trim() || SERIE_ASIENTOS, Fecha: aaaammdd(x.fecha), Descripcion: concepto,
      Detalles: lineas.map((l, i) => ({ Linea: i + 1, ...l })),
    },
  }
}

/**
 * X10d · Saca un asiento a ERP10, sin que pueda salir dos veces: lo coge, da de alta las cuentas que
 * falten, busca en ERP10 uno general del mismo día con las mismas líneas (sin los que ya son de otro
 * asiento de Sumied: los gemelos) y lo enlaza, o lo escribe; su número se apunta en el acto.
 */
export async function sacarAsiento(x: AsientoParaApi, cuentasNuevas: readonly CuentaNueva[], p: PuertoEscribir, extra?: Partial<Envio>): Promise<Resultado> {
  const base = { entryId: x.entryId, numero: x.numero, clase: 'asiento' as const }
  const hecho = asientoErp10(x)
  if ('porque' in hecho) return { ...base, estado: 'no_pudo', porque: hecho.porque }
  if (!p.erp10.apuntesDelMes || !p.erp10.altaApunte) return { ...base, estado: 'no_pudo', porque: 'Esta conexión no sabe escribir asientos.' }
  const t = await p.tomar(x.entryId, 'asiento')
  const v = t.envio
  if (!t.tomado) {
    if (v.estado === 'en_erp10') return { ...base, estado: 'ya_estaba', ejercicio: v.erp10_ejercicio ?? undefined, serie: v.erp10_serie ?? undefined, documento: v.erp10_documento ?? undefined, enlazada: v.enlazada, pdf: null, sinApuntar: !v.lote_id }
    if (v.estado === 'duda') return { ...base, estado: 'duda', porque: v.motivo ?? undefined, ...(v.duda ? { duda: v.duda } : {}) }
    return { ...base, estado: 'en_marcha', porque: 'Otro envío lo está metiendo en ERP10 ahora mismo (otra pestaña u otro clic). Espera un momento y vuelve a mirar.' }
  }
  const ap = hecho.apunte
  const detalles = ap.Detalles as { Cuenta: string; Debe: number; Haber: number }[]
  let ejercicio: string, serie: string, documento: number, enlazada: boolean
  try {
    await altasDeCuentas(detalles.map((l) => l.Cuenta), cuentasNuevas, p)
    // X31 · 2: si ya hay uno que encaja, en duda; si la persona dijo «Es otro», se manda sin mirar.
    const r = await apunteEnErp10(ap, x.entryId, p, v.decision === 'otro', delEnvio(v, p))
    if ('duda' in r) return await enDuda(v.id, base, r.duda, p, extra)
    ;({ ejercicio, serie, documento, enlazada } = r)
  } catch (err) {
    const porque = mensaje(err)
    await p.poner(v.id, { estado: 'no_pudo', motivo: porque, ...(extra ?? {}) })
    return { ...base, estado: 'no_pudo', porque }
  }
  await p.poner(v.id, { estado: 'en_erp10', erp10_ejercicio: ejercicio, erp10_serie: serie, erp10_documento: documento, enlazada, motivo: null, ...(extra ?? {}) })
  return { ...base, estado: 'en_erp10', ejercicio, serie, documento, enlazada, pdf: null, sinApuntar: true }
}

/** X31 · 2 · La línea que más mueve de un asiento (su cuenta y su importe, con su lado): con ella se busca en ERP10. */
export function lineaPrincipal(xs: readonly { Cuenta?: string; Debe?: number; Haber?: number }[]): { cuenta: string; debe: number; haber: number } | null {
  const ls = xs.map((l) => ({ cuenta: String(l.Cuenta ?? '').trim(), debe: cent(l.Debe), haber: cent(l.Haber) })).filter((l) => l.cuenta && (l.debe || l.haber))
  if (!ls.length) return null
  return ls.reduce((a, b) => (Math.max(b.debe, b.haber) > Math.max(a.debe, a.haber) ? b : a))
}

/**
 * ¿Ya está el asiento en ERP10? X31 · 2: uno general del mismo día con la misma cuenta y el mismo importe en su línea
 * principal, sin los números que ya son de otro asiento de Sumied (los gemelos): no se enlaza solo, vuelve en duda («Es el
 * mismo, no lo mandes» o «Es otro, mándalo»). Con `esOtro` (la persona dijo «Es otro»), se escribe sin mirar.
 */
async function apunteEnErp10(ap: Record<string, unknown>, entryId: string, p: PuertoEscribir, esOtro: boolean, e: DelEnvio): Promise<EnErp10 | { duda: DudaErp10 }> {
  if (!p.erp10.apuntesDelMes || !p.erp10.altaApunte) throw new Error('Esta conexión no sabe escribir asientos.')
  const detalles = ap.Detalles as { Cuenta: string; Debe: number; Haber: number }[]
  const fecha = String(ap.Fecha)
  if (!esOtro) {
    const usados = p.usados ? await p.usados(entryId) : new Set<string>()
    const principal = lineaPrincipal(detalles)
    const vistos = new Map<string, { Ejercicio?: string; Serie?: string; Documento?: number }>()
    // A21c · Solo su día, si la conexión sabe: el filtro de abajo ya se queda con los de la misma fecha.
    const delDia = p.erp10.apuntesDelDia
      ? await p.erp10.apuntesDelDia(`${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}`)
      : await p.erp10.apuntesDelMes(`${fecha.slice(0, 4)}-${fecha.slice(4, 6)}`)
    for (const d of delDia) {
      if (Number(d.TipoAsiento ?? 0) !== 0 || Number(d.Fecha) !== Number(ap.Fecha) || !principal) continue
      const encaja = (d.Detalles ?? []).some((l) => String(l.Cuenta ?? '').trim() === principal.cuenta && cent(l.Debe) === principal.debe && cent(l.Haber) === principal.haber)
      if (!encaja) continue
      const k = numeroErp10(d.Ejercicio ?? ap.Ejercicio, d.Serie, d.Documento)
      if (!usados.has(k)) vistos.set(k, d)
    }
    const ya = [...vistos.values()]
    // El que escribió este mismo envío antes de cortarse: es el suyo, se enlaza.
    if (ya.length === 1 && e.propia) return { ejercicio: String(ya[0].Ejercicio ?? ap.Ejercicio), serie: String(ya[0].Serie ?? ap.Serie), documento: Number(ya[0].Documento), enlazada: true }
    if (ya.length) {
      return { duda: { que: 'asiento', ejercicio: String(ya[0].Ejercicio ?? ap.Ejercicio), serie: String(ya[0].Serie ?? ap.Serie), documento: Number(ya[0].Documento), cuantos: ya.length,
        fecha: `${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}` } }
    }
  }
  await e.antes()
  const creado = await p.erp10.altaApunte(ap)
  return { ejercicio: String(creado.Ejercicio ?? ap.Ejercicio), serie: String(creado.Serie ?? ap.Serie), documento: Number(creado.Documento), enlazada: false }
}

// ── X10e · Los días del TPV ─────────────────────────────────────────────────────────

/**
 * La factura del día para ERP10: la emitida (POST /api/facturas/add) con «Clientes de contado» y, además, el resumen
 * de facturas del día: NumeroFacturasIncluidas340, PrimerNumeroFactura340 y UltimoNumeroFactura340 (las columnas 069,
 * 070 y 071 del Excel). O por qué no sale por aquí.
 */
export function facturaDiaErp10(x: DiaParaApi, o: { hoy: string }): { factura: Record<string, unknown> } | { porque: string } {
  if (!x.facturas || !x.primero.trim() || !x.ultimo.trim()) return { porque: 'Le falta el rango de facturas del día.' }
  const h = facturaEmitidaErp10(x, o)
  if ('porque' in h) return h
  return { factura: { ...h.factura, NumeroFacturasIncluidas340: x.facturas, PrimerNumeroFactura340: x.primero.trim(), UltimoNumeroFactura340: x.ultimo.trim() } }
}

/** R16b · Una factura de un día repartido: la de los tickets de una serie, con su resumen; con NIF o devolución, como cualquier emitida. */
export const facturaParteErp10 = (x: ParteParaApi, o: { hoy: string }) => (x.clase === 'serie' ? facturaDiaErp10(x, o) : facturaEmitidaErp10(x, o))

/**
 * R16b · Mete las facturas de un día repartido, una a una, y apunta cada una en su envío: antes de pedir el alta y en cuanto entra.
 * Las que ya entraron en un intento anterior no se tocan. Si una ya está en ERP10 y no la escribió este envío, se para: no se
 * enlaza sola (X31) y no se mete otra. Devuelve todas, en su orden, y si ERP10 no guardó bien una devolución.
 */
async function sacarPartes(partes: readonly ParteParaApi[], fds: readonly Record<string, unknown>[], v: Envio, p: PuertoEscribir, alMal: (porque: string) => void): Promise<ParteHecha[]> {
  // Los meses se leen una vez para todo el día: sus facturas tienen números distintos.
  const meses = new Map<string, Promise<Record<string, unknown>[]>>()
  const leeUnaVez: PuertoEscribir = { ...p, erp10: conMeses(p.erp10, meses) }
  const lista: ParteEnviada[] = [...(v.partes ?? [])]
  const es = (q: ParteEnviada) => (x: ParteParaApi) => q.clase === x.clase && q.tpv === x.tpv && q.numero === x.numero
  // Lo que ya se pidió tiene que seguir siendo del día, con su mismo total: si el día ha cambiado, lo de ERP10 ya no es lo suyo.
  const cambiada = lista.find((q) => !partes.some((x) => es(q)(x) && x.total === q.total))
  if (cambiada) throw new Error(`El día ha cambiado desde que se empezó a sacar: la factura ${cambiada.numero}${cambiada.documento ? ` (en ERP10, serie ${cambiada.serie}, asiento ${cambiada.documento})` : ''} ya no es la misma. No se manda nada más: míralo en ERP10.`)
  const hechas: ParteHecha[] = []
  let mal: string | null = null
  for (const [i, x] of partes.entries()) {
    const antes = lista.find((q) => es(q)(x)) ?? null
    const poner = async (q: ParteEnviada) => {
      const n = lista.findIndex((y) => es(y)(x))
      if (n < 0) lista.push(q); else lista[n] = q
      await p.poner(v.id, { partes: [...lista], ...(q.mal ? { por_mirar: q.mal } : {}) })
    }
    let hecha = antes?.documento ? antes as ParteHecha : null
    if (!hecha) {
    const pedida: ParteEnviada = { clase: x.clase, tpv: x.tpv, numero: x.numero, total: x.total, pedida_en: new Date().toISOString() }
    const r = await facturaEnErp10(fds[i], { clase: 'emitida', numero: x.numero, fechaAsiento: x.fechaAsiento }, leeUnaVez, { propia: !!antes, exacta: true, entryId: x.entryId, antes: () => poner(pedida) }).catch(async (err: unknown) => {
      // Rechazada a la primera: no está en ERP10, y el día no se queda sujeto por ella (si no hay otra, se puede rehacer).
      const n = lista.indexOf(pedida)
      if (!antes && n >= 0 && rechazada(err)) { lista.splice(n, 1); await p.poner(v.id, { partes: lista.length ? [...lista] : null }) }
      throw err
    })
    if ('duda' in r) throw new Error(`La factura ${x.numero} de ese día ya está en ERP10 (serie ${r.duda.serie}, asiento ${r.duda.documento}) y no la ha metido Sumied: no se mete otra vez ni sigue el día. Míralo en ERP10.`)
    hecha = { ...pedida, ejercicio: r.ejercicio, serie: r.serie, documento: r.documento }
    await poner(hecha)
    }
    // Una devolución se lee de vuelta, una vez, y se apunta en ella cómo está: si luego se corta el día, al volver se sabe.
    if (x.clase === 'devolucion' && !hecha.leida) {
      const suMal = await rectificativaMal(fds[i], x.numero, hecha, p)
      hecha = { ...hecha, leida: true, ...(suMal ? { mal: suMal } : {}) }
      await poner(hecha)
    }
    mal ??= hecha.mal ?? null
    if (mal) alMal(mal)
    hechas.push(hecha)
  }
  return hechas
}
type ParteHecha = ParteEnviada & { ejercicio: string; serie: string; documento: number }
/** El mismo ERP10, con cada mes de facturas leído una sola vez. Solo para facturaEnErp10: de un cliente de verdad, `...` no copia sus métodos. */
function conMeses(erp10: PuertoEscribir['erp10'], meses: Map<string, Promise<Record<string, unknown>[]>>): PuertoEscribir['erp10'] {
  return {
    ...erp10,
    altaFactura: (fd) => erp10.altaFactura(fd),
    facturasDelMes: (m) => { const ya = meses.get(m) ?? erp10.facturasDelMes(m); meses.set(m, ya); return ya },
  }
}

/**
 * X10e · Saca un día del TPV a ERP10: su factura del día y su cobro, con las mismas protecciones.
 *   · R16b · Un día repartido, con todas las facturas de su libro de IVA (sacarPartes) en vez de una; el número del envío es el
 *     de la primera, y todas van en `partes`. Lo que la factura del día lleva a gasto, en su asiento, como el cobro de abajo.
 *   · Un día de UN solo asiento (los de antes del R07): un solo envío para los dos. Se coge el asiento, se busca o se
 *     escribe la factura, después el cobro, y solo entonces queda «en ERP10» con los dos números (el del cobro, en
 *     cobro_serie y cobro_documento). Otro clic a la vez lo ve «en marcha»; si se corta a la mitad, al volver la
 *     búsqueda enlaza lo que ya entró, sin escribirlo otra vez.
 *   · Un día de DOS asientos (R07): la factura con su envío y, solo si ha entrado, el cobro con el suyo (sacarAsiento).
 * Los dos envíos, con la marca del día: «el primer día de cada sociedad sale solo» va aparte de emitidas y asientos.
 */
export async function sacarDia(x: DiaParaApi, cobro: { api: AsientoParaApi; aparte: boolean }, cuentasNuevas: readonly CuentaNueva[], p: PuertoEscribir): Promise<Resultado[]> {
  const base = { entryId: x.entryId, numero: x.numero, clase: 'dia' as const }
  const partes = x.partes ?? null
  const fds: Record<string, unknown>[] = []
  for (const h of partes ? partes.map((q) => facturaParteErp10(q, { hoy: p.hoy })) : [facturaDiaErp10(x, { hoy: p.hoy })]) {
    if ('porque' in h) return [{ ...base, estado: 'no_pudo', porque: h.porque, noSale: true }]
    fds.push(h.factura)
  }
  const hg = x.gasto ? asientoErp10(x.gasto) : null
  if (hg && 'porque' in hg) return [{ ...base, estado: 'no_pudo', porque: `Sus invitaciones: ${hg.porque}`, noSale: true }]
  const hc = asientoErp10(cobro.api)
  if ('porque' in hc) return [{ ...base, estado: 'no_pudo', porque: `Su cobro: ${hc.porque}`, noSale: true }]
  if (!p.erp10.apuntesDelMes || !p.erp10.altaApunte) return [{ ...base, estado: 'no_pudo', porque: 'Esta conexión no sabe escribir asientos, y el cobro del día es uno.' }]
  const conCobro = (r: Resultado) => (cobro.aparte && (r.estado === 'en_erp10' || r.estado === 'ya_estaba')
    ? sacarAsiento(cobro.api, cuentasNuevas, p, { dia: true }).then((c) => [r, { ...c, cobroDe: x.entryId, ...(c.porque && c.estado !== 'en_erp10' ? { porque: `Su cobro: ${c.porque}` } : {}) }])
    : Promise.resolve([r]))

  const t = await p.tomar(x.entryId, 'emitida')
  const v = t.envio
  if (!t.tomado) {
    if (v.estado === 'en_erp10') {
      return conCobro({ ...base, estado: 'ya_estaba', ejercicio: v.erp10_ejercicio ?? undefined, serie: v.erp10_serie ?? undefined, documento: v.erp10_documento ?? undefined, enlazada: v.enlazada, pdf: null, sinApuntar: !v.lote_id,
        ...(v.cobro_documento ? { cobro: { serie: v.cobro_serie ?? '', documento: v.cobro_documento, enlazado: false } } : {}) })
    }
    if (v.estado === 'duda') return [{ ...base, estado: 'duda', porque: v.motivo ?? undefined, ...(v.duda ? { duda: v.duda } : {}) }]
    return [{ ...base, estado: 'en_marcha', porque: 'Otro envío lo está metiendo en ERP10 ahora mismo (otra pestaña u otro clic). Espera un momento y vuelve a mirar.' }]
  }
  // R16b · Un día que se empezó por partes no puede acabar como una sola factura.
  if (v.partes?.length && !partes) {
    const porque = 'Parte de las facturas de este día ya está en ERP10, y ahora el día llega como una sola: no se manda. Míralo en ERP10.'
    await p.poner(v.id, { estado: 'no_pudo', motivo: porque, dia: true })
    return [{ ...base, estado: 'no_pudo', porque }]
  }
  // El asiento que va con la factura en el mismo envío: el cobro de un día de un solo asiento, o lo que el día lleva a gasto.
  const suyo = cobro.aparte ? hg?.apunte ?? null : hc.apunte
  let f: EnErp10, c: EnErp10 | null = null, mal = null as string | null
  try {
    await altasDeCuentas([...(partes ?? [x]).flatMap((q) => [q.cliente, ...q.ingresos.map((g) => g.cuenta)]), ...((suyo?.Detalles ?? []) as { Cuenta: string }[]).map((l) => l.Cuenta)], cuentasNuevas, p)
    if (partes) {
      const hechas = await sacarPartes(partes, fds, v, p, (t) => { mal = t })
      f = { ...hechas[0], enlazada: false }
    } else {
      const rf = await facturaEnErp10(fds[0], { clase: 'emitida', numero: x.numero, fechaAsiento: x.fechaAsiento }, p, delEnvio(v, p)).catch(async (err: unknown) => {
        if (!v.alta_pedida_en && rechazada(err)) await p.poner(v.id, { alta_pedida_en: null })
        throw err
      })
      if ('duda' in rf) return [await enDuda(v.id, base, rf.duda, p, { dia: true })]
      f = rf
    }
    if (suyo) {
      const rc = await apunteEnErp10(suyo, x.entryId, p, v.decision === 'otro', delEnvio(v, p))
      if ('duda' in rc) {
        // R16b · Con las facturas del día ya dentro no hay duda que resolver en la pantalla («es la misma» es para una factura).
        if (partes) throw new Error(`En ERP10 ya hay un asiento (serie ${rc.duda.serie}, ${rc.duda.documento}) como el de las invitaciones de ese día, y no lo ha metido Sumied. Si es el mismo, bórralo allí y vuelve a sacar el día.`)
        return [await enDuda(v.id, base, rc.duda, p, { dia: true })]
      }
      c = rc
    }
  } catch (err) {
    const porque = mensaje(err)
    await p.poner(v.id, { estado: 'no_pudo', motivo: porque, dia: true })
    return [{ ...base, estado: 'no_pudo', porque, ...(mal ? { pararRectificativas: true, porque: `${porque} Y además: ${mal}` } : {}) }]
  }
  await p.poner(v.id, { estado: 'en_erp10', erp10_ejercicio: f.ejercicio, erp10_serie: f.serie, erp10_documento: f.documento, enlazada: f.enlazada, motivo: null, dia: true, ...(mal ? { por_mirar: mal } : {}),
    ...(c ? { cobro_serie: c.serie, cobro_documento: c.documento } : {}) })
  return conCobro({ ...base, estado: 'en_erp10', ejercicio: f.ejercicio, serie: f.serie, documento: f.documento, enlazada: f.enlazada, pdf: null, sinApuntar: true,
    ...(mal ? { porque: mal, pararRectificativas: true } : {}),
    ...(c ? { cobro: { serie: c.serie, documento: c.documento, enlazado: c.enlazada } } : {}) })
}

// ── X10e · Uno de lo que sale, sea lo que sea, y su partida del lote ────────────────

/** Lo que sale, tal como lo arma erp10DesdeLaBase (sin importar el tipo, para no cruzar las dos piezas). */
export type UnoQueSale =
  | { clase: 'recibida'; entryId: string; api: RecibidaParaApi; huella: string; pdf: { ruta: string; nombre: string } | null }
  | { clase: 'emitida'; entryId: string; api: EmitidaParaApi; huella: string; pdf: { ruta: string; nombre: string } | null }
  | { clase: 'asiento'; entryId: string; api: AsientoParaApi; huella: string; pdf: null }
  | { clase: 'dia'; entryId: string; api: DiaParaApi; huella: string; pdf: null; cobro: { entryId: string; api: AsientoParaApi; aparte: boolean; huella: string } }

/** Saca uno a ERP10 (el servidor y el simulado de las pruebas, la misma pieza). Un día puede dar dos resultados: su factura y su cobro. */
export async function sacarUno(x: UnoQueSale, cuentasNuevas: readonly CuentaNueva[], p: PuertoEscribir): Promise<Resultado[]> {
  if (x.clase === 'recibida') return [await sacarRecibida(x.api, cuentasNuevas, x.pdf, p)]
  if (x.clase === 'emitida') return [await sacarEmitida(x.api, cuentasNuevas, x.pdf, p)]
  if (x.clase === 'asiento') return [await sacarAsiento(x.api, cuentasNuevas, p)]
  return sacarDia(x.api, x.cobro, cuentasNuevas, p)
}

/**
 * Cómo se apunta cada resultado en la salida de Sumied: la misma partida que deja el Excel. La factura del día va
 * como «emitida» con la huella de su fila (y la del cobro, si va en el mismo asiento); el cobro aparte, como «asiento».
 */
export function partidasDeLoQueSale(salen: readonly UnoQueSale[]): Map<string, { clase: 'recibida' | 'emitida' | 'asiento'; huella: string }> {
  const m = new Map<string, { clase: 'recibida' | 'emitida' | 'asiento'; huella: string }>()
  for (const x of salen) {
    if (x.clase !== 'dia') { m.set(x.entryId, { clase: x.clase, huella: x.huella }); continue }
    m.set(x.entryId, { clase: 'emitida', huella: x.huella })
    if (x.cobro.aparte) m.set(x.cobro.entryId, { clase: 'asiento', huella: x.cobro.huella })
  }
  return m
}
