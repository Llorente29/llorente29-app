// src/modules/conta/crm/embudos/clientes/FirmaDeEmpresa.tsx
//
// EMB9 · Quién firma los documentos por una empresa del despacho, y su firma en una imagen: sale en el cuadro de firmas de la hoja de encargo.
// La pone un administrador. La imagen se achica aquí antes de guardarla.
import { useState } from 'react'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import type { FirmaEmpresa } from './documento'

const LADO = 700
/** La imagen, como mucho de 700 px de ancho, en PNG para que el fondo transparente se quede. */
async function achicar(f: File): Promise<string> {
  const img = await createImageBitmap(f).catch(() => { throw new Error('No se ha podido leer esa imagen. Prueba con un PNG o un JPG.') })
  const e = Math.min(1, LADO / img.width, LADO / 2 / img.height), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * e)); c.height = Math.max(1, Math.round(img.height * e))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const png = c.toDataURL('image/png')
  if (png.length <= 400_000) return png
  const g = c.getContext('2d')!; g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

export default function FirmaDeEmpresa({ empresa, firma, esAdmin, hacer, ocupado, releer }: { empresa: { id: string; nombre: string }; firma: FirmaEmpresa | null; esAdmin: boolean; hacer: Hacer; ocupado: boolean; releer: () => Promise<void> }) {
  const [b, setB] = useState<{ nombre: string; documento: string; cargo: string; imagen: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const poner = (c: object) => { setB((x) => ({ ...x!, ...c })); setError(null) }
  const guardar = () => {
    if (!b!.nombre.trim()) return setError('Escribe quién firma.')
    void hacer(async () => { await api.guardarFirmaEmpresa(empresa.id, { ...b! }); await releer(); return b!.imagen ? `Los documentos de ${empresa.nombre} salen con la firma de ${b!.nombre.trim()}.` : `Guardado. Falta la imagen de la firma: el hueco sale en blanco.` }).then((ok) => { if (ok) setB(null) })
  }
  return (
    <li className="cln-tarjeta"><div className="for-cab"><div><h3>{empresa.nombre}</h3>
      {!b && <p className="tar-gris">{firma ? `Firma ${firma.nombre}${firma.cargo ? `, ${firma.cargo}` : ''}.${firma.imagen ? '' : ' Falta la imagen de su firma.'}` : 'Sin poner: el cuadro de firmas sale en blanco.'}</p>}</div>
      {esAdmin && !b && <button type="button" className="tar-boton" aria-label={`${firma ? 'Cambiar' : 'Poner'} la firma de ${empresa.nombre}`} onClick={() => setB({ nombre: firma?.nombre ?? '', documento: firma?.documento ?? '', cargo: firma?.cargo ?? '', imagen: firma?.imagen ?? null })}>{firma ? 'Cambiar' : 'Poner la firma'}</button>}</div>
      {!b && firma?.imagen && <img className="doc-firma" alt={`Firma de ${firma.nombre}`} src={firma.imagen} />}
      {b && <form className="doc-firmante" onSubmit={(e) => { e.preventDefault(); guardar() }}>
        <div className="tn-dos">
          <label className="tn-campo"><span>Quién firma</span><input autoFocus className="tar-input" maxLength={120} value={b.nombre} onChange={(e) => poner({ nombre: e.target.value })} /></label>
          <label className="tn-campo"><span>Cargo</span><input className="tar-input" maxLength={80} placeholder="Administrador" value={b.cargo} onChange={(e) => poner({ cargo: e.target.value })} /></label>
          <label className="tn-campo"><span>DNI o NIE</span><input className="tar-input" maxLength={30} value={b.documento} onChange={(e) => poner({ documento: e.target.value })} /></label>
          <label className="tn-campo"><span>Imagen de la firma</span><input type="file" className="tar-input" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void achicar(f).then((imagen) => poner({ imagen })).catch((x: Error) => setError(x.message)) }} /></label>
        </div>
        {b.imagen && <div className="for-botones"><img className="doc-firma" alt="La firma elegida" src={b.imagen} /><button type="button" className="tar-enlace" onClick={() => poner({ imagen: null })}>Quitar la imagen</button></div>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <div className="for-botones"><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar la firma'}</button><button type="button" className="tar-boton" onClick={() => setB(null)}>Cancelar</button>
          {firma && <button type="button" className="tar-enlace" disabled={ocupado} onClick={() => void hacer(async () => { await api.guardarFirmaEmpresa(empresa.id, { quitar: true }); await releer(); return `Quitada la firma de ${empresa.nombre}. El cuadro sale en blanco.` }).then((ok) => { if (ok) setB(null) })}>Quitar la firma</button>}</div>
      </form>}</li>
  )
}
