// src/modules/conta/facturacion/recibos/reclamar.ts
//
// E9b · paso 4 · «Reclamar ahora» (maqueta E9, estado 3), por dentro. Puro: no lee ni escribe nada.
// Reglas de Julio que guarda:
//   · Nada sale a ningún cliente mientras el envío de avisos de la empresa («Reclamar solo», conta_recobro_ajuste) esté
//     apagado. Apagado de serie; solo lo enciende Julio en Ajustes › Cobros. Es la misma regla del R24r
//     (puedeSalir, _shared/cobros/recobro.ts): ni con confirmación.
//   · FP2e (14/12) · Encendido, «Enviar el aviso» lo manda de verdad por el Gmail de la empresa (conta-recobro-enviar),
//     solo por correo y solo si Julio ha abierto la empresa (RECOBRO_ENVIO_REAL). «Mandarme una prueba» lo manda solo al
//     correo de quien pulsa, también con todo apagado. Lo que pasa se dice en pantalla (regla 8). La vista previa es el
//     correo que sale: el texto de la empresa (o el de serie) con sus huecos (componerAviso, el mismo que el servidor).
//   · Cómo se le pide el pago: datos de transferencia con el IBAN de la empresa y el concepto «REC <recibo>»; el enlace de
//     pago con tarjeta, en gris mientras no haya TPV de Redsys.
//   · Por dónde: el correo o el móvil (WhatsApp) de su ficha. Sin ellos, esa vía no se puede elegir.
//   · Cuenta como el aviso siguiente del calendario del R24r (calendario, recobro.ts).

import { avisosNormales, calendario, puedeSalir, type AjustesRecobro, type Parada, avisoQueToca, seReparten, ultimoAviso } from '../../../../../supabase/functions/_shared/cobros/recobro.ts'
import { cuandoEs, ddmm, euros, nombreDelMes, type FilaRecibo } from './modelo'
import { DESPACHO_SIN_NOMBRE, loDecide } from '@/modules/conta/lib/nombreDespacho'
import { componerAviso, ENLACE_EN_PRUEBA, type CorreoAviso, type Vias } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo.ts'
import type { Desglose } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'
import type { TextosAviso } from '../../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import type { Plantilla } from '../../../../../supabase/functions/_shared/cobros/plantillaAviso.ts'
import { formasDelAviso, type FormaPago } from '@/modules/conta/lib/formasPago'

export interface Disponible { puede: boolean; porque: string | null }

/** ¿Se puede abrir «Reclamar ahora» con este recibo? Solo con lo que debe por ninguna vía, con ficha y sin parar. */
export function puedeReclamar(f: FilaRecibo | null): Disponible {
  const no = (porque: string): Disponible => ({ puede: false, porque })
  if (!f) return no('Elige un recibo de la lista')
  if (f.anulado) return no('Está anulado: no es deuda')
  if (f.sinFicha) return no('Antes hay que atar el pagador a su cliente')
  if (f.fase === 'incobrable') return no('Está dado por incobrable: no se le reclama')
  if (f.debeCent <= 0 || !f.reciboRecobro) return no('No debe nada: no hay nada que reclamar')
  if (f.parada === 'dice_que_ha_pagado') return no('Dice que ha pagado: se espera a ver el dinero en el banco')
  if (f.promesaCrm) return no(`Promete pagar el ${f.promesaCrm.slice(8, 10)}/${f.promesaCrm.slice(5, 7)} (Nexo): los avisos esperan hasta esa fecha`)
  if (f.parada === 'pausado') return no('Los avisos están en pausa: pulsa «Seguir con los avisos»')
  if (!f.correo && !f.movil) return no('Su ficha no tiene correo ni móvil: no hay por dónde avisarle')
  return { puede: true, porque: null }
}

/** El concepto con el que se reconoce el pago en el banco: «REC 2026-12/0003». */
export const conceptoPago = (f: Pick<FilaRecibo, 'numero'>) => `REC ${f.numero}`

/** Lo que paga: lo que debe más el recargo (2,00 € por cuota devuelta; 0 si no se llegó a cargar). */
export const totalAPagar = (f: Pick<FilaRecibo, 'debeCent' | 'recargoCent'>) => f.debeCent + f.recargoCent

/** El IBAN como en la maqueta: «ES•• •••• •••• •••• •••• 7181». Sin IBAN, null. */
export function ibanOculto(iban: string | null): string | null {
  const s = (iban ?? '').replace(/\s+/g, '').toUpperCase()
  if (s.length < 8) return null
  const grupos = Math.ceil((s.length - 4) / 4)
  return [`${s.slice(0, 2)}••`, ...Array.from({ length: grupos - 1 }, () => '••••'), s.slice(-4)].join(' ')
}

