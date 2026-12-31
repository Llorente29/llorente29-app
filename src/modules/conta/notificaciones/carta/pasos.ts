// src/modules/conta/notificaciones/carta/pasos.ts
//
// NOT5 · Toda carta se trabaja en los mismos cinco pasos. Aquí, en cuál se abre, qué se le dice al cliente cuando falta algo y dónde se presenta.
import { fecha } from '@/modules/conta/certificados/modelo'
import { pendiente, type Notificacion } from '../modelo'
import { nombrePedida, trabajando, type FacturaPedida, type Respuesta } from '../respuesta/modelo'

export const PASOS = ['Plazo', 'Comprobar', 'Completar', 'Contestar', 'Presentar'] as const
/** 1 a 5; 6 es «hecha». */
export type Paso = 1 | 2 | 3 | 4 | 5 | 6

/** Sin cliente o sin plazo, el primero. Con plazo, comprobar; si alguien ya ha repasado el borrador, se sigue por ahí. */
export function pasoInicial(n: Pick<Notificacion, 'estado' | 'party_id'>, r: Respuesta | undefined): Paso {
  if (!pendiente(n.estado)) return 6
  if (!n.party_id || n.estado !== 'abierta') return 1
  return r?.respuesta?.editado_at && !trabajando(r) ? 4 : 2
}

/** Las facturas que pide la carta y no se encuentran, o que están sin su documento. */
export const incompletas = (r: Respuesta | undefined): FacturaPedida[] => (r?.expediente.pedidas ?? []).filter((p) => !p.esta || !p.documento)

/** Lo que falta, en una lista: las facturas con su número y lo demás que ha visto Sumied. Una factura no sale dos veces. */
export function queFalta(r: Respuesta | undefined): string[] {
  const f = incompletas(r), nombradas = (x: string) => f.some((p) => p.numero && x.includes(p.numero))
  return [...f.map((p) => `Factura ${nombrePedida(p)}`), ...(r?.respuesta?.faltan ?? []).filter((x) => !nombradas(x))]
}

/** El mensaje para pedírselo al cliente. Se copia: Sumied no lo envía. */
export function pedirAlCliente(n: Pick<Notificacion, 'organismo' | 'plazo_hasta'>, falta: readonly string[]): string {
  return `Hola:\n\nPara contestar a una carta de ${n.organismo} nos falta esto:\n\n${falta.map((x) => `· ${x}`).join('\n')}\n\n¿Nos lo puedes pasar cuanto antes?${n.plazo_hasta ? ` El plazo para contestar acaba el ${fecha(n.plazo_hasta)}.` : ''} Lo demás lo tenemos nosotros.\n\nGracias.`
}

/** Dónde se presenta, si el organismo tiene una sede conocida. Las demás se escriben a mano: un enlace equivocado es peor que ninguno. */
export function sede(organismo: string): { nombre: string; enlace: string } | null {
  if (/agencia (estatal )?.*tributaria|aeat/i.test(organismo) && !/catal|canaria|vasc|foral/i.test(organismo)) return { nombre: 'la Agencia Tributaria', enlace: 'https://sede.agenciatributaria.gob.es' }
  if (/seguridad social|tgss|\binss\b/i.test(organismo)) return { nombre: 'la Seguridad Social', enlace: 'https://sede.seg-social.gob.es' }
  return null
}
