// src/modules/conta/gestoria/r24/impagados.ts
//
// R24 · paso 3 · Lo que pinta la pantalla de los impagados, puro (sin leer nada): las columnas de la maqueta aprobada, la
// lista de hoy («Hoy tocan N avisos») con su vista previa, la pregunta antes de enviar y lo que se puede hacer con cada
// uno. El calendario es el del paso 2 (supabase/functions/_shared/cobros/recobro.ts): aquí solo se usa.

import { avisosDeHoy, calendario, diaDecideQbo, importeEnlaceCent, textoAjustes, textoConfirmar, type AvisoPreparado, type Parada, type ReciboEnRecobro } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { correoRecobro, eurosCent } from '../../../../../supabase/functions/_shared/cobros/recobroCorreo'
import type { DatosRecobro, ReciboImpagado } from '@/modules/conta/services/recobroService'

export type Columna = 'por_avisar' | 'enviado' | 'dice_pagado' | 'pagado' | 'incobrable'

/** La deuda real (regla de Julio): lo devuelto menos lo ya pagado por otra vía. */
export const debeCent = (r: ReciboImpagado) => Math.max(0, r.devueltoCent - (r.otraViaCent ?? 0))
/** Pagado por otra vía (transferencia, traspaso o tarjeta): no se debe nada, aunque el recibo siga «devuelto». */
export const pagadoOtraVia = (r: ReciboImpagado) => (r.estado === 'devuelto' || r.estado === 'reclamado') && r.devueltoCent > 0 && debeCent(r) === 0

/** Las columnas de la maqueta (con los cambios del 26/11 y el 30/11), en su orden. */
export const COLUMNAS: readonly { id: Columna; titulo: string; ayuda: string }[] = [
  { id: 'por_avisar', titulo: 'Devuelto · por avisar', ayuda: 'Cada devolución de GoCardless entra sola aquí.' },
  { id: 'enviado', titulo: 'Enlace de pago enviado', ayuda: 'Un aviso cada pocos días, como dice Ajustes › Cobros.' },
  { id: 'dice_pagado', titulo: 'Dice que ha pagado', ayuda: 'Sumied busca el pago en el banco.' },
  { id: 'pagado', titulo: 'Pagado', ayuda: 'Con el dinero ya en el banco.' },
  { id: 'incobrable', titulo: 'Incobrable o baja', ayuda: 'Lo ha decidido QBO.' },
]

/** La parada que cuenta para el calendario: la puesta a mano, o «el banco dice que ha pagado» por el enlace. */
export function paradaDe(r: ReciboImpagado): Parada {
  if (r.estado === 'pagado' || pagadoOtraVia(r)) return 'pagado'
  if (r.parada === 'dice_que_ha_pagado' || r.enlace?.estado === 'banco_dice_pagado') return 'dice_que_ha_pagado'
  if (r.parada === 'pausado') return 'pausado'
  return null
}

export const enviados = (r: ReciboImpagado) => r.avisos.filter((a) => a.estado === 'enviado')

export function columnaDe(r: ReciboImpagado): Columna {
  if (r.estado === 'pagado' || pagadoOtraVia(r)) return 'pagado'
  if (r.estado === 'incobrable') return 'incobrable'
  if (paradaDe(r) === 'dice_que_ha_pagado') return 'dice_pagado'
  return enviados(r).length ? 'enviado' : 'por_avisar'
}

const ddmm = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const haceDias = (desde: string | null, hoy: string) => {
  if (!desde) return ''
  const n = Math.max(0, Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000))
  return n === 0 ? 'hoy' : n === 1 ? 'hace 1 día' : `hace ${n} días`
}

