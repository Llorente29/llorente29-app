// supabase/functions/_shared/factura/solo/vuelta.ts
//
// QF2c · LA VUELTA QUE EMITE SOLA (qbo_enero/QF2_diseno.md), sin red ni base propias: lo que toca fuera llega en `Piezas` (la edge
// conta-qbo-emitir-solo las da; las unitarias, simuladas). Solo corre con la llave de emitir encendida; la de enviar, aparte.
// Mismo camino que la pantalla (F3b-2: una sola manera de emitir):
//   1. si hay una emisión del mes en marcha (alguien en pantalla), no hace nada;
//   2. apunta el mes (conta-f3-apuntar «al_dia», lo que hace la pantalla al abrir el paso 3);
//   3. arma el lote con el MISMO armado (loteDelMes, que no arma con el banco caído), sin los cargos que aún puede devolver el banco (espera.ts);
//   4. deja FUERA, con su porqué, lo que la pantalla no dejaría emitir sin una persona: lo bloqueado por el control de QF1, las facturas
//      con suplidos (la 521 se elige en pantalla) y lo que falla en la comprobación en seco de la base (cliente a cliente);
//   5. F27 · lee ERP10 ahora (la última factura de la serie; la base no numera sin una lectura de menos de 30 minutos) y, si ERP10 tiene
//      una factura que Sumied no tiene, NO pide nada (se trae en pantalla con «Traer lo nuevo de ERP10»);
//   6. pide la emisión (conta_qbo_solo_como «pedir»), que además quita lo ya facturado y los cargos devueltos o sin cobrar (F15).
// La base emite después con su trabajo de siempre (conta_qbo_emision_trabajar). Los PDF y los envíos: `rematar`.

import type { ItemListo } from '../../f3/listoFacturar.ts'
import type { LoteDelMes } from '../loteQbo.ts'
import { fueraParaPedir, type FacturaParaPedir } from '../loteQbo/lote.ts'
import { lineasDeApartado, type Apartado } from './espera.ts'

type Fila = Record<string, unknown>
export interface FueraConPorque { cliente: number; nombre?: string; total_cent: number; porque: string }

export interface PiezasVuelta {
  /** ¿Hay un trabajo de emisión del mes en marcha? */
  trabajoEnMarcha: () => Promise<boolean>
  /** conta-f3-apuntar «al_dia» (escribe por conta_qbo_solo_como). Devuelve su frase; null, si esta vuelta no apunta (la del mes anterior). */
  apuntarMes: () => Promise<string | null>
  /** El lote del mes con la clave de servicio (deServidor), y lo apartado: lo que espera por si el banco lo devuelve y lo ya devuelto. */
  armar: () => Promise<{ lote: LoteDelMes; apartado: Apartado }>
  /** El control de QF1 (conta-qbo-listo-facturar): sus cobros con su motivo. */
  controlQf1: () => Promise<readonly ItemListo[]>
  /** conta_qbo_solo_como. */
  como: (que: 'comprobar' | 'pedir', args: Fila) => Promise<Fila>
  /** F27 · conta-cegid-leer «ultimas» de la serie 1 y lo último que tiene Sumied de ella: si ERP10 va por delante, el porqué. */
  erp10PorDelante: () => Promise<string | null>
  /** Hoy no se ha podido emitir lo del mes anterior, que va delante en la serie: no se pide lo de este mes. */
  anteriorParado?: boolean
}

export interface ResultadoVuelta {
  /** 'espera': hay facturas, pero antes va lo del mes anterior que espera a las devoluciones (_conta_qbo_solo_frena). No es un fallo. */
  /** 'pedido': la base emite; 'nada': no había nada; 'parado': no se ha pedido nada, con `porque`. */
  estado: 'pedido' | 'nada' | 'parado' | 'espera'
  porque: string | null
  apuntado: string | null
  /** Lo pedido: facturas y céntimos. */
  n: number
  cent: number
  fuera: FueraConPorque[]
  trabajo: string | null
  /** Lo que hoy no entra porque espera a las devoluciones (o ya se ha devuelto); null si no se llegó a armar. */
  apartado: Apartado | null
}

const sumar = (f: readonly { total_cent: number }[]) => f.reduce((t, x) => t + x.total_cent, 0)
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Las facturas que no salen solas por el control de QF1 o por llevar suplidos: fuera, con su porqué. Puro. */
export function separar(facturas: readonly FacturaParaPedir[], items: readonly ItemListo[]): { salen: FacturaParaPedir[]; fuera: FueraConPorque[] } {
  const bloqueados = new Map(items.filter((i) => !i.entra && i.origen === 'cobro').map((i) => [i.clave, i.motivo ?? 'el control «listo para facturar» lo bloquea']))
  const salen: FacturaParaPedir[] = []
  const fuera: FueraConPorque[] = []
  for (const f of facturas) {
    const bloq = f.cobros.find((c) => bloqueados.has(c))
    if (bloq) fuera.push({ cliente: f.cliente, nombre: f.nombre, total_cent: f.total_cent, porque: `Control «listo para facturar»: ${bloqueados.get(bloq)}` })
    else if (f.suplidos.length) fuera.push({ cliente: f.cliente, nombre: f.nombre, total_cent: f.total_cent, porque: 'Lleva suplidos: su cuenta 521 se elige en pantalla («Facturar el mes»).' })
    else salen.push(f)
  }
  return { salen, fuera }
}

