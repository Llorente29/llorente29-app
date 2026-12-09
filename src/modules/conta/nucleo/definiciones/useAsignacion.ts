// src/modules/conta/nucleo/definiciones/useAsignacion.ts
//
// E5e2 · Lo que hace la pestaña «Asignación de cuentas» de Parámetros: leer las casillas de la empresa (la cuenta que
// vale y de dónde sale) y su plan, escribir (el borrador), guardar (F2, el mismo de la ventana), deshacer (Esc), y la
// rejilla de «Subcuentas de IVA» con nueva, cambiar (la ficha de abajo, como ERP10) y borrar. Lo puro está en
// lib/asignacionCuentas.ts; lo de la base, en asignacionCuentasService.ts. Cada cosa se guarda en su sitio de siempre:
// eso lo decide la base (conta_asignacion_guardar), no la pantalla.

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  borradorAsignacion, cambiosAsignacion, lineaIvaCambiada, lineaIvaDe, porQueNoLineaIva, porQueNoSeGuardaAsignacion,
  type Asignacion, type BorradorAsignacion, type CambioAsignacion, type IvaPorTipo, type LineaIva,
} from '@/modules/conta/lib/asignacionCuentas'
import {
  borrarLineaIva, guardarAsignacion, guardarLineaIva, guardarSerieAsignada, leerAsignacion, leerPlanAsignacion,
} from '@/modules/conta/services/asignacionCuentasService'

type Aviso = { tono: 'bien' | 'mal'; texto: string }

export interface EstadoAsignacion {
  datos: Asignacion | null
  plan: Map<string, string>
  error: string | null
  borrador: BorradorAsignacion | null
  cambios: CambioAsignacion[]
  /** La línea de IVA en la ficha de abajo (la elegida o una nueva), o null. */
  linea: LineaIva | null
  hay: boolean
  noSeGuarda: string | null
  aviso: Aviso | null
  guardando: boolean
  /** El % de la línea que se va a borrar, esperando el «sí». */
  porBorrar: number | null
  cambiar: (f: (b: BorradorAsignacion) => BorradorAsignacion) => void
  elegirLinea: (f: IvaPorTipo) => void
  nuevaLinea: () => void
  cambiarLinea: (f: (l: LineaIva) => LineaIva) => void
  pedirBorrar: () => void
  noBorrar: () => void
  borrar: () => Promise<void>
  guardar: () => Promise<boolean>
  deshacer: () => void
}

