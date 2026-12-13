// src/modules/conta/gestoria/r21/armar.ts
//
// R21 · «Facturar el mes» · de lo que ya calcula «Facturas del mes» (Q10) a lo que pinta el asistente. Puro. No hay motor
// nuevo: los cobros que salen o no (planMandar), el plan de cada cobro del banco y de la tarjeta (planCobro), la factura
// que paga (proponerFactura), el cuadre por vía (cuadreVias) y los clientes sin código de Cegid (codigosCegid y
// proponerAtado) son los de main. Aquí se ordenan en casos del paso 2, cada uno con sus botones; cada botón escribe donde
// escribe hoy «Facturas del mes» (atarFichaCegid, decidirBancoCegid, elegirConceptoCegid).
// Lo prueba tests/unit/modules/conta/r21/armar.test.ts.

import { CONCEPTOS_CEGID, proponerConcepto, TABLA_QBO, tipoNif, type NoSale, type PlanMandar, type PropuestaAtado, type TablaConceptos } from '../../../../../supabase/functions/_shared/cegidMandar'
import { cobradoAlCerrar, mesDelCobro } from '../../../../../supabase/functions/_shared/cegidMandar'
import { SUFIJO_REPARTO } from '../../../../../supabase/functions/_shared/repartoCobro'
import { clavesDelCobro, esCobroDeCliente, proponerFactura, type FacturaParaCruce, type PlanCobro } from '../../../../../supabase/functions/_shared/cegidBanco'
import { euros, mesLargo, type CasoEntrada, type PiezaDiferencia, type TipoCaso } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { LineaPartida } from '../../../../../supabase/functions/_shared/factura/partirCobro'
import { CONCEPTO_COMODIN, textoLimpio } from './textoFactura'

/** Lo que hace un botón de un caso (lo ejecuta la página con los servicios de hoy). */
export type Efecto =
  | { que: 'atar'; partyId: string; codigo: number; como: 'correo' | 'nombre' | 'a_mano' }
  | { que: 'atar_a_mano'; partyId: string }
  | { que: 'paga_factura'; clave: string; cliente: number | null; factura: string }
  | { que: 'facturar'; clave: string; cliente: number; concepto: string }
  | { que: 'facturar_a_mano'; clave: string; cliente: number | null; concepto: string | null }
  /**
   * R21t · `texto`: el «Texto en la factura» propuesto (el de GoCardless, legible: textoLimpio); lo que se escriba manda.
   * En «Otro concepto», `porDefecto`: el concepto ya elegido al abrirlo (el 0039 si no hay propuesta o la propuesta es el 0039).
   */
  | { que: 'concepto'; elegir: { que: 'cobro' | 'suscripcion'; gcId: string }; concepto: string; texto?: string }
  | { que: 'concepto_a_mano'; elegir: { que: 'cobro' | 'suscripcion'; gcId: string }; texto?: string; porDefecto?: string | null }
  | { que: 'dejar'; motivo: string }
  | { que: 'releer' }
  /** R23m · «Es un suplido recibido» (regla de QBO del 30/11): no se factura; va a la 555 de su titular. */
  | { que: 'suplido_recibido'; clave: string; titular: string | null }
  /** R23n · «Factura simplificada» (serie S, sin destinatario): el texto de su línea y una nota interna sobre quién pagó. */
  | { que: 'simplificada'; clave: string; texto: string | null }
  /**
   * A07 · «Está bien así, facturar»: la retención que da lo cobrado no es la de sus facturas de 2026 para ese servicio, y una
   * persona dice que está bien. Se confirma antes, con la base, la retención y el total.
   */
  | { que: 'aceptar_retencion'; gcId: string; con: boolean; baseCent: number; ivaCent: number; retencionCent: number; totalCent: number }
  /**
   * A09 · «Sí, como su factura de <mes>» o «Repartir a mano»: un cobro del banco que paga varios servicios del mismo cliente,
   * repartido en líneas (concepto, cantidad, precio y retención) que dan lo cobrado al céntimo como las calcula Cegid.
   */
  | { que: 'partir'; clave: string; cliente: number; lineas: LineaPartida[] }
  /** A09 · «No es un cobro» de un cobro del banco o con tarjeta (como en «Facturas del mes»: decisión «no_es_cobro»). */
  | { que: 'no_es_cobro'; clave: string }

export interface Accion { id: string; texto: string; principal: boolean; efecto: Efecto }
export interface CasoConBotones extends CasoEntrada { acciones: Accion[] }

const dia = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const VIA: Record<string, string> = { transferencia: 'por transferencia', traspaso: 'por traspaso', bizum: 'por Bizum', cajero: 'en el cajero', tarjeta: 'con tarjeta', otra: '' }
/** R23t · Lo que dice la tarjeta de un pago con tarjeta que el banco aún no ha abonado. */
export const ESPERANDO_AL_BANCO = 'Esperando a que el banco abone este pago con tarjeta. Cuando entre, se decide aquí.'
const DEJAR = (motivo: string): Accion => ({ id: 'dejar', texto: 'Dejar para después', principal: false, efecto: { que: 'dejar', motivo } })
/** R23m · Un cobro del banco o con tarjeta que es dinero adelantado para un trámite: va a la 555, no a una factura. */
const SUPLIDO = (clave: string, titular: string | null): Accion => ({ id: 'suplido', texto: 'Es un suplido recibido', principal: false, efecto: { que: 'suplido_recibido', clave, titular } })
/**
 * R23n · Un cobro del banco o con tarjeta (ya abonado) de hasta 400 € de quien no se sabe (o sin NIF): «Factura simplificada»,
 * serie S, sin destinatario. La emite Sumied, no va a Cegid.
 */
