// src/modules/conta/crm/plantillas/PonerRespuesta.tsx
//
// CRMP1 · El botón «Respuestas» y la lista de «/» al escribir a un cliente (Bandeja y ficha de embudo). Elegir una la pone en la caja,
// con el nombre del cliente; no manda nada.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { MessageSquareText, Search } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { leerFormas } from '@/modules/conta/crm/embudos/clientes/api'
import { leerRespuestas } from '@/modules/conta/crm/plantillas/api'
import { buscandoRespuesta, filtrarRespuestas, meterRespuesta, porEscribir, rellenarRespuesta, type Respuesta } from '@/modules/conta/crm/plantillas/respuestas'
import './poner.css'

export default function PonerRespuesta({ cuenta, nombre, texto, caja, alPoner }: {
  cuenta: string; nombre: string | null; texto: string; caja: RefObject<HTMLTextAreaElement | null>
  /** El texto entero ya con la respuesta, y lo que trae por escribir. */
  alPoner: (texto: string, porEscribir: string[]) => void
}) {
  const { userName } = useCuentaConta()
  const [abierta, setAbierta] = useState(false)
  const [busca, setBusca] = useState('')
  const [i, setI] = useState(0)
  // Dónde se pone: lo que había elegido en la caja, o la «/» que ha abierto la lista.
  const donde = useRef<[number, number]>([0, 0])
  const marco = useRef<HTMLDivElement>(null)
  const q = useQuery({ queryKey: ['crm', cuenta, 'respuestas'], queryFn: () => leerRespuestas(cuenta), staleTime: 60_000 })
  const empresaQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => leerFormas(cuenta), staleTime: 60_000, enabled: abierta })
  const ve = filtrarRespuestas(q.data ?? [], busca), sel = Math.min(i, ve.length - 1)

  const abrir = (desde: number, hasta: number, b: string) => { donde.current = [desde, hasta]; setBusca(b); setI(0); setAbierta(true) }
  const cerrar = () => { setAbierta(false); caja.current?.focus() }
  const poner = (r: Respuesta) => {
    const puesta = rellenarRespuesta(r.texto, { nombre, despacho: empresaQ.data?.[0]?.nombre ?? null, yo: userName })
    const m = meterRespuesta(texto, ...donde.current, puesta)
    setAbierta(false); alPoner(m.texto, porEscribir(puesta))
    requestAnimationFrame(() => { caja.current?.focus(); caja.current?.setSelectionRange(m.desde, m.hasta) })
  }

  // «/» al principio de una línea abre la lista. Solo si hay respuestas: si no, es una barra.
  useEffect(() => {
    const c = caja.current
    if (!c || !q.data?.length) return
    const f = (e: Event) => {
      if ((e as InputEvent).data !== '/') return
      const b = buscandoRespuesta(c.value, c.selectionStart)
      if (b) abrir(b.desde, c.selectionStart, b.busca)
    }
    c.addEventListener('input', f)
    return () => c.removeEventListener('input', f)
  })
  useEffect(() => {
    if (!abierta) return
    const f = (e: MouseEvent) => { if (!marco.current?.contains(e.target as Node)) setAbierta(false) }
    document.addEventListener('mousedown', f)
    return () => document.removeEventListener('mousedown', f)
  }, [abierta])

  return (
    <div className="pr" ref={marco}>
      <button type="button" className="pr-boton" aria-expanded={abierta} aria-haspopup="dialog" title="Respuestas · /"
        onClick={() => { const c = caja.current; if (abierta) cerrar(); else abrir(c?.selectionStart ?? texto.length, c?.selectionEnd ?? texto.length, '') }}><MessageSquareText size={14} aria-hidden />Respuestas</button>
      {abierta && (
        <div className="pr-lista" role="dialog" aria-label="Elegir una respuesta" onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar() }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, Math.min(ve.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)))) }
          else if (e.key === 'Enter' && ve[sel]) { e.preventDefault(); poner(ve[sel]) }
        }}>
          {q.isError ? <p className="pr-nada" role="alert">{(q.error as Error).message}</p> : !q.data ? <p className="pr-nada">Abriendo…</p> : (
            <>
              {q.data.length > 0 && <label className="pr-busca"><Search size={14} aria-hidden /><input autoFocus value={busca} onChange={(e) => { setBusca(e.target.value); setI(0) }} placeholder="Buscar una respuesta" aria-label="Buscar una respuesta" /></label>}
              {ve.length > 0 ? <ul role="listbox" aria-label="Respuestas">{ve.map((r, n) => (
                <li key={r.id} role="option" aria-selected={n === sel} ref={n === sel ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined} onMouseEnter={() => setI(n)} onClick={() => poner(r)}><b>{r.nombre}</b><span>{r.texto.replace(/\s+/g, ' ')}</span></li>))}</ul>
                : <p className="pr-nada">{q.data.length ? 'Ninguna coincide.' : 'Aún no hay respuestas guardadas.'}</p>}
              <Link className="pr-pie" to={rutaConta('crm/plantillas?vista=respuestas')}>{q.data.length ? 'Cambiar las respuestas' : 'Añadir las primeras'}</Link>
            </>
          )}
        </div>
      )}
    </div>
  )
}
