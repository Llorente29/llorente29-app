// src/modules/conta/menu/useTeclasDelMenu.ts
//
// 27/12 · Las teclas del marco (nucleo/teclado.ts), con el menú nuevo: F5, el mayor de la cuenta en la que se está; F4,
// buscar; F8, de recibida a emitida y a asiento. Y soltar un fichero en cualquier sitio, que lo deja en Documentos (sin
// esto, el navegador lo abría y se iba de la página).
//
// F5 abre el mayor en OTRA pestaña del navegador: se consulta sin dejar lo que se está escribiendo.

import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaConta, rutaPuerta } from '@/config/navegacion'
import { irse } from '@/modules/conta/diseno/plantillas/irse'
import { cuentaDe, teclaDelMarco } from '@/modules/conta/nucleo/teclado'
import { dejarFicheros, llevaFicheros } from '@/modules/conta/puerta/entregas'

export function useTeclasDelMenu({ pathname, apagadas, buscar }: { pathname: string; apagadas: boolean; buscar: () => void }) {
  const navegar = useNavigate()
  const ultimo = useRef({ pathname, navegar, buscar })
  useEffect(() => { ultimo.current = { pathname, navegar, buscar } })
  // La cuenta de lo último que se tocó en esta pantalla: vale aunque el foco ya no esté en ella.
  const tocada = useRef<string | null>(null)
  useEffect(() => { tocada.current = null }, [pathname])

  useEffect(() => {
    if (apagadas) return
    const alTocar = (e: Event) => {
      const t = e.target as Element | null
      if (t?.closest?.('.c360-cuerpo')) tocada.current = cuentaDe(t)
    }
    const tecla = (e: KeyboardEvent) => {
      const u = ultimo.current
      const a = teclaDelMarco(e, { cuenta: cuentaDe(document.activeElement) ?? tocada.current, pathname: u.pathname, enElMarco: false })
      if (!a || a.que === 'pestana' || a.que === 'volver') return
      e.preventDefault()
      if (a.que === 'mayor') window.open(rutaConta(`plan/${encodeURIComponent(a.cuenta)}`), '_blank', 'noopener')
      else if (a.que === 'buscar') u.buscar()
      else if (a.que === 'clase') irse(() => u.navegar(rutaConta(a.a)))
    }
    const encima = (e: DragEvent) => { if (llevaFicheros(e.dataTransfer?.types)) e.preventDefault() }
    const soltar = (e: DragEvent) => {
      if (e.defaultPrevented || !llevaFicheros(e.dataTransfer?.types)) return
      const ficheros = Array.from(e.dataTransfer?.files ?? [])
      if (!ficheros.length) return
      e.preventDefault()
      irse(() => { dejarFicheros('puerta', ficheros); ultimo.current.navegar(rutaPuerta()) })
    }
    document.addEventListener('focusin', alTocar)
    document.addEventListener('pointerdown', alTocar)
    window.addEventListener('keydown', tecla)
    window.addEventListener('dragover', encima)
    window.addEventListener('drop', soltar)
    return () => {
      document.removeEventListener('focusin', alTocar)
      document.removeEventListener('pointerdown', alTocar)
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('dragover', encima)
      window.removeEventListener('drop', soltar)
    }
  }, [apagadas])
}
