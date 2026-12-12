// supabase/functions/_shared/cegidBanco.ts
//
// Q10 · respuesta 7 (27/11) · LO COBRADO POR EL BANCO Y CON TARJETA, A CEGID. Regla de Julio: en noviembre se factura
// todo lo cobrado, por cualquier vía, en una sola factura por cliente, y nada se genera en Cegid hasta que el cuadre dé
// 0 €. Puro (sin red ni base): lo usan la pantalla («Facturas del mes») y el servidor (conta-cegid-mandar, que vuelve a
// comprobarlo todo, con las facturas de Cegid leídas en ese momento, antes de escribir).
//
// LAS REGLAS (Julio, 27/11):
//   1. Lo que paga un recibo de un mes que ya está facturado en Cegid (para ese cliente) no sale nunca: es el cobro de
//      una factura que ya existe.
//   2. Lo que paga un recibo de un mes sin factura va en la de noviembre, con el mes en la descripción («Cuota agosto
//      2026»).
//   3. El recargo es lo que pagó de verdad (lo cobrado menos sus recibos), como 0018 con el IVA incluido.
//      R23x (QBO, 01/12): salvo un recibo DEVUELTO (GoCardless «failed» o «charged_back»): una cuota devuelta no se factura
//      al devolverse; lo que la paga después se factura en el mes en que se cobra, aunque ese mes ya tenga factura.
//   4. Lo que no paga ningún recibo (transferencias sueltas, traspasos, la DEH, los «por confirmar») lo decide Julio en
//      la pantalla: «Paga una factura que ya existe», «Facturar con este concepto» o «No es un cobro». Con tarjeta, los
//      pagos que ató K (conta_banco_cobro_tarjeta) a un cliente con código: Julio elige el concepto. Los ya facturados
//      («factura_final» en el CRM) pagan una factura que ya existe.
// El cuadre: lo cobrado en el mes por cada vía = lo mandado + lo que paga facturas que ya existen + lo que no es cobro.

import { baseConRetencion, baseDelCobro, cobradoAlCerrar, proponerConcepto, conceptoAprobado, mesDelCobro, conceptoDeCodigo, CONCEPTOS_CEGID, palabrasNombre, TABLA_QBO, type CobroParaMandar, type LineaIncidencia, type TablaConceptos } from './cegidMandar.ts'
import { cifrasDeLineas } from './factura/partirCobro.ts'
import { fraseFacturas } from './cobro/porBanco.ts'

/**
 * Respuesta 8 (Julio, 27/11) · Las vías del banco que no son cobros de un cliente: «otra» (Uber, Decathlon, descuentos,
 * la DEH…: devoluciones y abonos de tarjeta). No salen en la lista de Julio ni cuentan en el cuadre de facturación.
 */
export const VIAS_QUE_NO_SON_COBRO: readonly string[] = ['otra']
export const esCobroDeCliente = (via: string) => !VIAS_QUE_NO_SON_COBRO.includes(via)

export interface ReciboBanco { gcId: string; importe: number; fecha: string; texto: string | null; elegido: string | null
  /** R21t · El «Texto en la factura» elegido con su concepto (conta_cegid_concepto_elegido.texto_factura), si lo tiene. */
  textoFactura?: string | null
  /** R23x · El recibo salió devuelto en GoCardless (failed o charged_back): lo que lo paga se factura en el mes del cobro. */
  devuelto?: boolean }
/** R23x · Los estados de GoCardless de un recibo que salió devuelto. */
export const ESTADOS_DEVUELTO: readonly string[] = ['failed', 'charged_back']
/** R23x · El motivo, en palabras de oficina, de facturar el pago de una cuota devuelta. */
export const MOTIVO_DEVUELTA = 'Pago de una cuota devuelta: se factura en el mes en que se cobra.'
export type QueDecide = 'paga_factura' | 'facturar' | 'no_es_cobro' | 'suplido_recibido' | 'simplificada'
export interface DecisionBanco { decision: QueDecide; concepto: string | null; cliente: number | null; texto: string | null; quien: string | null; at: string | null
  /** La factura de Cegid que paga («1/2745»), si se sabe. */
  factura?: string | null
  /**
   * R23l · Lo que va a facturas que ya existen, factura a factura y cuánto a cada una (conta_banco_decision_parte): un
   * cobro que paga varias («1/2534» y «3/123»), o que paga una a cuenta y el resto se factura nuevo.
   */
  partes?: readonly ParteDecision[] | null
  /**
   * R23m · Una decisión de facturar con varias líneas (conta_banco_decision_linea): cada una con su concepto de Cegid (y su
   * serie), su texto y sus céntimos. Suman lo cobrado menos lo que paga facturas que ya existen.
   */
  lineas?: readonly LineaDecision[] | null
  /** R23m · Un suplido recibido: la 555 a la que va («55500024») y a nombre de quién. */
  cuenta?: string | null
  titular?: string | null
  /** R23n · Una factura simplificada (serie S, sin destinatario): la nota interna de QBO sobre quién pagó (no sale en la factura). */
  nota?: string | null }
