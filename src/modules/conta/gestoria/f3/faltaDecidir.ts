// src/modules/conta/gestoria/f3/faltaDecidir.ts
//
// F3c-1 · El paso 2 de «Facturar el mes», «Lo que falta decidir». Puro. No hay motor nuevo ni verdad nueva:
//   · Los COBROS del paso 2 son exactamente los de «Falta decidir» del paso 1 (loCobrado.ts): el mismo cálculo, la misma
//     unidad. Así el indicador de pasos, el paso 1 y el total del paso 2 dicen siempre lo mismo (decisión de Julio).
//   · Cada cobro va al caso que ya arma r21 (armar.ts) por su clave: el banco y la tarjeta por «mov:…»/«tpv:…»; GoCardless por
//     «gc:<id>» o por la ficha que paga («ficha:<party>», «ficha:nif:<party>»). Un caso puede juntar varios cobros: «1 caso ·
//     8 cobros».
//   · A cada caso se le pone su propuesta «cliente · servicio» y su porqué, solo con lo que ya hay en la base:
//       – el cliente que da el motor del cobro (conta_banco_cobro.porque);
//       – la misma persona (ordenante) que pagó antes, decidida para un cliente (conta_banco_decision);
//       – su negociación de Bitrix (conta_crm_bitrix_crudo, tipo deal): mismo importe y nombre parecido, 75 días antes;
//       – lo que paga otros meses (las facturas de Cegid leídas del cliente: el mismo importe, o lo que más se le factura).
//   · «Listos para aceptar» solo cuando hay dos señales firmes: el cliente del motor y el servicio de una factura suya del
//     mismo importe o de la misma persona decidida antes. Lo demás con propuesta es «Sumied duda». Medido contra los 40 casos
//     decididos de noviembre de QBO (la entrega del F3c-1): el servicio por historial acierta poco, y no se esconde.
// Lo prueba tests/unit/modules/conta/f3/faltaDecidir.test.ts.

import { proponerConcepto, TABLA_QBO, type TablaConceptos } from '../../../../../supabase/functions/_shared/cegidMandar'
import type { CobroDeLaCifra, LoCobrado, ViaPaso1 } from './loCobrado'

export type GrupoF3 = 'listo' | 'duda' | 'sin' | 'dato'
export const GRUPOS: Record<GrupoF3, { titulo: string; sub: string }> = {
  listo: { titulo: 'Listos para aceptar', sub: 'Sumied está seguro del cliente y del servicio.' },
  duda: { titulo: 'Sumied duda', sub: 'Hay propuesta, pero mírala antes de aceptar.' },
  sin: { titulo: 'No se sabe quién paga', sub: 'Traspasos o transferencias sin el nombre de quien paga.' },
  dato: { titulo: 'A la ficha le falta un dato', sub: 'Sin NIF o sin dirección no se puede facturar.' },
}
export const ORDEN_GRUPOS: GrupoF3[] = ['listo', 'duda', 'sin', 'dato']
/** Solo se comprueba solo si un cobro paga una factura desde esta fecha (Julio): lo de antes, aviso suave. */
export const DESDE_FACTURAS = '2026-11-01'
export const MARCA_ANTIGUA = 'Cita una factura de antes del 01/11'

/** Un cobro dentro de un caso del paso 2. */
export interface CobroF3 extends CobroDeLaCifra { via: ViaPaso1 }

/** Lo que el caso de r21 aporta (lo mínimo: su tipo, su cliente y su frase). */
export interface CasoR21 { clave: string; tipo: string; cliente: string | null; frase: string; falta: string | null; propuesta: string | null; esperando?: boolean }

