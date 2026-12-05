// src/modules/conta/nucleo/aplicacion.ts
//
// Sumied instalable como aplicación de escritorio (Julio, 05/12, 20:09): con el
// icono en el escritorio se abre en su propia ventana, sin la barra del
// navegador, como ERP10; entrando por la web, todo sigue igual. Es la misma
// Sumied: los mismos datos, la misma sesión, las mismas actualizaciones.
//
// · El manifiesto de la marca (public/marcas/sumied/manifest.json) lo sirve el
//   index de la marca por su dominio (build/indexDeMarca.ts + vercel.json).
// · El aviso de «se puede instalar» lo guarda main.tsx al cargar
//   (window.__folvyInstallPrompt y los eventos folvy:installable / folvy:installed).
// · «Pantalla completa», para quien la usa en el navegador (Fullscreen API).

import { useEffect, useState } from 'react'

interface AvisoInstalar extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Cómo está la instalación en este navegador. */
export type EstadoInstalar = 'instalable' | 'instalada' | 'safari' | 'no'

/** ¿Se está usando ya como aplicación instalada (su propia ventana)? */
export function abiertaComoAplicacion(w: Pick<Window, 'matchMedia'> = window): boolean {
  const mm = (q: string) => { try { return w.matchMedia(q).matches } catch { return false } }
  // iPhone/iPad: navigator.standalone, que no está en los tipos.
  const ios = (w as { navigator?: { standalone?: boolean } }).navigator?.standalone === true
  return mm('(display-mode: standalone)') || mm('(display-mode: window-controls-overlay)') || ios
}

/** Safari (Mac) no tiene aviso de instalar: se añade al Dock desde su menú. */
export function esSafari(ua: string): boolean {
  return /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|CriOS\/|FxiOS\//.test(ua)
}

/** El estado, de lo que dice el navegador. Puro, para probarlo. */
export function estadoInstalar(x: { instalada: boolean; hayAviso: boolean; ua: string }): EstadoInstalar {
  if (x.instalada) return 'instalada'
  if (x.hayAviso) return 'instalable'
  if (esSafari(x.ua)) return 'safari'
  return 'no'
}

export const PISTA_SAFARI = 'En Safari: menú Archivo › Añadir al Dock.'

export function useInstalarAplicacion(): { estado: EstadoInstalar; instalar: () => Promise<void> } {
  const leer = (): EstadoInstalar => estadoInstalar({
    instalada: window.__folvyAppInstalled === true || abiertaComoAplicacion(),
    hayAviso: !!window.__folvyInstallPrompt,
    ua: navigator.userAgent,
  })
  const [estado, setEstado] = useState<EstadoInstalar>(leer)
  useEffect(() => {
    const otra = () => setEstado(leer())
    window.addEventListener('folvy:installable', otra)
    window.addEventListener('folvy:installed', otra)
    return () => { window.removeEventListener('folvy:installable', otra); window.removeEventListener('folvy:installed', otra) }
  }, [])
  const instalar = async () => {
    const aviso = window.__folvyInstallPrompt as AvisoInstalar | null | undefined
    if (!aviso) return
    await aviso.prompt()
    const r = await aviso.userChoice
    if (r.outcome === 'accepted') { window.__folvyInstallPrompt = null; window.__folvyAppInstalled = true }
    setEstado(leer())
  }
  return { estado, instalar }
}

export function usePantallaCompleta(): { puede: boolean; activa: boolean; alternar: () => void } {
  const puede = typeof document !== 'undefined' && document.fullscreenEnabled === true
  const [activa, setActiva] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement)
  useEffect(() => {
    const otra = () => setActiva(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', otra)
    return () => document.removeEventListener('fullscreenchange', otra)
  }, [])
  const alternar = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void document.documentElement.requestFullscreen().catch(() => undefined)
  }
  return { puede, activa, alternar }
}