/** Lo que dice la tarjeta de un recibo, debajo del nombre: «48,40 € · hace 2 días» y la línea de cómo va. */
export function lineasDe(r: ReciboImpagado, d: DatosRecobro): { importe: string; detalle: string; tono?: 'duda' | 'mal' | 'bien' } {
  const parte = (r.otraViaCent ?? 0) > 0 && debeCent(r) > 0
  const importe = `${eurosCent(parte ? debeCent(r) : r.devueltoCent)} · ${haceDias(r.devueltoEl, d.hoy)}`
  const col = columnaDe(r)
  if (pagadoOtraVia(r)) return { importe, detalle: `Pagado por ${r.otraVia ?? 'otra vía'}${r.otraViaEl ? ` el ${ddmm(r.otraViaEl)}` : ''}: no se le reclama`, tono: 'bien' }
  if (col === 'pagado') return { importe, detalle: r.enlace?.pagadoRef ? `Pagado con el enlace · abono ${r.enlace.pagadoRef}` : 'Pagado', tono: 'bien' }
  if (col === 'incobrable') return { importe, detalle: 'Dado por incobrable' }
  if (col === 'dice_pagado') {
    return { importe, detalle: r.enlace?.estado === 'banco_dice_pagado' ? `El banco dice que ha pagado (${ddmm(r.enlace.bancoDiceAt?.slice(0, 10) ?? null)}): se espera al dinero` : 'Se espera a ver el dinero en el banco' }
  }
  const c = calendario({ devueltoEl: r.devueltoEl ?? d.hoy, hoy: d.hoy, ajustes: { cadaDias: d.ajustes.cadaDias, avisos: d.ajustes.avisos }, parada: paradaDe(r), avisosEnviados: enviados(r).map((a) => a.el) })
  if (r.parada === 'pausado') return { importe, detalle: `Pausado por QBO${r.paradaPor ? ` (${r.paradaPor})` : ''}` }
  if (c.tocaHoy?.tipo === 'decide_qbo') return { importe, detalle: 'Ya no hay más avisos: lo decide QBO', tono: 'mal' }
  const fallo = r.avisos.at(-1)?.estado === 'fallo' ? r.avisos.at(-1) : null
  if (fallo) return { importe, detalle: `No salió el último aviso: ${fallo.motivo ?? 'sin motivo'}`, tono: 'mal' }
  if (!r.correoVale) return { importe, detalle: r.motivo ? `${r.motivo} · falta el correo en su ficha` : 'Falta el correo en su ficha', tono: 'duda' }
  if (parte && !enviados(r).length) return { importe, detalle: `Devolvió ${eurosCent(r.devueltoCent)} y ya ha pagado ${eurosCent(r.otraViaCent)} por ${r.otraVia ?? 'otra vía'}: debe el resto` }
  if (!enviados(r).length) return { importe, detalle: r.motivo ?? (r.sinCargo ? 'No se llegó a cargar' : 'Devuelto') }
  const sig = c.siguiente
  const cuando = sig ? (sig.el <= d.hoy ? 'hoy' : `el ${ddmm(sig.el)}`) : ''
  const que = sig?.paso.tipo === 'aviso' ? `aviso ${sig.paso.n}` : 'lo decide QBO'
  return { importe, detalle: `Aviso ${enviados(r).length} de ${d.ajustes.avisos} enviado · ${cuando === 'hoy' ? `hoy toca ${que}` : `${cuando}, ${que}`}` }
}

/** Los recibos que se pueden reclamar: devueltos o reclamados, con deuda real (lo pagado por otra vía no cuenta). */
export const enRecobro = (r: ReciboImpagado) => (r.estado === 'devuelto' || r.estado === 'reclamado') && debeCent(r) > 0

/** La lista de hoy, con lo que hace falta para «Enviar los N avisos». */
export interface ListaDeHoy {
  frase: string
  /** Los que se pueden enviar (con correo en la ficha), con su vista previa. */
  avisos: (AvisoPreparado & { correo: string; asunto: string; texto: string })[]
  /** Los que tocan pero no se pueden enviar: el porqué, en palabras. */
  sinPoder: { reciboId: string; cliente: string; porque: string }[]
  /** Los que han llegado al día de «Lo decide QBO». */
  decideQbo: string[]
}

