// src/modules/conta/crm/tareas/Tostada.tsx
//
// TAR3 · Lo que dice en pantalla cada cambio (regla 8), con «Deshacer» si se puede. La comparten Tareas y Embudos.
import type { Aviso } from './useTostada'

export default function Tostada({ tostada, cerrar }: { tostada: Aviso; cerrar: () => void }) {
  return (
    <div className="tar-tostada" data-tono={tostada.ok ? 'ok' : 'falta'} role={tostada.ok ? 'status' : 'alert'}>
      {tostada.texto}
      {tostada.deshacer && <button className="tar-deshacer" onClick={() => { const f = tostada.deshacer; cerrar(); f?.() }}>Deshacer</button>}
      <button onClick={cerrar} aria-label="Cerrar aviso">×</button>
    </div>
  )
}
