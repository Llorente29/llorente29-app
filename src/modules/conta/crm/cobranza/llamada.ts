// src/modules/conta/crm/cobranza/llamada.ts
//
// RS2 (Julio, 19/12) · LLAMADA GUIADA DE RECOBRO. Puro: no lee ni escribe nada.
// La persona que llama ve el motivo de la devolución, un guion corto según el camino (RS1) y cinco botones de resultado.
// Cada resultado se apunta con las gestiones que YA existen (conta_crm_cobranza_gestion: llamada, promesa, confirmado), así que
// no cambia ninguna tabla ni función. «Plazos» y «duda» quedan escritos en la nota de la llamada con su etiqueta; los
// resultados propios (pagar a plazos, queja que para los avisos) llegan con RS4 y RS6.
import { GRAVEDAD, type Camino } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { euros } from '@/modules/conta/crm/cobranza/modelo'

/** El camino más grave y su motivo entre las filas del cliente que deben algo (no solo si hay un recibo reclamable). */
export function motivoDelCliente(filas: readonly { partyId?: string | null; debeCent: number; camino?: Camino | null; motivo: string | null }[], partyId: string): { camino: Camino | null; texto: string | null } {
  const debe = filas.filter((f) => f.partyId === partyId && f.debeCent > 0)
  for (const c of GRAVEDAD) { const f = debe.find((x) => x.camino === c); if (f) return { camino: c, texto: f.motivo } }
  return { camino: null, texto: debe.find((x) => x.motivo)?.motivo ?? null }
}

export type Resultado = 'pagado' | 'promesa' | 'plazos' | 'duda' | 'no_contesta'

export const RESULTADOS: readonly { id: Resultado; texto: string; ayuda: string }[] = [
  { id: 'pagado', texto: 'Ya ha pagado', ayuda: 'Marca el cobro como confirmado (no apunta ningún cobro ni para los avisos: si los manda solos, pausa los avisos en Recibos y cobros).' },
  { id: 'promesa', texto: 'Promete pagar', ayuda: 'Pide el día y el importe; la promesa pausa los avisos hasta esa fecha.' },
  { id: 'plazos', texto: 'Quiere pagar en dos veces', ayuda: 'Queda escrito en la llamada para decidirlo; el pago a plazos llega más adelante.' },
  { id: 'duda', texto: 'Tiene una duda o queja', ayuda: 'Queda escrita en la llamada para que la mire quien lleva el caso.' },
  { id: 'no_contesta', texto: 'No contesta', ayuda: 'Queda apuntado el intento; se vuelve a llamar.' },
]

/** Lo que se dice al empezar, según el camino del motivo. Sin camino (o sin leer): el guion general. */
export function guionDeLlamada(camino: Camino | null, nombre: string, debeCent: number, motivo: string | null): string {
  const debe = euros(debeCent)
  const porque = motivo ? ` (${motivo.toLowerCase()})` : ''
  if (camino === 'reclamado') {
    return `Hola, ¿hablo con ${nombre}? Soy de la asesoría. He visto que lo que debe (${debe}) se ha reclamado en el banco${porque} y quería saber si ha pasado algo o si hay algo que no cuadra. No te llamo a reclamarte nada: quiero entenderlo.`
  }
  if (camino === 'cuenta') {
    return `Hola, ¿hablo con ${nombre}? Soy de la asesoría. El banco nos ha devuelto lo que debe (${debe})${porque}: parece que la cuenta ya no está activa. ¿Me das la cuenta nueva y te mando el enlace para firmarla? Mientras tanto, ¿lo pagas ahora por transferencia o tarjeta?`
  }
  if (camino === 'despiste') {
    return `Hola, ¿hablo con ${nombre}? Soy de la asesoría. El banco nos ha devuelto lo que debe (${debe})${porque}, seguramente un despiste. ¿Te mando el enlace para pagarlo ahora o te viene mejor otro día?`
  }
  return `Hola, ¿hablo con ${nombre}? Soy de la asesoría. El banco nos ha devuelto recibos por ${debe}${porque} y quería saber si ha pasado algo. ¿Te mando el enlace para pagarlo?`
}

/** Lo que dice la nota de la llamada para los resultados que no tienen gestión propia. Vacío: no hace falta nota. */
export function etiquetaDeNota(r: Resultado): string {
  return { pagado: 'Ya ha pagado', promesa: 'Promete pagar', plazos: 'Quiere pagar en dos veces', duda: 'Duda o queja', no_contesta: 'No contesta' }[r]
}

/** La nota que se guarda: «Llamada guiada · Duda o queja: texto». Con «no contesta» y «plazos» el texto puede ir vacío. */
export function notaDeLlamada(r: Resultado, texto: string): string {
  const t = texto.trim()
  return `Llamada guiada · ${etiquetaDeNota(r)}${t ? `: ${t}` : ''}`.slice(0, 2000)
}

/** ¿Falta algo antes de apuntar? Devuelve la frase, o null si está listo. */
export function falta(r: Resultado | null, texto: string, fecha: string, hoy: string): string | null {
  if (!r) return 'Elige cómo ha terminado la llamada.'
  if (r === 'promesa' && !fecha) return 'Elige el día en que ha prometido pagar.'
  if (r === 'promesa' && fecha < hoy) return 'La promesa lleva una fecha de hoy en adelante.'
  if (r === 'duda' && !texto.trim()) return 'Cuenta en una línea cuál es su duda o queja.'
  return null
}

/** Lo que confirma una promesa apuntada desde la llamada (la base la tiene en cuenta para los avisos desde PROM1). */
export const frasePromesaLlamada = (fecha: string, importeCent: number) =>
  `promesa de ${euros(importeCent)} para el ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}. Sus avisos quedan en pausa hasta esa fecha.`