/** Un cobro del banco o con tarjeta, como lo lee el plan de hoy, con lo que guarda el motor de lo cobrado. */
export interface CobroBancoF3 { clave: string; fecha: string; cent: number; codigo: number | null; texto: string | null; porque: string | null; ordenante: string | null }
/** Una decisión de antes (conta_banco_decision) con el ordenante y la fecha de su cobro. */
export interface DecisionAntes { clave: string; decision: string; cliente: number | null; concepto: string | null; ordenante: string | null; fecha: string }
/** Una factura de Cegid leída: el cliente, la fecha (AAAA-MM-DD), el total y los conceptos de sus líneas. */
export interface FacturaAntes { cliente: number | null; fecha: string | null; totalCent: number; conceptos: readonly string[] }
/** Una negociación de Bitrix (conta_crm_bitrix_crudo, tipo deal). */
export interface NegociacionBitrix { titulo: string; importeCent: number; creado: string }

export interface PropuestaF3 {
  cliente: number | null
  clienteNombre: string | null
  concepto: string | null
  conceptoNombre: string | null
  /** El porqué, en gris pequeño: cada señal en su frase. */
  porque: string[]
  seguro: boolean
}

export interface CasoF3 {
  /** La clave del caso de r21 (la que entienden sus botones). */
  clave: string
  grupo: GrupoF3
  cobros: CobroF3[]
  cent: number
  fecha: string
  /** El concepto del banco o de GoCardless del primer cobro. */
  concepto: string
  via: ViaPaso1
  quien: string
  propuesta: PropuestaF3 | null
  /** Lo que dice el caso cuando no hay propuesta (la frase de r21). */
  texto: string
  marca: string | null
  /** El tipo de r21, o null si el cobro no tiene caso (entonces solo se puede dejar para después). */
  tipo: string | null
  /** F3b-2 · Por qué no entra en lo que se emite, como lo guardó la base al apuntar el mes (conta_cobro_emision). */
  motivo?: string | null
  /** F3b-2 · Si lo que falta es de la ficha del cliente: qué falta y qué se puede hacer (completarFicha.ts). */
  ficha?: import('./completarFicha').FichaQueFalta | null
}

