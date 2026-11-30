// src/modules/conta/gestoria/r23i/enviar.ts
//
// R23i · Lo que decide la pantalla «Enviar las facturas», puro (lo prueban las unitarias, tests/unit/modules/conta/r23i):
// qué se puede enviar ahora, cómo se dice el estado de cada una y la frase de la confirmación. La base lo comprueba todo
// otra vez al enviar: esto solo ordena y dice.

import type { AjusteEnvio, EstadoEnvio, FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'
import { remitenteFactura } from '../../../../../supabase/functions/_shared/facturaVentaCorreo'

export type Situacion =
  | { tipo: 'lista' }                       // se puede enviar
  | { tipo: 'sin_correo' }                  // falta el correo en la ficha
  | { tipo: 'correo_malo'; correo: string } // el de la ficha no vale
  | { tipo: 'sin_pdf' }                     // aún sin su PDF guardado
  | { tipo: 'enviada' }                     // ya salió (se puede reenviar)
  | { tipo: 'en_marcha' }                   // se está enviando
  | { tipo: 'rebotada' }                    // rebotó o hubo queja: no entra en la tanda; se reenvía una a una

export function situacion(f: FacturaParaEnviar): Situacion {
  if (f.ultimo?.estado === 'enviando') return { tipo: 'en_marcha' }
  if (f.ultimo?.estado === 'rebotada' || f.ultimo?.estado === 'queja') return { tipo: 'rebotada' }
  if (f.yaEnviada) return { tipo: 'enviada' }
  if (!f.conPdf) return { tipo: 'sin_pdf' }
  if (!f.correo) return { tipo: 'sin_correo' }
  if (!f.correoVale) return { tipo: 'correo_malo', correo: f.correo }
  return { tipo: 'lista' }
}

/** Las que «Enviar N facturas» manda: listas y sin enviar (las que fallaron, también; las que rebotaron, no: antes, la ficha). */
export const porEnviar = (fs: readonly FacturaParaEnviar[]) => fs.filter((f) => situacion(f).tipo === 'lista')

const fechaHora = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(d)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('day')}/${v('month')}/${v('year')} a las ${v('hour')}:${v('minute')}`
}

const PALABRAS: Record<EstadoEnvio, string> = {
  enviando: 'Enviándose', enviada: 'Enviada', entregada: 'Entregada', retrasada: 'Enviada (el correo va con retraso)',
  fallo: 'No se envió', rebotada: 'Rebotada', queja: 'Enviada, pero el cliente la marcó como correo no deseado',
}

/** El estado en una frase: «Sin enviar», «Enviada el 01/12/2026 a las 09:30 a x@y.es», «No se envió: <motivo>». */
export function estadoEnPalabras(f: FacturaParaEnviar): { texto: string; tono: 'neutro' | 'bien' | 'mal' } {
  const u = f.ultimo
  if (!u) return { texto: 'Sin enviar', tono: 'neutro' }
  const cuando = fechaHora(u.enviadaAt ?? u.at)
  if (u.estado === 'fallo') return { texto: `No se envió: ${u.motivo ?? 'sin motivo'}`, tono: 'mal' }
  if (u.estado === 'rebotada') return { texto: `Rebotada el ${fechaHora(u.at)}${u.motivo ? `: ${u.motivo}` : ''}. Revisa el correo de la ficha.`, tono: 'mal' }
  if (u.estado === 'queja') return { texto: `${PALABRAS.queja} (${cuando}).`, tono: 'mal' }
  if (u.estado === 'enviando') return { texto: 'Enviándose…', tono: 'neutro' }
  return { texto: `${PALABRAS[u.estado]} el ${cuando} a ${u.para}`, tono: 'bien' }
}

/** «Vas a enviar 12 facturas a 12 clientes desde <remitente>. ¿Enviar?» */
export function fraseConfirmar(fs: readonly FacturaParaEnviar[], remitente: string): string {
  const n = fs.length
  const c = new Set(fs.map((f) => f.partyId ?? f.cliente)).size
  return `Vas a enviar ${n} ${n === 1 ? 'factura' : 'facturas'} a ${c} ${c === 1 ? 'cliente' : 'clientes'} desde ${remitente}. ¿Enviar?`
}

/**
 * R23s · Por dónde salen y si se puede enviar ya. Por Gmail: «facturas@x.es (Gmail de <empresa>)», y solo con la conexión
 * hecha y la dirección comprobada; si no, el porqué en una frase. Por el servicio de correo de Sumied, el remitente de
 * siempre.
 */
export function salida(a: AjusteEnvio, empresa: string): { remitente: string; texto: string; lista: boolean; falta: string | null } {
  if (a.via === 'resend') {
    const remitente = a.remitente ? `${empresa} <${a.remitente}>` : remitenteFactura(empresa).replace(/"/g, '')
    return { remitente, texto: remitente, lista: true, falta: null }
  }
  const g = a.gmail
  const texto = g.desde ? `${g.desde} (Gmail de ${empresa})` : `el Gmail de ${empresa}`
  if (g.estado === 'reconectar') return { remitente: g.desde ?? '', texto, lista: false, falta: 'Google ya no deja a Sumied enviar desde el Gmail de la empresa: hay que volver a conectar.' }
  if (g.estado !== 'conectada') return { remitente: '', texto, lista: false, falta: 'Falta conectar el Gmail de la empresa.' }
  if (!g.desde || !g.comprobadoAt) return { remitente: g.desde ?? '', texto, lista: false, falta: 'Falta comprobar desde qué dirección salen (el correo de prueba).' }
  return { remitente: g.desde, texto, lista: true, falta: null }
}
