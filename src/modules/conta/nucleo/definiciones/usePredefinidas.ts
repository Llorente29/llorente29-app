// src/modules/conta/nucleo/definiciones/usePredefinidas.ts
//
// E5d · Lo que hace la pestaña «Facturas predefinidas» de Parámetros: leer las de la empresa y el plan, elegir una,
// escribir en su ficha (el borrador), guardar (F2, el mismo de la ventana), deshacer (Esc), nueva y borrar. Lo puro está
// en lib/predefinidas.ts; lo de la base, en predefinidasService.ts. La ventana (ParametrosEmpresa) guarda con un solo F2
// lo de la Parametrización y lo de aquí.

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  borradorDe, datosAGuardar, hayCambios, nuevaDe, porQueNoSeGuarda,
  type BorradorPredefinida, type Predefinida, type TipoPredefinida,
} from '@/modules/conta/lib/predefinidas'
import {
  borrarPredefinida, guardarPredefinida, leerPredefinidas, planParaPredefinidas, type PlanParaPredefinidas,
} from '@/modules/conta/services/predefinidasService'

export interface EstadoPredefinidas {
  lista: Predefinida[] | null
  plan: PlanParaPredefinidas | null
  error: string | null
  /** La elegida en la lista (su id, o «nueva»). */
  elegida: Predefinida | null
  borrador: BorradorPredefinida | null
  hay: boolean
  noSeGuarda: string | null
  aviso: { tono: 'bien' | 'mal'; texto: string } | null
  guardando: boolean
  /** La que se va a borrar, esperando el «sí». */
  porBorrar: Predefinida | null
  elegir: (p: Predefinida) => void
  cambiar: (f: (b: BorradorPredefinida) => BorradorPredefinida) => void
  nueva: (tipo?: TipoPredefinida) => void
  pedirBorrar: () => void
  borrar: () => Promise<void>
  noBorrar: () => void
  guardar: () => Promise<boolean>
  deshacer: () => void
}

const clave = (p: Predefinida | null) => (p ? p.id ?? `siempre:${p.tipo}` : null)
type Guardado = { empresa: string; k: string; antes: BorradorPredefinida; b: BorradorPredefinida }