/**
 * R23m · Una línea de una decisión de facturar: la 1 lleva la clave del cobro; las demás, «<clave>:l<n>».
 * A09 · Partida como Cegid («Repartir»): con su cantidad, su precio (hasta 4 decimales) y si lleva retención; `cent` es su
 * parte de lo cobrado (importe + IVA − retención, partirCobro.ts). Sin cantidad ni precio, como antes (el IVA dentro de `cent`).
 */
export interface LineaDecision { n: number; concepto: string; texto: string | null; cent: number; cantidad?: number | null; precio?: number | null; retencion?: boolean | null }
/** R23l · Lo que un cobro paga de una factura que ya existe: su número («1/2515») y cuánto, en céntimos. */
export interface ParteDecision { factura: string; cent: number }
export interface CobroBanco {
  /** «mov:<movimiento>» (banco) o «tpv:<cuándo>|<importe>» (un pago con tarjeta). */
  clave: string
  tipo: 'banco' | 'tarjeta'
  movementId: string | null
  /** AAAA-MM-DD */
  fecha: string
  importe: number
  /** La vía del banco (transferencia, traspaso, otra) o «tarjeta». */
  via: string
  /** El estado de conta_banco_cobro o de conta_banco_cobro_tarjeta. */
  estado: string
  /** Lo que dice el banco (o el porqué de K, en un pago con tarjeta). */
  texto: string | null
  /** El código de Cegid de su ficha (null: sin ficha o sin código). */
  codigo: number | null
  recibos: ReciboBanco[]
  /** Tarjeta: la etapa del CRM y lo que falta para facturarlo. */
  etapa?: string | null
  falta?: string | null
  decision: DecisionBanco | null
  /**
   * K14f · Las facturas ya hechas que paga (conta_banco_cobro.paga_facturas, «2026/1/2746»): el cobro paga esa factura y no
   * se hace otra. Lo dice el motor de lo cobrado por el banco; una decisión de una persona manda sobre esto.
   */
  pagaFacturas?: readonly string[] | null
}
export type EstadoBanco = 'listo' | 'ya_mandado' | 'paga_factura' | 'no_es_cobro' | 'suplido_recibido' | 'simplificada' | 'para_julio' | 'espera' | 'parar'
export interface LineaBanco extends LineaIncidencia { clave: string; parte: 'recibo' | 'recargo' | 'decision'; reciboGcId: string | null }
export interface PlanCobro {
  cobro: CobroBanco
  estado: EstadoBanco
  cliente: number | null
  lineas: LineaBanco[]
  porque: string
  /** Lo que paga facturas que ya existen (recibos de meses facturados, o todo) y lo que no es cobro, en céntimos. */
  pagaFacturaCent: number
  noCobroCent: number
  /** R23m · Lo que es un suplido recibido (va a la 555; ni factura ni pago de factura), en céntimos. */
  suplidoRecibidoCent: number
  /** R23n · Lo que va en una factura simplificada (serie S, la emite Sumied; no va a Cegid), en céntimos. */
  simplificadaCent: number
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-08» → «agosto 2026». */
export const nombreMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1] ?? m.slice(5, 7)} ${m.slice(0, 4)}`
const eur = (c: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c / 100)} €`
const cent = (n: number) => Math.round(n * 100)
/** La clave de un pago con tarjeta: su momento (ISO, en UTC, sin milisegundos) y su importe. */
export const claveTarjeta = (pagadoEn: string, importe: number) => `tpv:${new Date(pagadoEn).toISOString().replace('.000Z', 'Z')}|${Number(importe).toFixed(2)}`

/**
 * El plan de un cobro del banco o de tarjeta: qué incidencias lleva, o por qué no sale. `facturado(cliente, mes)` dice
 * si ese cliente tiene factura en Cegid de ese mes (AAAA-MM); `vivas`, las claves ya mandadas (conta_cegid_incidencia
 * mandando, mandada o facturada).
 */
