// supabase/functions/_shared/f3/apuntar.ts
//
// F3b-1 (Julio, 12/12) · LO DECIDIDO ENTRA SOLO EN LO QUE SE EMITE, sin «Añadir N cobros a las facturas». Puro (sin red ni base).
// UN SOLO SITIO PARA LA REGLA: lo que comprueban planMandar (GoCardless, _shared/cegidMandar.ts) y planCobro (banco y tarjeta,
// _shared/cegidBanco.ts) —el concepto, la base y la retención, el texto, los recibos de meses ya facturados— no se copia: este
// módulo los llama tal cual y traduce su salida a «apuntes». Lo usa SOLO el servidor (la función conta-f3-apuntar), que guarda
// cada apunte con conta_f3_apuntar o conta_f3_decidir en la base, en una transacción. El navegador no calcula nada de esto.
//
// Un apunte es un cobro (de GoCardless, del banco o con tarjeta) con lo que le toca: sus líneas de factura (las filas de
// conta_cegid_incidencia, solo en Sumied) si entra, o el motivo, en palabras de oficina, si no entra (para el paso 2).
// Desde diciembre de 2026 (mesSinCegid) el cliente es el número de la ficha de Sumied (conta_cobro_cliente.codigo_cliente), que
// coincide con el de Cegid cuando el cliente está allí (20261212T2130); no se lee Cegid en directo. Las comprobaciones de la
// ficha (NIF y dirección) las hace la base al guardar (conta_f3_apuntar), con la misma regla que el emisor.

import { conceptoAprobado, conceptoDeCodigo, planMandar, type Aceptadas, type CobroParaMandar, type LineaIncidencia, type NoSale, type Retenciones2026, type TablaConceptos } from '../cegidMandar.ts'
import { planCobro, type CobroBanco, type LineaBanco, type PlanCobro } from '../cegidBanco.ts'

/** Una línea de factura tal como se guarda en conta_cegid_incidencia (céntimos en enteros; la base la pasa a euros). */
export interface LineaApunte {
  /** La clave de la línea (gc_cobro_id): el cobro de GoCardless, el recibo, «<clave>:recargo» o «<clave>:l<n>». */
  clave: string
  concepto: string
  serie: string
  texto: string
  textoFactura: string | null
  baseCent: number
  totalCent: number
  retencionCent: number
  cantidad: number | null
  precio: number | null
  parte: 'recibo' | 'recargo' | 'decision' | null
}
export type TipoApunte = 'gc' | 'banco' | 'tarjeta'
export interface Apunte {
  /** El cobro: el id de GoCardless, «mov:<movimiento>» o «tpv:<cuándo>|<importe>». */
  clave: string
  tipo: TipoApunte
  /** La ficha del cobro (GoCardless y banco); la del cliente de la decisión la busca la base por su número. */
  partyId: string | null
  /** El número de cliente al que va (el de la ficha de Sumied); null si no entra. */
  cliente: number | null
  entra: boolean
  /** Por qué no entra, en palabras de oficina; o, si entra, lo que conviene saber (null si nada). */
  motivo: string | null
  lineas: LineaApunte[]
  totalCent: number
}

/**
 * Las frases de la regla que hablan de Cegid como si Cegid facturara (lo hacía hasta noviembre), en palabras de oficina. Solo
 * se cambian las que ya no son verdad desde diciembre: el motivo que es literalmente Cegid (una factura que ya existe en Cegid) se
 * queda como está.
 */
export function enPalabrasDeOficina(frase: string): string {
  return frase
    .replace(/^La ficha no tiene código de cliente en Cegid\.$/, 'La ficha aún no tiene número de cliente.')
    .replace(/Su ficha (aún )?no tiene código de Cegid\.?/, 'La ficha aún no tiene número de cliente.')
    .replace(/^Su concepto no está en la tabla aprobada: confirma el que se propone o elige otro\.$/, 'Falta elegir con qué concepto se factura: confirma el que se propone o elige otro.')
    .replace(/no es un código de Cegid/g, 'no es un concepto de facturación')
    .replace(/^Ya está mandado a Cegid\.$/, 'Ya está en lo que se emite.')
    .replace(/elige su concepto en «Facturas del mes»/g, 'elige su concepto')
}

const linea = (l: LineaIncidencia & Partial<Pick<LineaBanco, 'clave' | 'parte'>>, clave: string): LineaApunte => ({
  clave, concepto: l.concepto.codigo, serie: l.concepto.serie, texto: l.texto, textoFactura: l.textoFactura?.trim() || null,
  baseCent: l.baseCent, totalCent: l.totalCent, retencionCent: l.retencionCent ?? 0,
  cantidad: l.precio != null ? l.cantidad ?? 1 : null, precio: l.precio ?? null, parte: l.parte ?? null,
})

