// src/modules/conta/renta/mesa/AbrirRentas.tsx
//
// REN3 · Abrir la renta de uno o de muchos clientes. Salen todas las personas del despacho (regla 7), con lo que ayuda a elegir;
// las que ya la tienen abierta se ven y no se marcan. No avisa a nadie: ni al cliente ni a quien la lleva.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import * as api from './api'
import { candidatosQueSalen, FILTROS, marcasDe, type Abiertas, type FiltroCandidato } from './modelo'
import { claveRenta } from './useMesa'

const FILAS = 100

export default function AbrirRentas({ cuenta, ejercicio, nombreDe, alAbrir, cerrar }: {
  cuenta: string; ejercicio: number; nombreDe: (u: string | null) => string; alAbrir: (r: Abiertas) => void; cerrar: () => void
}) {
  // Sin guardar entre una vez y otra: con la lista de antes, a quien se le acaba de quitar la renta salía un momento como «Ya abierta».
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'candidatos', ejercicio], queryFn: () => api.leerCandidatos(cuenta, ejercicio), staleTime: 0, gcTime: 0 })
  const [filtro, setFiltro] = useState<FiltroCandidato>('todos')
  const [texto, setTexto] = useState('')
  const [entera, setEntera] = useState(false)
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const todos = useMemo(() => q.data ?? [], [q.data])
  const salen = useMemo(() => candidatosQueSalen(todos, filtro, texto), [todos, filtro, texto])
  const pintados = entera ? salen : salen.slice(0, FILAS)
  const libres = salen.filter((c) => !c.abierta)
  const todosMarcados = libres.length > 0 && libres.every((c) => elegidos.has(c.cliente))
  const n = elegidos.size

  const alternar = (id: string) => { setError(null); setElegidos((s) => { const x = new Set(s); if (!x.delete(id)) x.add(id); return x }) }
  const alternarTodos = () => { setError(null); setElegidos((s) => { const x = new Set(s); for (const c of libres) if (todosMarcados) x.delete(c.cliente); else x.add(c.cliente); return x }) }
  const enviar = async () => {
    if (ocupado) return
    if (!n) { setError('Marca al menos una persona.'); return }
    setError(null); setOcupado(true)
    try { alAbrir(await api.abrir(cuenta, ejercicio, [...elegidos])) } catch (x) { setError(x instanceof Error ? x.message : String(x)); setOcupado(false) }
  }

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !n) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Abrir rentas de ${ejercicio}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        <header><h2>Abrir rentas de {ejercicio}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin abrir ninguna" onClick={cerrar}><X size={16} /></button></header>
        <label className="tar-buscar mesa-busca"><Search size={14} aria-hidden />
          <input autoFocus type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o NIF" aria-label="Buscar a quién abrírsela" />
        </label>
        <div className="mesa-filtros" role="group" aria-label="Cuáles salen">
          {FILTROS.map((f) => {
            const c = todos.filter(f.vale).length
            return (f.clave === 'todos' || c > 0) && <button key={f.clave} type="button" className="tl-filtro" aria-pressed={filtro === f.clave} onClick={() => setFiltro(f.clave)}>{f.nombre}<span className="tar-num">{c.toLocaleString('es-ES')}</span></button>
          })}
        </div>
        {q.isPending && <p className="tar-gris">Buscando a las personas del despacho…</p>}
        {q.isError && <div className="tar-aviso" data-tono="falta" role="alert">{(q.error as Error).message}</div>}
        {q.isSuccess && !salen.length && <p className="tar-gris">{todos.length ? 'Nadie con lo que has elegido.' : 'No hay ninguna persona con ficha de cliente. Las sociedades no salen: no hacen la renta.'}</p>}
        {salen.length > 0 && (
          <div className="mesa-gente">
            {libres.length > 1 && <label className="mesa-todos"><input type="checkbox" checked={todosMarcados} onChange={alternarTodos} />{todosMarcados ? `Desmarcar las ${libres.length.toLocaleString('es-ES')}` : `Marcar las ${libres.length.toLocaleString('es-ES')} que salen`}</label>}
            <ul aria-label="Personas del despacho">
              {pintados.map((c) => (
                <li key={c.cliente}>
                  <label data-abierta={c.abierta}>
                    <input type="checkbox" disabled={c.abierta} checked={c.abierta || elegidos.has(c.cliente)} onChange={() => alternar(c.cliente)} />
                    <span><b>{c.nombre}</b><small>{[c.nif, ...marcasDe(c)].filter(Boolean).join(' · ')}</small></span>
                    <small>{c.abierta ? 'Ya abierta' : c.responsable_id ? `La llevará ${nombreDe(c.responsable_id)}` : ''}</small>
                  </label>
                </li>
              ))}
            </ul>
            {pintados.length < salen.length && <button type="button" className="tl-mas" onClick={() => setEntera(true)}>Ver las {salen.length.toLocaleString('es-ES')}</button>}
          </div>
        )}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer>
          <span className="tar-gris">No se avisa a nadie: solo se abren aquí.</span>
          <button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Abriendo…' : n > 1 ? `Abrir ${n.toLocaleString('es-ES')} rentas` : 'Abrir renta'}</button>
        </footer>
      </form>
    </div>
  )
}