export function planCobro(mes: string, c: CobroBanco, facturado: (cliente: number, mes: string) => boolean, vivas: ReadonlySet<string>,
  /** A09 · Los conceptos de la empresa (para las líneas partidas, con su retención); sin decir, los de QBO. */
  tabla: TablaConceptos = TABLA_QBO): PlanCobro {
  const total = cent(c.importe)
  const base = { cobro: c, cliente: c.codigo, lineas: [] as LineaBanco[], pagaFacturaCent: 0, noCobroCent: 0, suplidoRecibidoCent: 0, simplificadaCent: 0 }
  const parar = (porque: string): PlanCobro => ({ ...base, estado: 'parar', porque })
  const linea = (clave: string, parte: LineaBanco['parte'], reciboGcId: string | null, codigo: string, texto: string, totalCent: number): LineaBanco | string => {
    const concepto = conceptoDeCodigo(codigo, tabla)
    if (!concepto) return `el concepto ${codigo} no es un código de Cegid`
    // A09 · En una empresa que retiene (la autónoma), la retención de su concepto según lo cobrado, igual que GoCardless (A01/A03):
    // 63,60 € de asesoría → base 60,00 + IVA 12,60 − retención 9,00. Sin retener, como siempre (al 21 %).
    if (tabla.retiene) {
      const r = baseConRetencion(totalCent, concepto)
      if (!r.ok) return r.motivo.replace(/\.$/, '')
      return { clave, parte, reciboGcId, gcId: clave, concepto, texto: texto.replace(/\s+/g, ' ').trim(), fecha: c.fecha, baseCent: r.baseCent, totalCent,
        ...(r.retencionCent ? { retencionCent: r.retencionCent } : {}) }
    }
    const b = baseDelCobro(totalCent)
    if (b === null) return `ninguna base al 21 % da ${eur(totalCent)}`
    return { clave, parte, reciboGcId, gcId: clave, concepto, texto: texto.replace(/\s+/g, ' ').trim(), fecha: c.fecha, baseCent: b, totalCent }
  }
  const cerrar = (lineas: LineaBanco[], cliente: number | null, extra: Partial<PlanCobro> = {}, porque = ''): PlanCobro => {
    const quedan = lineas.filter((l) => !vivas.has(l.clave))
    if (lineas.length && !quedan.length) return { ...base, ...extra, cliente, lineas, estado: 'ya_mandado', porque: 'Ya está mandado a Cegid.' }
    return { ...base, ...extra, cliente, lineas: quedan, estado: 'listo', porque: porque || (quedan.length < lineas.length ? `Falta mandar ${quedan.length} de ${lineas.length} líneas.` : '') }
  }

  // Lo que decidió Julio manda sobre todo lo demás.
  const d = c.decision
  if (d) {
    const quien = d.quien ? ` (${d.quien}${d.at ? `, ${d.at.slice(8, 10)}/${d.at.slice(5, 7)}` : ''})` : ''
    // Respuesta 9 · El cliente que dice la decisión (QBO: «es el 718, no el 1014») manda sobre el de la ficha.
    // R23l · Lo que va a facturas que ya existen, factura a factura.
    const partes = (d.partes ?? []).filter((p) => p.cent > 0)
    const partesCent = partes.reduce((t, p) => t + p.cent, 0)
    const lista = partes.map((p) => `${p.factura} (${eur(p.cent)})`).join(' y ')
    if (d.decision === 'paga_factura') {
      if (partes.length && partesCent !== total) return parar(`Lo que paga de cada factura (${lista}) suma ${eur(partesCent)} y el cobro es de ${eur(total)}.`)
      const que = partes.length > 1 ? `Paga las facturas ${lista}, que ya existen` : partes.length ? `Paga la factura ${partes[0].factura}, que ya existe`
        : d.factura ? `Paga la factura ${d.factura}, que ya existe` : 'Paga una factura que ya existe'
      return { ...base, cliente: d.cliente ?? c.codigo, estado: 'paga_factura', porque: `${que}${quien}.`, pagaFacturaCent: total }
    }
    if (d.decision === 'no_es_cobro') return { ...base, estado: 'no_es_cobro', porque: `No es un cobro${quien}.`, noCobroCent: total }
    if (d.decision === 'suplido_recibido') {
      return { ...base, cliente: null, estado: 'suplido_recibido', suplidoRecibidoCent: total,
        porque: `Suplido recibido: no se factura; va a la ${d.cuenta ?? '555'}${d.titular ? ` de ${d.titular}` : ''}${quien}.` }
    }
    // R23n · Una factura simplificada (serie S, sin destinatario): la emite Sumied; no va a Cegid.
    if (d.decision === 'simplificada') {
      return { ...base, cliente: null, estado: 'simplificada', simplificadaCent: total,
        porque: `Factura simplificada (serie S, sin destinatario)${d.texto ? `: «${d.texto}»` : ''}; la emite Sumied, no va a Cegid${quien}.` }
    }
    if (!d.cliente || !d.concepto) return parar('La decisión de facturar no tiene cliente o concepto.')
    if (partesCent >= total) return parar(`Lo que paga de facturas que ya existen (${lista}) es todo el cobro: no queda nada que facturar.`)
    // R23m · Con varias líneas: cada una con su concepto y sus céntimos, que suman lo que queda por facturar.
    const ds = [...(d.lineas ?? [])].sort((a, b) => a.n - b.n)
    // A09 · Partida como Cegid: cada línea con su cantidad, su precio y su retención; base e IVA como los calcula Cegid
    // (partirCobro.ts) y base + IVA − retención = lo que queda por facturar, al céntimo.
    if (ds.some((x) => x.precio != null)) {
      if (!ds.every((x) => x.precio != null && x.cantidad != null)) return parar('Unas líneas llevan cantidad y precio y otras no: vuelve a repartirlo.')
      const cf = cifrasDeLineas(ds.map((x) => ({ concepto: x.concepto, texto: x.texto, cantidad: Number(x.cantidad), precio: Number(x.precio), retencion: x.retencion === true })), tabla.retiene)
      if (!cf.ok) return parar(cf.frase)
      if (cf.totalCent !== total - partesCent) return parar(`Las líneas dan ${eur(cf.totalCent)} (base ${eur(cf.baseCent)} + IVA ${eur(cf.ivaCent)}${cf.retencionCent ? ` − retención ${eur(cf.retencionCent)}` : ''}) y lo que queda por facturar es ${eur(total - partesCent)}.`)
      const ls: LineaBanco[] = []
      for (const [i, x] of ds.entries()) {
        const y = cf.lineas[i]
        const concepto = conceptoDeCodigo(x.concepto, tabla)
        if (!concepto) return parar(`La línea ${x.n}: el concepto ${x.concepto} no es un código de Cegid.`)
        if (y.retencion && concepto.retencion === 'no') return parar(`La línea ${x.n}: el concepto ${concepto.codigo} (${concepto.nombre}) nunca lleva retención.`)
        // Lo guardado (cent) tiene que ser lo que da el cálculo: si no, lo partido es de otras cifras.
        if (x.cent !== y.totalCent) return parar(`La línea ${x.n} guarda ${eur(x.cent)} y con su cantidad y su precio le tocan ${eur(y.totalCent)}: vuelve a repartirlo.`)
        ls.push({ clave: x.n === 1 ? c.clave : `${c.clave}:l${x.n}`, parte: 'decision', reciboGcId: null, gcId: x.n === 1 ? c.clave : `${c.clave}:l${x.n}`, concepto,
          texto: (x.texto || concepto.nombre).replace(/\s+/g, ' ').trim(), fecha: c.fecha, baseCent: y.importeCent, totalCent: y.totalCent,
          cantidad: y.cantidad, precio: y.precio, ivaCent: y.ivaCent, ...(y.retencionCent ? { retencionCent: y.retencionCent } : {}) })
      }
      return cerrar(ls, d.cliente, { pagaFacturaCent: partesCent },
        `Se factura en ${ls.length} líneas, como Cegid: base ${eur(cf.baseCent)} + IVA ${eur(cf.ivaCent)}${cf.retencionCent ? ` − retención ${eur(cf.retencionCent)}` : ''} = ${eur(cf.totalCent)}${partes.length ? `; ${eur(partesCent)} pagan ${partes.length > 1 ? 'las facturas' : 'la factura'} ${lista}` : ''}${quien}.`)
    }
    if (ds.length) {
      const suma = ds.reduce((t, x) => t + x.cent, 0)
      if (suma !== total - partesCent) return parar(`Las líneas suman ${eur(suma)} y lo que queda por facturar es ${eur(total - partesCent)}.`)
      const ls: LineaBanco[] = []
      for (const x of ds) {
        const l = linea(x.n === 1 ? c.clave : `${c.clave}:l${x.n}`, 'decision', null, x.concepto, x.texto || conceptoDeCodigo(x.concepto, tabla)?.nombre || x.concepto, x.cent)
        if (typeof l === 'string') return parar(`La línea ${x.n}: ${l}.`)
        ls.push(l)
      }
      return cerrar(ls, d.cliente, { pagaFacturaCent: partesCent },
        `Se factura en ${ls.length} líneas${partes.length ? `; ${eur(partesCent)} pagan ${partes.length > 1 ? 'las facturas' : 'la factura'} ${lista}, que ya ${partes.length > 1 ? 'existen' : 'existe'}` : ''}${quien}.`)
    }
    const l = linea(c.clave, 'decision', null, d.concepto, d.texto || conceptoDeCodigo(d.concepto, tabla)?.nombre || d.concepto, total - partesCent)
    if (typeof l === 'string') return parar(`No se puede facturar: ${l}.`)
    return cerrar([l], d.cliente, { pagaFacturaCent: partesCent },
      `Se factura con el concepto ${l.concepto.codigo}${partes.length ? `; ${eur(partesCent)} pagan ${partes.length > 1 ? 'las facturas' : 'la factura'} ${lista}, que ya ${partes.length > 1 ? 'existen' : 'existe'}` : ''}${quien}.`)
  }

  // K14f · El cobro paga una factura ya hecha (en Sumied o en ERP10): no sale nunca otra. Se factura lo que se cobra, y
  // esto ya está facturado.
  if (c.tipo === 'banco' && c.pagaFacturas?.length) {
    return { ...base, estado: 'paga_factura', porque: `${fraseFacturas(c.pagaFacturas)}, que ya ${c.pagaFacturas.length > 1 ? 'existen' : 'existe'}: no se vuelve a facturar.`, pagaFacturaCent: total }
  }

  if (c.tipo === 'tarjeta') {
    if (c.etapa === 'factura_final') return { ...base, estado: 'paga_factura', porque: 'Ya facturado en Cegid (el CRM lo da por facturado): paga una factura que ya existe.', pagaFacturaCent: total }
    if (c.estado !== 'casado') return { ...base, estado: 'espera', porque: `Aún no está atado a su cliente: ${c.texto ?? 'lo ata K'}.` }
    if (c.falta) return { ...base, estado: 'espera', porque: `Falta algo para facturarlo: ${c.falta}.` }
    if (c.codigo === null) return { ...base, estado: 'espera', porque: 'Su ficha aún no tiene código de Cegid.' }
    return { ...base, estado: 'para_julio', porque: 'Pagado con tarjeta: elige con qué concepto se factura.' }
  }

  if (c.estado !== 'casado') return { ...base, estado: 'para_julio', porque: 'Su cliente está por confirmar: decide qué es.' }
  if (!c.recibos.length) return { ...base, estado: 'para_julio', porque: 'No paga ningún recibo: decide qué es.' }
  if (c.codigo === null) return parar('Su ficha no tiene código de Cegid.')
  const lineas: LineaBanco[] = []
  const facturados: string[] = []
  const devueltos: string[] = []
  let pagaFacturaCent = 0
  for (const r of [...c.recibos].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.gcId.localeCompare(b.gcId))) {
    const m = r.fecha.slice(0, 7)
    // R23x · Un recibo devuelto no se facturó al devolverse: su pago va en la factura de este mes, aunque su mes la tenga.
    if (!r.devuelto && facturado(c.codigo, m)) { facturados.push(nombreMes(m)); pagaFacturaCent += cent(r.importe); continue }
    if (r.devuelto) devueltos.push(nombreMes(m))
    const concepto = r.elegido ? conceptoDeCodigo(r.elegido, tabla) : conceptoAprobado(r.texto, tabla)
    if (!concepto) return parar(`El recibo de ${nombreMes(m)} es de una cuota fuera de la tabla aprobada («${r.texto ?? 'sin texto'}»): elige su concepto en «Facturas del mes».`)
    const texto = `${r.texto ?? concepto.nombre}${r.devuelto ? ` · Cuota devuelta de ${nombreMes(m)}` : m < mes ? ` · Cuota ${nombreMes(m)}` : ''}`
    const l = linea(r.gcId, 'recibo', r.gcId, concepto.codigo, texto, cent(r.importe))
    if (typeof l === 'string') return parar(`El recibo de ${nombreMes(m)}: ${l}.`)
    // R21t · Con su concepto elegido a mano y su «Texto en la factura», la línea lleva ese texto (en Sumied y en ERP10).
    lineas.push(r.elegido && r.textoFactura?.trim() ? { ...l, textoFactura: r.textoFactura.trim() } : l)
  }
  const recargoCent = total - c.recibos.reduce((t, r) => t + cent(r.importe), 0)
  if (recargoCent < 0) return parar(`Cobró ${eur(total)} y sus recibos suman más: míralo.`)
  const yaFacturado = facturados.length ? `Los recibos de ${[...new Set(facturados)].join(', ')} ya están facturados en Cegid: no salen (regla 1).` : ''
  if (!lineas.length) return { ...base, estado: 'paga_factura', porque: `${yaFacturado} Paga una factura que ya existe${recargoCent ? `, con su recargo de ${eur(recargoCent)}` : ''}.`.trim(), pagaFacturaCent: total }
  if (recargoCent > 0) {
    // A09 · El recargo con el concepto de la empresa (0018 en QBO; el suyo, 0013, en la autónoma).
    const rc = tabla.retiene ? proponerConcepto('RECARGO', tabla) ?? CONCEPTOS_CEGID['0018'] : CONCEPTOS_CEGID['0018']
    const l = linea(`${c.clave}:recargo`, 'recargo', null, rc.codigo, rc.nombre, recargoCent)
    if (typeof l === 'string') return parar(`El recargo: ${l}.`)
    lineas.push(l)
  }
  const devuelta = devueltos.length ? `${MOTIVO_DEVUELTA.replace(/\.$/, '')} (${devueltos.length > 1 ? 'los recibos' : 'el recibo'} de ${[...new Set(devueltos)].join(', ')}).` : ''
  return cerrar(lineas, c.codigo, { pagaFacturaCent }, [yaFacturado, devuelta].filter(Boolean).join(' '))
}

