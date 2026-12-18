// src/modules/conta/facturacion/recibos/otraVia.ts
//
// E9b · paso 3 · «Cobrado por otra vía» (maqueta E9, estado 4), con lo que decidió Julio el 10/12 a las 15:10:
//   · Solo se casa el recibo con un MOVIMIENTO DEL BANCO: el que propone Sumied (las propuestas de conta_recibos_cobros,
//     E9e) u otro que se elija. Bizum, tarjeta o efectivo sin movimiento del banco no están en este paso.
//   · «Guardar» no emite: apunta el cobro y la factura sale en el siguiente «Emitir lo nuevo» de «Facturar el mes».
//   · El recargo no se toca a mano: es lo pagado de verdad menos las cuotas, hasta 2,00 € por cuota (el motor K14,
//     «aplicar» de _shared/cobro/porBanco.ts, el mismo que casa el banco). Se enseña como «Gastos de devolución» si lo hay.
//   · Al guardar, el cruce K14 de la empresa se hace en ese momento (el mismo motor que el de cada noche): el recibo sale
//     ya pagado. Los avisos se paran solos: el calendario del recobro solo avisa lo que se debe (_shared/cobros/recobro.ts).
//
// 5hctz5 (Julio, 17/12) · La lista trae también los movimientos sin casar del banco de las OTRAS empresas de la cuenta (un
// cliente de Anny que paga al banco de QBO), con su empresa. Elegido uno de ellos, el cobro es de esa empresa (lo factura
// ella, como el cruce DA1b) y aquí las cuotas dejan de deberse, sin factura (conta_cobro_otra_empresa).
//
// Aquí solo lo que se calcula: qué pagaría un movimiento, qué hará al guardar y la frase de después. Sin base.

import { aplicar, eurosTexto, type ReciboSinCobrar } from '../../../../../supabase/functions/_shared/cobro/porBanco.ts'
import { ddmm, fechaLarga, type FilaRecibo, type PropuestaBd } from './modelo'
import type { Disponible } from './modelo'

/** Un movimiento del banco que K14 aún no ha casado (por confirmar o sin cliente) y que nadie ha decidido. */
export interface Movimiento {
  id: string
  fecha: string
  cent: number
  via: string
  ordenante: string | null
  /** El concepto del banco, tal cual llega en el extracto. */
  concepto: string | null
  /** El banco (su nombre corto). */
  banco: string | null
  /** Por qué lo propone Sumied, si lo propone: es de este cliente, o trae justo lo que debe. */
  por: 'cliente' | 'importe' | null
  porque: string | null
  /** 5hctz5 · Si es del banco de otra empresa de la cuenta: cuál (su id y su nombre). Vacío: de esta empresa. */
  otraEmpresa?: { id: string; nombre: string } | null
}

const eur = (cent: number) => `${eurosTexto(cent)} €`

/** La vía del movimiento, en palabras («por transferencia»). */
export function viaEnPalabras(via: string): string {
  return via === 'bizum' ? 'Bizum' : via === 'cajero' ? 'ingreso en cajero' : via === 'traspaso' ? 'traspaso' : via === 'tarjeta' ? 'tarjeta' : 'transferencia'
}

/** La etiqueta corta de por qué casa (la píldora verde de la maqueta). */
export function porQueCasa(m: Pick<Movimiento, 'por'>): string | null {
  return m.por === 'cliente' ? 'Es de este cliente' : m.por === 'importe' ? 'Trae justo lo que debe' : null
}

/** «Cobrado por otra vía» se puede hacer con lo que se debe por ninguna vía, con ficha (hace falta su cliente). */
export function puedeOtraVia(f: FilaRecibo | null): Disponible {
  if (!f) return { puede: false, porque: 'Elige un recibo de la lista' }
  if (f.anulado) return { puede: false, porque: 'Está anulado: no es deuda' }
  if (f.sinFicha || !f.partyId) return { puede: false, porque: 'Antes hay que atar el pagador a su cliente' }
  if (f.fase === 'incobrable') return { puede: false, porque: 'Está dado por incobrable' }
  if (f.debeCent <= 0 || !f.cuotasDebe.some((c) => c.devuelta)) return { puede: false, porque: 'No debe nada' }
  return { puede: true, porque: null }
}

