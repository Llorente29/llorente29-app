// src/modules/conta/nucleo/serie/LocalizacionRegistros.tsx
//
// E2 · «Localización de registros»: la lupa del Documento, calcada de ERP10 (captura de Julio del 05/12): la ventana
// pequeña con su título y su ✕, una lupa arriba y la lista con su cabecera de color. Solo cambia el color (norma de
// Julio, 05/12 19:30). La lista es la de la serie del ejercicio, por número (el de ERP10 si salió); la lupa busca en el
// documento, la fecha y el concepto. Doble clic o Intro en una fila abre el documento.

import { useEffect, useRef, useState } from 'react'
import { filtrarSerie, numeroQueSeVe, type DocumentoSerie } from './serie'
import { documentosDeLaSerie } from './servicio'

const fecha = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const euros = (n: number | null) => (n === null ? '' : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const LUPA = <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M15.5 15.5l5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>

export function LocalizacionRegistros({ companyId, serie, anio, alElegir, alCerrar }: {
  companyId: string; serie: number; anio: number
  alElegir: (d: DocumentoSerie) => void; alCerrar: () => void
}) {
  const [r, setR] = useState<{ clave: string; lista: DocumentoSerie[] | null; error: string | null }>({ clave: '', lista: null, error: null })
  const [texto, setTexto] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [sel, setSel] = useState(0)
  const caja = useRef<HTMLInputElement>(null)
  // Como en ERP10, la ventana se queda con el foco al abrirse: sus teclas (Esc, flechas, Intro) son suyas y no de la
  // ficha de debajo, aunque se haya abierto con el ratón desde la lupa del Documento. Al cerrarse, vuelve a la lupa.
  const ventana = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    ventana.current?.focus()
    return () => { if (antes?.isConnected) antes.focus() }
  }, [])
  const clave = `${companyId}:${serie}:${anio}`
  useEffect(() => {
    let vivo = true
    documentosDeLaSerie(companyId, serie, anio)
      .then((lista) => { if (vivo) setR({ clave, lista, error: null }) })
      .catch((e: unknown) => { if (vivo) setR({ clave, lista: null, error: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [clave, companyId, serie, anio])
  const todos = r.clave === clave ? r.lista : null
  const error = r.clave === clave ? r.error : null
  const lista = todos ? filtrarSerie(todos, texto) : null
  const elegir = (d: DocumentoSerie | undefined) => { if (d) alElegir(d) }
  return (
    <div className="kp-lupa-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="kr-localizar" role="dialog" aria-modal="true" aria-label="Localización de registros" data-prueba="localizacion" ref={ventana} tabIndex={-1}
        onKeyDown={(e) => {
          // Las teclas de la ventana no llegan a la ficha de debajo (su Esc la dejaría; su Intro guardaría).
          e.stopPropagation()
          if (e.key === 'Escape') { e.preventDefault(); alCerrar() }
          if (!lista?.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(x + 1, lista.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)) }
          if (e.key === 'Enter') { e.preventDefault(); elegir(lista[Math.min(sel, lista.length - 1)]) }
        }}>
        <header className="kr-localizar-titulo"><span>Localización de registros</span>
          <button type="button" className="kr-localizar-aspa" aria-label="Cerrar" onClick={alCerrar}>✕</button></header>
        <div className="kr-localizar-lupa">
          <button type="button" aria-label="Buscar" title="Buscar en el documento, la fecha o el concepto"
            onClick={() => { setBuscando(true); setTimeout(() => caja.current?.focus(), 0) }}>{LUPA}</button>
          {(buscando || texto) && <input ref={caja} aria-label="Buscar" value={texto} onChange={(e) => { setTexto(e.target.value); setSel(0) }} />}
        </div>
        {error && <p className="kf-panel-nota" role="alert">{error}</p>}
        <div className="kr-localizar-lista">
          <table aria-label={`Documentos de la serie ${serie}`}>
            <thead><tr><th>Documento</th><th>Fecha</th><th>Concepto</th><th className="kf-cifra">Importe</th></tr></thead>
            <tbody>
              {!lista && !error && <tr><td colSpan={4} aria-busy="true">Leyendo la serie…</td></tr>}
              {lista && !lista.length && <tr><td colSpan={4}>No hay documentos con ese filtro.</td></tr>}
              {lista?.map((d, i) => (
                <tr key={d.id} aria-selected={i === sel} data-prueba="fila-serie" data-anulado={d.estado === 'anulado' ? 'si' : undefined}
                  onClick={() => setSel(i)} onDoubleClick={() => elegir(d)}>
                  <td title={d.erp10Documento ? `En Sumied, ${serie}/${d.numero}` : undefined}>{numeroQueSeVe({ numero: d.numero, erp10Documento: d.erp10Documento })}</td>
                  <td>{fecha(d.fecha)}</td><td>{d.concepto}{d.estado === 'anulado' ? ' (anulado)' : ''}</td><td className="kf-cifra">{euros(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
