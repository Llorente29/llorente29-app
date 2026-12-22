// src/modules/conta/impuestos/ProrrataDelAnio.tsx
//
// PRO1 · En Impuestos › Trimestre (303) de un autónomo en estimación con prorrata (Definiciones › Parámetros): la de este año. Se ve cuánto
// I.V.A. se deduce y se ponen el tipo (general o especial), el % provisional y el definitivo; Sumied propone el definitivo con las ventas del
// año, y dice de qué cifras sale (con derecho + sin derecho = total). Sin prorrata no se pinta nada. Con el último 303 presentado, solo se lee.

import { useEffect, useState, type ReactNode } from 'react'
import { Boton, Campo } from '@/modules/conta/diseno'
import { eurosExactos } from '@/modules/conta/lib/formato'
import {
  claveFormulario, guardarProrrataDelAnio, leerPorcentaje, leerProrrataDelAnio, textoPorcentaje, type ProrrataDelAnio as Prorrata, type TipoProrrata,
} from '@/modules/conta/services/prorrataService'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const escrito = (n: number | null) => (n === null ? '' : String(n).replace('.', ','))

export function ProrrataDelAnio({ empresa, ejercicio, trimestre, puede }: { empresa: string; ejercicio: number; trimestre: string; puede: boolean }) {
  const para = `${empresa}/${ejercicio}`
  const [leida, setLeida] = useState<{ para: string; p: Prorrata | null } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    leerProrrataDelAnio(empresa, ejercicio).then((x) => { if (vivo) setLeida({ para: `${empresa}/${ejercicio}`, p: x }) }, (e: unknown) => { if (vivo) setFallo(`No se ha podido leer la prorrata: ${msg(e)}`) })
    return () => { vivo = false }
  }, [empresa, ejercicio, vuelta])
  // La de otra empresa o de otro año no se enseña mientras se lee la de esta.
  const p = leida?.para === para ? leida.p : null
  if (!p) return fallo ? <p className="s-impuestos-fallo" role="alert">{fallo}</p> : null
  return (
    <VistaProrrata p={p} ejercicio={ejercicio} trimestre={trimestre}>
      {puede && (!p.cerrado || p.definitiva === null)
        ? <Formulario key={claveFormulario(para, p)} p={p} empresa={empresa} ejercicio={ejercicio} alGuardar={(t) => { setHecho(t); setFallo(null); setVuelta((v) => v + 1) }} alFallar={(t) => { setFallo(t); setHecho(null) }} />
        : <p className="s-apoyo">{p.definitiva !== null ? `Definitiva: ${p.definitiva} %. ` : ''}{p.cerrado ? `El último 303 de ${ejercicio} ya está presentado: su prorrata no se cambia.` : 'La cambia un administrador o encargado de la empresa.'}</p>}
      {hecho && <p className="s-impuestos-hecho" role="status" data-prueba="prorrata-hecho">{hecho}</p>}
      {fallo && <p className="s-impuestos-fallo" role="alert">{fallo}</p>}
    </VistaProrrata>
  )
}

