// src/modules/conta/seleccion/AltaErp10.tsx
//
// ALT5 (19/12) · «Dar de alta desde ERP10»: campo código → vista previa → «Dar de alta» (ALT_especificacion.md §5).
// Sin pantalla nueva: se abre desde Selección de empresa (pie) y desde la ficha de una fila «Solo en ERP10» (Despacho › Empresas).
// Solo el administrador del despacho. La modalidad, los modelos y el territorio los elige la persona: ERP10 no los dice y no se
// ponen solos (que está en módulos sí lo dice: se confirma). Los frenos se dicen en palabras y no escriben nada (regla 8: todo confirma o falla en pantalla, con contenido).
import { useState } from 'react'
import { X } from 'lucide-react'
import {
  codigoValido, darDeAlta, ErrorAlta, lineasDeComprobacion, modelosQueSeOfrecen, verAlta,
  type Modalidad, type ResultadoAlta, type VistaPrevia,
} from './altaErp10'

export function AltaErp10({ despacho, nombreDespacho, codigoInicial = '', cerrar, alAcabar, alAbrir }: {
  despacho: string
  nombreDespacho: string
  codigoInicial?: string
  cerrar: () => void
  /** Al dar de alta (o atar), para que la lista se vuelva a leer. */
  alAcabar: () => void
  /** «Abrirla» (freno 1) o abrir la recién creada. */
  alAbrir?: (companyId: string) => void
}) {
  const [codigo, setCodigo] = useState(codigoInicial)
  const [haciendo, setHaciendo] = useState<'ver' | 'alta' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vista, setVista] = useState<VistaPrevia | null>(null)
  const [regimen, setRegimen] = useState<Modalidad | ''>('')
  const [modelos, setModelos] = useState<string[]>([])
  const [territorio, setTerritorio] = useState('')
  const [hecho, setHecho] = useState<ResultadoAlta | null>(null)

  const ver = async () => {
    if (haciendo || !codigoValido(codigo)) return
    setHaciendo('ver'); setError(null); setVista(null); setHecho(null)
    try {
      const v = await verAlta(despacho, codigo)
      setVista(v); setRegimen(''); setModelos(v.propuesta.modelos); setTerritorio(v.propuesta.perfil?.tax_territory ?? '')
    } catch (x) {
      const c = x instanceof ErrorAlta ? x.cuerpo : {}
      // Los frenos 1–6 llegan con 409 y su frase; la vista previa los enseña en palabras (no escriben).
      if (x instanceof ErrorAlta && x.status === 409 && Array.isArray(c.frenos)) {
        setVista({ propuesta: { ok: false, frenos: c.frenos as string[], avisos: [], ficha: null, perfil: null, actividades: [], modelos: [], documentos: null },
          empresaYa: (c.empresaYa as VistaPrevia['empresaYa']) ?? null, empresaConEseNif: (c.empresaConEseNif as VistaPrevia['empresaConEseNif']) ?? null, ejercicio: 0 })
      } else setError(x instanceof Error ? x.message : 'No se ha podido leer ERP10.')
    } finally { setHaciendo(null) }
  }

  const alta = async (atar?: string) => {
    if (haciendo || !vista) return
    const r = atar ? (vista.propuesta.perfil?.tax_regime_propuesto ?? 'simplificada') : regimen
    if (!r) { setError('Elige la modalidad: no se pone sola.'); return }
    setHaciendo('alta'); setError(null)
    try {
      const res = await darDeAlta(despacho, codigo, { regimen: r, modelos, territorio: territorio || null, atarEmpresa: atar ?? null })
      setHecho(res); alAcabar()
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No se ha dado de alta.')
    } finally { setHaciendo(null) }
  }

  const p = vista?.propuesta
  const sinFrenos = !!p && p.ok && p.frenos.length === 0
  const territorioAElegir = !!p?.perfil?.territorio_a_elegir
  const enModulos = p?.perfil?.tax_regime_propuesto === 'modulos'
  const enNormal = !!p?.avisos.some((a) => a.includes('directa normal')) // la dice ERP10 (TipoContabilidad 3)
  const puedeAlta = sinFrenos && !!regimen && (!territorioAElegir || !!territorio) && modelos.length > 0 && haciendo === null
  return (
    <section className="e7-con10" role="dialog" aria-label="Dar de alta desde ERP10" data-prueba="alta-erp10"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}>
      <h2>Dar de alta desde ERP10
        <button type="button" aria-label="Cerrar" title="Cerrar" style={{ marginLeft: 'auto' }} onClick={cerrar}><X aria-hidden="true" style={{ width: 16, height: 16 }} /></button></h2>
      <p>Pon el código de la empresa en ERP10. Solo se lee: Sumied no cambia nada en ERP10. Lo hace el administrador de {nombreDespacho}.</p>
      {!hecho && (
        <form style={{ display: 'flex', gap: 8, alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); void ver() }}>
          <label>Código en ERP10 <input aria-label="Código en ERP10" data-prueba="alta-codigo" inputMode="numeric" value={codigo} spellCheck={false}
            onChange={(e) => { setCodigo(e.target.value); setVista(null); setError(null) }} /></label>
          <button type="submit" className="e7-btn" data-prueba="alta-ver" disabled={haciendo !== null || !codigoValido(codigo)}>{haciendo === 'ver' ? 'Leyendo ERP10…' : 'Ver'}</button>
        </form>
      )}
      {error && <p className="e7-con10-dicho" data-tono="mal" role="alert" data-prueba="alta-error">{error}</p>}

      {p && !hecho && !sinFrenos && (
        <div data-prueba="alta-frenos">
          {p.frenos.map((f) => <p key={f} className="e7-con10-dicho" data-tono="mal" role="alert">{f}</p>)}
          {vista?.empresaYa?.company_id && alAbrir && <button type="button" className="e7-btn" onClick={() => alAbrir(vista.empresaYa!.company_id!)}>Abrirla</button>}
          {vista?.empresaConEseNif && !vista.empresaYa && (
            <p data-prueba="alta-atar">¿Es esta, «{vista.empresaConEseNif.nombre}»?{' '}
              <button type="button" className="e7-prim" disabled={haciendo !== null} onClick={() => void alta(vista.empresaConEseNif!.company_id)}>
                {haciendo === 'alta' ? 'Atando…' : `Sí, atarla al código ${codigo.trim()}`}</button></p>
          )}
        </div>
      )}

      {p && sinFrenos && !hecho && (
        <div data-prueba="alta-vista-previa" style={{ display: 'grid', gap: 8 }}>
          <dl className="e7-dl">
            <dt>Nombre</dt><dd>{p.ficha?.trade_name ?? p.ficha?.legal_name}</dd>
            <dt>N.I.F.</dt><dd className="e7-mono">{p.ficha?.tax_id}</dd>
            <dt>Dirección</dt><dd>{p.ficha?.falta_direccion ? 'Falta la dirección (no impide el alta)' : [p.ficha?.poblacion, p.ficha?.provincia].filter(Boolean).join(' · ')}</dd>
            <dt>Actividades</dt>
            <dd>{p.actividades.map((a) => <div key={a.erp10_number}>{a.erp10_number} · {a.description} · {a.iae_code}{a.ended_on ? ' · de baja' : ''}{a.is_main ? ' · principal' : ''}</div>)}</dd>
            {p.documentos && <><dt>Del ejercicio {vista?.ejercicio}</dt><dd>{p.documentos.emitidas} emitidas · {p.documentos.recibidas} recibidas</dd></>}
          </dl>
          <fieldset style={{ border: 0, padding: 0 }} data-prueba="alta-regimen">
            <legend>{enModulos || enNormal ? 'Modalidad (la dice ERP10: confírmala)' : 'Modalidad (ERP10 no la dice: elígela tú)'}</legend>
            {enModulos ? <label><input type="radio" name="alta-regimen" checked={regimen === 'modulos'} onChange={() => setRegimen('modulos')} /> Módulos (estimación objetiva){p.perfil?.vat_scheme_code === 'recargo_equivalencia' ? ', con el I.V.A. en recargo de equivalencia' : ', con el I.V.A. simplificado'}</label> : <>
            <label><input type="radio" name="alta-regimen" checked={regimen === 'simplificada'} disabled={p.perfil?.puede_elegir_simplificada === false}
              onChange={() => setRegimen('simplificada')} /> Simplificada{enNormal ? ' (no: ERP10 la lleva en normal)' : p.perfil?.puede_elegir_simplificada === false ? ' (no: más de 600.000 € el año anterior)' : ''}</label>{' '}
            <label><input type="radio" name="alta-regimen" checked={regimen === 'normal'} onChange={() => setRegimen('normal')} /> Normal</label>
            {p.perfil && regimen === '' && <small> · propuesta: {p.perfil.tax_regime_propuesto === 'normal' ? 'normal' : 'simplificada'}</small>}
            </>}
          </fieldset>
          <fieldset style={{ border: 0, padding: 0 }} data-prueba="alta-modelos">
            <legend>Modelos</legend>
            {modelosQueSeOfrecen(p.perfil?.tax_regime_propuesto).map((m) => (
              <label key={m} style={{ marginRight: 10 }}><input type="checkbox" checked={modelos.includes(m)}
                onChange={(e) => setModelos((x) => e.target.checked ? [...x, m] : x.filter((y) => y !== m))} /> {m}</label>
            ))}
          </fieldset>
          {territorioAElegir && (
            <label>Territorio (las emitidas no llevan I.V.A.: elígelo)
              <select aria-label="Territorio" value={territorio} onChange={(e) => setTerritorio(e.target.value)}>
                <option value="">—</option><option value="peninsula_baleares">Península y Baleares</option><option value="canarias">Canarias</option>
                <option value="ceuta_melilla">Ceuta y Melilla</option>
              </select></label>
          )}
          {p.avisos.length > 0 && <ul data-prueba="alta-avisos">{p.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          <div className="e7-con10-acc">
            <button type="button" className="e7-btn" onClick={cerrar}>Cancelar</button>
            <button type="button" className="e7-prim" data-prueba="alta-dar" disabled={!puedeAlta} onClick={() => void alta()}>{haciendo === 'alta' ? 'Dando de alta…' : 'Dar de alta'}</button>
          </div>
        </div>
      )}

      {hecho && (
        <div data-prueba="alta-resultado" role="status">
          <p className="e7-con10-dicho" data-tono={hecho.no_entran ? 'mal' : 'bien'} data-prueba="alta-frase">{hecho.frase}</p>
          <table className="imp2-tabla" aria-label="Lo traído de ERP10, por libro">
            <thead><tr><th>Libro</th><th>Leídas en ERP10</th></tr></thead>
            <tbody>{lineasDeComprobacion(hecho).map((l) => <tr key={l.libro}><td>{l.libro}</td><td>{l.erp10}</td></tr>)}</tbody>
          </table>
          {hecho.avisos.length > 0 && <ul data-prueba="alta-avisos-final">{hecho.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          <div className="e7-con10-acc">
            {alAbrir && <button type="button" className="e7-prim" onClick={() => alAbrir(hecho.company_id)}>Abrir la empresa</button>}
            <button type="button" className="e7-btn" onClick={cerrar}>Cerrar</button>
          </div>
        </div>
      )}
    </section>
  )
}
