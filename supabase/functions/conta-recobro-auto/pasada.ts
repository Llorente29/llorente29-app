// supabase/functions/conta-recobro-auto/pasada.ts
//
// FP2h · Lo puro de la pasada de cada mañana de los avisos automáticos: si es la hora (las 9 de Madrid) y el recorrido
// de la lista, que manda uno a uno los que pueden salir y apunta por qué no salió cada uno de los demás.

/** La hora (0–23) en Madrid de un instante. */
export function horaDeMadrid(d: Date): number {
  return Number(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(d))
}

/** El reloj despierta a las 7 y a las 8 UTC: solo se trabaja si en Madrid son las 9 (invierno y verano). */
export const esLaHora = (d: Date) => horaDeMadrid(d) === 9

/** Una fila de _conta_recobro_auto_pendientes. */
export interface Pendiente { recibo_id: string; company_id: string; account_id: string; cliente: string; n: number; motivo: string | null }

export interface LineaPasada { recibo: string; cliente: string; n: number; enviado: boolean; texto: string }
export interface PasadaEmpresa { empresa: string; enviados: number; sinEnviar: number; detalle: LineaPasada[] }

/** «Aún no toca» no es un aviso sin enviar: no toca hoy, y no se apunta. */
const noTocaHoy = (m: string | null) => !!m && m.startsWith('Aún no toca')

/**
 * Recorre la lista: manda (uno a uno, en orden) los que no tienen motivo para no salir y apunta los que sí lo tienen,
 * empresa a empresa. `enviar` nunca lanza: devuelve { enviado, texto } en palabras.
 */
export async function recorrer(lista: readonly Pendiente[], enviar: (p: Pendiente) => Promise<{ enviado: boolean; texto: string }>): Promise<PasadaEmpresa[]> {
  const por = new Map<string, PasadaEmpresa>()
  for (const p of lista) {
    if (noTocaHoy(p.motivo)) continue
    const e = por.get(p.company_id) ?? { empresa: p.company_id, enviados: 0, sinEnviar: 0, detalle: [] }
    por.set(p.company_id, e)
    const r = p.motivo ? { enviado: false, texto: `No ha salido: ${p.motivo}` } : await enviar(p)
    e.detalle.push({ recibo: p.recibo_id, cliente: p.cliente, n: p.n, enviado: r.enviado, texto: r.texto })
    if (r.enviado) e.enviados++
    else e.sinEnviar++
  }
  return [...por.values()]
}