/** Las cifras: el I.V.A. del año con prorrata (lo que se deduce y lo que no) y las ventas de las que sale la definitiva. */
export function VistaProrrata({ p, ejercicio, trimestre, children }: { p: Prorrata; ejercicio: number; trimestre: string; children?: ReactNode }) {
  return (
    <section className="s-trimestre-cartera" aria-labelledby="prorrata-titulo" data-prueba="prorrata">
      <h3 id="prorrata-titulo" className="s-trimestre-cartera-titulo">Prorrata de {ejercicio}</h3>
      <table className="s-trimestre-cartera-tabla" aria-label={`I.V.A. con prorrata de ${ejercicio}`}>
        <tbody>
          <tr>
            <th scope="row">I.V.A. de {p.recibidas === 1 ? '1 recibida' : `${p.recibidas} recibidas`}
              <span className="s-tabla-apoyo">{p.tipo === 'G' ? 'General: todas las del año' : 'Especial: solo las que llevan «Prorrata I.V.A.»'}</span></th>
            <td className="s-cifra">{eurosExactos(p.iva)}</td>
          </tr>
          <tr><th scope="row">No se deduce</th><td className="s-cifra">{eurosExactos(p.deducido - p.iva)}</td></tr>
          <tr className="s-trimestre-cartera-total">
            <th scope="row">Se deduce{p.provisional !== null ? ` (${textoPorcentaje(p.provisional)} % provisional)` : ''}</th><td className="s-cifra">{eurosExactos(p.deducido)}</td>
          </tr>
        </tbody>
      </table>
      <table className="s-trimestre-cartera-tabla" aria-label={`La definitiva que sale de las ventas de ${ejercicio}`}>
        <tbody>
          <tr><th scope="row">Ventas con derecho a deducir</th><td className="s-cifra">{eurosExactos(p.conDerecho)}</td></tr>
          <tr>
            <th scope="row">Ventas sin derecho{p.alCero !== 0 && <span className="s-tabla-apoyo">{eurosExactos(p.alCero)} van al 0 % sin decir por qué: se cuentan como exentas</span>}</th>
            <td className="s-cifra">{eurosExactos(p.sinDerecho)}</td>
          </tr>
          <tr className="s-trimestre-cartera-total"><th scope="row">Ventas de {ejercicio}{trimestre === '4T' ? '' : ' hasta hoy'}</th><td className="s-cifra">{eurosExactos(p.conDerecho + p.sinDerecho)}</td></tr>
        </tbody>
      </table>
      <p data-prueba="prorrata-propuesta">
        {p.propuesta === null ? `Sin ventas en ${ejercicio}, no hay definitiva que proponer.`
          : <>Con esas ventas, la definitiva es el <b>{p.propuesta} %</b> (se redondea a la unidad por exceso). No cuentes ventas de bienes de inversión ni inmobiliarias o financieras no habituales.</>}
      </p>
      {children}
    </section>
  )
}

function Formulario({ p, empresa, ejercicio, alGuardar, alFallar }: { p: Prorrata; empresa: string; ejercicio: number; alGuardar: (t: string) => void; alFallar: (t: string) => void }) {
  // El provisional solo se escribe si es distinto del que ya sale solo (la definitiva del año anterior o la de Parámetros).
  const propio = p.de.startsWith('puesta para')
  const [tipo, setTipo] = useState<TipoProrrata>(p.tipo)
  const [prov, setProv] = useState(propio ? escrito(p.provisional) : '')
  const [def, setDef] = useState(escrito(p.definitiva))
  const [guardando, setGuardando] = useState(false)
  const nProv = leerPorcentaje(prov), nDef = leerPorcentaje(def, true)
  const guardar = async () => {
    if (nProv === undefined || nDef === undefined) return
    setGuardando(true)
    try { alGuardar(await guardarProrrataDelAnio(empresa, ejercicio, { tipo, provisional: nProv, definitiva: nDef })) }
    catch (e) { alFallar(`No se ha guardado: ${msg(e)}`) }
    finally { setGuardando(false) }
  }
  return (
    <>
      <Campo etiqueta="Tipo de prorrata">
        {(c) => (
          <select {...c} className="s-control" value={tipo} onChange={(e) => setTipo(e.target.value === 'E' ? 'E' : 'G')}>
            <option value="G">General: todas las facturas recibidas</option>
            <option value="E">Especial: solo las marcadas «Prorrata I.V.A.»</option>
          </select>
        )}
      </Campo>
      <Campo etiqueta="Provisional (%)" error={nProv === undefined ? 'De 0 a 100, con dos decimales como mucho.' : null}
        ayuda={propio ? 'Vacío, vuelve a salir sola: la definitiva del año anterior o la de Parámetros.' : `Vacío, ${p.provisional === null ? 'falta: ponla aquí o en Parámetros' : `el ${textoPorcentaje(p.provisional)} % (${p.de})`}.`}>
        {(c) => <input {...c} className="s-control" inputMode="decimal" value={prov} onChange={(e) => setProv(e.target.value)} />}
      </Campo>
      <Campo etiqueta="Definitiva (%)" error={nDef === undefined ? 'De 0 a 100, sin decimales.' : null} ayuda="Hace falta en el 303 del 4T: la casilla [44] regulariza el año.">
        {(c) => <input {...c} className="s-control" inputMode="numeric" value={def} onChange={(e) => setDef(e.target.value)} />}
      </Campo>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Boton onClick={() => void guardar()} disabled={guardando || nProv === undefined || nDef === undefined}>{guardando ? 'Guardando…' : 'Guardar la prorrata'}</Boton>
        {p.propuesta !== null && nDef !== p.propuesta && <Boton variante="secundario" onClick={() => setDef(String(p.propuesta))}>Poner el {p.propuesta} %</Boton>}
      </div>
    </>
  )
}