export function useAsignacion(accountId: string | null, companyId: string | null, quien: string | null): EstadoAsignacion {
  const [leido, setLeido] = useState<{ empresa: string; a: Asignacion } | null>(null)
  const [plan, setPlan] = useState<{ empresa: string; p: Map<string, string> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<{ empresa: string; b: BorradorAsignacion } | null>(null)
  const [linea, setLinea] = useState<{ empresa: string; l: LineaIva } | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [porBorrar, setPorBorrar] = useState<number | null>(null)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (!companyId) return
    let vivo = true
    leerAsignacion(companyId)
      .then((a) => { if (vivo) { setLeido({ empresa: companyId, a }); setBorrador({ empresa: companyId, b: borradorAsignacion(a) }); setError(null) } })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (vivo) setGuardando(false) })
    return () => { vivo = false }
  }, [companyId, vuelta])
  useEffect(() => {
    if (!accountId || !companyId) return
    let vivo = true
    leerPlanAsignacion(accountId, companyId)
      .then((p) => { if (vivo) setPlan({ empresa: companyId, p: new Map(p.map((c) => [c.codigo, c.nombre])) }) })
      .catch(() => { /* sin plan: los nombres los da la base al lado de cada casilla */ })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  const datos = leido?.empresa === companyId ? leido.a : null
  const b = borrador?.empresa === companyId ? borrador.b : null
  const l = linea?.empresa === companyId ? linea.l : null
  const cambios = useMemo(() => (datos && b ? cambiosAsignacion(datos, b) : []), [datos, b])
  const lineaCambiada = !!datos && lineaIvaCambiada(datos, l)
  const hay = cambios.length > 0 || lineaCambiada
  const noSeGuarda = (datos && b ? porQueNoSeGuardaAsignacion(datos, b) : null) ?? (datos && l && lineaCambiada ? porQueNoLineaIva(datos, l) : null)

  const cambiar = useCallback((f: (x: BorradorAsignacion) => BorradorAsignacion) => {
    setBorrador((x) => (x ? { ...x, b: f(x.b) } : x)); setAviso(null)
  }, [])
  const elegirLinea = useCallback((f: IvaPorTipo) => {
    if (!companyId) return
    setLinea({ empresa: companyId, l: lineaIvaDe(f) }); setPorBorrar(null); setAviso(null)
  }, [companyId])
  const nuevaLinea = useCallback(() => {
    if (!companyId) return
    setLinea({ empresa: companyId, l: { nueva: true, pct: '', soportado: '', repercutido: '' } }); setPorBorrar(null); setAviso(null)
  }, [companyId])
  const cambiarLinea = useCallback((f: (x: LineaIva) => LineaIva) => { setLinea((x) => (x ? { ...x, l: f(x.l) } : x)); setAviso(null) }, [])

  const guardar = useCallback(async (): Promise<boolean> => {
    if (!companyId || !datos || !b || !hay || guardando) return false
    if (noSeGuarda) { setAviso({ tono: 'mal', texto: noSeGuarda }); return false }
    setGuardando(true)
    const dicho: string[] = []
    try {
      // Una a una, en el orden de la pantalla: cada una en su sitio (la base lo decide) y dice lo que ha hecho.
      for (const c of cambios) {
        if (c.tipo === 'serie') dicho.push(await guardarSerieAsignada(companyId, c.ahora === '' ? null : Number(c.ahora), quien))
        else dicho.push(await guardarAsignacion(companyId, c.clave, c.ahora === '' ? null : c.ahora, quien))
      }
      if (l && lineaCambiada) {
        dicho.push(await guardarLineaIva(companyId, Number(l.pct), l.soportado.trim(), l.repercutido.trim(), quien))
        setLinea({ empresa: companyId, l: { ...l, nueva: false } })
      }
      setAviso({ tono: 'bien', texto: `Guardado. ${dicho.join(' ')}` })
      return true
    } catch (e) {
      const yaHecho = dicho.length ? ` Sí se guardó: ${dicho.join(' ')}` : ''
      setAviso({ tono: 'mal', texto: `${e instanceof Error ? e.message : 'No se ha podido guardar.'}${yaHecho}` })
      return false
    } finally {
      // Vuelve a leer: lo que vale ahora (y de dónde sale) lo dice la base. «guardando» se apaga al leerlo.
      setVuelta((n) => n + 1)
    }
  }, [b, cambios, companyId, datos, guardando, hay, l, lineaCambiada, noSeGuarda, quien])

  const deshacer = useCallback(() => {
    if (datos && companyId) setBorrador({ empresa: companyId, b: borradorAsignacion(datos) })
    setLinea(null); setPorBorrar(null); setAviso(null)
  }, [companyId, datos])

  const pedirBorrar = useCallback(() => {
    if (l && !l.nueva && l.pct !== '') setPorBorrar(Number(l.pct))
  }, [l])
  const noBorrar = useCallback(() => setPorBorrar(null), [])
  const borrar = useCallback(async () => {
    if (!companyId || porBorrar === null) return
    setGuardando(true)
    try {
      const t = await borrarLineaIva(companyId, porBorrar, quien)
      setAviso({ tono: 'bien', texto: t }); setLinea(null)
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido borrar.' })
    } finally {
      setPorBorrar(null); setVuelta((n) => n + 1)
    }
  }, [companyId, porBorrar, quien])

  return {
    datos, plan: plan?.empresa === companyId ? plan.p : new Map(), error, borrador: b, cambios, linea: l, hay, noSeGuarda, aviso, guardando, porBorrar,
    cambiar, elegirLinea, nuevaLinea, cambiarLinea, pedirBorrar, noBorrar, borrar, guardar, deshacer,
  }
}
