// src/modules/conta/crm/embudos/clientes/FirmasFicha.tsx
//
// EMB7 · Los documentos de la ficha que se han mandado a firmar: si lo ha abierto, si lo ha firmado y quién, con su constancia. Los de
// antes se siguen viendo (regla 7).
import { useState } from 'react'
import { Copy, Download } from 'lucide-react'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { comoVaFirma, etiquetaFirma, urlFirma, type Firma } from './firma'

export default function FirmasFicha({ lista, nombre, fijo, ocupado, hacer, decir }: {
  lista: readonly Firma[]; nombre: string; fijo: boolean; ocupado: boolean; hacer: Hacer; decir: (ok: boolean, texto: string) => void
}) {
  const [quitando, setQuitando] = useState<string | null>(null)
  if (!lista.length) return null
  const copiar = (f: Firma) => void navigator.clipboard.writeText(urlFirma(window.location.origin, f.token!))
    .then(() => decir(true, `Copiado el enlace para firmar «${f.titulo}».`), () => decir(false, 'El navegador no ha dejado copiar el enlace.'))
  const constancia = (f: Firma) => void import('./constanciaPdf').then((m) => decir(true, `Descargada «${m.bajarConstancia(f)}».`)).catch(() => decir(false, 'No se ha podido descargar la constancia. Vuelve a intentarlo.'))
  return (
    <div className="pre-lista fir-lista" role="group" aria-label="Mandados a firmar">
      <h3>Mandados a firmar</h3>
      {lista.map((f) => (
        <article key={f.id} data-estado={f.estado}>
          <div className="pre-linea"><b>{f.titulo}</b><span className="pre-estado" data-tono={etiquetaFirma(f).tono}>{etiquetaFirma(f).texto}</span></div>
          <small>{comoVaFirma(f)}</small>
          {f.estado === 'firmado' && <div className="pre-botones"><button type="button" className="tar-boton" onClick={() => constancia(f)}><Download size={14} aria-hidden />Constancia de firma</button></div>}
          {f.estado === 'enviado' && !fijo && (
            <div className="pre-botones">
              {quitando === f.id ? <>
                <span>El enlace dejará de funcionar. A {nombre} no se le avisa.</span>
                <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.firmaSinEfecto(f.id); return `El enlace para firmar «${f.titulo}» ya no vale.` }).then(() => setQuitando(null))}>Sí, dejarlo sin valor</button>
                <button type="button" className="tar-enlace" onClick={() => setQuitando(null)}>Volver</button>
              </> : <>
                {f.token && <button type="button" className="tar-boton" onClick={() => copiar(f)}><Copy size={14} aria-hidden />Copiar enlace</button>}
                <button type="button" className="tar-enlace" onClick={() => setQuitando(f.id)}>Dejarlo sin valor</button>
              </>}
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