// ── Respuesta 7 · ¿Paga una factura que ya existe? El cruce con las facturas de Cegid ─────────────

/** Una factura de Cegid (lo leído: conta_cegid_factura), con el nombre de su cliente. */
export interface FacturaParaCruce { ejercicio: number; serie: string; codigo: number; cliente: number | null; total: number | null; nombre: string | null }
export interface PropuestaFactura { factura: string; cliente: number | null; totalCent: number; por: 'numero' | 'cliente' | 'nombre' | 'importe'; frase: string }
const POR: Record<PropuestaFactura['por'], string> = { numero: 'por su número en el concepto', cliente: 'por importe y por su cliente', nombre: 'por importe y por el nombre del que paga', importe: 'solo por importe: el concepto no dice quién paga' }

/**
 * Julio, 27/11: antes de que decida, cada cobro del banco sin recibo se cruza con las facturas de Cegid, por importe y por
 * el nombre del que paga; lo que encaja con UNA sola factura sale propuesto como «Paga una factura que ya existe», con su
 * número. En orden: el número de factura que trae el concepto («FRA-2026/1/274…», que el banco corta), el cliente de su
 * ficha, el nombre del que paga (dos palabras en común) y, si el concepto no trae ningún nombre, solo el importe. La API
 * de Cegid no dice si una factura está cobrada: es una propuesta, y la confirma Julio con el botón.
 */
