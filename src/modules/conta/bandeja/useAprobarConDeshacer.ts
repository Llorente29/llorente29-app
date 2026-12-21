// src/modules/conta/bandeja/useAprobarConDeshacer.ts
//
// Sumied (21/12) · «Aprobar N» con su rato para «Deshacer», el mismo de la Bandeja (BandejaPage.tsx), para las pantallas
// que aprueban fuera de ella (la ficha del cliente). Un asiento validado ya no se toca (journal_entry_inalterable): lo
// aprobado espera ESPERA_DESHACER antes de hacerse; deshacer en ese rato lo deja como estaba; al salir de la pantalla, lo
// que espera se hace en ese momento (no se pierde un sí) y al cerrar la pestaña se avisa.
//
// Es la lógica de la Bandeja, tal cual. La Bandeja aún lleva la suya dentro (otro hilo la está tocando); cuando se pueda,
// que use esta y quede una sola.

import { useCallback, useEffect, useRef, useState } from 'react'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { aprobar, type Quien } from '@/modules/conta/services/bandejaService'
import { ESPERA_DESHACER, NOMBRE_TIPO, pluralEs, textoEnEspera, textoResultado, type ItemBandeja, type TipoBandeja } from './bandeja'

interface Espera { id: number; tipo: TipoBandeja; xs: ItemBandeja[]; reloj: number }
export type AvisoAprobar = { texto: string; tono: 'ok' | 'falta'; deshacer?: number } | null

export function useAprobarConDeshacer(q: Quien) {
  /** Lo que ya no se enseña: lo que espera a hacerse y lo hecho. */
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set())
  const [aviso, setAviso] = useState<AvisoAprobar>(null)
  const esperas = useRef(new Map<number, Espera>())
  const [enEspera, setEnEspera] = useState(0)
  const quien = useRef<Quien>(q)
  useEffect(() => { quien.current = q }, [q])
  const vivo = useRef(true)
  const siguienteId = useRef(1)

  const quitar = (claves: readonly string[], volver: boolean) => setFuera((f) => {
    const n = new Set(f)
    for (const c of claves) { if (volver) n.delete(c); else n.add(c) }
    return n
  })

  /** Hace lo que espera: lo aprobado bien queda fuera; lo que falla vuelve, con el porqué. */
  const hacer = useCallback(async (e: Espera) => {
    esperas.current.delete(e.id)
    if (vivo.current) setEnEspera(esperas.current.size)
    let r
    try { r = await aprobar(e.tipo, e.xs, quien.current) }
    catch (x) { r = { bien: [], mal: e.xs.map((i) => ({ clave: i.clave, nombre: i.titulo, porque: x instanceof Error ? x.message : String(x) })) } }
    refrescarCuentasMenu()
    if (!vivo.current) return
    quitar(r.mal.map((m) => m.clave), true)
    const t = textoResultado(e.tipo, e.xs, r)
    setAviso((a) => (t.tono === 'falta' || a?.deshacer === undefined || a.deshacer === e.id ? { texto: t.texto, tono: t.tono } : a))
  }, [])

  const aprobarEstos = (tipo: TipoBandeja, xs: ItemBandeja[]) => {
    if (xs.length === 0) return
    const id = siguienteId.current++
    const e: Espera = { id, tipo, xs, reloj: window.setTimeout(() => { void hacer(e) }, ESPERA_DESHACER) }
    esperas.current.set(id, e)
    setEnEspera(esperas.current.size)
    quitar(xs.map((x) => x.clave), false)
    setAviso({ texto: textoEnEspera(tipo, xs), tono: 'ok', deshacer: id })
  }

  const deshacer = (id: number) => {
    const e = esperas.current.get(id)
    if (!e) return
    window.clearTimeout(e.reloj)
    esperas.current.delete(id)
    setEnEspera(esperas.current.size)
    quitar(e.xs.map((x) => x.clave), true)
    setAviso({ texto: `Deshecho: ${pluralEs(e.xs.length, NOMBRE_TIPO[e.tipo].uno, NOMBRE_TIPO[e.tipo].varios)} ${e.xs.length === 1 ? 'vuelve' : 'vuelven'} sin tocar.`, tono: 'ok' })
  }

  useEffect(() => {
    vivo.current = true
    const mapa = esperas.current
    return () => {
      vivo.current = false
      for (const e of [...mapa.values()]) { window.clearTimeout(e.reloj); void hacer(e) }
    }
  }, [hacer])
  useEffect(() => {
    if (enEspera === 0) return
    const antes = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = '' }
    window.addEventListener('beforeunload', antes)
    return () => window.removeEventListener('beforeunload', antes)
  }, [enEspera])

  /** ¿Sigue a tiempo de deshacerse? */
  const puedeDeshacer = (id: number | undefined): boolean => id !== undefined && esperas.current.has(id)

  return { fuera, aviso, setAviso, aprobarEstos, deshacer, puedeDeshacer }
}
