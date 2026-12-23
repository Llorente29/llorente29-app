// src/modules/conta/crm/embudos/clientes/listaTarea.ts
//
// EMB4 · La lista de puntos de una tarea automática. Es una plantilla de tarea del despacho (CRM › Plantillas): aquí se elige, o se
// escribe una nueva de una vez, un punto por línea. Núcleo puro: tests/unit/modules/conta/crm/embudos/listaTarea.test.ts.
import type { PlantillaTarea } from '@/modules/conta/crm/plantillas/modelo'

export type ListaParaTarea = Pick<PlantillaTarea, 'id' | 'nombre' | 'dias_vence' | 'pide_aprobacion' | 'listas' | 'subtareas' | 'archivado_at'>

export const puntosDe = (l: Pick<ListaParaTarea, 'listas'>): string[] => (l.listas ?? []).flatMap((x) => x.puntos ?? [])
/** «17 puntos y 2 subtareas» */
export function frasePuntos(l: Pick<ListaParaTarea, 'listas' | 'subtareas'>): string {
  const n = puntosDe(l).length, s = l.subtareas?.length ?? 0
  const puntos = n === 1 ? '1 punto' : `${n} puntos`
  return s ? `${puntos} y ${s === 1 ? '1 subtarea' : `${s} subtareas`}` : puntos
}

/** Lo pegado, a puntos: sin líneas vacías ni viñetas; sin números delante solo si van seguidos (1, 2, 3…), que «2 copias del DNI» es un punto. */
export function puntosDeTexto(texto: string): string[] {
  const lineas = texto.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-–•*·☐✓]|\[[ xX]?\])\s+/, '').trim()).filter(Boolean)
  // Con punto o paréntesis basta; solo con un espacio («1 Notaría»), desde tres líneas: «1 copia» y «2 fotos» son puntos.
  const sep = lineas.length > 2 ? '(?:[.)-]\\s*|\\s+)' : '[.)-]\\s*'
  const numeradas = lineas.length > 1 && lineas.every((l, i) => new RegExp(`^${i + 1}${sep}\\S`).test(l))
  return numeradas ? lineas.map((l) => l.replace(/^\d+(?:[.)-]\s*|\s+)/, '').trim()) : lineas
}

/** Lo que impide guardar una lista nueva; null si está bien. */
export function faltaEnLista(nombre: string, puntos: readonly string[], listas: readonly Pick<ListaParaTarea, 'nombre'>[]): string | null {
  const n = nombre.trim()
  if (!n) return 'Ponle un nombre a la lista.'
  if (listas.some((l) => l.nombre.trim().toLowerCase() === n.toLowerCase())) return `Ya hay una que se llama «${n}». Elígela arriba o usa otro nombre.`
  if (!puntos.length) return 'Escribe al menos un punto.'
  const largo = puntos.find((p) => p.length > 500)
  return largo ? `Este punto es demasiado largo: «${largo.slice(0, 40)}…».` : null
}