export function proponerFactura(c: CobroBanco, facturas: readonly FacturaParaCruce[]): PropuestaFactura | null {
  if (c.tipo !== 'banco' || c.recibos.length) return null
  const t = cent(c.importe)
  const mismas = facturas.filter((f) => f.total != null && cent(f.total) === t)
  const una = (xs: readonly FacturaParaCruce[], por: PropuestaFactura['por']): PropuestaFactura | null => {
    if (xs.length !== 1) return null
    const f = xs[0], n = `${f.serie}/${f.codigo}`
    return { factura: n, cliente: f.cliente, totalCent: t, por, frase: `Propuesta: paga la factura ${n}${f.cliente != null ? ` del cliente ${f.cliente}` : ''}, de ${eur(t)} (${POR[por]}).` }
  }
  const ref = /FRA[\s.-]*(\d{4})\s*\/\s*([0-9A-Z]{1,5})\s*\/\s*(\d+)/i.exec(c.texto ?? '')
  if (ref) {
    const r = una(mismas.filter((f) => f.ejercicio === Number(ref[1]) && f.serie.toUpperCase() === ref[2].toUpperCase() && String(f.codigo).startsWith(ref[3])), 'numero')
    if (r) return r
  }
  if (c.codigo != null) { const r = una(mismas.filter((f) => f.cliente === c.codigo), 'cliente'); if (r) return r }
  const suyas = new Set(palabrasNombre((c.texto ?? '').replace(/^(TRANSFER INMEDIATA|TRANSF\. A SU FAVOR|TRASPASO)\b/i, '').replace(/\d+-/g, ' ')))
  for (const w of ['TRANSFER', 'INMEDIATA', 'TRANSF', 'FAVOR', 'TRASPASO', 'PAGO', 'PGO', 'MES', 'FRA']) suyas.delete(w)
  const conNombre = mismas.filter((f) => palabrasNombre(f.nombre).filter((w) => suyas.has(w)).length >= 2)
  { const r = una(conNombre, 'nombre'); if (r) return r }
  if (!/\p{L}{3,}/u.test([...suyas].join(' ')) || (c.via === 'traspaso' && !conNombre.length)) return una(mismas, 'importe')
  return null
}

