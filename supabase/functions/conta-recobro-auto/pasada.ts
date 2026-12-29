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
export interface Pendiente { recibo_id: string; company_id: string; account_id: string; cliente: string; n: number; motivo: string | null; /** SUS5 · Sin él, un aviso. */ tipo?: 'aviso' | 'suspension' }

export interface LineaPasada { recibo: string; cliente: string; tipo: 'aviso' | 'suspension'; n: number; enviado: boolean; texto: string }
export interface PasadaEmpresa { empresa: string; enviados: number; sinEnviar: number; detalle: LineaPasada[] }

/** Lo que no es un aviso sin enviar, y no se apunta: no toca hoy, o no hay nada que hacer (SUS5: ya pagado, ya suspendido, ya va por otro recibo). */
const NADA_QUE_HACER = ['Aún no toca', 'Ya no debe nada', 'Lo de este recibo ya está pagado', 'Ya tiene el servicio suspendido', 'El cliente ya tiene el servicio suspendido', 'Ya se le está reclamando por otro recibo']
const noTocaHoy = (m: string | null) => !!m && NADA_QUE_HACER.some((x) => m.startsWith(x))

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
    e.detalle.push({ recibo: p.recibo_id, cliente: p.cliente, tipo: p.tipo ?? 'aviso', n: p.n, enviado: r.enviado, texto: r.texto })
    if (r.enviado) e.enviados++
    else e.sinEnviar++
  }
  return [...por.values()]
}
