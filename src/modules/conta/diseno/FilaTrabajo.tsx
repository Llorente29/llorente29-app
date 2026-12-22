// src/modules/conta/diseno/FilaTrabajo.tsx
//
// Paso 2 de Sumied (20/12) · La fila de trabajo del sistema «El despacho que se hace solo» (lienzo, tablero
// Fundamentos): cuánto hay (el número), qué es, quién lo preparó y las dos salidas, «Una a una» y «Aprobar N».
// Lo hecho primero: el trabajo llega preparado y la persona revisa y aprueba. La confirmación con contenido
// (regla 8) la da quien la usa, con <AvisoHecho>.

import { Boton } from './Boton'
import { textoFilaTrabajo } from './valores'

export function FilaTrabajo({ numero, aprobables = numero, que, quien, unaAUna, textoUnaAUna, aprobar, tono = 'accion' }: {
  /** Cuántas cosas hay. */
  numero: number
  /** Cuántas aprueba «Aprobar N» (las que se pueden aprobar a ciegas; por defecto, todas). */
  aprobables?: number
  /** Qué son: «facturas recibidas contabilizadas». */
  que: string
  /** Quién lo preparó: «Lo he preparado yo esta noche». */
  quien?: string
  /** Abre la lista para revisarlas una a una. */
  unaAUna?: () => void
  /** Otro texto para ese botón, cuando no es revisar una a una (21/12: «Abrir el CRM»). */
  textoUnaAUna?: string
  /** Las aprueba todas. Sin él, no hay botón de aprobar (lo que no se puede aprobar a ciegas). */
  aprobar?: () => void
  /** azul = por aprobar · ámbar = por mirar · rojo = vence. */
  tono?: 'accion' | 'duda' | 'falta'
}) {
  const t = textoFilaTrabajo(numero)
  const textoAprobar = aprobables === numero ? t.aprobar : `Aprobar ${aprobables.toLocaleString('es-ES')}`
  return (
    <div className="s-fila-trabajo" data-tono={tono} role="group" aria-label={`${numero} ${que}`}>
      <span className="s-fila-trabajo-numero s-cifra">{numero}</span>
      <span className="s-fila-trabajo-que">
        <span className="s-fila-trabajo-titulo">{que}</span>
        {quien && <span className="s-fila-trabajo-quien">{quien}</span>}
      </span>
      <span className="s-fila-trabajo-acciones">
        {unaAUna && <Boton variante="secundario" onClick={unaAUna}>{textoUnaAUna ?? t.unaAUna}</Boton>}
        {aprobar && aprobables > 0 && <Boton variante="principal" onClick={aprobar}>{textoAprobar}</Boton>}
      </span>
    </div>
  )
}