// ── El cuadre por vía y cliente a cliente ─────────────────────────────────────

/** Las claves de las líneas que puede llevar un cobro del banco o con tarjeta: la suya, su recargo, sus recibos y sus líneas «:l2»…«:l9» (R23m). */
export const clavesDelCobro = (c: Pick<CobroBanco, 'clave' | 'recibos'>): string[] =>
  [c.clave, `${c.clave}:recargo`, ...c.recibos.map((r) => r.gcId), ...Array.from({ length: 8 }, (_, i) => `${c.clave}:l${i + 2}`)]
    .flatMap((k) => [k, `${k}:reparto`])

/** Lo mandado a Cegid (conta_cegid_incidencia viva): su clave (gc_cobro_id), su cliente y lo cobrado que lleva. */
export interface MandadaVia { clave: string; cliente: number; totalCent: number }
export interface FilaVia { via: string; cobradoCent: number; mandadoCent: number; pagaFacturaCent: number; noCobroCent: number; suplidoRecibidoCent: number
  /** R23n · Lo que va en facturas simplificadas (serie S, las emite Sumied). */
  simplificadaCent: number; diferenciaCent: number }
export interface FilaClienteCuadre { cliente: number; cobradoCent: number; mandadoCent: number; pagaFacturaCent: number; diferenciaCent: number }
export interface CuadreVias { vias: FilaVia[]; total: FilaVia; clientes: FilaClienteCuadre[]; sinCliente: { clave: string; cent: number; porque: string }[]; cuadra: boolean; frase: string }