export const TOPE_SIMPLIFICADA_CENT = 40000
const SIMPLIFICADA = (c: PlanCobro['cobro'], t: number): Accion[] =>
  (c.tipo === 'tarjeta' && !c.movementId) || t > TOPE_SIMPLIFICADA_CENT ? []
    : [{ id: 'simplificada', texto: 'Factura simplificada', principal: false, efecto: { que: 'simplificada', clave: c.clave, texto: null } }]

export interface SinCodigoQ10 { partyId: string; nombre: string; nif: string | null; porque: string; propuestas: PropuestaAtado[]
  /** F3e · Lo que falta, ya dicho entero (con la fecha de la lista de ERP10 y qué hacer): se usa tal cual. */
  falta?: string }

export interface EntradaArmar {
  mes: string
  /** El plan de GoCardless (planMandar) y, por cobro, su ficha y cuánto. */
  plan: PlanMandar
  /** A08 · mesFactura: el mes en que se factura un cobro de antes (A05); sin él, el de su fecha (mesDelCobro). */
  cobrosGc: readonly { gcId: string; partyId: string | null; nombre: string | null; importe: number; fecha: string; estado: string; mesFactura?: string | null; devueltoEl?: string | null }[]
  /** Las fichas con cobro y sin código de Cegid, con lo que se propone (codigosCegid + proponerAtado, como en «Facturas del mes»). */
  sinCodigo: readonly SinCodigoQ10[]
  /** Las fichas sin NIF con cobro del mes (facturasDelMes · pendientes «sin_nif»). */
  sinNif: readonly { gcId: string; partyId: string; nombre: string; importe: number; fecha: string }[]
  /** Los clientes de Cegid a los que se manda algo (por código), con su NIF tal como está en Cegid. */
  clientesCegid: readonly { codigo: number; nombre: string | null; nif: string | null }[]
  /** El plan de cada cobro del banco y de la tarjeta (planCobro), y las facturas de Cegid para proponer cuál paga. */
  planesBanco: readonly PlanCobro[]
  facturasCegid: readonly FacturaParaCruce[]
  /** R21c · El nombre que tiene en GoCardless cada cobro (por gcId), para el cobro sin ficha. */
  nombresGc?: ReadonlyMap<string, string>
  /** A01 · Los conceptos de la empresa que se factura (sin decir: los de QBO). */
  tabla?: TablaConceptos
  /** F3b-2 · El nombre del despacho que factura (el de la empresa de la cuenta), para «se pregunta a …». Sin él, «la gestoría». */
  despacho?: string | null
}

// ── R21c · Lo que se le enseña a QBO: nombres, no números; el concepto del que paga, no el texto del banco en bruto ──

/** Palabras que el banco escribe con «**» en lugar de la tilde. */
const CON_TILDE = ['gestoría', 'autónomo', 'autónoma', 'préstamo', 'económico', 'económica', 'regularización', 'constitución', 'devolución', 'cotización',
  'liquidación', 'declaración', 'facturación', 'renovación', 'anotación', 'inscripción', 'tramitación', 'gestión', 'asesoría', 'nómina', 'nóminas',
  'trámite', 'trámites', 'jurídico', 'jurídica', 'según', 'también', 'más', 'compañía', 'día']
const TILDES: [RegExp, string][] = CON_TILDE.map((w) => [new RegExp(w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split('').map((ch, i) => {
  const orig = w[i]
  return orig !== ch ? '\\*\\*' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}).join(''), 'gi'), w])