export async function emitirSola(p: PiezasVuelta): Promise<ResultadoVuelta> {
  const parado = (porque: string, extra: Partial<ResultadoVuelta> = {}): ResultadoVuelta => ({ estado: 'parado', porque, apuntado: null, n: 0, cent: 0, fuera: [], trabajo: null, apartado: null, ...extra })
  if (await p.trabajoEnMarcha()) return parado('Hay una emisión del mes en marcha (alguien en pantalla): la vuelta sola no hace nada hoy.')
  let apuntado: string | null
  try { apuntado = await p.apuntarMes() } catch (e) { return parado(`No he podido apuntar el mes: ${msg(e)}`) }
  let lote: LoteDelMes, apartado: Apartado
  try { ({ lote, apartado } = await p.armar()) } catch (e) { return parado(`No he podido armar el lote: ${msg(e)}`, { apuntado }) }
  let items: readonly ItemListo[]
  try { items = await p.controlQf1() } catch (e) { return parado(`No he podido leer el control de QF1 (sin él no se emite solo): ${msg(e)}`, { apuntado, apartado }) }

  const fuera: FueraConPorque[] = fueraParaPedir(lote.lote.fuera).map((f) => ({ ...f }))
  const sep = separar(lote.paraPedir, items)
  let salen = sep.salen
  fuera.push(...sep.fuera)
  if (!salen.length) return { estado: 'nada', porque: null, apuntado, n: 0, cent: 0, fuera, trabajo: null, apartado }

  // La comprobación en seco de la base, como la pantalla; lo que falla de un cliente sale del lote con su porqué y se vuelve a comprobar.
  for (let vuelta = 0; ; vuelta++) {
    if (vuelta >= 3) return parado('La comprobación en seco sigue fallando después de quitar lo que fallaba: no se pide nada.', { apuntado, fuera, apartado })
    const c = await p.como('comprobar', { facturas: salen, fuera })
    if (c.ok === true) break
    const fallos = (Array.isArray(c.fallos) ? c.fallos : []) as { cliente: number; porque: string }[]
    if (!fallos.length) return parado(`La comprobación en seco del lote entero no pasa: ${String(c.lote ?? c.frase ?? '')}`, { apuntado, fuera, apartado })
    const mal = new Map(fallos.map((x) => [Number(x.cliente), x.porque]))
    for (const f of salen.filter((x) => mal.has(x.cliente))) fuera.push({ cliente: f.cliente, nombre: f.nombre, total_cent: f.total_cent, porque: `Comprobación en seco: ${mal.get(f.cliente)}` })
    salen = salen.filter((x) => !mal.has(x.cliente))
    if (!salen.length) return { estado: 'nada', porque: null, apuntado, n: 0, cent: 0, fuera, trabajo: null, apartado }
  }

  // F27 · ERP10 leído ahora.
  let delante: string | null
  try { delante = await p.erp10PorDelante() } catch (e) { return parado(`No he podido leer ERP10 antes de emitir (F27): ${msg(e)}`, { apuntado, fuera, apartado }) }
  if (delante) return parado(delante, { apuntado, fuera, apartado })

  const r = await p.como('pedir', { facturas: salen, fuera, anterior_parado: p.anteriorParado === true })
  const frena = r.frena as { porque?: unknown; espera?: unknown } | undefined
  if (frena) return parado(String(frena.porque ?? 'La base no deja pedir la emisión hoy.'), { apuntado, fuera, apartado, ...(frena.espera === true ? { estado: 'espera' as const } : {}) })
  const quitadas = (Array.isArray(r.quitadas) ? r.quitadas : []) as FueraConPorque[]
  const quitadasCli = new Set(quitadas.map((q) => Number(q.cliente)))
  const pedidas = salen.filter((f) => !quitadasCli.has(f.cliente))
  fuera.push(...quitadas)
  if (r.pedido !== true) return { estado: pedidas.length ? 'parado' : 'nada', porque: pedidas.length ? String(r.frase ?? 'La base no ha pedido la emisión.') : null, apuntado, n: 0, cent: 0, fuera, trabajo: null, apartado }
  return { estado: 'pedido', porque: null, apuntado, n: pedidas.length, cent: sumar(pedidas), fuera, trabajo: r.trabajo == null ? null : String(r.trabajo), apartado }
}

const eur = (c: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100) + ' €'

