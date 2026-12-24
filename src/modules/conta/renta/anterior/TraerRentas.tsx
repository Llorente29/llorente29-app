// src/modules/conta/renta/anterior/TraerRentas.tsx
//
// REN5 · «Traer rentas de 2025»: se eligen los modelos 100 presentados, se ve qué trae cada uno y de quién es, y solo entonces se guardan.
// Con la renta anterior guardada, la siguiente sale con la familia y la comunidad puestas. No avisa a nadie.
import { useState } from 'react'
import { FileUp, Search, X } from 'lucide-react'
import * as api from './api'
import { filasDe, fraseDeCarga, quePasa, resumenDeRenta, type Fila, type NoLeido } from './lote'

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const num = (n: number) => n.toLocaleString('es-ES')

export default function TraerRentas({ cuenta, ejercicio, alGuardar, cerrar }: {
  /** El ejercicio de las rentas que se traen: el anterior al de la mesa. */
  cuenta: string; ejercicio: number; alGuardar: () => void; cerrar: () => void
}) {
  const [fase, setFase] = useState<'elegir' | 'leyendo' | 'mirar' | 'guardando' | 'hecho'>('elegir')
  const [van, setVan] = useState({ n: 0, de: 0 })
  const [filas, setFilas] = useState<readonly Fila[]>([])
  const [malos, setMalos] = useState<readonly NoLeido[]>([])
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set())
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [frase, setFrase] = useState('')
  const ocupado = fase === 'leyendo' || fase === 'guardando'
  const pueden = filas.filter((f) => !f.noSePuede), elegidas = pueden.filter((f) => !fuera.has(f.renta.nif))
  const salen = filas.filter((f) => !texto.trim() || llano(`${f.renta.nombre} ${f.mirada?.cliente_nombre ?? ''}`).includes(llano(texto.trim())))
  const n = (q: (f: Fila) => boolean) => pueden.filter(q).length
  const sinFicha = n((f) => !f.mirada?.cliente), ya = n((f) => !!f.mirada?.ya), otras = filas.length - pueden.length

  const leer = async (fs: readonly File[]) => {
    if (!fs.length || ocupado) return
    setError(null); setVan({ n: 0, de: fs.length }); setFase('leyendo')
    try {
      const l = await api.leerFicheros(fs, (k) => setVan({ n: k, de: fs.length }))
      const m = await api.mirar(cuenta, ejercicio, [...new Set(l.rentas.map((r) => r.nif))])
      setFilas(filasDe(l.rentas, m, ejercicio)); setMalos(l.malos); setFuera(new Set()); setTexto(''); setFase('mirar')
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setFase('elegir') }
  }
  const guardar = async () => {
    if (fase !== 'mirar' || !elegidas.length) return
    setError(null); setFase('guardando')
    try {
      setFrase(fraseDeCarga(await api.cargar(cuenta, elegidas.map((f) => f.renta)), ejercicio))
      setFase('hecho'); alGuardar()
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setFase('mirar'); alGuardar() }
  }
  const alternar = (nif: string) => setFuera((s) => { const x = new Set(s); if (!x.delete(nif)) x.add(nif); return x })
  const salir = () => { if (!ocupado) cerrar() }

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && fase === 'elegir') cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') salir() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Traer rentas de ${ejercicio}`} onSubmit={(e) => { e.preventDefault(); void guardar() }}>
        <header><h2>Traer rentas de {ejercicio}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar" disabled={ocupado} onClick={salir}><X size={16} /></button></header>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        {fase === 'elegir' && <>
          <p className="tar-gris mesa-explica">Elige los PDF del modelo 100 presentado. De cada uno se leen la familia, la comunidad, los inmuebles y el alquiler, y la renta de {ejercicio + 1} sale con eso puesto. Antes de guardar ves lo que trae cada uno.</p>
          <label className="tar-boton mesa-ficheros"><FileUp size={15} aria-hidden />Elegir ficheros<input type="file" multiple accept=".pdf,.json" aria-label="Ficheros de las rentas" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void leer(fs) }} /></label>
        </>}
        {fase === 'leyendo' && <>
          <p role="status">Leyendo {num(van.n)} de {num(van.de)}. No cierres esta pestaña.</p>
          <progress className="mesa-progreso" max={van.de} value={van.n} aria-label="Ficheros leídos" />
        </>}
        {(fase === 'mirar' || fase === 'guardando') && <>
          <p role="status">{fase === 'guardando' ? `Guardando ${num(elegidas.length)}. No cierres esta pestaña.` : <><b>Aún no se ha guardado nada.</b> {[
            `${num(pueden.length)} ${pueden.length === 1 ? 'renta' : 'rentas'} de ${ejercicio}`, sinFicha ? `${num(sinFicha)} sin ficha de cliente` : '', ya ? `${num(ya)} que ya ${ya === 1 ? 'estaba' : 'estaban'}` : '',
            otras ? `${num(otras)} de otro año` : '', malos.length ? `${num(malos.length)} sin poder leer` : ''].filter(Boolean).join(', ')}.</>}</p>
          {filas.length > 0 && <label className="tar-buscar mesa-busca"><Search size={14} aria-hidden /><input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre" aria-label="Buscar renta" /></label>}
          <div className="mesa-gente">
            {malos.length > 0 && !texto.trim() && <ul aria-label="No se han podido leer">{malos.map((m, k) => <li key={k} className="mesa-salida"><b>{m.fichero}</b><small data-tono="duda">{m.porque}</small></li>)}</ul>}
            <ul aria-label="Rentas leídas">
              {salen.map((f) => (
                <li key={`${f.renta.nif} ${f.renta.ejercicio}`}>
                  <label data-abierta={!!f.noSePuede}>
                    <input type="checkbox" disabled={!!f.noSePuede || fase === 'guardando'} checked={!f.noSePuede && !fuera.has(f.renta.nif)} onChange={() => alternar(f.renta.nif)} />
                    <span><b>{f.mirada?.cliente_nombre ?? f.renta.nombre}</b><small>{resumenDeRenta(f.renta)}</small></span>
                    <small>{quePasa(f)}</small>
                  </label>
                </li>
              ))}
            </ul>
            {filas.length > 0 && !salen.length && <p className="tar-gris mesa-nadie">Nadie con ese nombre.</p>}
          </div>
        </>}
        {fase === 'hecho' && <p role="status">{frase}</p>}
        <footer>
          <span className="tar-gris">{fase === 'hecho' ? 'No se ha avisado a nadie.' : fase === 'elegir' ? 'No se avisa a nadie. Lo que haya puesto una persona no se cambia.' : 'No se avisa a nadie.'}</span>
          {(fase === 'mirar' || fase === 'guardando') && <>
            <button type="button" className="tar-boton" disabled={fase === 'guardando'} onClick={() => setFase('elegir')}>Elegir otros</button>
            <button type="submit" className="tar-boton principal" disabled={!elegidas.length || fase === 'guardando'}>{`Guardar ${num(elegidas.length)}`}</button>
          </>}
          {fase === 'hecho' && <button type="button" className="tar-boton principal" onClick={cerrar}>Ver la mesa</button>}
        </footer>
      </form>
    </div>
  )
}