/** El chip del título: «280,30 € · recibo de diciembre + recargo». */
export function chipReclamar(f: Pick<FilaRecibo, 'debeCent' | 'recargoCent' | 'mes' | 'arrastradoCent'>): string {
  const de = f.arrastradoCent > 0 ? `recibos hasta ${nombreDelMes(f.mes)}` : `recibo de ${nombreDelMes(f.mes)}`
  return `${euros(totalAPagar(f))} · ${de}${f.recargoCent > 0 ? ' + recargo' : ''}`
}

/** Qué aviso es, de cuántos, y qué pasa después si no paga (la nota de debajo de «Por dónde»). */
export function cualAviso(e: { devueltoEl: string; hoy: string; ajustes: AjustesRecobro; parada: Parada; enviados: readonly { n: number; el: string }[]; despacho?: string }): { n: number; de: number; nota: string } {
  const decide = loDecide(e.despacho ?? DESPACHO_SIN_NOMBRE)
  const de = e.ajustes.avisos
  const hechos = ultimoAviso(e.enviados)
  const normales = avisosNormales(e.ajustes)
  if (hechos >= normales) return { n: hechos + 1, de, nota: `Ya salieron los ${seReparten(e.ajustes) ? '' : `${normales} `}avisos: este va aparte y no cambia el calendario. ${decide}.` }
  // SUS5 · Repartidos hasta la suspensión, si ya no caben más sale el último (el mismo número que pone la base).
  const n = seReparten(e.ajustes) ? avisoQueToca(e.hoy, hechos, normales, e.ajustes.suspensionDia as number) : hechos + 1
  const c = calendario({ devueltoEl: e.devueltoEl, hoy: e.hoy, ajustes: e.ajustes, parada: e.parada, avisosEnviados: [...e.enviados.map((a) => a.el), e.hoy], hechos: n })
  const luego = !c.siguiente ? ''
    : c.siguiente.paso.tipo === 'decide_qbo' ? ` Después, si no paga, pasa a «${decide}».`
    : c.siguiente.paso.tipo === 'suspension' ? ` Si sigue sin pagar, ${cuandoEs(e.hoy, c.siguiente.el).toLowerCase()} toca la suspensión del servicio (${e.ajustes.solos?.suspension ? 'sale sola' : 'sale cuando la confirméis'}).`
    : ` Si sigue sin pagar, ${cuandoEs(e.hoy, c.siguiente.el).toLowerCase()} toca el aviso ${c.siguiente.paso.n}.`
  return { n, de, nota: `Cuenta como el aviso ${n} de ${de}.${luego}` }
}

export type Canal = 'correo' | 'whatsapp'

/** El mensaje, como le llegaría (la vista previa). Con el IBAN como en la maqueta; sin IBAN, lo dice. */
export interface Mensaje {
  asunto: string
  saludo: string
  /** «El recibo de diciembre de <b>CLIENTE</b> (278,30 €) nos ha llegado devuelto por el banco el 04/12.» */
  antes: string; cliente: string; despues: string
  pide: string
  /** FP2b · Si el aviso lleva enlace de pago (tarjeta y/o Bizum): la frase con el hueco del enlace de ESTE recibo; null si no. */
  enlace: string | null
  /** FP2b · Si lleva transferencia (en el aviso de serie, siempre). */
  conTransferencia: boolean
  iban: string | null
  titular: string
  importe: string
  concepto: string
  cierre: string
  firma: string
}