/**
 * GoCardless: los cobros del mes con su ficha y su número (codigoCegid = el número de la ficha de Sumied). planMandar, tal cual,
 * sin «ya mandados» (la base guarda lo que falta y deja lo que ya está) y sin la guarda de las cuotas fijas de Cegid (Cegid ya no
 * factura). `motivoFicha`: el motivo de una ficha sin número (de la numeración: «Le falta el NIF en la ficha»…).
 */
export function apuntesGc(mes: string, cobros: readonly CobroParaMandar[], tabla: TablaConceptos, retencionAntes: Retenciones2026, aceptadas: Aceptadas,
  motivoFicha: ReadonlyMap<string, string> = new Map(),
  /** R21t · El «Texto en la factura» de los cobros con su concepto elegido a mano (como «mandar» de conta-cegid-mandar). */
  textoFactura: ReadonlyMap<string, string> = new Map()): Apunte[] {
  const plan = planMandar(mes, cobros, new Set(), new Set(), tabla, retencionAntes, aceptadas)
  const porId = new Map(cobros.map((c) => [c.gcId, c]))
  const r: Apunte[] = []
  // A32 · Contasimple (la serie 3) se factura directamente desde GoCardless (_conta_qbo_contasimple_cobros), sin líneas: no se apunta.
  for (const k of plan.vueltas['1'].listos) {
    for (const l of k.lineas) {
      const c = porId.get(l.gcId)
      const t = textoFactura.get(l.gcId)
      r.push({ clave: l.gcId, tipo: 'gc', partyId: c?.partyId ?? null, cliente: k.codigo, entra: true, motivo: null,
        lineas: [linea(t ? { ...l, textoFactura: t } : l, l.gcId)], totalCent: l.totalCent })
    }
  }
  for (const n of plan.noSalen) {
    const c = porId.get(n.gcId)
    if ((c?.elegido ? conceptoDeCodigo(c.elegido, tabla) : conceptoAprobado(c?.concepto, tabla))?.serie === '3') continue
    r.push({ clave: n.gcId, tipo: 'gc', partyId: c?.partyId ?? null, cliente: null, entra: false, motivo: motivoNoSale(n, c, motivoFicha), lineas: [], totalCent: n.totalCent })
  }
  return r.sort((a, b) => a.clave.localeCompare(b.clave))
}

function motivoNoSale(n: NoSale, c: CobroParaMandar | undefined, motivoFicha: ReadonlyMap<string, string>): string {
  if (n.porque === 'sin_codigo' && c?.partyId) return motivoFicha.get(c.partyId) ?? 'La ficha aún no tiene número de cliente.'
  if (n.porque === 'no_cobrado') return 'GoCardless no lo ha cobrado: no se factura.'
  return enPalabrasDeOficina(n.frase)
}

/**
 * Banco y tarjeta: un cobro con su decisión (si la tiene). planCobro, tal cual, sin «ya mandados». `facturado(cliente, mes)`:
 * si ese cliente ya tiene factura de ese mes (la copia de Cegid y lo emitido en Sumied: no se lee Cegid en directo).
 */
export function apunteBanco(mes: string, c: CobroBanco, facturado: (cliente: number, mes: string) => boolean, tabla: TablaConceptos,
  partyId: string | null = null, motivoFicha: ReadonlyMap<string, string> = new Map()): Apunte {
  const p: PlanCobro = planCobro(mes, c, facturado, new Set(), tabla)
  const tipo: TipoApunte = c.tipo === 'tarjeta' ? 'tarjeta' : 'banco'
  const totalCent = Math.round(c.importe * 100)
  if (p.estado === 'listo' && p.cliente != null && p.lineas.length) {
    return { clave: c.clave, tipo, partyId, cliente: p.cliente, entra: true, motivo: p.porque ? enPalabrasDeOficina(p.porque) : null,
      lineas: p.lineas.map((l) => linea(l, l.clave)), totalCent }
  }
  const sinNumero = p.estado === 'parar' && /código de Cegid/.test(p.porque) && partyId ? motivoFicha.get(partyId) : undefined
  return { clave: c.clave, tipo, partyId, cliente: null, entra: false, motivo: sinNumero ?? enPalabrasDeOficina(p.porque || 'Falta decidir qué es.'), lineas: [], totalCent }
}