export function usePredefinidas(accountId: string | null, companyId: string | null, quien: string | null): EstadoPredefinidas {
  const [lista, setLista] = useState<{ empresa: string; l: Predefinida[] } | null>(null)
  const [plan, setPlan] = useState<{ empresa: string; p: PlanParaPredefinidas } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elegidaK, setElegidaK] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<Guardado | null>(null)
  const [aviso, setAviso] = useState<EstadoPredefinidas['aviso']>(null)
  const [guardando, setGuardando] = useState(false)
  const [porBorrar, setPorBorrar] = useState<Predefinida | null>(null)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (!accountId || !companyId) return
    let vivo = true
    leerPredefinidas(companyId)
      .then((l) => { if (vivo) { setLista({ empresa: companyId, l }); setError(null) } })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (vivo) setGuardando(false) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])
  useEffect(() => {
    if (!accountId || !companyId) return
    let vivo = true
    planParaPredefinidas(accountId, companyId).then((p) => { if (vivo) setPlan({ empresa: companyId, p }) }).catch(() => { /* sin plan: el asiento enseña los grupos */ })
    return () => { vivo = false }
  }, [accountId, companyId])

  const l = lista && lista.empresa === companyId ? lista.l : null
  // La elegida: la que se tocó; si no, la recibidas por defecto (como la maqueta), si no, la primera.
  const elegida = useMemo(() => {
    if (!l) return null
    return l.find((p) => clave(p) === elegidaK) ?? l.find((p) => p.tipo === 'recibidas' && p.porDefecto) ?? l[0] ?? null
  }, [l, elegidaK])
  // El borrador va con la elegida: lo escrito vale mientras sea de la misma (empresa, elegida y lo que tenía al empezar);
  // si no (otra elegida, otra empresa, o se ha vuelto a leer), el de la elegida tal como está.
  const b = useMemo((): Guardado | null => {
    const k = elegidaK === 'nueva' ? 'nueva' : clave(elegida)
    const base = elegidaK === 'nueva' || !elegida ? null : borradorDe(elegida)
    const vale = !!borrador && borrador.empresa === companyId && borrador.k === k && (k === 'nueva' || JSON.stringify(borrador.antes) === JSON.stringify(base))
    return vale ? borrador : base && companyId && k ? { empresa: companyId, k, antes: base, b: base } : null
  }, [borrador, companyId, elegida, elegidaK])

  const hay = !!b && (elegidaK === 'nueva' || hayCambios(b.antes, b.b))
  const codigos = useMemo(() => (plan && plan.empresa === companyId ? new Set(plan.p.nombres.keys()) : undefined), [plan, companyId])
  const original = elegidaK === 'nueva' ? null : elegida
  const noSeGuarda = b && hay ? porQueNoSeGuarda(b.b, l ?? [], original, codigos) : null

  const elegir = useCallback((p: Predefinida) => {
    if (clave(p) === clave(elegida) && elegidaK !== 'nueva') return
    if (hay) { setAviso({ tono: 'mal', texto: 'Guarda (F2) o deshaz (Esc) lo escrito en esta predefinida antes de pasar a otra.' }); return }
    setElegidaK(clave(p)); setAviso(null); setPorBorrar(null)
  }, [elegida, elegidaK, hay])

  const cambiar = useCallback((f: (x: BorradorPredefinida) => BorradorPredefinida) => {
    if (b) setBorrador({ ...b, b: f(b.b) })
    setAviso(null)
  }, [b])

  const nueva = useCallback((tipo?: TipoPredefinida) => {
    if (!companyId) return
    if (hay) { setAviso({ tono: 'mal', texto: 'Guarda (F2) o deshaz (Esc) lo escrito antes de crear otra.' }); return }
    const t = tipo ?? elegida?.tipo ?? 'recibidas'
    const tes = (l ?? []).find((p) => p.tipo === t && p.porDefecto)?.directoSerie ?? undefined
    const nb = nuevaDe(t, tes ?? undefined)
    setBorrador({ empresa: companyId, k: 'nueva', antes: nb, b: nb }); setElegidaK('nueva'); setAviso(null); setPorBorrar(null)
  }, [companyId, elegida, hay, l])

  const guardar = useCallback(async (): Promise<boolean> => {
    if (!companyId || !b || !hay || guardando) return false
    if (noSeGuarda) { setAviso({ tono: 'mal', texto: noSeGuarda }); return false }
    setGuardando(true)
    try {
      const r = await guardarPredefinida(companyId, b.b.id, datosAGuardar(b.b), quien)
      setAviso({ tono: 'bien', texto: r.texto })
      if (r.predefinida) setElegidaK(clave(r.predefinida))
      setVuelta((n) => n + 1)
      return true
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar la predefinida.' })
      setGuardando(false)
      return false
    }
  }, [b, companyId, guardando, hay, noSeGuarda, quien])

  const deshacer = useCallback(() => {
    if (!b) return
    if (elegidaK === 'nueva') { setElegidaK(null); setBorrador(null) } else setBorrador({ ...b, b: b.antes })
    setAviso(null)
  }, [b, elegidaK])

  const pedirBorrar = useCallback(() => {
    if (elegidaK === 'nueva') { deshacer(); return }
    if (!elegida) return
    if (elegida.porDefecto) { setAviso({ tono: 'mal', texto: `«${elegida.nombre}» es la por defecto de ${elegida.tipo}: marca otra como «Por defecto» antes de borrarla.` }); return }
    setPorBorrar(elegida); setAviso(null)
  }, [deshacer, elegida, elegidaK])

  const borrar = useCallback(async () => {
    if (!companyId || !porBorrar?.id) return
    setGuardando(true)
    try {
      const texto = await borrarPredefinida(companyId, porBorrar.id)
      setAviso({ tono: 'bien', texto }); setPorBorrar(null); setElegidaK(null); setBorrador(null); setVuelta((n) => n + 1)
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido borrar.' }); setGuardando(false)
    }
  }, [companyId, porBorrar])

  return {
    lista: l, plan: plan && plan.empresa === companyId ? plan.p : null, error, elegida: elegidaK === 'nueva' ? null : elegida,
    borrador: b?.b ?? null, hay, noSeGuarda, aviso, guardando, porBorrar,
    elegir, cambiar, nueva, pedirBorrar, borrar, noBorrar: () => setPorBorrar(null), guardar, deshacer,
  }
}