export function mensajeReclamar(f: Pick<FilaRecibo, 'nombre' | 'mes' | 'numero' | 'debeCent' | 'recargoCent' | 'devueltoEl' | 'arrastradoCent'>, empresa: string, iban: string | null, vias?: { tarjeta: boolean; bizum: boolean; transferencia: boolean }): Mensaje {
  const mes = nombreDelMes(f.mes)
  const que = f.arrastradoCent > 0 ? `Los recibos pendientes hasta ${mes}` : `El recibo de ${mes}`
  const pasado = f.recargoCent > 0
    ? `${f.arrastradoCent > 0 ? ' nos han llegado devueltos' : ' nos ha llegado devuelto'} por el banco${f.devueltoEl ? ` el ${ddmm(f.devueltoEl)}` : ''}.`
    : ' no se ha podido cobrar.'
  return {
    asunto: `${f.arrastradoCent > 0 ? 'Recibos pendientes' : `Recibo de ${mes} pendiente`} · ${empresa}`,
    saludo: 'Hola,',
    antes: `${que} de `, cliente: f.nombre, despues: ` (${euros(f.debeCent)})${pasado}`,
    enlace: vias && (vias.tarjeta || vias.bizum) ? `Con ${vias.tarjeta && vias.bizum ? 'tarjeta o Bizum' : vias.bizum ? 'Bizum' : 'tarjeta'}, en un minuto: enlace de pago de este recibo` : null,
    conTransferencia: !vias || vias.transferencia,
    pide: f.recargoCent > 0 ? `Puedes pagarlo por transferencia, con ${euros(f.recargoCent)} de gastos de devolución:` : 'Puedes pagarlo por transferencia:',
    iban: ibanOculto(iban), titular: empresa.toUpperCase(),
    importe: euros(totalAPagar(f)), concepto: conceptoPago(f),
    cierre: 'En cuanto lo veamos en el banco te mandamos la factura.',
    firma: empresa,
  }
}

/** La cabecera de la vista previa, según por dónde va. */
export function cabeceraVista(canales: ReadonlySet<Canal>): string {
  if (canales.has('correo') && canales.has('whatsapp')) return 'Vista previa del correo (el WhatsApp lleva el mismo texto, sin asunto)'
  if (canales.has('whatsapp')) return 'Vista previa del WhatsApp'
  return 'Vista previa del correo'
}

/** La línea de abajo del diálogo: qué pasa al pulsar «Enviar el aviso». */
export function pieReclamar(reclamarSolo: boolean): string {
  return reclamarSolo
    ? 'Sale por el correo de la empresa al pulsar Enviar, y queda apuntado en el recibo'
    : 'Reclamar solo está apagado: este aviso no sale; Sumied te enseña lo que saldría'
}