/** Las propuestas de la base, como movimientos (sin el concepto ni el banco, que se leen aparte). */
export function deLaPropuesta(p: PropuestaBd): Movimiento {
  return { id: p.movement_id, fecha: p.fecha, cent: p.cent, via: p.via, ordenante: p.ordenante, concepto: null, banco: null, por: p.por, porque: p.porque }
}

/** Lo que pagaría un movimiento de lo que debe este recibo: el motor K14 («aplicar»), con sus cuotas devueltas. */
export interface Previsto {
  /** Las cuotas del recibo que quedan pagadas. */
  cuotas: number
  /** 5hctz5 · Cuáles (sus cargos de GoCardless), de la más antigua a la más nueva. */
  ids: string[]
  pagaCent: number
  /** Los gastos de devolución: lo pagado de verdad menos las cuotas, hasta el recargo de la empresa (de serie 2,00 €) por cuota. */
  recargoCent: number
  /** Lo que sobra: cobro del cliente del mes. */
  sobraCent: number
  /** Lo que seguiría debiendo (sin recargo). */
  quedaCent: number
}

export function loQuePaga(m: Pick<Movimiento, 'cent' | 'fecha'>, f: Pick<FilaRecibo, 'cuotasDebe'>, recargoCent?: number): Previsto {
  const devueltas: ReciboSinCobrar[] = f.cuotasDebe.filter((c) => c.devuelta).map((c) => ({ gcId: c.gcId, partyId: '', fecha: c.fecha, importeCent: c.cent, sinRecargo: c.sinRecargo }))
  const a = aplicar(m.cent, m.fecha, devueltas, recargoCent)
  const pagaCent = a.recibos.reduce((t, r) => t + r.importeCent, 0)
  const debe = f.cuotasDebe.reduce((t, c) => t + c.cent, 0)
  return { cuotas: a.recibos.length, ids: a.recibos.map((r) => r.gcId), pagaCent, recargoCent: a.recargoCent, sobraCent: a.cobroCent, quedaCent: debe - pagaCent }
}

/** Una línea de «Al guardar, Sumied»: lo que va en negrita y el resto. */
export interface LineaHara { antes?: string; fuerte: string; despues: string }

/** Lo que hará al guardar (maqueta E9, estado 4, con las decisiones del 10/12: no emite, no hay Bitrix24). */
export function loQueHaraOtraVia(f: Pick<FilaRecibo, 'numero'>, m: Pick<Movimiento, 'fecha' | 'cent' | 'via' | 'otraEmpresa'>, p: Previsto): LineaHara[] {
  const via = viaEnPalabras(m.via)
  if (m.otraEmpresa) {
    // 5hctz5 · El cobro es de la otra empresa: ella lo factura (Julio, 16/12 11:31); aquí solo deja de deberse.
    const otra = m.otraEmpresa.nombre
    return [
      { antes: `Da el recibo ${f.numero} por `, fuerte: p.quedaCent > 0 ? `pagado en parte el ${ddmm(m.fecha)}` : `cobrado el ${ddmm(m.fecha)}`, despues: ` por ${via} al banco de ${otra}: ${p.cuotas === 1 ? 'una cuota' : `${p.cuotas} cuotas`} (${eur(p.pagaCent)}).` },
      { fuerte: `Aquí no hace factura`, despues: `: el cobro de ${eur(m.cent)} es de ${otra}, que lo factura en su «Facturar el mes».` },
      p.quedaCent > 0
        ? { fuerte: 'Los avisos siguen', despues: ` por lo que falta: ${eur(p.quedaCent)}.` }
        : { fuerte: 'Para los avisos', despues: ': ya no se le reclama.' },
    ]
  }
  const fuerte = p.quedaCent > 0 ? `pagado en parte el ${ddmm(m.fecha)}` : `cobrado el ${ddmm(m.fecha)}`
  const partes = [`el recibo (${eur(p.pagaCent)})`, ...(p.recargoCent > 0 ? [`los gastos de devolución (${eur(p.recargoCent)})`] : []), ...(p.sobraCent > 0 ? [`${eur(p.sobraCent)} más como cobro del mes`] : [])]
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0]
  return [
    { antes: `Da el recibo ${f.numero} por `, fuerte, despues: ` por ${via}.` },
    { fuerte: 'Apunta el cobro para facturar', despues: `: la factura sale en el siguiente «Emitir lo nuevo» de «Facturar el mes», con fecha ${fechaLarga(m.fecha)} por ${eur(m.cent)}: ${lista}.` },
    p.quedaCent > 0
      ? { fuerte: 'Los avisos siguen', despues: ` por lo que falta: ${eur(p.quedaCent)}.` }
      : { fuerte: 'Para los avisos', despues: ': ya no se le reclama.' },
  ]
}