/**
 * R23n · Por qué una línea viva (mandada a Cegid) no se factura, de su corrección «No se factura» (conta_factura_correccion):
 * ya estaba facturada (paga una factura que ya existe), es un suplido recibido (va a la 555) o no es un cliente (no es un
 * cobro de un cliente). Una línea así no cuenta como «mandado»: va a su fila.
 */
export type MotivoNoSeFactura = 'ya_facturado' | 'suplido_recibido' | 'no_es_cliente'

/**
 * El cuadre del mes: por cada vía, lo cobrado contra lo mandado + lo que paga facturas que ya existen + lo que no es
 * cobro; y cliente a cliente. `gc`, los cobros de GoCardless del mes; `planes`, los del banco y la tarjeta (los abonos
 * del TPV no cuentan: cuentan sus pagos, los que ya tienen abono); `mandadas`, lo vivo en Cegid; `noSeFactura`, la clave de
 * cada línea viva con «No se factura» y su motivo (R23n: cada una, en su fila; no en lo mandado).
 */
export function cuadreVias(mes: string, gc: readonly CobroParaMandar[], planes: readonly PlanCobro[], mandadas: readonly MandadaVia[],
  noSeFactura: ReadonlyMap<string, MotivoNoSeFactura> = new Map()): CuadreVias {
  const viva = new Map(mandadas.map((m) => [m.clave, m]))
  const porCliente = new Map<number, FilaClienteCuadre>()
  const cli = (n: number) => { const x = porCliente.get(n) ?? { cliente: n, cobradoCent: 0, mandadoCent: 0, pagaFacturaCent: 0, diferenciaCent: 0 }; porCliente.set(n, x); return x }
  const sinCliente: CuadreVias['sinCliente'] = []
  const filas = new Map<string, FilaVia>()
  const via = (v: string) => { const x = filas.get(v) ?? { via: v, cobradoCent: 0, mandadoCent: 0, pagaFacturaCent: 0, noCobroCent: 0, suplidoRecibidoCent: 0, simplificadaCent: 0, diferenciaCent: 0 }; filas.set(v, x); return x }
  /** Una línea viva, a su fila de la vía: lo mandado, o (con «No se factura») paga factura, no es cobro o suplido recibido. */
  const aLaVia = (f: FilaVia, k: string, m: MandadaVia) => {
    const q = noSeFactura.get(k)
    if (q === 'ya_facturado') f.pagaFacturaCent += m.totalCent
    else if (q === 'suplido_recibido') f.suplidoRecibidoCent += m.totalCent
    else if (q === 'no_es_cliente') f.noCobroCent += m.totalCent
    else f.mandadoCent += m.totalCent
  }
  /** Y a su cliente: lo mandado o lo que paga factura; lo que no es de su factura (suplido, no es cliente), fuera de su cobrado. */
  const alCliente = (o: FilaClienteCuadre, k: string, m: MandadaVia) => {
    const q = noSeFactura.get(k)
    if (q === 'ya_facturado') o.pagaFacturaCent += m.totalCent
    else if (q) o.cobradoCent -= m.totalCent
    else o.mandadoCent += m.totalCent
  }

  for (const c of gc) {
    // A08 · El mes de un cobro de GoCardless es mesDelCobro (A05): un cobro de antes pagado en una remesa del mes y sin
    // factura es cobrado de este mes, igual que en la relación del mes y en lo listo para añadir.
    // A31 · Con cómo estaba al cerrarse el mes: un cobro devuelto después sigue siendo cobrado de su mes.
    if (mesDelCobro(c) !== mes || !cobradoAlCerrar(c, mes)) continue
    // R23l · Un cobro repartido entre dos clientes (R23k) tiene dos líneas: la suya y la «:reparto» de la otra ficha. Lo
    // cobrado va al cliente de la suya y cada parte mandada, al suyo: así cada uno cuadra y el total también.
    const t = cent(c.importe), kr = `${c.gcId}:reparto`, m = viva.get(c.gcId), r = viva.get(kr)
    const f = via('GoCardless'); f.cobradoCent += t
    if (m) aLaVia(f, c.gcId, m)
    if (r) aLaVia(f, kr, r)
    const n = m?.cliente ?? r?.cliente ?? c.codigoCegid
    if (n != null) {
      const k = cli(n); k.cobradoCent += t; if (m) alCliente(k, c.gcId, m)
      if (r) { k.cobradoCent -= r.totalCent; const o = cli(r.cliente); o.cobradoCent += r.totalCent; alCliente(o, kr, r) }
    } else sinCliente.push({ clave: c.gcId, cent: t, porque: 'Cobro de GoCardless sin cliente de Cegid.' })
  }
  for (const p of planes) {
    const c = p.cobro
    if (c.fecha.slice(0, 7) !== mes || (c.tipo === 'tarjeta' && !c.movementId) || !esCobroDeCliente(c.via)) continue
    const t = cent(c.importe)
    const lineas = [...new Set(clavesDelCobro(c))].flatMap((k) => { const m = viva.get(k); return m ? [[k, m] as const] : [] })
    const f = via(c.tipo === 'tarjeta' ? 'Tarjeta' : 'Banco')
    const antes = { ...f }
    f.cobradoCent += t
    for (const [k, m] of lineas) aLaVia(f, k, m)
    f.pagaFacturaCent += p.pagaFacturaCent
    // Lo que el plan dice del cobro entero (no es cobro, suplido recibido, simplificada), solo de lo que no está ya en una línea:
    // un cobro con su línea corregida y su decisión diciendo lo mismo cuenta una vez.
    let resto = t - (f.mandadoCent - antes.mandadoCent) - (f.pagaFacturaCent - antes.pagaFacturaCent) - (f.noCobroCent - antes.noCobroCent) - (f.suplidoRecibidoCent - antes.suplidoRecibidoCent)
    const tomar = (x: number) => { const y = Math.max(0, Math.min(x, resto)); resto -= y; return y }
    f.noCobroCent += tomar(p.noCobroCent ?? 0); f.suplidoRecibidoCent += tomar(p.suplidoRecibidoCent ?? 0); f.simplificadaCent += tomar(p.simplificadaCent ?? 0)
    if (p.noCobroCent || p.suplidoRecibidoCent || p.simplificadaCent) continue
    const n = p.cliente ?? lineas.map(([, m]) => m.cliente).find((x) => x != null) ?? null
    if (n != null) {
      const k = cli(n); k.cobradoCent += t; k.pagaFacturaCent += p.pagaFacturaCent
      for (const [x, m] of lineas) {
        // R23l · Las partes repartidas a otro cliente («:reparto», R23k): lo cobrado y lo mandado de esa parte, al suyo.
        if (x.endsWith(':reparto') && m.cliente !== n) { k.cobradoCent -= m.totalCent; const o = cli(m.cliente); o.cobradoCent += m.totalCent; alCliente(o, x, m) }
        else alCliente(k, x, m)
      }
    } else {
      const fuera = lineas.reduce((s, [, m]) => s + m.totalCent, 0)
      sinCliente.push({ clave: c.clave, cent: t - fuera - p.pagaFacturaCent, porque: p.porque || 'Sin cliente.' })
    }
  }
  const vias = ['GoCardless', 'Banco', 'Tarjeta'].filter((v) => filas.has(v)).map((v) => filas.get(v)!)
  for (const f of vias) f.diferenciaCent = f.cobradoCent - f.mandadoCent - f.pagaFacturaCent - f.noCobroCent - f.suplidoRecibidoCent - f.simplificadaCent
  const total = vias.reduce<FilaVia>((t, f) => ({ via: 'Total', cobradoCent: t.cobradoCent + f.cobradoCent, mandadoCent: t.mandadoCent + f.mandadoCent,
    pagaFacturaCent: t.pagaFacturaCent + f.pagaFacturaCent, noCobroCent: t.noCobroCent + f.noCobroCent, suplidoRecibidoCent: t.suplidoRecibidoCent + f.suplidoRecibidoCent,
    simplificadaCent: t.simplificadaCent + f.simplificadaCent, diferenciaCent: t.diferenciaCent + f.diferenciaCent }),
  { via: 'Total', cobradoCent: 0, mandadoCent: 0, pagaFacturaCent: 0, noCobroCent: 0, suplidoRecibidoCent: 0, simplificadaCent: 0, diferenciaCent: 0 })
  const clientes = [...porCliente.values()].map((k) => ({ ...k, diferenciaCent: k.cobradoCent - k.mandadoCent - k.pagaFacturaCent }))
    .filter((k) => k.diferenciaCent !== 0).sort((a, b) => a.cliente - b.cliente)
  const cuadra = total.diferenciaCent === 0 && !clientes.length && sinCliente.every((x) => x.cent === 0)
  const frase = `Cobrado en ${nombreMes(mes)}: ${eur(total.cobradoCent)}. Mandado a Cegid ${eur(total.mandadoCent)}, paga facturas que ya existen ${eur(total.pagaFacturaCent)}, `
    + `no es cobro ${eur(total.noCobroCent)}${total.suplidoRecibidoCent ? `, suplidos recibidos ${eur(total.suplidoRecibidoCent)}` : ''}${total.simplificadaCent ? `, facturas simplificadas ${eur(total.simplificadaCent)}` : ''}. `
    + (cuadra ? 'Cuadra: 0,00 € de diferencia, cliente a cliente.' : `Diferencia: ${eur(total.diferenciaCent)}${clientes.length ? ` (${clientes.length} ${clientes.length === 1 ? 'cliente' : 'clientes'} con diferencia)` : ''}. Hasta que dé 0,00 €, no se genera nada en Cegid.`)
  return { vias, total, clientes, sinCliente: sinCliente.filter((x) => x.cent !== 0), cuadra, frase }
}