/** FP2e · Las vías del aviso con las formas de la empresa. Sin leerlas, como de serie: solo transferencia. */
export function viasDeFormas(formas: readonly FormaPago[] | null | undefined): Vias {
  if (!formas) return { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
  const si = (id: FormaPago['forma']) => formasDelAviso(formas).some((f) => f.forma === id)
  return { tarjeta: si('tarjeta'), bizum: si('bizum'), transferencia: si('transferencia'), domiciliacion: si('domiciliacion') }
}

/**
 * FP2e · El correo que sale, como lo verá el cliente: el texto de la empresa o el de serie, con sus huecos rellenos y el
 * hueco del enlace de pago (el de verdad se crea al enviar). Lo mismo que compone el servidor (componerAviso).
 */
export function vistaDelAviso(f: Pick<FilaRecibo, 'nombre' | 'mes' | 'numero' | 'debeCent' | 'recargoCent'>, e: {
  empresa: string; iban: string | null; textos: TextosAviso | null | undefined; tipo: 'aviso' | 'suspension'; n: number; de: number; suspensionDia: number | null; /** SUS5 · Repartidos: el plazo es el día del siguiente comunicado. */ repartir?: boolean; vias: Vias
  /** FP2g · La plantilla de la empresa y su color (sin ellos, de serie). */
  plantilla?: Plantilla | null; colorEmpresa?: string | null
  /** CS1 · La situación de la cuenta (la misma que pone el servidor) y si es la carta de situación. */
  desglose?: Desglose | null; situacion?: boolean
}): CorreoAviso {
  return componerAviso({
    tipo: e.tipo, n: e.n, de: e.de, cliente: f.nombre, empresa: e.empresa, mes: f.mes, importe_cent: totalAPagar(f),
    referencia: /^\d{4}-\d{2}\/\d{4}$/.test(f.numero) ? conceptoPago(f) : null, suspension_dia: e.suspensionDia, textos: e.textos ?? null, iban: e.iban,
  }, e.vias, ENLACE_EN_PRUEBA, { plantilla: e.plantilla ?? null, colorEmpresa: e.colorEmpresa ?? null, repartir: e.repartir, desglose: e.desglose ?? null, situacion: e.situacion })
}

/**
 * CS1 · Si la situación de la cuenta no suma lo que pide el aviso, el servidor no lo deja salir: la pantalla lo dice antes
 * (regla 31, con las dos cifras). Null: cuadra.
 */
export function desgloseNoCuadra(f: Pick<FilaRecibo, 'nombre' | 'debeCent' | 'recargoCent'>, d: Desglose | null): string | null {
  if (!d) return null
  const pide = totalAPagar(f)
  return d.totalCent === pide ? null : `La situación de la cuenta de ${f.nombre} suma ${euros(d.totalCent)} y el aviso pide ${euros(pide)}: no saldría. Vuelve a leer GoCardless y el banco, o abre el recibo del mes de hoy.`
}

/** FP2e · Lo que el calendario prepara hoy: los avisos y las suspensiones que tocan, cada uno con su recibo. */
export interface PreparadoHoy { f: FilaRecibo; tipo: 'aviso' | 'suspension'; n: number }
/**
 * Regla 7: un recibo al que hoy toca un aviso y no tiene correo en su ficha NO se esconde: sale en `sinCorreo`, con su
 * aviso, para que alguien ponga el correo. Solo salen en `listos` los que se pueden mandar.
 */
export function preparadosDeHoy(filas: readonly FilaRecibo[], suspendidos: ReadonlySet<string>): PreparadoHoy[] {
  return clasificarHoy(filas, suspendidos).listos
}
export function clasificarHoy(filas: readonly FilaRecibo[], suspendidos: ReadonlySet<string>): { listos: PreparadoHoy[]; sinCorreo: PreparadoHoy[] } {
  const listos: PreparadoHoy[] = []
  const sinCorreo: PreparadoHoy[] = []
  const vistos = new Set<string>()
  for (const f of filas) {
    if (!f.tocaHoy || !f.reciboRecobro || vistos.has(f.reciboRecobro)) continue
    const puede = puedeReclamar(f)
    const faltaContacto = !puede.puede && !f.correo && !f.movil
    if (!puede.puede && !faltaContacto) continue
    if (f.tocaHoy.tipo === 'suspension' && suspendidos.has(f.reciboRecobro)) continue
    vistos.add(f.reciboRecobro)
    const p: PreparadoHoy = { f, tipo: f.tocaHoy.tipo === 'suspension' ? 'suspension' : 'aviso', n: f.tocaHoy.tipo === 'aviso' ? f.tocaHoy.n : 0 }
    if (f.correo) listos.push(p)
    else sinCorreo.push(p)
  }
  const orden = (a: PreparadoHoy, b: PreparadoHoy) => a.f.nombre.localeCompare(b.f.nombre, 'es')
  return { listos: listos.sort(orden), sinCorreo: sinCorreo.sort(orden) }
}
/** FP2e · La pregunta antes de mandar los de hoy, con su contenido: cuántos, a quién y cuánto. */
export function preguntaDeHoy(p: readonly PreparadoHoy[]): string {
  const avisos = p.filter((x) => x.tipo === 'aviso')
  const susp = p.filter((x) => x.tipo === 'suspension')
  const total = p.reduce((s, x) => s + totalAPagar(x.f), 0)
  const partes = [
    avisos.length ? (avisos.length === 1 ? `1 aviso (a ${avisos[0].f.nombre})` : `${avisos.length} avisos`) : null,
    susp.length ? (susp.length === 1 ? `1 suspensión del servicio (a ${susp[0].f.nombre})` : `${susp.length} suspensiones del servicio`) : null,
  ].filter(Boolean).join(' y ')
  return `¿Enviar ${partes}? Se pide pagar ${euros(total)} en total. Cada uno sale por el correo de la empresa al correo del cliente (el de su ficha, o el de GoCardless o Bitrix24 si la ficha no lo tiene) y queda apuntado en su recibo.`
}

/**
 * «Enviar el aviso»: lo que pasa de verdad, con su contenido (regla 8). Nunca sale nada: con «Reclamar solo» apagado no
 * sale ningún aviso (puedeSalir, R24r), y encendido Sumied aún no tiene con qué mandarlo. Nada se apunta como enviado.
 */
export function resultadoEnviar(f: Pick<FilaRecibo, 'nombre' | 'numero'>, reclamarSolo: boolean, canales: ReadonlySet<Canal>): string {
  const por = [canales.has('correo') ? 'correo' : null, canales.has('whatsapp') ? 'WhatsApp' : null].filter(Boolean).join(' ni por ')
  const nada = `No le ha llegado nada a ${f.nombre}${por ? ` por ${por}` : ''} y el recibo ${f.numero} sigue igual.`
  const s = puedeSalir({ reclamarSolo, confirmadoPor: 'quien pulsa Enviar' })
  if (!s.si) return `No ha salido. ${s.porque} ${nada}`
  return `No ha salido: Sumied aún no tiene el envío de los avisos (ni correo ni WhatsApp). ${nada}`
}
