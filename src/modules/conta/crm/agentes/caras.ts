// src/modules/conta/crm/agentes/caras.ts
//
// IAN5 · La cara de cada agente: la de la casa (nombre, frase y avatar) con lo que el despacho haya cambiado encima. Los retratos son
// de personas inventadas, hechos con IA (retratos/LICENCIA.md). La foto la pone el despacho, encogida aquí antes de guardarla.
import { AGENTES, type Agente, type IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'
import nora from '@/modules/conta/crm/agentes/retratos/nora.jpg'
import clara from '@/modules/conta/crm/agentes/retratos/clara.jpg'
import alma from '@/modules/conta/crm/agentes/retratos/alma.jpg'
import gil from '@/modules/conta/crm/agentes/retratos/gil.jpg'
import justo from '@/modules/conta/crm/agentes/retratos/justo.jpg'

export const AVATARES: Readonly<Record<string, string>> = { nora, clara, alma, gil, justo }

/** Lo que el despacho ha cambiado; en null, lo de la casa. */
export interface CaraPuesta { agente: string; nombre: string | null; frase: string | null; avatar: string | null; foto: string | null }
export interface Cara { nombre: string; frase: string; imagen: string }

export function caraDe(a: Agente, puestas: readonly CaraPuesta[] = []): Cara {
  const p = puestas.find((x) => x.agente === a.id)
  return { nombre: p?.nombre ?? a.quien.nombre, frase: p?.frase ?? a.quien.frase, imagen: p?.foto ?? AVATARES[p?.avatar ?? ''] ?? AVATARES[a.quien.avatar] }
}
export const carasDe = (puestas?: readonly CaraPuesta[]) => Object.fromEntries(AGENTES.map((a) => [a.id, caraDe(a, puestas)])) as Record<IdAgente, Cara>

/** Solo se guarda lo que de verdad cambia: lo que quede igual que lo de la casa va en null. */
export function loQueCambia(a: Agente, x: { nombre: string; frase: string; avatar: string; foto: string | null }): Omit<CaraPuesta, 'agente'> {
  const limpio = (t: string) => t.trim().replace(/\s+/g, ' '), distinto = (t: string, casa: string) => (t && t !== casa ? t : null)
  return { nombre: distinto(limpio(x.nombre), a.quien.nombre), frase: distinto(limpio(x.frase), a.quien.frase), avatar: x.foto ? null : distinto(x.avatar, a.quien.avatar), foto: x.foto }
}

/** El trozo de la foto que se ve: del tamaño del retrato, centrado y algo hacia arriba, donde está la cara. */
export function recorte(ancho: number, alto: number, w = 480, h = 528): { x: number; y: number; w: number; h: number } {
  const e = Math.min(ancho / w, alto / h), rw = w * e, rh = h * e
  return { x: (ancho - rw) / 2, y: (alto - rh) * 0.25, w: rw, h: rh }
}

export async function encogerFoto(f: File): Promise<string> {
  if (f.size > 25_000_000) throw new Error('La foto pesa más de 25 MB. Elige otra más pequeña.')
  const img = await createImageBitmap(f).catch(() => { throw new Error('No se ha podido abrir la foto. Prueba con una JPG o PNG.') })
  const lienzo = document.createElement('canvas'), r = recorte(img.width, img.height)
  lienzo.width = 480; lienzo.height = 528
  const g = lienzo.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 528)
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, 480, 528)
  img.close()
  for (const q of [0.86, 0.7, 0.5, 0.3]) { const x = lienzo.toDataURL('image/jpeg', q); if (x.length <= 200_000) return x }
  throw new Error('La foto tiene demasiado detalle para guardarla. Prueba con otra.')
}
