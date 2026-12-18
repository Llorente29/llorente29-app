// src/modules/conta/crm/cobranza/reclamar.ts
//
// CBV3 · Cobranza viva · «Reclamar» desde la fila, por dentro. Puro: no lee ni escribe nada.
// Decisión de Julio (18/12): la carta NO sale por el correo del CRM. Sale con el sistema de avisos de Facturación › Recibos
// y cobros, la edge conta-recobro-enviar, la de «Reclamar ahora», con la sesión de quien pulsa y un recibo cada vez. La base
// decide el aviso que toca, el calendario, «nunca dos el mismo día», el Gmail y la plantilla: el CRM solo pulsa y enseña
// la respuesta (regla 8). Para que pida lo mismo que «Reclamar ahora», el recibo, el importe y la referencia salen de
// la MISMA fila de Recibos y cobros (construirFilas) y de sus mismas funciones (puedeReclamar, totalAPagar,
// conceptoPago), sin cambiar nada de esa pantalla.
import { conceptoPago, puedeReclamar, totalAPagar } from '@/modules/conta/facturacion/recibos/reclamar'
import type { FilaRecibo } from '@/modules/conta/facturacion/recibos/modelo'
import type { ClienteBase } from '@/modules/conta/crm/cobranza/modelo'
import { euros } from '@/modules/conta/crm/cobranza/modelo'

/** Lo que se manda a conta-recobro-enviar: lo mismo que manda «Reclamar ahora» (RecibosCobrosPage, mandar). */
export interface PedidoReclamo {
  recibo: string
  importeCent: number
  referencia: string | null
  /** El número del recibo, para decirlo en pantalla (AAAA-MM/NNNN). */
  numero: string
  nombre: string
}

/**
 * La referencia del pago, como «Reclamar ahora»: «REC AAAA-MM/NNNN» si el número del recibo tiene esa forma, y si no,
 * ninguna (la base no admite otra). Es la expresión de RecibosCobrosPage (referencia) y de reclamar.ts (avisoDeLaBase).
 */
export const referenciaDe = (f: Pick<FilaRecibo, 'numero'>): string | null => (/^\d{4}-\d{2}\/\d{4}$/.test(f.numero) ? conceptoPago(f) : null)

/** El pedido para una fila de Recibos y cobros que se puede reclamar. */
export function pedidoDe(f: FilaRecibo): PedidoReclamo {
  return { recibo: f.reciboRecobro!, importeCent: totalAPagar(f), referencia: referenciaDe(f), numero: f.numero, nombre: f.nombre }
}

export type Eleccion = { fila: FilaRecibo; porque: null } | { fila: null; porque: string }

/**
 * Entre las filas de Recibos y cobros de un mes, la del cliente que se reclamaría. No elige por nadie: con más de una
 * que se pueda reclamar, se dice y se manda a Recibos y cobros. Sin ninguna, el porqué de la primera (puedeReclamar).
 */
export function filaDelCliente(filas: readonly FilaRecibo[], partyId: string): Eleccion | null {
  const suyas = filas.filter((f) => f.partyId === partyId)
  if (!suyas.length) return null
  const reclamables = suyas.filter((f) => puedeReclamar(f).puede)
  if (reclamables.length === 1) return { fila: reclamables[0], porque: null }
  if (reclamables.length > 1) {
    return { fila: null, porque: `Tiene ${reclamables.length} recibos por reclamar: elige cuál en Recibos y cobros.` }
  }
  const conDeuda = suyas.find((f) => f.debeCent > 0) ?? suyas[0]
  return { fila: null, porque: puedeReclamar(conDeuda).porque ?? 'No hay nada que reclamar.' }
}

/** Qué aviso saldría, leído sin escribir: el siguiente al último enviado. La base lo decide al enviar. */
export function avisoQueSale(aviso: ClienteBase['aviso']): string {
  if (!aviso) return 'el primer aviso'
  if (aviso.n >= aviso.de) return `ninguno más: ya salieron los ${aviso.de} avisos (lo siguiente es la suspensión)`
  return `el aviso ${aviso.n + 1} de ${aviso.de}`
}

/** La frase del diálogo: «Sale el aviso 2 de 3 a Cliente SL por 121,00 € (recibo 2026-11/0001).» */
export function fraseDelReclamo(p: PedidoReclamo, aviso: ClienteBase['aviso']): string {
  return `Sale ${avisoQueSale(aviso)} a ${p.nombre} por ${euros(p.importeCent)} (recibo ${p.numero}).`
}

/** Los meses que se miran, del de hoy hacia atrás hasta el de la deuda más antigua (máximo 12): como haría una persona. */
export function mesesAMirar(hoy: string, dias: number): string[] {
  const d = new Date(`${hoy.slice(0, 10)}T12:00:00Z`)
  const desde = new Date(d.getTime() - Math.max(0, dias) * 86_400_000)
  const hasta = `${desde.getUTCFullYear()}-${String(desde.getUTCMonth() + 1).padStart(2, '0')}`
  const meses: string[] = []
  let y = Number(hoy.slice(0, 4))
  let m = Number(hoy.slice(5, 7))
  while (meses.length < 12) {
    const mes = `${y}-${String(m).padStart(2, '0')}`
    meses.push(mes)
    if (mes <= hasta) break
    m -= 1
    if (m === 0) { m = 12; y -= 1 }
  }
  return meses
}

/** El texto del botón que lleva a Recibos y cobros: esa pantalla no abre un cliente por la URL, así que se dice. */
export const textoIrARecibos = (nombre: string) => `Abre Recibos y cobros y busca a ${nombre}`