/** Devuelve las tildes que el banco cambió por «**». Lo que no está en la lista se deja sin los asteriscos. */
export function arreglarTildes(t: string): string {
  let r = t
  for (const [re, w] of TILDES) r = r.replace(re, (m) => (m[0] === m[0].toUpperCase() && m[1] && m[1] === m[1].toUpperCase() ? w.toUpperCase() : m[0] === m[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w))
  return r.replace(/\*\*/g, '')
}

const BIC = /\b[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/
/** Del texto del banco, solo lo que escribió el que paga («baja autónomo»). Si no escribió nada, null. Con tarjeta, el texto es de Sumied (técnico): null. */
export function conceptoDelBanco(texto: string | null, via: string): string | null {
  if (!texto) return null
  if (via === 'tarjeta') return null
  const partes = texto.split(', ').map((x) => x.trim())
  if (partes.length < 2) return arreglarTildes(texto).trim() || null
  const nombre = partes.slice(1, -1).find((x) => /[a-zA-Z]/.test(x) && !/^\d/.test(x)) ?? ''
  const ultima = partes[partes.length - 1]
  if (!ultima || /ORIGEN:/i.test(ultima) || BIC.test(ultima) || /^[\d\s-]+$/.test(ultima)) return null
  const n = nombre.toLowerCase(), u = ultima.toLowerCase()
  if (partes.length > 2 && n && (u === n || u.startsWith(n) || n.startsWith(u))) return null
  const limpio = arreglarTildes(ultima).replace(/\s+/g, ' ').trim()
  return limpio || null
}

/** «Nombre (código)» con el nombre de su cliente de Cegid; si no hay nombre, «El cliente 122». */
export function quienEs(codigo: number | null, nombres: ReadonlyMap<number, string | null>): string | null {
  if (codigo == null) return null
  const n = nombres.get(codigo)
  return n ? `${n} (${codigo})` : `El cliente ${codigo}`
}

// ── R21c · Qué es cada euro del cuadre ───────────────────────────────────────────────────────────────────────────

export interface EntradaDiferencia {
  mes: string
  gc: readonly { gcId: string; estado: string; fecha: string; mesFactura?: string | null; devueltoEl?: string | null; importe: number; nombre: string | null; codigoCegid: number | null; partyId: string | null }[]
  planes: readonly PlanCobro[]
  /** Lo vivo en Cegid, por clave (gcId, «mov:…», «tpv:…», «…:recargo»). */
  mandadas: ReadonlyMap<string, number>
  /** Lo listo para mandar en la serie 1 (aún no mandado): los gcId. */
  porMandarGc: ReadonlySet<string>
  /** Lo listo para la serie 3 (Contasimple), por gcId: se manda después de la serie 1. */
  serie3: ReadonlyMap<string, number>
  /** Las claves de los pendientes del mes (casos dejados o fuera de lo mandado). */
  pendientes: readonly { clave: string }[]
  nombresGc?: ReadonlyMap<string, string>
  nombresCegid: ReadonlyMap<number, string | null>
}

/**
 * Cada cobro del mes, en una sola fila del cuadre: mandado, paga una factura, serie 3, pendiente o sin explicar. Usa los
 * mismos cobros que cuadreVias (los de GoCardless cobrados y los del banco y la tarjeta con abono), así que
 * cobrado − mandado − paga facturas − serie 3 − pendientes = la suma de lo sin explicar.
 */
export function explicarDiferencia(e: EntradaDiferencia): { despuesCent: number; pendientesCent: number; sinExplicar: PiezaDiferencia[] } {
  const claves = new Set(e.pendientes.map((p) => p.clave))
  const fichas = new Set([...claves].filter((k) => k.startsWith('ficha:')).map((k) => k.replace(/^ficha:(nif:)?/, '')))
  const cegid = new Set([...claves].filter((k) => k.startsWith('cegid:')).map((k) => Number(k.slice(6))))
  let despuesCent = 0, pendientesCent = 0
  const sinExplicar: PiezaDiferencia[] = []
  for (const c of e.gc) {
    // A08 · Los mismos cobros que cuadreVias: los del mes por mesDelCobro (un cobro de antes pagado en una remesa del mes, también).
    // A31 · Con cómo estaba al cerrarse el mes (cobradoAlCerrar), como cuadreVias.
    if (mesDelCobro(c) !== e.mes || !cobradoAlCerrar(c, e.mes)) continue
    const t = Math.round(c.importe * 100)
    // R23l · Con «Repartir un cobro entre dos clientes» (R23k), lo mandado de un cobro son sus dos partes: la suya y la
    // «:reparto» de la otra ficha. Lo cobrado por GoCardless es la suma de las dos.
    const m0 = e.mandadas.get(c.gcId), mr = e.mandadas.get(`${c.gcId}${SUFIJO_REPARTO}`)
    const m = m0 == null && mr == null ? undefined : (m0 ?? 0) + (mr ?? 0)
    const nombre = c.nombre ?? e.nombresGc?.get(c.gcId) ?? quienEs(c.codigoCegid, e.nombresCegid) ?? 'Un cobro de GoCardless'
    if (m != null) { if (m !== t) sinExplicar.push({ clave: c.gcId, texto: `${nombre}: lo mandado a Cegid no es lo cobrado por GoCardless`, cent: t - m }); continue }
    if (e.porMandarGc.has(c.gcId)) continue
    if (e.serie3.has(c.gcId)) { despuesCent += t; continue }
    if (claves.has(`gc:${c.gcId}`) || (c.partyId && fichas.has(c.partyId)) || (c.codigoCegid != null && cegid.has(c.codigoCegid))) { pendientesCent += t; continue }
    sinExplicar.push({ clave: c.gcId, texto: `${nombre}, GoCardless del ${dia(c.fecha)}`, cent: t })
  }
  for (const p of e.planes) {
    const c = p.cobro
    if (c.fecha.slice(0, 7) !== e.mes || (c.tipo === 'tarjeta' && !c.movementId) || !esCobroDeCliente(c.via)) continue
    if (p.noCobroCent || p.suplidoRecibidoCent || p.simplificadaCent) continue
    const t = Math.round(c.importe * 100)
    const ks = new Set(clavesDelCobro(c))
    const mandado = [...ks].reduce((s, k) => s + (e.mandadas.get(k) ?? 0), 0)
    const resto = t - mandado - p.pagaFacturaCent
    if (resto === 0) continue
    if (p.estado === 'listo' && mandado === 0) continue
    if (claves.has(c.clave)) { pendientesCent += resto; continue }
    const quien = quienEs(p.cliente ?? c.codigo, e.nombresCegid) ?? 'Sin cliente'
    sinExplicar.push({ clave: c.clave, texto: `${quien}, ${c.tipo === 'tarjeta' ? 'tarjeta' : 'banco'} del ${dia(c.fecha)}`, cent: resto })
  }
  return { despuesCent, pendientesCent, sinExplicar }
}

/** Los casos que Sumied no puede decidir solo, con sus botones. Lo decidido (en «Facturas del mes» o aquí) ya no llega. */
export function armarCasos(e: EntradaArmar): CasoConBotones[] {
  // F3b-2 · A quién se pregunta o se piden los datos: el despacho de la cuenta, no un nombre escrito a mano.
  const D = e.despacho?.trim() || 'la gestoría'
  const casos: CasoConBotones[] = []
  const nombresCegid = new Map(e.clientesCegid.map((c) => [c.codigo, c.nombre]))
  const cobrosDe = new Map<string, { cent: number; fecha: string }>()
  for (const c of e.cobrosGc) {
    if (!c.partyId || mesDelCobro(c) !== e.mes || !cobradoAlCerrar(c, e.mes)) continue
    const x = cobrosDe.get(c.partyId) ?? { cent: 0, fecha: c.fecha }
    x.cent += Math.round(c.importe * 100); if (c.fecha < x.fecha) x.fecha = c.fecha
    cobrosDe.set(c.partyId, x)
  }

  // Cliente sin unir a Cegid: la ficha cobra por GoCardless y no tiene código de cliente de Cegid.
  for (const f of e.sinCodigo) {
    const de = cobrosDe.get(f.partyId)
    if (!de) continue
    const p = f.propuestas[0] ?? null
    casos.push({ clave: `ficha:${f.partyId}`, tipo: 'sin_unir_cegid', cliente: f.nombre, importeCent: de.cent, fecha: de.fecha,
      frase: `GoCardless cobró ${euros(de.cent)} a ${f.nombre}, que no está unido a ningún cliente de Cegid.`,
      propuesta: p ? `unirlo al cliente ${p.codigo} de Cegid, «${p.nombre ?? p.codigo}» (${p.por === 'correo' ? 'mismo correo' : 'mismo nombre'}).` : null,
      falta: p ? null : f.falta ?? `${f.porque} Busca su cliente de Cegid; si no tiene, se pide a ${D} que lo cree.`, decidido: false,
      acciones: [
        ...(p ? [{ id: 'atar', texto: `Sí, unir al ${p.codigo}`, principal: true, efecto: { que: 'atar' as const, partyId: f.partyId, codigo: p.codigo, como: p.por } }] : []),
        { id: 'otro', texto: p ? 'Es otro cliente' : 'Buscar el cliente', principal: !p, efecto: { que: 'atar_a_mano', partyId: f.partyId } },
        DEJAR(`${f.nombre}: sin unir a ningún cliente de Cegid.`),
      ] })
  }

  // Cliente sin datos: su ficha no tiene NIF; sin NIF no se puede facturar.
  const sinNif = new Map<string, { nombre: string; cent: number; fecha: string }>()
  for (const s of e.sinNif) {
    if (s.fecha.slice(0, 7) !== e.mes) continue
    const x = sinNif.get(s.partyId) ?? { nombre: s.nombre, cent: 0, fecha: s.fecha }
    x.cent += Math.round(s.importe * 100); sinNif.set(s.partyId, x)
  }
  for (const [partyId, x] of sinNif) {
    casos.push({ clave: `ficha:nif:${partyId}`, tipo: 'sin_datos', cliente: x.nombre, importeCent: x.cent, fecha: x.fecha,
      frase: `${x.nombre} pagó ${euros(x.cent)} y su ficha no tiene NIF.`, propuesta: null,
      falta: `Sin NIF no se puede facturar. Se piden los datos a ${D} y, mientras tanto, queda fuera.`, decidido: false,
      acciones: [{ id: 'pedir', texto: `Pedir los datos a ${D}`, principal: true, efecto: { que: 'dejar', motivo: `${x.nombre}: sin NIF. Pedidos los datos a ${D}.` } }] })
  }

  // A la ficha de Cegid le falta un dato: de lo que Sumied ve de Cegid, solo el NIF (falta o no es válido).
  const aQuien = new Set(e.plan.vueltas['1'].listos.concat(e.plan.vueltas['3'].listos).map((k) => k.codigo))
  for (const c of e.clientesCegid) {
    if (!aQuien.has(c.codigo)) continue
    const t = tipoNif(c.nif)
    if (t && t.valido) continue
    const k = e.plan.vueltas['1'].listos.concat(e.plan.vueltas['3'].listos).find((x) => x.codigo === c.codigo)
    casos.push({ clave: `cegid:${c.codigo}`, tipo: 'falta_dato_cegid', cliente: c.nombre, importeCent: k?.totalCent ?? 0, fecha: `${e.mes}-01`,
      frase: `${c.nombre ?? `El cliente ${c.codigo}`} (${c.codigo}) ${c.nif ? `tiene en Cegid un NIF que no es válido (${c.nif})` : 'no tiene NIF en su ficha de Cegid'}.`,
      propuesta: null, falta: `Sin un NIF válido, Verifactu no deja emitir su factura de ${euros(k?.totalCent ?? 0)}. Sumied solo ve el NIF de la ficha de Cegid: la provincia, el periodo y la forma de pago no los ve.`, decidido: false,
      acciones: [
        { id: 'pedir', texto: `Pedir el NIF a ${D}`, principal: true, efecto: { que: 'dejar', motivo: `${c.nombre ?? c.codigo} (${c.codigo}): sin NIF válido en Cegid. Pedido a ${D}.` } },
        { id: 'puesto', texto: 'Ya lo he puesto en Cegid', principal: false, efecto: { que: 'releer' } },
      ] })
  }

  // Lo de GoCardless que no sale por otra razón (concepto, texto, cuota sin «Facturar hasta», no cuadra).
  for (const n of e.plan.noSalen) {
    if (n.porque === 'no_cobrado' || n.porque === 'ya_mandado' || n.porque === 'sin_codigo') continue
    casos.push(casoNoSale(e.mes, { ...n, nombre: n.nombre ?? e.nombresGc?.get(n.gcId) ?? null }, e.cobrosGc.find((c) => c.gcId === n.gcId)?.fecha ?? `${e.mes}-01`))
  }

  // Los cobros del banco y de la tarjeta que esperan a una persona.
  for (const p of e.planesBanco) {
    const c = p.cobro
    if (c.fecha.slice(0, 7) !== e.mes || c.decision) continue
    if (p.estado !== 'para_julio' && p.estado !== 'espera' && p.estado !== 'parar') continue
    const t = Math.round(c.importe * 100)
    const como = VIA[c.via] ?? ''
    const quien = quienEs(c.codigo, nombresCegid)
    const texto = conceptoDelBanco(c.texto, c.via)
    // R23t (Julio, 01/12) · Un pago con tarjeta que el banco aún no ha abonado todavía no es cobrado: no se decide nada (ni
    // «Es un suplido recibido»), no tiene botones y no cuenta como algo por resolver. Cuando entre el abono, se decide aquí.
    if (c.tipo === 'tarjeta' && !c.movementId) {
      casos.push({ clave: c.clave, tipo: c.codigo == null ? 'no_se_sabe_quien' : 'paga_sin_recibo', cliente: quien, importeCent: t, fecha: c.fecha,
        frase: `${quien ?? 'Alguien'} pagó ${euros(t)} con tarjeta el ${dia(c.fecha)}.`, propuesta: null,
        falta: ESPERANDO_AL_BANCO, decidido: false, esperando: true, acciones: [] })
      continue
    }
    if (p.estado !== 'para_julio') {
      // R21g · Con tarjeta, el porqué técnico (cómo se intentó casar con la negociación) no se enseña: se dice en palabras.
      const tarjeta = c.via === 'tarjeta'
      const porque = tarjeta ? (c.codigo == null ? `El TPV no dice de qué cliente es este pago. Si lo sabes, dilo; si no, se pregunta a ${D}.` : 'Falta saber qué servicio paga.')
        : (p.porque || c.falta || 'Falta algo para facturarlo.')
      casos.push({ clave: c.clave, tipo: c.codigo == null ? 'no_se_sabe_quien' : 'paga_sin_recibo', cliente: quien, importeCent: t, fecha: c.fecha,
        frase: tarjeta ? `${quien ?? 'Alguien'} pagó ${euros(t)} con tarjeta el ${dia(c.fecha)}.` : `Entró un cobro de ${euros(t)} ${como} el ${dia(c.fecha)}${texto ? ` («${texto}»)` : ''}.`.replace('  ', ' '), propuesta: null,
        falta: porque, decidido: false, acciones: [SUPLIDO(c.clave, quien), ...SIMPLIFICADA(c, t), DEJAR(`Cobro de ${euros(t)} del ${dia(c.fecha)}: ${porque}`)] })
      continue
    }
    const f = proponerFactura(c, e.facturasCegid)
    const anterior = f && esDeAntes(f.factura, e.facturasCegid, e.mes)
    if (f && anterior) {
      casos.push({ clave: c.clave, tipo: 'paga_factura_antes', cliente: quien, importeCent: t, fecha: c.fecha,
        frase: `${quien ?? 'Alguien'} pagó ${euros(t)} ${como} el ${dia(c.fecha)}.`.replace('  ', ' '),
        propuesta: `es el pago de su factura ${f.factura}${anterior.fecha ? ` del ${anterior.fecha}` : ''} (${euros(f.totalCent)}), hecha con el sistema de antes, que facturaba sin esperar al pago. No se factura otra vez.`,
        falta: null, decidido: false,
        acciones: [
          { id: 'si', texto: `Sí, paga la ${f.factura}`, principal: true, efecto: { que: 'paga_factura', clave: c.clave, cliente: f.cliente ?? c.codigo, factura: f.factura } },
          { id: 'no', texto: 'No, es otra cosa', principal: false, efecto: { que: 'dejar', motivo: `Cobro de ${euros(t)} del ${dia(c.fecha)}: no es el pago de la ${f.factura}. Para ${D}.` } },
          SUPLIDO(c.clave, quien),
          DEJAR(`Cobro de ${euros(t)} del ${dia(c.fecha)}: ¿paga la factura ${f.factura}?`),
        ] })
      continue
    }
    if (c.codigo != null) {
      // A01 · Con los conceptos de la empresa; si no propone ninguno, se elige con «Otro concepto».
      const con = proponerConcepto(c.texto, e.tabla ?? TABLA_QBO)
      casos.push({ clave: c.clave, tipo: 'paga_sin_recibo', cliente: quien, importeCent: t, fecha: c.fecha,
        frase: `${quien} pagó ${euros(t)} ${como} el ${dia(c.fecha)}${texto ? ` («${texto}»)` : ''}.`.replace('  ', ' '),
        propuesta: con ? `facturarle con el concepto ${con.codigo} ${con.nombre}, ${euros(t)} IVA incluido.` : null,
        falta: con ? null : 'Elige con qué concepto se le factura.', decidido: false,
        acciones: [
          ...(con ? [{ id: 'si', texto: 'Sí, facturar', principal: true, efecto: { que: 'facturar' as const, clave: c.clave, cliente: c.codigo, concepto: con.codigo } }] : []),
          { id: 'otro', texto: 'Otro concepto', principal: !con, efecto: { que: 'facturar_a_mano', clave: c.clave, cliente: c.codigo, concepto: null } },
          SUPLIDO(c.clave, quien),
          DEJAR(`Cobro de ${euros(t)} del ${dia(c.fecha)} de ${quien}: sin decidir qué se factura.`),
        ] })
      continue
    }
    casos.push({ clave: c.clave, tipo: 'no_se_sabe_quien', cliente: null, importeCent: t, fecha: c.fecha,
      frase: `Entró un cobro de ${euros(t)} ${como} el ${dia(c.fecha)}${texto ? ` con el texto «${texto}»` : ''}.`.replace('  ', ' '), propuesta: null,
      falta: `El banco no dice quién lo manda. Busca el cliente si lo sabes; si no, se pregunta a ${D} y queda fuera de la factura hasta que conteste.`, decidido: false,
      acciones: [
        { id: 'buscar', texto: 'Buscar el cliente', principal: false, efecto: { que: 'facturar_a_mano', clave: c.clave, cliente: null, concepto: null } },
        { id: 'preguntar', texto: `Preguntar a ${D}`, principal: true, efecto: { que: 'dejar', motivo: `Cobro de ${euros(t)} del ${dia(c.fecha)} sin saber quién paga. Preguntado a ${D}.` } },
        // A09 · Como en «Facturas del mes»: un traspaso, una devolución… no es un cobro de un cliente.
        { id: 'no_es_cobro', texto: 'No es un cobro', principal: false, efecto: { que: 'no_es_cobro', clave: c.clave } },
        SUPLIDO(c.clave, null),
        ...SIMPLIFICADA(c, t),
      ] })
  }
  return casos
}

/** La factura que paga es de un mes de antes (si no se sabe su fecha, se toma como de antes: el sistema de antes). */
function esDeAntes(factura: string, facturas: readonly FacturaParaCruce[], mes: string): { fecha: string | null } | null {
  const [serie, codigo] = factura.split('/')
  const f = facturas.find((x) => x.serie === serie && String(x.codigo) === codigo) as (FacturaParaCruce & { fecha?: number | null }) | undefined
  const n = f?.fecha ?? null
  if (n == null) return { fecha: null }
  const s = String(n)
  return `${s.slice(0, 4)}-${s.slice(4, 6)}` < mes ? { fecha: `${s.slice(6, 8)}/${s.slice(4, 6)}` } : null
}

const TIPO_NO_SALE: Record<string, TipoCaso> = { sin_cliente: 'sin_unir_cegid', cuota_sin_hasta: 'falta_dato_cegid', sin_concepto: 'paga_sin_recibo', sin_texto: 'sin_datos', no_cuadra: 'paga_sin_recibo', retencion_distinta: 'paga_sin_recibo' }
function casoNoSale(mes: string, n: NoSale, fecha: string): CasoConBotones {
  const quien = n.nombre ?? 'un cliente sin nombre en GoCardless'
  const base: CasoConBotones = { clave: `gc:${n.gcId}`, tipo: TIPO_NO_SALE[n.porque] ?? 'sin_datos', cliente: n.nombre, importeCent: n.totalCent, fecha,
    frase: `GoCardless cobró ${euros(n.totalCent)} a ${quien} el ${dia(fecha)}${n.concepto ? ` («${n.concepto}»)` : ''}.`, propuesta: null, falta: n.frase, decidido: false,
    acciones: [DEJAR(`${quien}: ${n.frase}`)] }
  // A07 · La retención que da lo cobrado no es la de sus facturas de 2026 para ese servicio: «Está bien así, facturar» (con lo
  // que da lo cobrado, confirmado antes con sus cifras) o «Dejar para después».
  if (n.porque === 'retencion_distinta' && n.retencion) {
    const r = n.retencion
    return { ...base, falta: `${n.frase} Si es correcto, factúralo así; si no, déjalo para después y míralo.`,
      acciones: [
        { id: 'aceptar', texto: 'Está bien así, facturar', principal: true,
          efecto: { que: 'aceptar_retencion', gcId: n.gcId, con: r.con, baseCent: r.baseCent, ivaCent: r.ivaCent, retencionCent: r.retencionCent, totalCent: n.totalCent } },
        DEJAR(`${quien}: ${n.frase}`),
      ] }
  }
  // R21t · El «Texto en la factura» propuesto: el de GoCardless, legible.
  const texto = textoLimpio(n.concepto)
  // A01 · Sin propuesta (una empresa con su propia tabla que no reconoce el texto): se elige con «Otro concepto».
  if (n.porque === 'sin_concepto' && !n.propuesta && n.elegir) {
    return { ...base, falta: 'Su concepto no está en la tabla aprobada: elige con qué concepto se factura.',
      acciones: [{ id: 'otro', texto: 'Otro concepto', principal: true, efecto: { que: 'concepto_a_mano', elegir: n.elegir, texto, porDefecto: CONCEPTO_COMODIN } }, DEJAR(`${quien}: sin concepto.`)] }
  }
  if (n.porque === 'sin_concepto' && n.propuesta && n.elegir) {
    return { ...base, propuesta: `facturarlo con el concepto ${n.propuesta.codigo} ${n.propuesta.nombre} de Cegid.`, falta: null,
      acciones: [
        { id: 'si', texto: `Sí, con el ${n.propuesta.codigo}`, principal: true, efecto: { que: 'concepto', elegir: n.elegir, concepto: n.propuesta.codigo, texto } },
        { id: 'otro', texto: 'Otro concepto', principal: false,
          efecto: { que: 'concepto_a_mano', elegir: n.elegir, texto, porDefecto: n.propuesta.codigo === CONCEPTO_COMODIN ? CONCEPTO_COMODIN : null } },
        DEJAR(`${quien}: sin concepto de Cegid.`),
      ] }
  }
  void mes
  return base
}

/** Los conceptos de la tabla fija, para cuando aún no se ha leído nada (sin datos, solo éstos). */
export const CONCEPTOS = Object.values(CONCEPTOS_CEGID).filter((c, i, xs) => xs.findIndex((y) => y.codigo === c.codigo) === i).sort((a, b) => a.codigo.localeCompare(b.codigo))

/** R23t · Un concepto para «Otro concepto»: su código tal cual, su nombre, la serie en que va y cuántas veces se usó en el año. */
export interface ConceptoParaElegir { codigo: string; nombre: string; serie: string; usos: number }

/**
 * R23t (01/12) · Los conceptos de «Otro concepto» salen de los datos, no de una tabla fija: todos los leídos de la ficha de
 * conceptos (conta_cegid_concepto), los más usados en las facturas del año primero (las líneas de conta_cegid_factura) y,
 * a igualdad, por código. Los códigos de 4 y 5 cifras son conceptos distintos (0011 «TRAMITE CONTRATO LABORAL» y 00011
 * «SERVICIOS CONTABLES MES DE NOVIEMBRE»): salen los dos, cada uno con su nombre, sin juntarlos. La serie: la de la tabla
 * aprobada si está; si no, la 3 cuando la mayoría de sus líneas del año son de la serie 3 (Contasimple) y la 1 en lo demás
 * (como la deduce conceptoDeCodigo al mandar). Un concepto usado en las facturas que no está en la ficha sale igual, con el
 * título de su última línea.
 */
export function conceptosParaElegir(
  conceptos: readonly { codigo: string; descripcion: string | null }[],
  facturas: readonly { serie: string; lineas?: readonly Record<string, unknown>[] | null }[],
  /** A01 · La tabla de la empresa (su serie y su nombre); sin decir, la de QBO. */
  tabla: TablaConceptos = TABLA_QBO,
): ConceptoParaElegir[] {
  const fijos = tabla.cegid
  const usos = new Map<string, { n: number; serie3: number; titulo: string | null }>()
  for (const f of facturas) {
    for (const l of f.lineas ?? []) {
      const k = String(l.codigoConcepto ?? '').trim()
      if (!k) continue
      const u = usos.get(k) ?? { n: 0, serie3: 0, titulo: null }
      u.n += 1
      if (String(f.serie).trim() === '3') u.serie3 += 1
      const t = String(l.tituloConcepto ?? '').trim()
      if (t) u.titulo = t
      usos.set(k, u)
    }
  }
  const r = new Map<string, ConceptoParaElegir>()
  const serieDe = (k: string) => fijos[k]?.serie ?? ((usos.get(k)?.serie3 ?? 0) * 2 > (usos.get(k)?.n ?? 0) ? '3' : '1')
  for (const c of conceptos) {
    const k = c.codigo.trim()
    if (!k || r.has(k)) continue
    r.set(k, { codigo: k, nombre: (c.descripcion ?? '').trim() || fijos[k]?.nombre || `Concepto ${k}`, serie: serieDe(k), usos: usos.get(k)?.n ?? 0 })
  }
  for (const [k, u] of usos) if (!r.has(k) && /^[0-9A-Z]{1,5}$/.test(k)) r.set(k, { codigo: k, nombre: fijos[k]?.nombre ?? u.titulo ?? `Concepto ${k}`, serie: serieDe(k), usos: u.n })
  return [...r.values()].sort((a, b) => b.usos - a.usos || a.codigo.localeCompare(b.codigo))
}

/** R23t · El buscador de «Otro concepto»: por código o por palabras del nombre, sin tildes ni mayúsculas. */
export function buscarConceptos<T extends { codigo: string; nombre: string }>(lista: readonly T[], q: string): T[] {
  const llano = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const palabras = llano(q).split(/\s+/).filter(Boolean)
  if (!palabras.length) return [...lista]
  return lista.filter((c) => { const t = llano(`${c.codigo} ${c.nombre}`); return palabras.every((p) => t.includes(p)) })
}

/** Los meses del selector: desde noviembre de 2026 (el primero que factura Sumied) hasta el siguiente al de hoy. */
export function mesesDelSelector(hoy: string): { valor: string; texto: string }[] {
  const r: { valor: string; texto: string }[] = []
  let a = 2026, m = 11
  const [ha, hm] = [Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7))]
  const fin = Math.max(ha * 12 + hm + 1, 2026 * 12 + 12)
  while (a * 12 + m <= fin) {
    const v = `${a}-${String(m).padStart(2, '0')}`
    r.push({ valor: v, texto: mesLargo(v).replace(' de ', ' ') })
    m += 1; if (m === 13) { m = 1; a += 1 }
  }
  return r
}

