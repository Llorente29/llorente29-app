// src/modules/conta/empresa/envioAutomaticoTexto.ts
//
// Lo que dice «Envío automático» (EnvioAutomatico.tsx). Puro.

import type { EnvioAutomatico } from '@/modules/conta/services/enviarFacturasService'

const facturas = (n: number) => (n === 1 ? '1 factura ya hecha' : `${n} facturas ya hechas`)

/** Las frases de debajo del estado, en orden. */
export function estadoEnvioAutomatico(d: EnvioAutomatico, envioEncendido: boolean): string[] {
  const l = [d.conectado
    ? 'Cada factura que Sumied emite sola le llega a su cliente por correo, el mismo día, sin que nadie pulse nada.'
    : 'Sumied emite las facturas, pero no manda ninguna sola: se quedan hechas, sin enviar.']
  if (d.esperaDias) l.push(`La factura de cada recibo se hace cuando han pasado ${d.esperaDias} días hábiles completos desde el cargo, por si el banco lo devuelve.`)
  if (d.emisionApagada) l.push('La emisión automática de esta empresa está apagada: mientras lo esté, no hay nada que enviar solo.')
  if (d.conectado && !envioEncendido) l.push('El envío de facturas está apagado arriba: mientras lo esté, no sale ninguna.')
  if (d.pendientes > 0) l.push(d.conectado ? `Quedan por salir ${facturas(d.pendientes)}.` : `Ahora hay ${facturas(d.pendientes)} sin enviar.`)
  if (!d.puede) l.push('Solo lo cambia el administrador de Sumied.')
  return l
}

/** La pregunta de antes de conectar: qué pasa desde ahora y qué saldría ya. */
export function preguntaAlConectar(d: EnvioAutomatico): string {
  const ya = d.pendientes > 0 ? ` Hay ${facturas(d.pendientes)} sin enviar: ${d.pendientes === 1 ? 'saldrá' : 'saldrán'} a sus clientes en la próxima pasada.` : ' Ahora mismo no hay ninguna esperando.'
  return `Desde ahora, cada factura que Sumied emita sola saldrá por correo a su cliente sin preguntar.${ya} El aviso de cargo no cambia: se sigue mandando solo cuando tú lo autorizas.`
}
