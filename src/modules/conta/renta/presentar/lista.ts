// src/modules/conta/renta/presentar/lista.ts
//
// REN24 (25/12) · Las rentas aprobadas y su fichero: cuál está lista para presentar y, si no, qué le falta. Sin red ni pantalla.
// Lista es: la cifra es completa, el fichero sale entero y el resultado es el que aprobó el cliente. El servidor lo vuelve a mirar todo.
import { textoResultado, type PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import type { FiscalGuardado } from '@/modules/conta/renta/fiscales/api'
import type { HechaPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import type { Visto } from '@/modules/conta/renta/visto/modelo'
import { EJERCICIO_DEL_FORMATO } from './declaracion'
import { declaracionDeLaFicha } from './deLaFicha'

/** Una fila de conta_renta_envios: el último envío de cada renta. */
export interface Envio {
  id: string; declaracion_id: string; estado: 'enviando' | 'presentada' | 'rechazada' | 'sin_saber'; csv: string | null
  errores: { codigo: string; texto: string }[] | null; ruta_pdf: string | null; enviado_por: string; enviado_at: string; cerrado_at: string | null
}
export interface Revisada { declaracion: string; nombre: string; resultado: number; /** El fichero, si está lista. */ xml: string | null; faltan: string[]; /** Lo que pasó la última vez, si no acabó bien. */ antes: string | null; /** Se mandó y no se sabe: se pregunta antes. */ pendiente: boolean }

export const pendienteDe = (e: Envio | undefined) => e?.estado === 'sin_saber' || e?.estado === 'enviando'
const antesDe = (e: Envio | undefined): string | null =>
  !e || e.estado === 'presentada' ? null
    : pendienteDe(e) ? 'Se mandó y Hacienda no contestó. Al presentar se comprueba antes si ya la tiene.'
      : `La última vez no salió: ${(e.errores ?? []).map((x) => x.texto).join(' ') || 'Hacienda no la admitió.'}`

export function revisar(o: { nombre: string; ejercicio: number; visto: Visto; hecha: HechaPrerenta; familia: readonly PersonaRenta[]; fiscales: readonly FiscalGuardado[]; envio?: Envio }): Revisada {
  const { hecha: h, visto: v, envio } = o, pendiente = pendienteDe(envio)
  const r = { declaracion: v.declaracion_id, nombre: o.nombre, resultado: v.resultado_cents, antes: antesDe(envio), pendiente }
  const no = (...faltan: string[]): Revisada => ({ ...r, xml: null, faltan })
  if (o.ejercicio !== EJERCICIO_DEL_FORMATO) return no(`Hacienda aún no ha publicado el formato de la renta de ${o.ejercicio}.`)
  const yo = o.familia.find((p) => p.papel === 'declarante')
  if (h.resultado == null || !h.calculo || !yo) return no(h.porque ?? 'No se ha podido calcular.')
  if (!h.completa) return no('Su cifra todavía es aproximada: mira en su pre-renta qué le falta.')
  // De una a medias manda lo que se envió, no lo de ahora.
  if (h.resultado !== v.resultado_cents && !pendiente) return no(`Ahora sale otra cosa: ${textoResultado(h.resultado)!.toLowerCase()}. Enséñasela otra vez.`)
  const de = (papel: string) => o.fiscales.find((f) => f.papel === papel)?.datos ?? null
  const d = declaracionDeLaFicha({
    ejercicio: o.ejercicio, calculo: h.calculo, yo, conyuge: o.familia.find((p) => p.papel === 'conyuge') ?? null, nif: null, deHacienda: de('declarante'), delConyuge: de('conyuge'), epigrafes: h.epigrafes ?? [],
  })
  if (d.xml && !d.noCabe.length) return { ...r, xml: d.xml, faltan: [] }
  return no(...d.faltan, ...d.noCabe.map((x) => `El fichero todavía no lleva: ${x.charAt(0).toLowerCase()}${x.slice(1)}. Preséntala en Renta WEB.`))
}

export interface Presentada { declaracion: string; nombre: string; estado: 'presentada' | 'rechazada' | 'sin_saber' | 'no_enviada'; mensaje: string }
/** Lo que se dice al acabar (regla 8). */
export function fraseDePresentar(l: readonly Presentada[]): string {
  const n = (e: (x: Presentada) => boolean) => l.filter(e).length, si = n((x) => x.estado === 'presentada'), duda = n((x) => x.estado === 'sin_saber'), no = l.length - si - duda
  return [si === 0 ? 'Ninguna renta presentada.' : si === 1 ? 'Presentada 1 renta.' : `Presentadas ${si.toLocaleString('es-ES')} rentas.`,
    no ? `${no === 1 ? 'Una no ha' : `${no.toLocaleString('es-ES')} no han`} salido: mira el porqué.` : null,
    duda ? `De ${duda === 1 ? 'una' : duda.toLocaleString('es-ES')} no se sabe: vuelve a pulsar en unos minutos.` : null].filter(Boolean).join(' ')
}
