// supabase/functions/_shared/factura/parteSolo.ts
//
// QF2b · El PARTE DIARIO de la emisión sola de QBO (qbo_enero/QF2_diseno.md). Puro: sin red ni base. Con el interruptor apagado (de
// serie) dice, en seco: «Habría emitido N facturas, X €; quedan M con su motivo». Con la llave de emitir encendida, este parte (el que
// se pide a mano) TAMPOCO emite: emite la vuelta de la noche (QF2c, _shared/factura/solo/vuelta.ts). Es un aviso interno a Julio, nunca a clientes.

import type { LoteDelMes } from './loteQbo.ts'
import type { ItemListo, ResumenListo } from '../f3/listoFacturar.ts'
import { lineasDeApartado, type Apartado } from './solo/espera.ts'

export interface EntradaParte {
  empresa: string
  mes: string
  /** Las dos llaves de conta_qbo_solo. */
  emitir: boolean
  enviar: boolean
  /** El lote armado con lo ya apuntado; null si no se pudo armar (con `fallo` el porqué). */
  lote: LoteDelMes | null
  /** Lo que no entra en el lote de hoy porque espera a las devoluciones, o ya se ha devuelto. */
  apartado?: Apartado | null
  /** El control de QF1 (conta-qbo-listo-facturar); null si no se pudo leer. */
  control: ResumenListo | null
  /** Los cobros del control de QF1 (con su motivo); vacío si no se leyó. */
  items?: readonly ItemListo[]
  /** Hay un trabajo de emisión del mes en marcha (alguien en pantalla): la vuelta no hace nada. */
  trabajoEnMarcha: boolean
  /** Por qué no se pudo leer o armar algo (el banco, el lote, el control). */
  fallos: readonly string[]
}

export interface Parte { asunto: string; mensaje: string; habriaN: number; habriaCent: number; quedanM: number }

const eur = (c: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100) + ' €'

export function parteDelLote(e: EntradaParte): Parte {
  const n = e.lote?.lote.facturas.length ?? 0
  const cent = e.lote?.lote.totalCent ?? 0
  const fuera = e.lote?.lote.fuera ?? []
  // Lo que el control de QF1 bloquea son COBROS (no están en el lote: no entran en 'entra'); lo de `fuera` son FACTURAS armadas que no pasan.
  // Cosas distintas: se cuentan aparte y se suman, cada una con su motivo. Los cobros PREVISTOS (la suscripción aún no ha cobrado) van aparte.
  const bloqItems = (e.items ?? []).filter((i) => !i.entra)
  const bloqReales = bloqItems.filter((i) => i.origen === 'cobro')
  const bloqPrevistos = bloqItems.filter((i) => i.origen === 'prevista')
  const quedan = fuera.length + (e.items ? bloqReales.length : (e.control?.bloqueados ?? 0))
  const cobrosDelLote = (e.lote?.lote.facturas ?? []).reduce((t, f) => t + f.cobros.length, 0)
  const lineas: string[] = []
  if (e.fallos.length) {
    lineas.push(`NO ES FIABLE: ${e.fallos.join(' · ')}`)
  }
  if (e.trabajoEnMarcha) {
    lineas.push(`Hay una emisión del mes en marcha (alguien en pantalla): la vuelta sola no ha hecho nada hoy; quedan ${quedan} con su motivo según el control de QF1.`)
  } else if (e.lote) {
    lineas.push(`${e.emitir ? 'Interruptor de emitir ENCENDIDO: emite la vuelta de las 9:00; este parte, pedido a mano, solo cuenta. ' : ''}Habría emitido ${n} ${n === 1 ? 'factura' : 'facturas'}, ${eur(cent)} (${cobrosDelLote} cobros ya apuntados); quedan ${quedan} con su motivo.`)
    if (e.enviar) lineas.push('La llave de enviar está encendida: envía la vuelta de las 9:00 y las 10:00, no este parte.')
    if (n === 0) lineas.push('Aún no hay cobros del mes apuntados: la evidencia de hoy es el control de QF1 (lo que entraría solo). Quien emita (QF2c) apunta antes.')
  } else {
    lineas.push('No he podido armar el lote de hoy.')
  }
  lineas.push(...lineasDeApartado(e.apartado))
  if (e.control) lineas.push(`Control «listo para facturar» (QF1): ${e.control.total} cobros, ${e.control.entran} entrarían solos (${eur(e.control.totalCentEntran)}), ${e.control.bloqueados} no (${eur(e.control.totalCentBloqueados)}).`)
  if (fuera.length) {
    lineas.push('', `FUERA DEL LOTE (${fuera.length}):`, ...fuera.slice(0, 40).map((x) => `- ${x.nombre} · ${eur(x.total_cent)} · ${x.porque}`), ...(fuera.length > 40 ? [`… y ${fuera.length - 40} más`] : []))
  }
  if (bloqItems.length) {
    lineas.push('', `BLOQUEADOS POR EL CONTROL DE QF1 (${bloqReales.length} cobros${bloqPrevistos.length ? `, y ${bloqPrevistos.length} previstos aún sin cobrar` : ''}):`,
      ...bloqItems.slice(0, 40).map((i) => `- ${i.nombre ?? 'sin ficha'} · ${i.concepto ?? ''} · ${eur(i.totalCent)}${i.origen === 'prevista' ? ' (previsto)' : ''} · ${i.motivo ?? ''}`), ...(bloqItems.length > 40 ? [`… y ${bloqItems.length - 40} más`] : []))
  }
  lineas.push('', 'Este parte es interno y en seco: no ha salido ni se ha emitido nada, y nada a clientes.')
  const asunto = e.fallos.length ? `Parte de la emisión sola de ${e.empresa} (${e.mes}): revisar, no es fiable`
    : e.trabajoEnMarcha ? `Parte en seco ${e.empresa} (${e.mes}): hay una emisión en marcha, sin vuelta hoy`
    : `Parte en seco ${e.empresa} (${e.mes}): habría emitido ${n}, ${eur(cent)}; quedan ${quedan}`
  return { asunto, mensaje: lineas.join('\n'), habriaN: n, habriaCent: cent, quedanM: quedan }
}
