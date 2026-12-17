// src/modules/conta/crm/GuardarAdjunto.tsx
//
// FD14 · Un adjunto de correo se PROPONE para los documentos del cliente, nunca se guarda solo: «¿Guardar en documentos
// de X como Y?». Al aceptar, el navegador baja el adjunto con la acción «adjunto» de la función de Gmail (tope 20 MB),
// mira su tipo por el contenido y lo sube al bucket del cliente. Regla 8: el resultado se dice con contenido.
import { useState } from 'react'
import { FolderInput } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { cabecera, destinoDeMensaje, subirDocumento, type DestinoMensaje } from '@/modules/conta/crm/clientes/ficha/apiDocumentos'
import { ETIQUETA_ESTADO, MAX_ADJUNTO_CORREO, problemaArchivo, sugerirRequerido, tamanoLegible } from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'

export function GuardarAdjunto({ cuenta, mensaje, a }: { cuenta: string; mensaje: string; a: canal.Adjunto }) {
  const [destino, setDestino] = useState<DestinoMensaje | null>(null)
  const [req, setReq] = useState('')
  const [paso, setPaso] = useState<'nada' | 'mirando' | 'proponer' | 'guardando'>('nada')
  const [texto, setTexto] = useState<{ t: string; mal: boolean } | null>(null)

  const proponer = async () => {
    setTexto(null)
    if (a.tamano > MAX_ADJUNTO_CORREO) {
      setTexto({ t: `«${a.nombre}» ocupa ${tamanoLegible(a.tamano)} y desde el correo se guardan hasta ${tamanoLegible(MAX_ADJUNTO_CORREO)}. Bájalo y súbelo en la ficha (hasta 25 MB).`, mal: true })
      return
    }
    setPaso('mirando')
    try {
      const d = await destinoDeMensaje(cuenta, mensaje)
      if (!d.party_id) { setTexto({ t: 'Este correo aún no tiene cliente: clasifícalo y luego guarda el adjunto en sus documentos.', mal: true }); setPaso('nada'); return }
      setDestino(d)
      setReq(sugerirRequerido(a.nombre, d.requeridos ?? []) ?? '')
      setPaso('proponer')
    } catch (e) {
      setTexto({ t: e instanceof Error ? e.message : String(e), mal: true }); setPaso('nada')
    }
  }
  const guardar = async () => {
    if (!destino?.party_id) return
    setPaso('guardando')
    try {
      const blob = await canal.adjunto(cuenta, mensaje, a)
      const problema = problemaArchivo(a.nombre, blob.size, await cabecera(blob), MAX_ADJUNTO_CORREO)
      if (problema) { setTexto({ t: problema, mal: true }); setPaso('nada'); return }
      const r = await subirDocumento(cuenta, destino.party_id, blob, a.nombre, { requerido: req || null, mensaje })
      setTexto({ t: `${r.texto} En los documentos de ${destino.nombre}.`, mal: false }); setPaso('nada')
    } catch (e) {
      setTexto({ t: `No se ha guardado: ${e instanceof Error ? e.message : String(e)}`, mal: true }); setPaso('proponer')
    }
  }

  return (
    <div className="bdj-guardar-doc" style={{ display: 'grid', gap: 6, gridColumn: '1 / -1' }}>
      {paso === 'nada' || paso === 'mirando' ? (
        <button className="bdj-boton fantasma" onClick={() => void proponer()} disabled={paso === 'mirando'} aria-label={`Guardar ${a.nombre} en los documentos del cliente`}
          title="Guardar en los documentos del cliente" style={{ justifySelf: 'start', fontSize: 12 }}>
          <FolderInput size={14} aria-hidden />{paso === 'mirando' ? 'Mirando…' : 'A documentos'}
        </button>
      ) : (
        <div role="group" aria-label="Guardar en documentos" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <span>¿Guardar en documentos de <strong>{destino?.nombre}</strong> como</span>
          <select value={req} onChange={(e) => setReq(e.target.value)} aria-label="Como qué documento" style={{ font: 'inherit', fontSize: 12, maxWidth: 260 }}>
            <option value="">otro documento</option>
            {(destino?.requeridos ?? []).map((r) => <option key={r.id} value={r.id}>{r.nombre} ({ETIQUETA_ESTADO[r.estado].toLowerCase()})</option>)}
          </select>
          <span>?</span>
          <button className="bdj-boton" onClick={() => void guardar()} disabled={paso === 'guardando'}>{paso === 'guardando' ? 'Guardando…' : 'Guardar'}</button>
          <button className="bdj-boton fantasma" onClick={() => setPaso('nada')} disabled={paso === 'guardando'}>No</button>
        </div>
      )}
      {texto && <div className="bdj-aviso" data-tono={texto.mal ? 'falta' : undefined} role={texto.mal ? 'alert' : 'status'}>{texto.t}</div>}
    </div>
  )
}