export interface EntradaFaltaDecidir {
  lo: LoCobrado
  casos: readonly CasoR21[]
  /** La ficha (party) de cada cobro de GoCardless, para ir a «ficha:<party>». */
  partyDeGc: ReadonlyMap<string, string>
  banco: readonly CobroBancoF3[]
  decisionesAntes: readonly DecisionAntes[]
  facturas: readonly FacturaAntes[]
  bitrix: readonly NegociacionBitrix[]
  nombresCegid: ReadonlyMap<number, string | null>
  conceptos: readonly { codigo: string; nombre: string }[]
  tabla?: TablaConceptos
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const eur = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
const RUIDO = new Set(['SL', 'SLU', 'SA', 'SC', 'CB', 'SLL', 'SOCIEDAD', 'LIMITADA', 'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'E', 'TRANSF', 'TRANSFERENCIA', 'BIZUM', 'GOCARDLESS'])
const palabras = (t: string | null | undefined) => sinTildes(String(t ?? '')).split(/[^A-Z0-9Ñ]+/).filter((w) => w.length >= 3 && !RUIDO.has(w))

/** «Nombre parecido»: comparten al menos una palabra con sentido (no «SL», «DE»…) de 4 letras o más, o dos de 3. */
export function nombreParecido(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = new Set(palabras(a)), pb = palabras(b)
  const comunes = pb.filter((w) => pa.has(w))
  return comunes.some((w) => w.length >= 4) || comunes.length >= 2
}

/** El concepto del banco cita un número de factura («2026/1/2516», «1/2745»): de qué fecha no se sabe aquí; lo decide la persona. */
const CITA_FACTURA = /\b(20\d{2}\/\d{1,2}\/\d{1,7}|\d{1,2}\/\d{3,7})\b/
export function citaFactura(texto: string | null | undefined): string | null {
  const m = String(texto ?? '').match(CITA_FACTURA)
  return m ? m[1] : null
}

/** El caso de r21 de un cobro del paso 1: por su clave, o por la ficha que paga (GoCardless). */
function casoDe(c: CobroDeLaCifra, porClave: ReadonlyMap<string, CasoR21>, partyDeGc: ReadonlyMap<string, string>): CasoR21 | null {
  const k = c.clave.replace(/:(simplificada|paga|suplido|reparto|l\d+)$/, '')
  if (porClave.has(k)) return porClave.get(k)!
  if (porClave.has(`gc:${k}`)) return porClave.get(`gc:${k}`)!
  const p = partyDeGc.get(k)
  if (p) return porClave.get(`ficha:${p}`) ?? porClave.get(`ficha:nif:${p}`) ?? null
  return null
}

/** El grupo de un caso, por lo que es y por su propuesta. */
function grupoDe(tipo: string | null, p: PropuestaF3 | null): GrupoF3 {
  if (tipo === 'sin_datos' || tipo === 'falta_dato_cegid') return 'dato'
  if (p?.cliente != null || p?.clienteNombre) return p.seguro && p.concepto ? 'listo' : 'duda'
  if (tipo === 'no_se_sabe_quien' || tipo == null) return 'sin'
  return 'duda'
}

/** CSF1 · El motor no está seguro del cliente: solo se parece, o hay varios con ese nombre, N.I.F. o cuenta. */
export const motorDuda = (t: string | null | undefined) => /se parece, pero no basta|(encaja con|es de) \d+ clientes$/i.test(String(t ?? '').trim())

/**
 * El porqué del motor del cobro (conta_banco_cobro.porque), dicho para cualquiera: el motor escribe «El que paga: «…»», «NIF … en
 * el concepto» o «Lo confirmó una persona». Lo demás, con la frase de siempre: el cliente lo dio la ficha.
 */
export function porqueDelMotor(t: string | null | undefined): string {
  const x = String(t ?? '').trim()
  if (/^NIF\b.*concepto/i.test(x)) return 'su NIF está en el concepto del banco'
  if (/^Lo confirmó una persona/i.test(x)) return 'lo confirmó una persona otra vez'
  if (motorDuda(x) && /^El NIF\b/i.test(x)) return '⚠ el NIF del concepto es el de varios clientes: comprueba cuál es'
  if (motorDuda(x) && /^El IBAN\b/i.test(x)) return '⚠ la cuenta del banco es la de varios clientes: comprueba cuál es'
  if (motorDuda(x)) return /encaja con|es de \d+ clientes/i.test(x) ? '⚠ el nombre de quien paga es el de varios clientes: comprueba cuál es' : '⚠ el nombre de quien paga se parece al de su ficha, pero no es igual: compruébalo'
  if (/^El texto:/i.test(x)) return 'el concepto del banco lleva el nombre de su ficha'
  return 'el nombre de quien paga coincide con su ficha'
}

/** La propuesta de un cobro del banco o con tarjeta. */
export function proponerBanco(b: CobroBancoF3, e: Pick<EntradaFaltaDecidir, 'decisionesAntes' | 'facturas' | 'bitrix' | 'nombresCegid' | 'conceptos' | 'tabla'>): PropuestaF3 | null {
  const porque: string[] = []
  // El cliente: el del motor y, si no, el de la misma persona decidida antes.
  const ord = (b.ordenante ?? '').trim()
  const antes = ord ? e.decisionesAntes.filter((d) => d.decision === 'facturar' && d.cliente != null && d.clave !== b.clave && d.fecha < b.fecha && (d.ordenante ?? '').trim() === ord)
    .sort((x, y) => y.fecha.localeCompare(x.fecha)) : []
  let cliente = b.codigo
  let delMotor = cliente != null && !motorDuda(b.porque)
  if (cliente != null) porque.push(porqueDelMotor(b.porque))
  else if (antes.length) { cliente = antes[0].cliente; delMotor = false }
  if (cliente == null) return null
  const mismaPersona = antes.find((d) => d.cliente === cliente) ?? null
  if (mismaPersona) porque.push(`la misma persona pagó en ${MESES[Number(mismaPersona.fecha.slice(5, 7)) - 1]}`)

  // El servicio, de la señal más firme a la más floja.
  const nombre = e.nombresCegid.get(cliente) ?? null
  const suyas = e.facturas.filter((f) => f.cliente === cliente && f.fecha != null && f.fecha < b.fecha)
  let concepto: string | null = null, seguro = false
  const igual = suyas.filter((f) => f.totalCent === b.cent && f.conceptos.length === 1).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)))[0]
  if (mismaPersona?.concepto) { concepto = mismaPersona.concepto; seguro = delMotor }
  else if (igual) { concepto = igual.conceptos[0]; seguro = delMotor; porque.push('es lo que paga otros meses') }
  const desde = new Date(`${b.fecha}T00:00:00Z`); desde.setUTCDate(desde.getUTCDate() - 75)
  const neg = e.bitrix.filter((n) => n.importeCent === b.cent && n.creado.slice(0, 10) >= desde.toISOString().slice(0, 10) && n.creado.slice(0, 10) <= b.fecha
    && (nombreParecido(n.titulo, nombre) || nombreParecido(n.titulo, b.texto))).sort((x, y) => y.creado.localeCompare(x.creado))[0]
  if (neg) {
    porque.push(`según su negociación de Bitrix «${neg.titulo}», ${eur(neg.importeCent)}`)
    if (!concepto) concepto = proponerConcepto(neg.titulo, e.tabla ?? TABLA_QBO)?.codigo ?? null
  }
  if (!concepto) {
    const usos = new Map<string, number>()
    for (const f of suyas) for (const k of f.conceptos) usos.set(k, (usos.get(k) ?? 0) + 1)
    const top = [...usos].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]
    if (top) { concepto = top[0]; porque.push('es lo que más se le factura otros meses') }
  }
  if (!concepto) {
    const t = proponerConcepto(b.texto, e.tabla ?? TABLA_QBO)
    if (t) { concepto = t.codigo; porque.push('por el texto del banco') }
  }
  // TXT1 · Si el texto del banco nombra OTRO servicio que el propuesto (por la historia, por el mismo importe…), se avisa antes de aceptar:
  // el caso 2026/1/3132 (el banco decía «ayuda de tarifa cero» y se propuso la gestoría mensual por ser del mismo importe).
  let avisado = false
  if (concepto) {
    const t = proponerConcepto(b.texto, e.tabla ?? TABLA_QBO)
    if (t && t.codigo !== '0039' && t.codigo !== concepto) {
      const nom = (k: string) => e.conceptos.find((c) => c.codigo === k)?.nombre ?? (e.tabla ?? TABLA_QBO).cegid[k]?.nombre ?? k
      porque.unshift(`⚠ El texto del banco dice «${b.texto}», que suena a «${nom(t.codigo)}», y se propone «${nom(concepto)}»: míralo antes de aceptar`)
      avisado = true
    }
  }
  const conceptoNombre = concepto ? e.conceptos.find((c) => c.codigo === concepto)?.nombre ?? (e.tabla ?? TABLA_QBO).cegid[concepto]?.nombre ?? null : null
  return { cliente, clienteNombre: nombre, concepto, conceptoNombre, porque, seguro: seguro && !!concepto && !avisado }
}

