// src/modules/conta/crm/embudos/clientes/ListaDeTarea.tsx
//
// EMB4 · Dentro de «Crear una tarea»: la lista de puntos con la que nace, y quién más participa o la sigue.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { faltaEnLista, frasePuntos, puntosDe, puntosDeTexto, type ListaParaTarea } from './listaTarea'

const NUEVA = 'nueva'

export default function ListaDeTarea({ valor, listas: leidas, titulo, poner, crear }: {
  valor: string; listas: readonly ListaParaTarea[] | 'cargando' | 'error'; titulo: string; poner: (id: string) => void
  crear: (nombre: string, puntos: string[], vistoBueno: boolean) => Promise<string | null>
}) {
  const [nueva, setNueva] = useState<{ nombre: string; texto: string; visto: boolean } | null>(null)
  const [falta, setFalta] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const listas = typeof leidas === 'string' ? [] : leidas
  const elegida = listas.find((l) => l.id === valor)
  const vivas = listas.filter((l) => !l.archivado_at)
  const puntos = nueva ? puntosDeTexto(nueva.texto) : []
  const cambiar = (c: Partial<NonNullable<typeof nueva>>) => { setNueva({ ...nueva!, ...c }); setFalta(null) }
  const guardar = async () => {
    const mal = faltaEnLista(nueva!.nombre, puntos, listas)
    if (mal) return setFalta(mal)
    setGuardando(true)
    const id = await crear(nueva!.nombre.trim(), puntos, nueva!.visto)
    setGuardando(false)
    if (id) { setNueva(null); poner(id) }
  }
  // Sin las listas no se puede decir si la puesta sigue ahí: no se toca lo que tenía.
  if (typeof leidas === 'string') return (
    <div className="ede-lista">
      <label className="tn-campo"><span>Lista de puntos</span><select className="tar-select" disabled><option>{leidas === 'cargando' ? 'Cargando…' : valor ? 'La que tenía' : 'Sin lista'}</option></select></label>
      {leidas === 'error' && <p className="ede-ojo" role="alert">No se han podido leer las listas de puntos. Vuelve a abrir el embudo para cambiarla.</p>}
    </div>
  )
  return (
    <div className="ede-lista">
      <label className="tn-campo"><span>Lista de puntos</span>
        <select className="tar-select" value={nueva ? NUEVA : valor} onChange={(e) => {
          setFalta(null)
          if (e.target.value === NUEVA) setNueva({ nombre: titulo.replace(/\s*\{nombre\}/g, '').replace(/\s+(de|a|para)$/i, '').trim(), texto: '', visto: false })
          else { setNueva(null); poner(e.target.value) }
        }}>
          <option value="">Sin lista</option>
          {valor && (!elegida || elegida.archivado_at) && <option value={valor}>{elegida ? `${elegida.nombre} (archivada)` : 'Una lista que ya no está'}</option>}
          {vivas.map((l) => <option key={l.id} value={l.id}>{l.nombre} · {frasePuntos(l)}</option>)}
          <option value={NUEVA}>Escribir una lista nueva…</option>
        </select></label>
      {valor && !nueva && elegida?.archivado_at && <p className="ede-ojo" role="alert">Está archivada: la tarea se creará sin puntos. Elige otra, o recupérala en Plantillas.</p>}
      {elegida && !nueva && (
        <details className="ede-puntos"><summary>Ver {frasePuntos(elegida)}{elegida.pide_aprobacion ? ' · pide visto bueno al acabar' : ''}</summary>
          <ol>{puntosDe(elegida).map((p, i) => <li key={i}>{p}</li>)}</ol>
          <p className="tar-gris">Se cambia en Nexo › Plantillas.</p></details>
      )}
      {nueva && (
        <div className="ede-nueva" role="group" aria-label="Lista nueva">
          <label className="tn-campo"><span>Nombre de la lista</span><input className="tar-input" value={nueva.nombre} maxLength={120} placeholder="Por ejemplo, Alta de autónomo" onChange={(e) => cambiar({ nombre: e.target.value })} /></label>
          <label className="tn-campo"><span>Puntos, uno por línea</span><textarea className="tar-input" rows={6} value={nueva.texto} placeholder={'Pedir el DNI\nHacer el alta en Hacienda\nAvisar al cliente'} onChange={(e) => cambiar({ texto: e.target.value })} /></label>
          <label className="ede-visto"><input type="checkbox" checked={nueva.visto} onChange={(e) => cambiar({ visto: e.target.checked })} />Pedir visto bueno al acabar</label>
          {falta && <p className="ede-ojo" role="alert">{falta}</p>}
          <div className="ede-auto-pie">
            <button type="button" className="tar-enlace" onClick={() => { setNueva(null); setFalta(null) }}>Cancelar</button>
            <button type="button" className="tar-boton" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : puntos.length ? `Guardar ${puntos.length === 1 ? '1 punto' : `${puntos.length} puntos`}` : 'Guardar la lista'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Varias personas: se añaden de una en una y se quitan con su aspa. */
export function VariasPersonas({ nombre, elegidas, fuera, personas, poner }: { nombre: string; elegidas: readonly string[]; fuera: readonly string[]; personas: readonly PersonaChat[]; poner: (v: string[]) => void }) {
  const quien = (u: string) => personas.find((p) => p.user_id === u)?.nombre ?? 'Otra persona'
  const quedan = personas.filter((p) => !elegidas.includes(p.user_id) && !fuera.includes(p.user_id))
  return (
    <div className="tn-campo">
      <label className="tn-campo"><span>{nombre}</span>
        <select className="tar-select" value="" disabled={!quedan.length} onChange={(e) => poner([...elegidas, e.target.value])}>
          <option value="" disabled>{elegidas.length ? 'Añadir a alguien más' : 'Nadie'}</option>
          {quedan.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
        </select></label>
      {elegidas.length > 0 && <ul className="ede-gente" aria-label={nombre}>{elegidas.map((u) => <li key={u}>{quien(u)}<button type="button" aria-label={`Quitar a ${quien(u)}`} onClick={() => poner(elegidas.filter((x) => x !== u))}><X size={13} /></button></li>)}</ul>}
    </div>
  )
}
