// FD4 · Atajos de teclado de la ficha (definición §3): solo con el foco fuera de un campo y sin Ctrl/Alt/⌘.
import { useEffect } from 'react'

/** ¿Está el foco en algo donde se escribe? (Entonces ninguna tecla suelta es un atajo.) */
export function focoEnCampo(el: Element | null): boolean {
  if (!el) return false
  const t = el.tagName
  return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || (el as HTMLElement).isContentEditable === true
}

export function useAtajosFicha(alTecla: (tecla: string) => boolean | void, activo = true) {
  useEffect(() => {
    if (!activo) return
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || focoEnCampo(document.activeElement)) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      if (alTecla(e.key.length === 1 ? e.key.toLowerCase() : e.key)) e.preventDefault()
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [alTecla, activo])
}