export function listaDeHoy(d: DatosRecobro): ListaDeHoy {
  const porId = new Map(d.recibos.map((r) => [r.id, r]))
  const entrada: ReciboEnRecobro[] = d.recibos.filter(enRecobro).map((r) => ({
    reciboId: r.id, cliente: r.cliente, emisor: d.empresa, mes: r.mes, devueltoCent: debeCent(r), devueltoEl: r.devueltoEl ?? d.hoy,
    parada: paradaDe(r), avisosEnviados: enviados(r).map((a) => a.el),
  }))
  const h = avisosDeHoy(entrada, d.hoy, { cadaDias: d.ajustes.cadaDias, avisos: d.ajustes.avisos })
  const avisos: ListaDeHoy['avisos'] = []
  const sinPoder: ListaDeHoy['sinPoder'] = []
  for (const a of h.avisos) {
    const r = porId.get(a.reciboId)!
    if (!r.correoVale || !r.correo) { sinPoder.push({ reciboId: r.id, cliente: r.cliente, porque: 'Falta el correo en su ficha' }); continue }
    const c = correoRecobro({ asunto: d.ajustes.asunto, cuerpo: d.ajustes.cuerpo }, { cliente: r.cliente, mes: r.mes, devueltoCent: debeCent(r), empresa: d.empresa, enlace: '[enlace de pago]', n: a.n, de: a.de })
    avisos.push({ ...a, correo: r.correo, asunto: c.asunto, texto: c.texto, vistaPrevia: c.texto })
  }
  const n = avisos.length
  const frase = n === 0
    ? (sinPoder.length ? `Hoy no se puede enviar ningún aviso: ${sinPoder.length === 1 ? 'al que toca le falta' : `a los ${sinPoder.length} que tocan les falta`} el correo en la ficha.` : 'Hoy no toca ningún aviso.')
    : `Hoy ${n === 1 ? 'toca 1 aviso' : `tocan ${n} avisos`}. No sale ninguno hasta que lo confirméis.`
  return { frase, avisos, sinPoder, decideQbo: h.decideQbo }
}

/** La pregunta antes de enviar la lista: cuántos, a quién y por cuánto. */
export function preguntaLista(avisos: ListaDeHoy['avisos']): { pregunta: string; quienes: string[] } {
  return { pregunta: textoConfirmar(avisos), quienes: avisos.map((a) => `${a.cliente} · aviso ${a.n} de ${a.de} · ${eurosCent(a.enlaceCent)} · ${a.correo}`) }
}

/** «Reclamar» a mano para uno: si se puede y, si no, por qué (la base lo vuelve a mirar al enviar). */
export function puedeReclamar(r: ReciboImpagado, d: DatosRecobro): { si: boolean; porque: string } {
  if (!d.ajustes.reclamarSolo) return { si: false, porque: '«Reclamar solo» está apagado: no sale ningún aviso. Lo enciende un administrador en Ajustes › Cobros.' }
  if (d.faltaTpv) return { si: false, porque: d.faltaTpv }
  if (d.faltaGmail) return { si: false, porque: d.faltaGmail }
  if (pagadoOtraVia(r)) return { si: false, porque: `Ya lo ha pagado por ${r.otraVia ?? 'otra vía'}: no se le reclama.` }
  if (!enRecobro(r)) return { si: false, porque: 'Este recibo ya no está devuelto.' }
  if (paradaDe(r)) return { si: false, porque: r.parada === 'pausado' ? 'Está pausado: primero «Seguir con los avisos».' : 'Dice que ha pagado: se espera a ver el dinero.' }
  if (!r.correoVale) return { si: false, porque: 'Falta el correo en su ficha.' }
  const hechos = enviados(r)
  if (hechos.length >= d.ajustes.avisos) return { si: false, porque: `Ya se le han mandado los ${d.ajustes.avisos} avisos: lo decide QBO.` }
  if (hechos.at(-1)?.el === d.hoy) return { si: false, porque: 'Ya se le ha mandado un aviso hoy: nunca dos el mismo día.' }
  return { si: true, porque: '' }
}

/** Lo de «Si no paga»: la regla en palabras (de serie, «cada 3 días, 3 avisos»). */
export function siNoPaga(d: DatosRecobro): string {
  const { cadaDias, avisos } = d.ajustes
  return `cada ${cadaDias} ${cadaDias === 1 ? 'día' : 'días'}, ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}`
}

export const fraseAjustes = (d: DatosRecobro) => textoAjustes({ cadaDias: d.ajustes.cadaDias, avisos: d.ajustes.avisos })
export const diaQbo = (d: DatosRecobro) => diaDecideQbo({ cadaDias: d.ajustes.cadaDias, avisos: d.ajustes.avisos })
export const enlaceCent = importeEnlaceCent
/** Lo que se debe de verdad: lo devuelto de los que siguen en recobro, menos lo ya pagado por otra vía. */
export const totalDebe = (d: DatosRecobro) => d.recibos.filter(enRecobro).reduce((s, r) => s + debeCent(r), 0)
/** El bloqueo de los avisos, en una frase (o null): el interruptor, el TPV y el Gmail de la empresa. */
export function bloqueoDe(d: DatosRecobro): string | null {
  if (!d.ajustes.reclamarSolo) return '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende un administrador en Ajustes › Cobros.'
  return d.faltaTpv ?? d.faltaGmail ?? null
}
