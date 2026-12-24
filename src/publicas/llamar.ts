// src/publicas/llamar.ts
//
// EMB10 y EMB11 · Lo común de las páginas del cliente sin cuenta (baja.ts y cita.ts): llamar a la base con la llave pública y pintar. Todo lo
// que viene de la base se pinta como TEXTO (textContent), nunca como HTML.
const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export async function llamar<T>(funcion: string, cuerpo: Record<string, unknown>): Promise<T> {
  if (!URL_BASE || !CLAVE) throw new Error('Esta página no está bien configurada. Avisa a quien te mandó el enlace.')
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${funcion}`, {
    method: 'POST', headers: { apikey: CLAVE, Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  }).catch(() => { throw new Error('No se ha podido conectar. Mira si tienes internet e inténtalo de nuevo.') })
  const datos = await r.json().catch(() => null) as unknown
  if (!r.ok) throw new Error((datos as { message?: string } | null)?.message || 'No se ha podido conectar. Inténtalo de nuevo en un momento.')
  return datos as T
}

export function el<K extends keyof HTMLElementTagNameMap>(etiqueta: K, texto?: string | null, atributos: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta)
  if (texto) e.textContent = texto
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
  return e
}

export const esLlave = (t: string | null): t is string => !!t && /^[0-9a-f]{32}$/.test(t)
export const ponerColor = (raiz: HTMLElement, color: string | null | undefined) => { if (color && /^#[0-9a-f]{6}$/i.test(color)) raiz.style.setProperty('--marca', color) }
export const soloDice = (raiz: HTMLElement, titulo: string, texto: string) =>
  raiz.replaceChildren(el('h1', titulo), el('p', texto, { class: 'aviso', 'data-tono': 'mal', role: 'alert', style: 'margin-top:12px' }))