export interface Rematado {
  /** Cómo acabó el trabajo de la base: 'hecho', 'fallo', 'emitiendo' (aún no) o null (no hay trabajo de la vuelta). */
  trabajo: string | null
  trabajoTexto: string | null
  emitidas: number
  emitidasCent: number
  pdfHechos: number
  pdfFallos: string[]
  enviadas: number
  sinEnviar: string[]
  /** La llave de enviar está apagada: no se ha intentado. */
  envioApagado: boolean
  /** Facturas a las que les falta el PDF o el envío: siguen en la llamada siguiente. */
  quedan: number
  /** Las que han fallado o no han salido (no se repiten en la misma tanda). */
  apartadas: string[]
  /** Por qué ahora no sale ninguna (límite de Gmail, permiso retirado, envío apagado, Google no contesta), o null. */
  corte: string | null
  /** Las que se quedan sin enviar por ese corte: salen en el despertar siguiente. */
  esperan: number
}

/** El parte de un día con la llave de emitir encendida (aviso interno a Julio; nunca a clientes). Puro. */
export function parteEmitido(o: { empresa: string; mes: string; vuelta: ResultadoVuelta | null; rematado: Rematado | null; fallos: readonly string[]; sigue?: boolean }): { asunto: string; mensaje: string } {
  const l: string[] = []
  const v = o.vuelta, r = o.rematado
  if (o.fallos.length) l.push(`NO ES FIABLE: ${o.fallos.join(' · ')}`)
  if (v) {
    if (v.apuntado) l.push(`Apuntado el mes: ${v.apuntado}`)
    if (v.estado === 'pedido') l.push(`Pedida la emisión de ${v.n} ${v.n === 1 ? 'factura' : 'facturas'}, ${eur(v.cent)}, iguales a lo cobrado.`)
    else if (v.estado === 'nada') l.push('No había ninguna factura nueva que emitir sola.')
    else if (v.estado === 'espera') l.push(`Hoy no se pide nada: ${v.porque}`)
    else l.push(`NO SE HA PEDIDO NADA: ${v.porque}`)
    l.push(...lineasDeApartado(v.apartado))
  }
  if (r && r.trabajo) {
    l.push(`Último trabajo de la vuelta: ${r.trabajo === 'hecho' ? `acabado; en el mes, la vuelta lleva emitidas ${r.emitidas} facturas, ${eur(r.emitidasCent)}` : r.trabajo === 'fallo' ? `SE HA PARADO: ${r.trabajoTexto ?? ''}` : 'aún emitiendo; lo que falte se remata en el despertar siguiente (10:00 a 12:00)'}.`)
    l.push(`PDF hechos: ${r.pdfHechos}${r.pdfFallos.length ? `; sin PDF ${r.pdfFallos.length} (${r.pdfFallos.slice(0, 10).join(' · ')})` : ''}.`)
    l.push(r.envioApagado ? 'El envío automático está desconectado (Ajustes › Ejercicio): no se ha enviado nada a clientes.' : `Enviadas: ${r.enviadas}${r.sinEnviar.length ? `; sin enviar ${r.sinEnviar.length}: ${r.sinEnviar.slice(0, 20).join(' · ')}` : ''}.`)
    if (r.corte) l.push(`Se han quedado sin enviar: ${r.esperan}. ${r.corte} Se vuelve a intentar en el despertar siguiente (cada hora hasta las 12:00).`)
    if (r.quedan) l.push(o.sigue ? `Quedan ${r.quedan} facturas: siguen solas ahora, y al acabar llega otro parte.` : `Quedan ${r.quedan} facturas para el despertar siguiente (cada hora hasta las 12:00).`)
  }
  const fuera = v?.fuera ?? []
  if (fuera.length) l.push('', `FUERA, CON SU MOTIVO (${fuera.length}, ${eur(sumar(fuera))}):`, ...fuera.slice(0, 40).map((f) => `- ${f.nombre ?? `Cliente ${f.cliente}`} · ${eur(f.total_cent)} · ${f.porque}`), ...(fuera.length > 40 ? [`… y ${fuera.length - 40} más`] : []))
  l.push('', 'Contasimple (serie 3) no la emite la vuelta: se sigue emitiendo en pantalla.')
  const malo = o.fallos.length > 0 || v?.estado === 'parado' || r?.trabajo === 'fallo' || (r?.pdfFallos.length ?? 0) > 0
  const asunto = malo ? `Emisión sola de ${o.empresa} (${o.mes}): revisar`
    : v?.estado === 'pedido' ? `Emisión sola de ${o.empresa} (${o.mes}): ${v.n} facturas, ${eur(v.cent)}`
    : `Emisión sola de ${o.empresa} (${o.mes}): ${r?.trabajo ? `remate, ${r.enviadas} enviadas` : 'nada nuevo'}`
  return { asunto, mensaje: l.join('\n') }
}