// ── R23t · Con «Facturar con Sumied» encendido, la pantalla no dice «Cegid» ────────────────────────────────────────────

/**
 * R23t (01/12) · Con «Facturar con Sumied», los conceptos y los clientes son los de QBO: que vengan de Cegid no le importa a
 * quien factura. Las frases de los casos (de aquí, de facturarMes y las que devuelve la base al pulsar) se dicen sin
 * «Cegid», frase a frase y en este orden (las largas primero). Lo que no está en la lista se deja como está: la prueba
 * (armar.test.ts) pasa cada frase que puede salir y comprueba que no queda ningún «Cegid».
 */
const SIN_CEGID: [RegExp, string][] = [
  [/Cliente sin unir a Cegid/g, 'Cliente sin código'],
  [/A la ficha de Cegid le falta un dato/g, 'A la ficha del cliente le falta un dato'],
  [/que no está unido a ningún cliente de Cegid/g, 'que no tiene código de cliente'],
  [/sin unir a ningún cliente de Cegid/g, 'sin código de cliente'],
  [/Busca su cliente de Cegid/g, 'Busca su código de cliente'],
  [/unirlo al cliente (\d+) de Cegid/g, 'unirlo al cliente $1'],
  [/tiene en Cegid un NIF que no es válido/g, 'tiene en su ficha un NIF que no es válido'],
  [/no tiene NIF en su ficha de Cegid/g, 'no tiene NIF en su ficha'],
  [/Sumied solo ve el NIF de la ficha de Cegid: la provincia, el periodo y la forma de pago no los ve\./g, 'Corrígelo en su ficha y pulsa «Ya lo he puesto en su ficha».'],
  [/sin NIF válido en Cegid/g, 'sin NIF válido en su ficha'],
  [/Ya lo he puesto en Cegid/g, 'Ya lo he puesto en su ficha'],
  [/Quedó fuera de lo mandado a Cegid/g, 'Quedó fuera de las facturas del mes'],
  [/quedó fuera de lo mandado a Cegid/g, 'quedó fuera de las facturas del mes'],
  [/lo mandado a Cegid no es lo cobrado por GoCardless/g, 'lo que está en su factura no es lo cobrado por GoCardless'],
  [/(con )?el concepto (\w+) (.+?) de Cegid/g, '$1el concepto $2 $3'],
  [/(concepto|cliente) (\d+|[0-9A-Z]{1,5}) de Cegid/g, '$1 $2'],
  [/sin concepto de Cegid/g, 'sin concepto'],
  [/concepto de Cegid/g, 'concepto'],
  [/cliente de Cegid/g, 'cliente'],
  [/clientes de Cegid/g, 'clientes'],
  [/la ficha de Cegid/g, 'la ficha del cliente'],
  [/las fichas de Cegid/g, 'las fichas de los clientes'],
  [/Leído GoCardless y Cegid/g, 'Leído GoCardless y las fichas de los clientes'],
  [/ de Cegid\b/g, ''],
]
export function enPalabrasDeQbo(t: string): string
export function enPalabrasDeQbo(t: string | null): string | null
export function enPalabrasDeQbo(t: string | null): string | null {
  if (t == null) return t
  let r = t
  for (const [re, w] of SIN_CEGID) r = r.replace(re, w)
  return r
}
