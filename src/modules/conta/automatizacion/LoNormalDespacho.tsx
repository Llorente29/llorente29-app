// src/modules/conta/automatizacion/LoNormalDespacho.tsx
//
// AUT2 · Configuración del despacho › Automatización › «Qué hace Sumied solo»: el despacho dice una vez lo normal en sus autónomos y en sus sociedades, y elige
// qué empresas lo siguen. Guardar lo normal solo cambia a las que ya lo siguen, y antes de cambiar nada se dice en cuáles.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaAjustes } from '@/config/navegacion'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useEmpresas, type EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { Resultado } from '@/modules/conta/empresa/campos'
import { useLeer } from '@/modules/conta/libros/contexto'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { guardarLoNormal, leerComoEstan, leerLoNormal, seguirAlDespacho } from '@/modules/conta/services/apuntaSoloService'
import { comoSeLlama, DE_PARTIDA, empresas as n_, enFrases, queCambia, repartir, type Fila } from './loNormal'

export function LoNormalDespacho({ cuenta, quien }: { cuenta: string; quien: string | null }) {
  const { empresas, elegir } = useEmpresas()
  const navegar = useNavigate()
  const [vuelta, setVuelta] = useState(0)
  const leido = useLeer(async () => {
    const [normal, como] = await Promise.all([leerLoNormal(cuenta), leerComoEstan(cuenta)])
    return { normal, como }
  }, `${cuenta}:${vuelta}:aut-normal`)
  const [borrador, setBorrador] = useState<{ autonomos: boolean; sociedades: boolean } | null>(null)
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set())
  const [confirmar, setConfirmar] = useState<'normal' | 'seguir' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const d = leido.datos
  const reparto = useMemo(() => (d ? repartir(empresas, d.como) : null), [empresas, d])

  if (leido.error) return <p className="cx-error" role="alert">No se ha podido leer: {leido.error}</p>
  if (!d || !reparto) return <p className="aut-nota">Leyendo…</p>

  const normal = d.normal
  const v = borrador ?? normal ?? DE_PARTIDA
  const sinGuardar = !normal || v.autonomos !== normal.autonomos || v.sociedades !== normal.sociedades
  const elegidas = reparto.suyas.filter((e) => !fuera.has(e.id))
  const abrir = (id: string) => { elegir(id); navegar(rutaAjustes('automatizacion')) }

  const hacer = async (que: () => Promise<string>) => {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await que())
      setBorrador(null); setConfirmar(null); setFuera(new Set()); setVuelta((x) => x + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const guardar = () => hacer(async () => {
    const r = await guardarLoNormal(cuenta, v, quien)
    return `Guardado. Autónomos: ${comoSeLlama(v.autonomos).toLowerCase()}. Sociedades: ${comoSeLlama(v.sociedades).toLowerCase()}. ${r.siguen ? `Lo ${r.siguen === 1 ? 'sigue' : 'siguen'} ${n_(r.siguen)} y cambia en ${r.cambian}.` : 'Todavía no lo sigue ninguna empresa.'}`
  })
  const seguir = () => hacer(async () => {
    const r = await seguirAlDespacho(cuenta, elegidas.map((e) => e.id), quien)
    return `Guardado. ${r.ponen === 1 ? '1 empresa va' : `${r.ponen} empresas van`} ahora como el despacho. ${r.cambian ? `Cambia lo que se hace en ${r.cambian}, desde la próxima media hora.` : 'En ninguna cambia lo que se hacía.'}`
  })
  const pedirGuardar = () => {
    setHecho(null); setFallo(null)
    const c = queCambia(reparto.siguen, v)
    if (c.empiezan.length || c.dejan.length) setConfirmar('normal')
    else void guardar()
  }

  const elegir2 = (clave: 'autonomos' | 'sociedades', titulo: string) => (
    <label className="aut-normal">
      <span>{titulo}</span>
      <select value={v[clave] ? 'si' : 'no'} disabled={ocupado} data-prueba={`aut-normal-${clave}`}
        onChange={(e) => { setBorrador({ autonomos: v.autonomos, sociedades: v.sociedades, [clave]: e.target.value === 'si' }); setConfirmar(null); setHecho(null) }}>
        <option value="no">{comoSeLlama(false)}</option>
        <option value="si">{comoSeLlama(true)}</option>
      </select>
    </label>
  )

  return (
    <>
      <p className="aut-nota">{normal
        ? 'Lo normal en el despacho. Lo hacen las empresas que van como el despacho; las demás tienen lo suyo.'
        : 'Di qué es lo normal en el despacho. Al guardarlo no cambia ninguna empresa: después eliges cuáles van así.'}</p>
      <div className="aut-normales">
        {elegir2('autonomos', 'En los autónomos')}
        {elegir2('sociedades', 'En las sociedades')}
        {sinGuardar && confirmar !== 'normal' && <button type="button" className="cxdo-boton-azul" disabled={ocupado} onClick={pedirGuardar}>Guardar lo normal</button>}
      </div>
      <p className="aut-nota">«Solo prepara»: {MARCA.nombre} propone y una persona aprueba. «Contabiliza lo seguro»: apunta lo que no ofrece dudas, con «Deshacer».</p>
      {confirmar === 'normal' && <Confirmar frases={enFrases(queCambia(reparto.siguen, v))} boton="Guardar y cambiarlas" ocupado={ocupado} alSeguir={() => void guardar()} alDejar={() => { setConfirmar(null); setBorrador(null) }} />}
      {normal?.quien && normal.cuando && <p className="aut-nota">Lo cambió {normal.quien} el {fechaLarga(normal.cuando.slice(0, 10))}.</p>}
      <Resultado hecho={hecho} fallo={fallo} />

      {normal && (
        <details data-prueba="aut-siguen">
          <summary><strong>Como el despacho</strong>: {n_(reparto.siguen.length)}</summary>
          <ul className="aut-empresas">{reparto.siguen.map((e) => <li key={e.id}><Empresa e={e} abrir={abrir} /></li>)}</ul>
        </details>
      )}
      <details data-prueba="aut-suyas" open={confirmar === 'seguir' || undefined}>
        <summary><strong>Con su propio ajuste</strong>: {n_(reparto.suyas.length)}</summary>
        {normal && !sinGuardar && reparto.suyas.length > 1 && (
          <button type="button" className="cxdo-enlace" disabled={ocupado} onClick={() => { setFuera(elegidas.length ? new Set(reparto.suyas.map((e) => e.id)) : new Set()); setConfirmar(null) }}>
            {elegidas.length ? 'Quitar todas las marcas' : 'Marcar todas'}
          </button>
        )}
        <ul className="aut-empresas">
          {reparto.suyas.map((e) => (
            <li key={e.id}>
              {normal && !sinGuardar && (
                <input type="checkbox" aria-label={`Poner ${e.nombre} como el despacho`} checked={!fuera.has(e.id)} disabled={ocupado}
                  onChange={() => { const s = new Set(fuera); if (!s.delete(e.id)) s.add(e.id); setFuera(s); setConfirmar(null) }} />
              )}
              <Empresa e={e} abrir={abrir} />
            </li>
          ))}
        </ul>
        {normal && !sinGuardar && elegidas.length > 0 && confirmar !== 'seguir' && (
          <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => { setHecho(null); setFallo(null); setConfirmar('seguir') }}>
            Poner {elegidas.length === 1 ? 'la marcada' : `las ${elegidas.length} marcadas`} como el despacho
          </button>
        )}
        {confirmar === 'seguir' && normal && <Confirmar frases={enFrases(queCambia(elegidas, normal))} boton={elegidas.length === 1 ? 'Ponerla como el despacho' : 'Ponerlas como el despacho'} ocupado={ocupado} alSeguir={() => void seguir()} alDejar={() => setConfirmar(null)} />}
      </details>
    </>
  )
}

function Empresa({ e, abrir }: { e: Fila<EmpresaResumen>; abrir: (id: string) => void }) {
  return <span><button type="button" className="cxdo-enlace" onClick={() => abrir(e.id)}>{e.nombre}</button> <span className="aut-nota">{comoSeLlama(e.como.solas).toLowerCase()}</span></span>
}

function Confirmar({ frases, boton, ocupado, alSeguir, alDejar }: { frases: string[]; boton: string; ocupado: boolean; alSeguir: () => void; alDejar: () => void }) {
  return (
    <div className="aut-confirmar" role="group" aria-label="Antes de cambiarlo" data-prueba="aut-confirmar">
      {frases.map((f) => <p key={f}>{f}</p>)}
      <div className="aut-normales">
        <button type="button" className="cxdo-boton-azul" disabled={ocupado} onClick={alSeguir}>{boton}</button>
        <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={alDejar}>No cambiar nada</button>
      </div>
    </div>
  )
}
