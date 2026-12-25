// src/modules/conta/renta/presentar/PresentarRentas.tsx
//
// REN24 (25/12) · «Presentar las aprobadas» (Julio: «un clic del despacho para todas»). Al abrir vuelve a calcular cada renta que el cliente ha aprobado y saca su fichero
// oficial; las listas salen marcadas y se presentan de una vez, de una en una. Las que no, salen con lo que les falta (regla 7). Sin la conexión, el fichero se baja.
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, X } from 'lucide-react'
import { leerConexion } from '@/modules/conta/renta/fiscales/api'
import { textoResultado } from '@/modules/conta/renta/mesa/modelo'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import { presentarUna, revisarTodas, type Aprobada } from './api'
import { fraseDePresentar, type Presentada, type Revisada } from './lista'

const cuantas = (n: number) => n.toLocaleString('es-ES')
function bajar(r: Revisada, ejercicio: number) {
  const url = URL.createObjectURL(new Blob([r.xml!], { type: 'application/xml' })), a = document.createElement('a')
  a.href = url; a.download = `renta-${ejercicio}-${r.nombre.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.xml`; a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export default function PresentarRentas({ cuenta, ejercicio, aprobadas, alAcabar, cerrar }: { cuenta: string; ejercicio: number; aprobadas: readonly Aprobada[]; alAcabar: (frase: string | null) => void; cerrar: () => void }) {
  const con = useQuery({ queryKey: [...claveRenta(cuenta), 'hacienda-conexion'], queryFn: () => leerConexion(cuenta), staleTime: 600_000 })
  const conHacienda = !!con.data?.lista && con.data.ejercicios.includes(ejercicio), presenta = !!con.data?.presenta
  // Las de cuando se abrió: la mesa se relee sola y no debe mover la lista a medias.
  const [suyas] = useState(aprobadas)
  const [revisadas, setRevisadas] = useState<readonly Revisada[]>([])
  const [fase, setFase] = useState<'mirando' | 'elegir' | 'haciendo' | 'hecho'>('mirando')
  const [error, setError] = useState<string | null>(null)
  const [quitadas, setQuitadas] = useState<ReadonlySet<string>>(new Set())
  const [hechas, setHechas] = useState<readonly Presentada[]>([])
  const [parando, setParando] = useState(false)
  const parar = useRef(false)

  useEffect(() => {
    if (con.isPending) return
    let vivo = true
    const rs: Revisada[] = []
    revisarTodas(cuenta, ejercicio, suyas, conHacienda, (r) => { rs.push(r); if (vivo) setRevisadas([...rs]) }, () => vivo)
      .then(() => { if (vivo) setFase('elegir') }, (x) => { if (vivo) { setError(x instanceof Error ? x.message : String(x)); setFase('elegir') } })
    return () => { vivo = false }
  }, [con.isPending, conHacienda, cuenta, ejercicio, suyas])

  const enOrden = [...revisadas].sort((a, b) => Number(!a.xml) - Number(!b.xml) || a.nombre.localeCompare(b.nombre, 'es'))
  const listas = enOrden.filter((r) => r.xml), elegidas = listas.filter((r) => !quitadas.has(r.declaracion))
  const empezar = async () => {
    if (fase !== 'elegir' || !presenta || !elegidas.length) return
    parar.current = false
    setFase('haciendo'); setHechas([])
    const hs: Presentada[] = []
    for (const r of elegidas) { if (parar.current) break; hs.push(await presentarUna(r)); setHechas([...hs]) }
    setFase('hecho')
    alAcabar(fraseDePresentar(hs))
  }
  const salir = () => { if (fase === 'haciendo') return; if (fase !== 'hecho') alAcabar(null); cerrar() }
  const marcar = (id: string, si: boolean) => setQuitadas((s) => { const n = new Set(s); if (si) n.delete(id); else n.add(id); return n })

  return (
    <div className="tn-velo" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') salir() }}>
      <form className="tn mesa-abrir" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Presentar las rentas aprobadas de ${ejercicio}`} onSubmit={(e) => { e.preventDefault(); void empezar() }}>
        <header><h2>Presentar las aprobadas de {ejercicio}</h2><button type="button" autoFocus className="tar-icono tf-cuadro" aria-label="Cerrar" disabled={fase === 'haciendo'} onClick={salir}><X size={16} /></button></header>
        {fase === 'mirando' && <>
          <p role="status">Comprobando: {cuantas(revisadas.length)} de {cuantas(suyas.length)}. Se vuelve a calcular cada una y se saca su fichero.</p>
          <progress className="mesa-progreso" max={suyas.length} value={revisadas.length} aria-label="Rentas comprobadas" />
        </>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        {fase === 'elegir' && <>
          {!error && <p>{listas.length === 0 ? 'Ninguna está lista para presentar.' : listas.length === 1 ? 'Hay 1 lista para presentar.' : `Hay ${cuantas(listas.length)} listas para presentar.`}{revisadas.length > listas.length && ` A ${revisadas.length - listas.length === 1 ? 'una' : cuantas(revisadas.length - listas.length)} le${revisadas.length - listas.length === 1 ? '' : 's'} falta algo.`}</p>}
          {!presenta && listas.length > 0 && <div className="tar-aviso" data-tono="duda" role="status">Presentar desde Sumied todavía no está encendido. Puedes bajar cada fichero, importarlo en Hacienda y darla por presentada aquí.</div>}
          {enOrden.length > 0 && (
            <div className="mesa-gente">
              <ul aria-label="Rentas aprobadas">
                {enOrden.map((r) => r.xml ? (
                  <li key={r.declaracion} className="mesa-lista-presentar">
                    <label><input type="checkbox" disabled={!presenta} checked={presenta && !quitadas.has(r.declaracion)} onChange={(e) => marcar(r.declaracion, e.target.checked)} /><span><b>{r.nombre}</b>{r.antes && <small>{r.antes}</small>}</span><small>{textoResultado(r.resultado)}</small></label>
                    <button type="button" className="tar-icono" title="Bajar el fichero" aria-label={`Bajar el fichero de ${r.nombre}`} onClick={() => bajar(r, ejercicio)}><Download size={15} aria-hidden /></button>
                  </li>
                ) : <li key={r.declaracion} className="mesa-salida"><b>{r.nombre}</b><small>{textoResultado(r.resultado)}</small><small data-tono="duda">{[r.antes, ...r.faltan.map((x) => (/[.!?]$/.test(x) ? x : `${x}.`))].filter(Boolean).join(' ')}</small></li>)}
              </ul>
            </div>
          )}
        </>}
        {(fase === 'haciendo' || fase === 'hecho') && <>
          <p role="status">{fase === 'haciendo' ? `${parando ? 'Parando' : 'Presentando'}: ${cuantas(hechas.length)} de ${cuantas(elegidas.length)}. No cierres esta pestaña.` : fraseDePresentar(hechas)}</p>
          <progress className="mesa-progreso" max={elegidas.length} value={hechas.length} aria-label="Rentas presentadas" />
          {hechas.length > 0 && <div className="mesa-gente"><ul aria-label="Lo que ha salido">
            {[...hechas].sort((a, b) => Number(a.estado === 'presentada') - Number(b.estado === 'presentada')).map((h) => <li key={h.declaracion} className="mesa-salida"><b>{h.nombre}</b><small data-tono={h.estado === 'presentada' ? undefined : 'duda'}>{h.mensaje}</small></li>)}
          </ul></div>}
        </>}
        <footer>
          <span className="tar-gris">{presenta ? 'Se presentan en Hacienda con el certificado del despacho. No se puede deshacer.' : 'No se manda nada a Hacienda.'}</span>
          {fase === 'elegir' && presenta && <button type="submit" className="tar-boton principal" disabled={!elegidas.length}>{elegidas.length === 1 ? 'Presentar 1 en Hacienda' : `Presentar ${cuantas(elegidas.length)} en Hacienda`}</button>}
          {fase === 'haciendo' && <button type="button" className="tar-boton" disabled={parando} onClick={() => { parar.current = true; setParando(true) }}>Parar</button>}
          {(fase === 'hecho' || (fase === 'elegir' && !presenta)) && <button type="button" className="tar-boton principal" onClick={salir}>Ver la mesa</button>}
        </footer>
      </form>
    </div>
  )
}
