// src/modules/conta/nucleo/serie/LocalizacionRegistros.tsx
//
// E2 · «Localización de registros» (maqueta 18e2): la lupa del Documento, como ERP10. Periodo (ejercicio), serie, y
// localizar por fecha o por documento; la lista de la serie por número, con el de ERP10 si salió. Doble clic o Intro
// en una fila abre el documento.

import { useEffect, useMemo, useState } from 'react'
import { argumentosDelFiltro, numeroQueSeVe, type DocumentoSerie, type FiltroLocalizacion } from './serie'
import { documentosDeLaSerie } from './servicio'

const fecha = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const euros = (n: number | null) => (n === null ? '' : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

export function LocalizacionRegistros({ companyId, serie, nombreSerie, anio, alElegir, alCerrar }: {
  companyId: string; serie: number; nombreSerie: string; anio: number
  alElegir: (d: DocumentoSerie) => void; alCerrar: () => void
}) {
  const [f, setF] = useState<FiltroLocalizacion>({ por: 'documento', desde: '', hasta: '' })
  const [pedido, setPedido] = useState<FiltroLocalizacion>(f)
  const [r, setR] = useState<{ clave: string; lista: DocumentoSerie[] | null; error: string | null }>({ clave: '', lista: null, error: null })
  const [sel, setSel] = useState(0)
  const args = useMemo(() => argumentosDelFiltro(pedido), [pedido])
  const clave = `${companyId}:${serie}:${anio}:${JSON.stringify(pedido)}`
  useEffect(() => {
    if (args.porque) return
    let vivo = true
    documentosDeLaSerie(companyId, serie, anio, args)
      .then((lista) => { if (vivo) setR({ clave, lista, error: null }) })
      .catch((e: unknown) => { if (vivo) setR({ clave, lista: null, error: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [clave, args, companyId, serie, anio])
  const lista = r.clave === clave ? r.lista : null
  const error = args.porque ?? (r.clave === clave ? r.error : null)
  const elegir = (d: DocumentoSerie | undefined) => { if (d) alElegir(d) }
  return (
    <div className="kp-lupa-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="kp-lupa kr-localizar" role="dialog" aria-modal="true" aria-label="Localización de registros" data-prueba="localizacion"
        onKeyDown={(e) => {
          // Las teclas de la ventana no llegan a la ficha de debajo (su Esc la dejaría; su Intro guardaría).
          e.stopPropagation()
          if (e.key === 'Escape') { e.preventDefault(); alCerrar() }
          if (!lista?.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(x + 1, lista.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)) }
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'INPUT') { e.preventDefault(); elegir(lista[sel]) }
        }}>
        <header className="kp-lupa-titulo"><strong>Localización de registros</strong>
          <button type="button" className="kp-ventana-aspa" aria-label="Cerrar" onClick={alCerrar}>✕</button></header>
        <form className="kr-localizar-filtro" onSubmit={(e) => { e.preventDefault(); setPedido(f); setSel(0) }}>
          <label>Periodo<input readOnly tabIndex={-1} value={String(anio)} /></label>
          <label>Serie<input readOnly tabIndex={-1} value={`${serie} · ${nombreSerie}`} /></label>
          <fieldset><legend>Localizar por</legend>
            <label><input type="radio" name="kr-loc-por" checked={f.por === 'fecha'} onChange={() => setF({ por: 'fecha', desde: '', hasta: '' })} /> Fecha</label>
            <label><input type="radio" name="kr-loc-por" checked={f.por === 'documento'} onChange={() => setF({ por: 'documento', desde: '', hasta: '' })} /> Documento</label>
          </fieldset>
          <label>Desde<input aria-label="Desde" type={f.por === 'fecha' ? 'date' : 'text'} inputMode={f.por === 'documento' ? 'numeric' : undefined}
            value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></label>
          <label>Hasta<input aria-label="Hasta" type={f.por === 'fecha' ? 'date' : 'text'} inputMode={f.por === 'documento' ? 'numeric' : undefined}
            value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></label>
          <button type="submit" className="kp-barra-texto" data-prueba="localizar">Localizar</button>
        </form>
        {error && <p className="kf-panel-nota" role="alert">{error}</p>}
        <div className="kp-lupa-lista">
          <table aria-label={`Documentos de la serie ${serie}`}>
            <thead><tr><th>Documento</th><th>Fecha</th><th>Concepto</th><th className="kf-cifra">Importe</th><th>Estado</th></tr></thead>
            <tbody>
              {!lista && !error && <tr><td colSpan={5} aria-busy="true">Leyendo la serie…</td></tr>}
              {lista && !lista.length && <tr><td colSpan={5}>No hay documentos con ese filtro.</td></tr>}
              {lista?.map((d, i) => (
                <tr key={d.id} aria-selected={i === sel} data-prueba="fila-serie" tabIndex={0}
                  onClick={() => setSel(i)} onDoubleClick={() => elegir(d)}>
                  <td title={d.erp10Documento ? `En Sumied, ${serie}/${d.numero}` : undefined}>{numeroQueSeVe({ numero: d.numero, erp10Documento: d.erp10Documento })}</td>
                  <td>{fecha(d.fecha)}</td><td>{d.concepto}</td><td className="kf-cifra">{euros(d.total)}</td>
                  <td>{d.estado === 'anulado' ? 'Anulado' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer className="kr-localizar-pie">
          <button type="button" className="kp-barra-texto" disabled={!lista?.length} onClick={() => elegir(lista?.[sel])} data-prueba="abrir-documento">Abrir</button>
        </footer>
      </div>
    </div>
  )
}
