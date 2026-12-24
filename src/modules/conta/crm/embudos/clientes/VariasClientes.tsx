// src/modules/conta/crm/embudos/clientes/VariasClientes.tsx
//
// EMB3 · La barra de «varias a la vez»: pasar de paso o de embudo, cambiar quién las lleva, ponerles una tarea o quitarlas.
// Es la de Tareas (tl-varias), con lo de los clientes.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { TarjetaCliente } from './modelo'

export default function VariasClientes({ elegidas, ocupado, alMover, alPersona, alTarea, alEscribir, alQuitar, alNada }: {
  elegidas: TarjetaCliente[]; ocupado: boolean; alMover: (ancla: HTMLElement) => void; alPersona: (ancla: HTMLElement) => void
  alTarea: (titulo: string, dia: string | null) => Promise<boolean>; /** EMB10 · Un envío a los elegidos; null si no es administrador. */
  alEscribir: (() => void) | null; alQuitar: () => void; alNada: () => void
}) {
  const [que, setQue] = useState<'' | 'tarea' | 'quitar'>('')
  const [titulo, setTitulo] = useState('')
  const [dia, setDia] = useState('')
  const n = elegidas.length
  return (
    <>
      <div className="tl-varias" role="toolbar" aria-label="Cambiar los elegidos">
        <span>{n} {n === 1 ? 'elegido' : 'elegidos'}</span>
        {que === 'quitar' ? <>
          <span className="var-nota">Se quitan del tablero. Un administrador puede recuperarlos durante 30 días.</span>
          <button type="button" disabled={ocupado} onClick={alQuitar}>Sí, quitar</button><button type="button" onClick={() => setQue('')}>No</button>
        </> : <>
          <button type="button" disabled={ocupado} onClick={(e) => alMover(e.currentTarget)}>Pasar a…</button>
          <button type="button" disabled={ocupado} onClick={(e) => alPersona(e.currentTarget)}>Quién lo lleva</button>
          <button type="button" disabled={ocupado} onClick={() => setQue('tarea')}>Poner tarea</button>
          {alEscribir && <button type="button" disabled={ocupado} onClick={alEscribir}>Escribirles un correo</button>}
          <button type="button" disabled={ocupado} onClick={() => setQue('quitar')}>Quitar</button>
        </>}
        <button type="button" aria-label="No elegir ninguno" title="No elegir ninguno (Esc)" onClick={alNada}><X size={15} /></button>
      </div>
      {que === 'tarea' && (
        <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !titulo.trim()) setQue('') }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setQue('') }}>
          <form className="tn ped" role="dialog" aria-modal="true" aria-label="Poner una tarea" onSubmit={(e) => { e.preventDefault(); if (titulo.trim() && !ocupado) void alTarea(titulo.trim(), dia || null).then((ok) => { if (ok) setQue('') }) }}>
            <header><h2>Una tarea para {n === 1 ? elegidas[0].nombre : `los ${n}`}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin crearla" onClick={() => setQue('')}><X size={16} /></button></header>
            <label className="tn-campo"><span>Qué hay que hacer</span><input autoFocus className="tar-input" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} /></label>
            <label className="tn-campo"><span>Para cuándo</span><input className="tar-input" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
            <p className="tar-gris">Cada una es de quien lleva la ficha; si no la lleva nadie, tuya.</p>
            <footer><button type="submit" className="tar-boton principal" disabled={!titulo.trim() || ocupado}>{n === 1 ? 'Crear la tarea' : `Crear ${n} tareas`}</button></footer>
          </form>
        </div>
      )}
    </>
  )
}