/** Los conceptos para «Otro servicio»: los que ya se le facturan a ese cliente arriba (por uso), y luego el catálogo. */
export function conceptosDelCliente<T extends { codigo: string }>(cliente: number | null, facturas: readonly FacturaAntes[], catalogo: readonly T[]): { habituales: T[]; resto: T[] } {
  const usos = new Map<string, number>()
  for (const f of facturas) if (cliente != null && f.cliente === cliente) for (const k of f.conceptos) usos.set(k, (usos.get(k) ?? 0) + 1)
  const habituales = catalogo.filter((c) => usos.has(c.codigo)).sort((a, b) => (usos.get(b.codigo) ?? 0) - (usos.get(a.codigo) ?? 0))
  return { habituales, resto: catalogo.filter((c) => !usos.has(c.codigo)) }
}

/** Los casos del paso 2, agrupados. Cuenta en COBROS: la suma de los cobros de todos los casos es «Falta decidir» del paso 1. */
export function faltaDecidir(e: EntradaFaltaDecidir): { casos: CasoF3[]; cobros: number; cent: number; porGrupo: Record<GrupoF3, { casos: number; cobros: number; cent: number }> } {
  const porClave = new Map(e.casos.map((c) => [c.clave, c]))
  const banco = new Map(e.banco.map((b) => [b.clave, b]))
  const juntos = new Map<string, CasoF3>()
  for (const f of e.lo.filas) {
    for (const c of f.falta.cobros) {
      const r = casoDe(c, porClave, e.partyDeGc)
      const k = r?.clave ?? `suelto:${c.clave}`
      const ya = juntos.get(k)
      const cobro: CobroF3 = { ...c, via: f.via as ViaPaso1 }
      if (ya) { ya.cobros.push(cobro); ya.cent += c.cent; if (c.fecha < ya.fecha) ya.fecha = c.fecha; continue }
      const b = banco.get(c.clave.replace(/:(simplificada|paga|suplido)$/, '')) ?? null
      let propuesta: PropuestaF3 | null = null
      if (b && r?.tipo !== 'sin_datos' && r?.tipo !== 'falta_dato_cegid') propuesta = proponerBanco(b, e)
      else if (r && r.propuesta && r.cliente) {
        // GoCardless (o una ficha sin unir): lo que ya propone r21, siempre con duda (lo seguro de GoCardless no llega aquí).
        propuesta = { cliente: null, clienteNombre: r.cliente, concepto: null, conceptoNombre: null, porque: [r.propuesta.replace(/\.$/, '')], seguro: false }
      }
      const cita = citaFactura(c.concepto) ?? citaFactura(b?.texto)
      const marca = cita && (r?.tipo === 'paga_factura_antes' || r?.tipo === 'paga_sin_recibo' || !r) ? MARCA_ANTIGUA : r?.tipo === 'paga_factura_antes' ? MARCA_ANTIGUA : null
      juntos.set(k, { clave: k, grupo: grupoDe(r?.tipo ?? null, propuesta), cobros: [cobro], cent: c.cent, fecha: c.fecha, concepto: c.concepto, via: f.via as ViaPaso1, quien: c.quien,
        propuesta, texto: r ? [r.frase, r.falta].filter(Boolean).join(' ') : 'Sumied no tiene propuesta para este cobro.', marca, tipo: r?.tipo ?? null })
    }
  }
  const casos = [...juntos.values()].sort((a, b) => ORDEN_GRUPOS.indexOf(a.grupo) - ORDEN_GRUPOS.indexOf(b.grupo) || b.cent - a.cent || a.fecha.localeCompare(b.fecha))
  const porGrupo = Object.fromEntries(ORDEN_GRUPOS.map((g) => [g, { casos: 0, cobros: 0, cent: 0 }])) as Record<GrupoF3, { casos: number; cobros: number; cent: number }>
  for (const c of casos) { const g = porGrupo[c.grupo]; g.casos += 1; g.cobros += c.cobros.length; g.cent += c.cent }
  return { casos, cobros: casos.reduce((s, c) => s + c.cobros.length, 0), cent: casos.reduce((s, c) => s + c.cent, 0), porGrupo }
}

/** «12 cobros» o «1 caso · 8 cobros»: se dice en cobros, como el paso 1. */
export function cuantos(casos: number, cobros: number): string {
  const nc = `${cobros} ${cobros === 1 ? 'cobro' : 'cobros'}`
  return casos === cobros ? nc : `${casos} ${casos === 1 ? 'caso' : 'casos'} · ${nc}`
}
