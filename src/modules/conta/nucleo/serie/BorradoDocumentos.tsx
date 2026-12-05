// src/modules/conta/nucleo/serie/BorradoDocumentos.tsx
//
// E2 · «Borrado de documentos contables» (maqueta 18e2). Lo que se borra, si se puede y por qué no; el motivo y la
// palabra «borrar» (las precauciones de Julio, 05/12 19:28); y lo ya borrado, con «Deshacer el borrado».

import { useEffect, useRef, useState } from 'react'
import { PALABRA_BORRAR, puedeBorrar, queHaceElBorrado } from './serie'
import { borrarAsiento, deshacerBorrado, leerBorrados, porQueNoBorrar, type Borrado } from './servicio'

const fecha = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')

export function BorradoDocumentos({ accountId, companyId, asiento, quien, alHecho, alCerrar }: {
  accountId: string; companyId: string
  /** El asiento que se va a borrar (el de la ficha). Sin él, solo la lista de lo borrado. */
  asiento: { id: string; serie: number; numero: number | null; fecha: string; concepto: string; estado: string } | null
  quien: string | null
  alHecho: (texto: string) => void
  alCerrar: () => void
}) {
  const [porqueNo, setPorqueNo] = useState<{ de: string; texto: string | null } | null>(null)
  const [motivo, setMotivo] = useState('')
  const [palabra, setPalabra] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [borrados, setBorrados] = useState<{ vuelta: number; lista: Borrado[] | null }>({ vuelta: 0, lista: null })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    if (!asiento) return
    let vivo = true
    porQueNoBorrar(asiento.id).then((t) => { if (vivo) setPorqueNo({ de: asiento.id, texto: t }) })
      .catch((e: unknown) => { if (vivo) setPorqueNo({ de: asiento.id, texto: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [asiento])
  useEffect(() => {
    let vivo = true
    leerBorrados(accountId, companyId).then((lista) => { if (vivo) setBorrados({ vuelta, lista }) }).catch(() => { if (vivo) setBorrados({ vuelta, lista: [] }) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])
  // La ventana se queda con el foco al abrirse (su Esc es suyo, no de la ficha); al cerrarse, vuelve a donde estaba.
  const ventana = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    ventana.current?.focus()
    return () => { if (antes?.isConnected) antes.focus() }
  }, [])
  const no = asiento && porqueNo?.de === asiento.id ? porqueNo.texto : null
  const leyendo = !!asiento && porqueNo?.de !== asiento.id
  const hacer = async (que: () => Promise<string>) => {
    setOcupado(true); setFallo(null)
    try { const t = await que(); setVuelta((v) => v + 1); alHecho(t) } catch (e) { setFallo(`No se ha hecho: ${e instanceof Error ? e.message : String(e)}`) } finally { setOcupado(false) }
  }
  return (
    <div className="kp-lupa-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="kp-lupa kr-borrado" role="dialog" aria-modal="true" aria-label="Borrado de documentos contables" data-prueba="borrado" ref={ventana} tabIndex={-1}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); alCerrar() } }}>
        <header className="kp-lupa-titulo"><strong>Borrado de documentos contables</strong>
          <button type="button" className="kp-ventana-aspa" aria-label="Cerrar" onClick={alCerrar}>✕</button></header>
        {asiento && (
          <section className="kr-borrado-uno" aria-label="Lo que se borra">
            <p><strong>{asiento.numero ? `Serie ${asiento.serie} · documento ${asiento.numero}` : `Serie ${asiento.serie} · sin número`}</strong> · {fecha(asiento.fecha)} · {asiento.concepto}</p>
            {leyendo ? <p className="kf-panel-nota" aria-busy="true">Mirando si se puede borrar…</p>
              : no ? <p className="kf-panel-nota" role="alert" data-prueba="no-se-borra">{no}</p>
              : <>
                <p className="kf-panel-nota">{queHaceElBorrado(asiento.estado)}</p>
                <label>Motivo<input aria-label="Motivo del borrado" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué se borra" /></label>
                <label>Escribe «{PALABRA_BORRAR}» para confirmar<input aria-label="Confirmación" value={palabra} onChange={(e) => setPalabra(e.target.value)} /></label>
                <button type="button" className="kp-barra-texto" data-prueba="borrar" disabled={ocupado || !puedeBorrar({ motivo, palabra, porqueNo: no })}
                  onClick={() => void hacer(() => borrarAsiento(asiento.id, motivo.trim(), palabra, quien))}>{ocupado ? 'Borrando…' : 'Borrar'}</button>
              </>}
          </section>
        )}
        {fallo && <p className="kf-panel-nota" role="alert">{fallo}</p>}
        <div className="kp-lupa-lista">
          <table aria-label="Lo borrado">
            <thead><tr><th>Documento</th><th>Fecha</th><th>Qué</th><th>Motivo</th><th>Quién y cuándo</th><th aria-label="Deshacer" /></tr></thead>
            <tbody>
              {borrados.lista === null && <tr><td colSpan={6} aria-busy="true">Leyendo lo borrado…</td></tr>}
              {borrados.lista?.length === 0 && <tr><td colSpan={6}>No se ha borrado nada.</td></tr>}
              {borrados.lista?.map((b) => (
                <tr key={b.id} data-prueba="fila-borrado">
                  <td>{b.serie}/{b.numero ?? '—'}</td><td>{fecha(b.fecha)}</td>
                  <td>{b.que === 'anulado' ? 'Anulado con su contraasiento' : 'Propuesta borrada'}</td><td>{b.motivo}</td>
                  <td>{b.quien ?? '—'} · {fecha(b.cuando)}</td>
                  <td>{b.deshecho ? `Deshecho el ${fecha(b.deshecho)}` : (
                    <button type="button" className="kf-enlace" disabled={ocupado} onClick={() => void hacer(() => deshacerBorrado(b.id, quien))}>Deshacer el borrado</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
