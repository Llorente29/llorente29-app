// supabase/functions/conta-drive-gastos/lotes.ts
//
// LOT1 (Julio, 23/12) · LO DE DRIVE, POR LOTES Y A MITAD DE PRECIO. Sin red ni base: todo entra por el puerto (probado en tests/conta/lot1/).
//   · Mandar: en las carpetas que encontró Sumied, el fichero se manda a leer y queda en conta_drive_lote. Mientras está ahí cuenta como visto:
//     no se vuelve a mandar, y una copia suya se apunta como repetida.
//   · Recoger: en cada vuelta del reloj, antes de mandar más. Lo que aún no ha llegado sigue esperando; lo que ha llegado pasa a factura de una en
//     una (así cada una ve a la anterior al buscar repetidas) y sale de conta_drive_lote.
//   · DRV3: lo que el modelo rechaza es un fallo del documento y sale del lote; lo que lleva DIAS_EN_LOTE sin poder recogerse, también sale. Los dos
//     vuelven a la regla de siempre: se reintentan y, si no hay manera, se avisa. Nada se queda dando vueltas aquí.
// Las carpetas puestas a mano y «pasar ahora» leen en el acto, como siempre.

import type { EstadoLote } from '../_shared/lecturaLote.ts'
import { estadoDeLaLectura, type EstadoFichero } from './pasada.ts'

export type FicheroMandado = { driveId: string; md5: string | null; nombre: string; ruta: string; creado: string | null; /** Cuándo se mandó (ms). */ mandado?: number }
export type Pendiente = { inboxId: string; carpetaId: string; fichero: FicheroMandado; estado: EstadoLote }
/** Lo que contesta la lectura: sigue en el lote, leída (con su sesión), no se ha podido leer, o no se ha podido ni preguntar. */
export type Vuelta = { que: 'espera'; estado: EstadoLote } | { que: 'leida'; sesion: string } | { que: 'fallo'; http: number | null; cuerpo: unknown } | { que: 'otra_vez' }

export const DIAS_EN_LOTE = 2

/** Lo que contesta la lectura cuando hay un lote en marcha y falla: ¿es de paso, y se vuelve a mirar sin tirar lo pagado, o es que este documento no se lee? */
export const esDePaso = (http: number | null, cuerpo: unknown): boolean =>
  http !== 422 && http !== 400 && (cuerpo as { clase?: unknown } | null)?.clase !== 'documento'

export interface PuertoLotes {
  /** Los que toca mirar, y se quedan tomados: otra vuelta a la vez no los coge. */
  tomar(limite: number): Promise<Pendiente[]>
  /** Cómo está ya la llegada (alguien la ha leído a mano, o la vuelta anterior se cortó a medias), o null si sigue esperando su lectura. */
  yaEsta(inboxId: string): Promise<EstadoFichero | null>
  avanzar(p: Pendiente): Promise<Vuelta>
  guardar(inboxId: string, estado: EstadoLote): Promise<void>
  aFactura(p: Pendiente, sesion: string): Promise<{ estado: string; texto: string }>
  fallo(p: Pendiente, http: number | null, cuerpo: unknown): Promise<string>
  apuntar(p: Pendiente, estado: EstadoFichero, texto: string): Promise<void>
  quitar(inboxId: string): Promise<void>
  ahora(): number
}

export type Recogida = { mirados: number; esperan: number; leidos: number; fallos: number }

export async function recogerPendientes(p: PuertoLotes, o: { limite: number; aLaVez: number; hastaMs: number }): Promise<Recogida> {
  const r: Recogida = { mirados: 0, esperan: 0, leidos: 0, fallos: 0 }
  while (r.mirados < o.limite && p.ahora() < o.hastaMs) {
    const tanda = await p.tomar(Math.min(o.aLaVez, o.limite - r.mirados))
    if (!tanda.length) break
    r.mirados += tanda.length
    // Preguntar, a la vez; apuntar, de una en una.
    const vueltas = await Promise.all(tanda.map(async (x): Promise<Vuelta | EstadoFichero> => {
      try { return (await p.yaEsta(x.inboxId)) ?? await p.avanzar(x) } catch { return { que: 'otra_vez' } }
    }))
    for (const [i, x] of tanda.entries()) {
      const v = vueltas[i]
      try {
        if (typeof v === 'string') {
          await p.apuntar(x, v, 'Ya estaba leída o apartada cuando ha llegado esta lectura.')
          await p.quitar(x.inboxId)
        } else if (v.que === 'espera') {
          await p.guardar(x.inboxId, v.estado)
          r.esperan++
        } else if (v.que === 'otra_vez' && !(x.fichero.mandado && p.ahora() - x.fichero.mandado > DIAS_EN_LOTE * 86_400_000)) r.esperan++
        else if (v.que === 'leida') {
          const f = await p.aFactura(x, v.sesion)
          await p.apuntar(x, estadoDeLaLectura(f.estado), f.texto)
          await p.quitar(x.inboxId)
          r.leidos++
        } else {
          await p.apuntar(x, 'error', v.que === 'fallo' ? await p.fallo(x, v.http, v.cuerpo) : await p.fallo(x, null, null))
          await p.quitar(x.inboxId)
          r.fallos++
        }
      } catch (e) {
        // Se queda en la lista: la vuelta siguiente lo intenta otra vez, y lo ya contestado por el modelo no se vuelve a pagar.
        r.fallos++
        console.error(`conta-drive-gastos · recoger ${x.inboxId} · ${(e as Error).message}`)
      }
    }
  }
  return r
}
