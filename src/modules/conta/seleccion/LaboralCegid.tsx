// src/modules/conta/seleccion/LaboralCegid.tsx
//
// LCN1 · «Laboral de Cegid», dentro de «Conexión con ERP10» (Despacho › Empresas): las cuatro claves de la API de laboral
// (al Vault; no se vuelven a enseñar), la empresa con la que se prueba y «Probar». Plegado hasta que se pide. Solo lee.

import { useEffect, useState } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { guardarClavesLista, type ClaveLista, type ConexionLista } from '@/modules/conta/services/erp10ListaService'
import { CLAVES_LABORAL, leerConexionLaboral, probarLaboral } from '@/modules/conta/services/erp10LaboralService'
import { empresasParaProbar, type EmpresaLista } from './modelo'

const VACIAS: Record<ClaveLista, string> = { client_id: '', client_secret: '', username: '', password: '' }
const texto = (x: unknown, si: string) => (x instanceof Error ? x.message : si)

export function LaboralCegid({ despacho, empresas }: { despacho: string; empresas: readonly EmpresaLista[] }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div data-prueba="laboral-cegid" style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--e7-linea)', paddingTop: 8 }}>
      <button type="button" className="e7-lk" aria-expanded={abierto} style={{ justifySelf: 'start', margin: 0 }} onClick={() => setAbierto((x) => !x)}>Laboral de Cegid</button>
      {abierto && <Dentro despacho={despacho} empresas={empresas} />}
    </div>
  )
}

function Dentro({ despacho, empresas }: { despacho: string; empresas: readonly EmpresaLista[] }) {
  const { userName } = useCuentaConta()
  const [conexion, setConexion] = useState<ConexionLista | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [claves, setClaves] = useState(VACIAS)
  const [cambiar, setCambiar] = useState(false)
  const [elegida, setElegida] = useState('')
  const [haciendo, setHaciendo] = useState<'guardar' | 'probar' | null>(null)
  const [dicho, setDicho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    leerConexionLaboral(despacho).then((c) => { if (vivo) { setConexion(c); setError(null) } })
      .catch((x: unknown) => { if (vivo) setError(texto(x, String(x))) })
    return () => { vivo = false }
  }, [despacho, vuelta])
  const opciones = empresasParaProbar(empresas)
  const empresa = elegida || (opciones[0]?.registro ?? '')
  const pide = !!conexion && (!conexion.conClaves || cambiar)
  const guardar = async () => {
    if (!conexion) return
    setHaciendo('guardar'); setDicho(null)
    try {
      await guardarClavesLista(despacho, conexion, claves, userName ?? null)
      setDicho({ ok: true, texto: 'Claves del laboral guardadas, cifradas. Ahora pulsa «Probar el laboral».' })
      setClaves(VACIAS); setCambiar(false); setVuelta((n) => n + 1)
    } catch (x) { setDicho({ ok: false, texto: texto(x, 'No se han guardado las claves.') }) } finally { setHaciendo(null) }
  }
  const probar = async () => {
    setHaciendo('probar'); setDicho(null)
    try { setDicho({ ok: true, texto: await probarLaboral(despacho, empresa) }) } catch (x) {
      setDicho({ ok: false, texto: texto(x, 'No se ha podido entrar en Cegid.') })
    } finally { setHaciendo(null) }
  }
  return (
    <>
      <p>Para leer de Cegid los trabajadores y las nóminas. Solo lee: Sumied no cambia nada en Cegid.</p>
      {error && <p className="e7-con10-dicho" data-tono="mal" role="alert">{error}</p>}
      {!conexion && !error && <p>Mirando la conexión…</p>}
      {conexion && (
        <span className="e7-con10-estado" data-si={conexion.conClaves ? 'si' : 'no'} data-prueba="estado-claves-laboral">
          {conexion.conClaves ? 'Claves del laboral guardadas (cifradas)' : 'Sin claves del laboral todavía'}
          {conexion.conClaves && !cambiar && <button type="button" className="e7-lk" onClick={() => setCambiar(true)}>Cambiar</button>}
        </span>
      )}
      {pide && (
        <form className="e7-con10-form" style={{ display: 'grid', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          {CLAVES_LABORAL.map(([k, rotulo, ayuda]) => (
            <label key={k}>{rotulo}
              <input aria-label={rotulo} type={k === 'username' ? 'text' : 'password'} autoComplete={k === 'username' ? 'off' : 'new-password'} value={claves[k]} spellCheck={false}
                onChange={(e) => setClaves((c) => ({ ...c, [k]: e.target.value }))} />
              <small style={{ fontSize: 11 }}>{ayuda}</small>
            </label>
          ))}
          <div className="e7-con10-acc">
            {cambiar && <button type="button" className="e7-btn" onClick={() => setCambiar(false)}>No cambiar</button>}
            <button type="submit" className="e7-prim" disabled={haciendo !== null}>{haciendo === 'guardar' ? 'Guardando…' : 'Guardar las claves del laboral'}</button>
          </div>
        </form>
      )}
      {conexion?.conClaves && !cambiar && (opciones.length === 0
        ? <p>Para probar hace falta una empresa con código de ERP10: lee antes la lista de ERP10.</p>
        : (
          <>
            <label>Empresa con la que probar
              <select className="e7-dd-sel" value={empresa} onChange={(e) => { setElegida(e.target.value); setDicho(null) }}>
                {opciones.map((o) => <option key={o.registro!} value={o.registro!}>{o.codigo} · {o.nombre}</option>)}
              </select>
            </label>
            <div className="e7-con10-acc">
              <button type="button" className="e7-prim" data-prueba="probar-laboral" disabled={haciendo !== null} onClick={() => void probar()}>{haciendo === 'probar' ? 'Probando…' : 'Probar el laboral'}</button>
            </div>
          </>
        ))}
      {dicho && <p className="e7-con10-dicho" data-tono={dicho.ok ? 'bien' : 'mal'} role="status">{dicho.texto}</p>}
    </>
  )
}
