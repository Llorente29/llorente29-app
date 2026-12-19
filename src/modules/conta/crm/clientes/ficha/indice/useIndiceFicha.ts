// FD4 · El estado del índice de la ficha: «Ver como» (recordado por persona), qué secciones se pintan, cuál es la activa al
// leer, el salto a una sección y `?s=`. Aparte de FichaPage para que se pueda probar y fotografiar con las piezas reales.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ContextoFicha, SeccionFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { esDeArea, seccionDeParametro, visibles, type AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'
import { guardarPreferenciaVerComo, leerPreferenciaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/preferencia'
import type { PestanaIndice } from '@/modules/conta/crm/clientes/ficha/indice/IndiceFicha'

export function useIndiceFicha({ cuenta, yo, secciones, ctx, ocultas, alLlegar }: {
  cuenta: string | null; yo: string | null; secciones: SeccionFicha[]; ctx: ContextoFicha | null; departamento?: string | null; cargo?: string | null
  /** FD16 · Las que el despacho tiene apagadas para este tipo de cliente: siguen en el índice (atenuadas, pulsables) y se pueden mostrar. */
  ocultas?: ReadonlySet<string>
  /** FD16 · Se llama al saltar a una sección (para desplegarla si estaba plegada). */
  alLlegar?: (id: string) => void
}) {
  const [activa, setActiva] = useState('')
  // «Ver como»: la elección de la persona, si no la que recuerda, si no «Todo». (Datos reales, 19/12: antes, sin elección,
  // tomaba el área del departamento de Equipo y la ficha abría en «Laboral» escondiendo media ficha. Arranca en «Todo».)
  const [elegida, setElegida] = useState<AreaVerComo | null>(null)
  const recordada = useMemo(() => (cuenta && yo ? leerPreferenciaVerComo(cuenta, yo) : null), [cuenta, yo])
  const area: AreaVerComo = elegida ?? recordada ?? 'todo'
  // Las secciones de otra área que la persona ha pulsado se muestran mientras no cambie de área.
  const [mostradas, setMostradas] = useState<ReadonlySet<string>>(() => new Set())
  const cambiarArea = (a: AreaVerComo) => { setElegida(a); setMostradas(new Set()); if (cuenta && yo) guardarPreferenciaVerComo(cuenta, yo, a) }
  const cuerpo = useMemo(() => visibles(secciones, area, mostradas).filter((s) => !ocultas?.has(s.id) || mostradas.has(s.id)), [secciones, area, mostradas, ocultas])
  // FD16 · Las ocultas por el despacho que aún no se han mostrado (regla 7: la ficha dice cuántas son y se vuelven a mostrar).
  const ocultasSinMostrar = useMemo(() => secciones.filter((s) => ocultas?.has(s.id) && !mostradas.has(s.id)), [secciones, ocultas, mostradas])
  const mostrarOcultas = useCallback(() => setMostradas((m) => new Set([...m, ...(ocultas ?? [])])), [ocultas])
  const pestanas: PestanaIndice[] = secciones.map((s) => ({ id: s.id, titulo: s.titulo, numero: ctx ? (s.cuenta?.(ctx) ?? null) : null, tenue: (!esDeArea(s.roles, area) || !!ocultas?.has(s.id)) && !mostradas.has(s.id) }))
  const ids = useMemo(() => secciones.map((s) => s.id), [secciones])

  // Sigue la lectura: la activa es la primera sección que cruza la franja bajo la barra (margen superior de 110 px); al
  // final de la página, la última. Tras pulsar una pestaña no se mueve hasta que acabe el desplazamiento.
  const bloqueo = useRef(0)
  useEffect(() => {
    if (!cuerpo.length) return
    const dentro = new Set<string>()
    const orden = cuerpo.map((s) => s.id)
    const elegir = () => { const id = orden.find((i) => dentro.has(i)); if (id && Date.now() > bloqueo.current) setActiva(id) }
    const obs = new IntersectionObserver((es) => {
      for (const e of es) { const id = e.target.id.replace('fc-sec-', ''); if (e.isIntersecting) dentro.add(id); else dentro.delete(id) }
      elegir()
    }, { rootMargin: '-110px 0px -55% 0px' })
    cuerpo.forEach((s) => { const el = document.getElementById(`fc-sec-${s.id}`); if (el) obs.observe(el) })
    const caja = document.getElementById(`fc-sec-${cuerpo[0].id}`)?.closest('.crm-principal') ?? null
    const alFinal = () => { if (caja && caja.scrollTop > 0 && caja.scrollTop + caja.clientHeight >= caja.scrollHeight - 4 && Date.now() > bloqueo.current) setActiva(orden[orden.length - 1]) }
    caja?.addEventListener('scroll', alFinal, { passive: true })
    return () => { obs.disconnect(); caja?.removeEventListener('scroll', alFinal) }
  }, [cuerpo])

  const [params, setParams] = useSearchParams()
  const pendiente = useRef<{ id: string; suave: boolean } | null>(null)
  const posar = (id: string, suave: boolean) => {
    document.getElementById(`fc-sec-${id}`)?.scrollIntoView({ behavior: suave && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto', block: 'start' })
  }
  const ir = useCallback((id: string, suave = true) => {
    bloqueo.current = Date.now() + 900
    alLlegar?.(id)
    setActiva(id)
    if (document.getElementById(`fc-sec-${id}`)) posar(id, suave)
    else { pendiente.current = { id, suave }; setMostradas((m) => new Set(m).add(id)) }   // una sección atenuada: al pulsarla se muestra
    setParams((p) => { const n = new URLSearchParams(p); n.set('s', id); return n }, { replace: true })
  }, [setParams, alLlegar])
  useEffect(() => { if (pendiente.current && document.getElementById(`fc-sec-${pendiente.current.id}`)) { posar(pendiente.current.id, pendiente.current.suave); pendiente.current = null } }, [mostradas])
  // `?s=<seccion>`: la ficha se abre posada en esa sección (avisos, cifras y bandeja enlazan así). Una sola vez, cuando ya están.
  const yaPosada = useRef(false)
  useEffect(() => {
    if (yaPosada.current || !secciones.length) return
    yaPosada.current = true
    const id = seccionDeParametro(params.get('s'), secciones.map((s) => s.id))
    if (id) window.setTimeout(() => ir(id, false), 60)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secciones])

  return { area, cuerpo, pestanas, activa: activa || cuerpo[0]?.id || '', ir, cambiarArea, ids, ocultasSinMostrar, mostrarOcultas }
}
