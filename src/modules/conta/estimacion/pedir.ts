// src/modules/conta/estimacion/pedir.ts
//
// PED1 (27/12, Julio: «se cree que está terminado y le falta algo que nadie sabe») · «Pedir la factura»: qué falta para que el correo salga, qué ha pasado
// con cada uno y cómo se dice. Sin red (tests/unit/modules/conta/estimacion/pedir.test.ts). Lo que manda es la base: conta_banco_pedir_como.
import { fechaEs } from './libro'

export type EstadoPeticion = 'sin_enviar' | 'saliendo' | 'enviada' | 'fallida'
export interface PeticionComo {
  id: string; para: string; movimientos: string[]; creadaEn: string; estado: EstadoPeticion; enviadaEn: string | null; fallo: string | null
  recordatorioEl: string | null; recordadaEn: string | null; recordatorioFallo: string | null; contestoEn: string | null; respuesta: { estado: string; texto: string | null } | null
}
export interface PedirComo { encendido: boolean; puedoEncender: boolean; desde: string | null; delDespacho: string[]; peticiones: PeticionComo[] }

const CORREO = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/
export const esCorreo = (x: string) => CORREO.test(x.trim())

export type Falta = 'mirar' | 'conectar' | 'encender' | 'correo'
export interface Paso { clave: Falta | 'aviso' | 'recordatorio'; tono: 'ok' | 'falta' | 'ojo'; titulo: string; detalle: string }

/** Lo que hay que tener para enviar, en orden: lo que está, lo que falta y lo que conviene saber. */
export function pasosParaEnviar(c: PedirComo | null, para: string, recordatorio: boolean): Paso[] {
  if (!c) return [{ clave: 'mirar', tono: 'falta', titulo: 'Aún no se sabe si el correo puede salir', detalle: 'Si no cambia en unos segundos, vuelve a abrir la pantalla. Mientras tanto se puede guardar, sin enviar.' }]
  const p = para.trim().toLowerCase()
  const pasos: Paso[] = [
    c.desde ? { clave: 'conectar', tono: 'ok', titulo: `Sale desde ${c.desde}`, detalle: 'Ahí llegan también las respuestas.' }
      : { clave: 'conectar', tono: 'falta', titulo: 'Falta conectar el correo del despacho', detalle: 'Sin él no puede salir nada.' },
    c.encendido ? { clave: 'encender', tono: 'ok', titulo: 'El envío está encendido', detalle: '' }
      : { clave: 'encender', tono: 'falta', titulo: 'El envío de estas peticiones está apagado', detalle: c.puedoEncender ? 'Encenderlo no manda ninguna de las guardadas.' : 'Lo enciende un administrador de Nexo.' },
    esCorreo(p) ? { clave: 'correo', tono: 'ok', titulo: `Para ${p}`, detalle: '' }
      : { clave: 'correo', tono: 'falta', titulo: p ? 'Ese correo no está bien escrito' : 'Falta el correo del cliente', detalle: 'Escríbelo en «Para».' },
  ]
  if (esCorreo(p) && c.delDespacho.includes(p)) {
    pasos.push({ clave: 'aviso', tono: 'ojo', titulo: 'Es un correo del propio despacho', detalle: 'Comprueba que es el que lee el cliente. Si contesta a ese mismo correo, su respuesta entra igual.' })
  }
  pasos.push(recordatorio ? { clave: 'recordatorio', tono: 'ok', titulo: 'Un recordatorio a los 7 días', detalle: 'Solo con lo que siga faltando. Si contesta, no sale.' }
    : { clave: 'recordatorio', tono: 'ojo', titulo: 'Sin recordatorio', detalle: 'Si no contesta, nadie se lo recordará.' })
  return pasos
}

/** «Falta 1 cosa: …», o null si puede salir. */
export function loQueFalta(pasos: readonly Paso[]): string | null {
  const f = pasos.filter((x) => x.tono === 'falta')
  const corto: Record<string, string> = { mirar: 'saber si puede salir', conectar: 'conectar el correo del despacho', encender: 'encender el envío', correo: 'el correo del cliente' }
  return f.length ? `${f.length === 1 ? 'Falta 1 cosa' : `Faltan ${f.length} cosas`}: ${f.map((x) => corto[x.clave]).join(' y ')}.` : null
}

const hora = (iso: string) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(iso)).replace(',', '')

/** Cómo va un correo, en su fila de «Facturas pedidas». `tono` es el de la etiqueta; `otraVez`, si hay que volver a mandarlo. */
export function comoVa(p: PeticionComo | undefined): { etiqueta: string; tono: 'ok' | 'az' | 'rev' | 'mal' | 'gris'; texto: string; boton: string } {
  if (!p) return { etiqueta: 'Sin saber', tono: 'gris', texto: 'no se ha podido mirar si el correo ha salido', boton: 'Volver a pedir' }
  if (p.estado === 'sin_enviar') return { etiqueta: 'Sin enviar', tono: 'rev', texto: 'el cliente no ha recibido nada', boton: 'Revisar y enviar' }
  if (p.estado === 'fallida') return { etiqueta: 'No ha salido', tono: 'mal', texto: p.fallo ?? 'el correo ha fallado', boton: 'Corregir y enviar' }
  if (p.estado === 'saliendo') return { etiqueta: 'Saliendo', tono: 'az', texto: p.fallo ? `aún no ha salido (${p.fallo}); se vuelve a intentar solo` : 'tarda un minuto', boton: 'Volver a pedir' }
  const etiqueta = p.enviadaEn ? `Enviada ${hora(p.enviadaEn)}` : 'Enviada'
  const texto = p.respuesta?.texto ? p.respuesta.texto
    : p.contestoEn ? `contestó el ${hora(p.contestoEn)}: mira su correo`
    : p.recordadaEn ? `recordada el ${hora(p.recordadaEn)}`
    : p.recordatorioFallo ? `el recordatorio no ha salido: ${p.recordatorioFallo}`
    : p.recordatorioEl ? `recordatorio el ${fechaEs(p.recordatorioEl)} si no contesta` : 'sin recordatorio'
  return { etiqueta, tono: p.respuesta?.estado === 'error' || p.recordatorioFallo ? 'rev' : 'az', texto, boton: 'Volver a pedir' }
}

/** El aviso de arriba después de enviar, según va el correo. */
export function resultadoEnvio(p: PeticionComo | undefined, n: number): { tono: 'ok' | 'mal' | 'info'; texto: string } | null {
  if (!p) return null
  const que = n === 1 ? '1 factura pedida' : `${n} facturas pedidas`
  if (p.estado === 'saliendo') return { tono: 'info', texto: p.fallo ? `Aún no ha salido: ${p.fallo} Se vuelve a intentar solo. No hace falta que esperes aquí.` : `Saliendo para ${p.para}: aún no está enviado. No hace falta que esperes aquí.` }
  if (p.estado === 'fallida') return { tono: 'mal', texto: `No ha salido. ${p.fallo ?? ''} No se ha perdido nada: está en «Facturas pedidas».`.replace(/\s+/g, ' ') }
  if (p.estado === 'enviada') return { tono: 'ok', texto: `Enviado a ${p.para}. ${que}.${p.recordatorioEl ? ` Si no contesta, el ${fechaEs(p.recordatorioEl)} sale un recordatorio.` : ''}` }
  return null
}