/** Lo que dejó el cruce en la base para ese movimiento (conta_banco_cobro y conta_banco_cobro_recibo). */
export interface Cruzado { estado: string; fecha: string; cent: number; via: string; recargoCent: number; cobroCent: number; cuotas: string[] }

/**
 * La frase de después (regla 8: con contenido), con lo que dice la base. Si el cruce no ha pagado ninguna cuota de este
 * recibo, no es un éxito: se dice qué ha pasado.
 */
export function fraseCobrado(f: Pick<FilaRecibo, 'numero' | 'nombre' | 'cuotasDebe'>, c: Cruzado): { bien: boolean; frase: string } {
  const suyas = f.cuotasDebe.filter((q) => c.cuotas.includes(q.gcId))
  if (c.estado !== 'casado') return { bien: false, frase: `El movimiento del ${ddmm(c.fecha)} de ${eur(c.cent)} no ha quedado casado con este cliente: Sumied lo deja como estaba.` }
  if (!suyas.length) return { bien: false, frase: `El movimiento del ${ddmm(c.fecha)} de ${eur(c.cent)} es ya de este cliente, pero no paga ninguna cuota de este recibo (no alcanza o paga otra más antigua). Sigue debiendo.` }
  const paga = suyas.reduce((t, q) => t + q.cent, 0)
  const queda = f.cuotasDebe.reduce((t, q) => t + q.cent, 0) - paga
  const detalle = [`recibo ${eur(paga)}`, ...(c.recargoCent > 0 ? [`${eur(c.recargoCent)} de gastos de devolución`] : []), ...(c.cobroCent > 0 ? [`${eur(c.cobroCent)} de cobro del mes`] : [])].join(' + ')
  return {
    bien: true,
    frase: `${f.numero} · ${f.nombre}: ${queda > 0 ? 'pagado en parte' : 'cobrado'} el ${ddmm(c.fecha)} por ${viaEnPalabras(c.via)}, ${eur(c.cent)} (${detalle}). `
      + `La factura sale en el siguiente «Emitir lo nuevo».${queda > 0 ? ` Sigue debiendo ${eur(queda)}.` : ' Los avisos se paran.'}`,
  }
}

/** Los otros movimientos, para elegir: los que encajan con lo buscado (importe o nombre), los más recientes primero. */
export function buscarMovimientos(ms: readonly Movimiento[], texto: string): Movimiento[] {
  const t = texto.trim().toLowerCase().replace(/\s*€$/, '')
  const orden = [...ms].sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id))
  if (!t) return orden
  return orden.filter((m) => eurosTexto(m.cent).includes(t) || eurosTexto(m.cent).replace('.', '').includes(t)
    || `${m.ordenante ?? ''} ${m.concepto ?? ''} ${m.otraEmpresa?.nombre ?? ''}`.toLowerCase().includes(t))
}
