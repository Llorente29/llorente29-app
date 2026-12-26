// src/modules/conta/renta/prerenta/PrepararPrerentas.tsx
//
// REN4 · «Preparar pre-rentas»: los autónomos del despacho con libros en Sumied, marcados de salida los que son clientes activos. Al acabar se ve uno a uno lo que
// ha salido y, si no hay cifra, por qué. Los ya presentados, y los de módulos antes de 2026, salen sin marcar (regla 7). No avisa a nadie.
import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import { leerConexion } from '@/modules/conta/renta/fiscales/api'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import * as api from './api'
import { fraseDePrerentas, textoAproximado, type CandidatoPrerenta, type HechaPrerenta } from './modelo'

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function PrepararPrerentas({ cuenta, ejercicio, alAcabar, cerrar }: {
  cuenta: string; ejercicio: number; alAcabar: (hechas: HechaPrerenta[]) => void; cerrar: () => void
}) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'prerenta-candidatos', ejercicio], queryFn: () => api.leerCandidatos(cuenta, ejercicio), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false })
  const con = useQuery({ queryKey: [...claveRenta(cuenta), 'hacienda-conexion'], queryFn: () => leerConexion(cuenta), staleTime: 600_000 })
  const conHacienda = !!con.data?.lista && con.data.ejercicios.includes(ejercicio)
  const [texto, setTexto] = useState('')
  // Solo lo que se ha tocado: de salida, marcados los clientes activos; los demás se ven y se pueden marcar.
  const [tocados, setTocados] = useState<ReadonlyMap<string, boolean>>(new Map())
  const marcado = (c: CandidatoPrerenta) => !c.noSePuede && (tocados.get(c.cliente) ?? c.activo)
  const [hechas, setHechas] = useState<readonly HechaPrerenta[]>([])
  const [fase, setFase] = useState<'elegir' | 'haciendo' | 'hecho'>('elegir')
  const [total, setTotal] = useState(0)
  const [parando, setParando] = useState(false)
  const parar = useRef(false)
  const todos = useMemo(() => q.data ?? [], [q.data])
  const pueden = todos.filter((c) => !c.noSePuede)
  const elegidos = pueden.filter(marcado)
  const salen = todos.filter((c) => !texto.trim() || llano(c.nombre).includes(llano(texto.trim())))
  const libres = salen.filter((c) => !c.noSePuede)
  const todosMarcados = libres.length > 0 && libres.every(marcado)

  const marcar = (ids: readonly string[], si: boolean) => setTocados((s) => new Map([...s, ...ids.map((id) => [id, si] as const)]))
  const empezar = async () => {
    if (fase !== 'elegir' || !elegidos.length) return
    parar.current = false
    setTotal(elegidos.length); setHechas([]); setFase('haciendo')
    const hs: HechaPrerenta[] = []
    await api.prepararVarias(cuenta, ejercicio, elegidos, (h) => { hs.push(h); setHechas([...hs]) }, () => !parar.current, conHacienda)
    setFase('hecho')
    alAcabar(hs)
  }
  const salir = () => { if (fase !== 'haciendo') cerrar() }
  // Primero lo que pide algo: las que se han quedado sin cifra.
  const vistas = [...hechas].sort((a, b) => Number(a.resultado != null) - Number(b.resultado != null) || a.nombre.localeCompare(b.nombre, 'es'))

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && fase === 'elegir') cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') salir() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Preparar pre-rentas de ${ejercicio}`} onSubmit={(e) => { e.preventDefault(); void empezar() }}>
        <header><h2>Preparar pre-rentas de {ejercicio}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar" disabled={fase === 'haciendo'} onClick={salir}><X size={16} /></button></header>
        {fase === 'elegir' && <>
          <p className="tar-gris mesa-explica">De cada autónomo se pasan sus libros, sus retenciones y sus pagos del 130 (o sus módulos y sus 131), y sale un resultado aproximado con lo que falta. Si no tiene la renta abierta, se abre.</p>
          {con.isSuccess && <p className="tar-gris">{conHacienda ? 'Antes de calcular se traen sus datos de Hacienda. No se toca lo escrito a mano.' : con.data.lista ? `Hacienda todavía no da los datos de ${ejercicio}.` : 'Los datos de Hacienda no se traen todavía: falta conectar el certificado del despacho.'}</p>}
          {q.isPending && <p className="tar-gris">Buscando a los autónomos del despacho…</p>}
          {q.isError && <div className="tar-aviso" data-tono="falta" role="alert">{(q.error as Error).message}</div>}
          {q.isSuccess && !todos.length && <p className="tar-gris">No hay ningún autónomo con libros en Sumied y ficha de cliente.</p>}
          {todos.length > 0 && <>
            <label className="tar-buscar mesa-busca"><Search size={14} aria-hidden /><input autoFocus type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre" aria-label="Buscar autónomo" /></label>
            <div className="mesa-gente">
              {libres.length > 1 && <label className="mesa-todos"><input type="checkbox" checked={todosMarcados} onChange={() => marcar(libres.map((c) => c.cliente), !todosMarcados)} />{todosMarcados ? `Desmarcar los ${libres.length.toLocaleString('es-ES')}` : `Marcar los ${libres.length.toLocaleString('es-ES')} que salen`}</label>}
              <ul aria-label="Autónomos del despacho">
                {salen.map((c) => (
                  <li key={c.cliente}>
                    <label data-abierta={!!c.noSePuede}>
                      <input type="checkbox" disabled={!!c.noSePuede} checked={marcado(c)} onChange={(e) => marcar([c.cliente], e.target.checked)} />
                      <span><b>{c.nombre}</b>{!c.activo && <small>sin cliente activo</small>}</span>
                      <small>{c.noSePuede ?? (c.abierta ? 'Renta abierta' : '')}</small>
                    </label>
                  </li>
                ))}
              </ul>
              {!salen.length && <p className="tar-gris mesa-nadie">Nadie con ese nombre.</p>}
            </div>
          </>}
        </>}
        {fase !== 'elegir' && <>
          <p role="status">{fase === 'haciendo' ? `${parando ? 'Parando' : 'Preparando'}: ${hechas.length.toLocaleString('es-ES')} de ${total.toLocaleString('es-ES')}. No cierres esta pestaña.` : `${fraseDePrerentas(hechas)}${hechas.length < total ? ` Quedan ${(total - hechas.length).toLocaleString('es-ES')} sin mirar.` : ''}`}</p>
          <progress className="mesa-progreso" max={total} value={hechas.length} aria-label="Pre-rentas hechas" />
          {vistas.length > 0 && (
            <div className="mesa-gente">
              <ul aria-label="Lo que ha salido">
                {vistas.map((h) => <li key={h.cliente} className="mesa-salida"><b>{h.nombre}</b><small data-tono={h.resultado == null ? 'duda' : undefined}>{textoAproximado(h.resultado, h.sin130, h.modelo, h.completa) ?? h.porque}{h.hacienda && ` ${h.hacienda}`}</small></li>)}
              </ul>
            </div>
          )}
        </>}
        <footer>
          <span className="tar-gris">No se avisa a nadie. Es una estimación, no la cifra para el cliente.</span>
          {fase === 'elegir' && <button type="submit" className="tar-boton principal" disabled={!elegidos.length || con.isPending}>{elegidos.length === 1 ? 'Preparar 1' : `Preparar ${elegidos.length.toLocaleString('es-ES')}`}</button>}
          {fase === 'haciendo' && <button type="button" className="tar-boton" disabled={parando} onClick={() => { parar.current = true; setParando(true) }}>Parar</button>}
          {fase === 'hecho' && <button type="button" className="tar-boton principal" onClick={cerrar}>Ver la mesa</button>}
        </footer>
      </form>
    </div>
  )
}
