// src/modules/conta/administracion/EliminarEmpresa.tsx
//
// A02 · Administración › «Eliminar empresa» (Julio, 05/12 21:52: «sí añádelo, pero la que suba tiene
// que poder borrarse»). La ventana de ERP10 de «Importación empresa», con el mismo aspecto y solo el
// color de Sumied: se elige la empresa, se ve lo que tiene y por qué se puede o no eliminar, se escribe
// su nombre tal cual y «Eliminar». Lo decide la base (conta_empresa_eliminar): solo un administrador y
// solo una empresa traída con «Importación empresa» que nadie ha tocado.

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { leerDatosDeLaCuenta, useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import {
  ayudaNombre, eliminarYComprobar, esDeOtraCuenta, estadoEliminar, filasEnPalabras, leerEmpresasDelDespacho, sePuedeEliminar, textoOtraCuenta, TEXTO_YA_NO_ESTA,
  verEliminarEmpresa, yaNoEsta,
  type EmpresaDelDespacho, type VistaEliminar,
} from '@/modules/conta/services/eliminarEmpresaService'

export default function EliminarEmpresa() {
  const { accountId } = useCuentaConta()
  const [params, setParams] = useSearchParams()
  const elegida = params.get('empresa') ?? ''
  const [empresas, setEmpresas] = useState<EmpresaDelDespacho[] | null>(null)
  const [leidas, setLeidas] = useState(false)
  const [frase, setFrase] = useState<{ ok: boolean; texto: string } | null>(null)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (!accountId) return
    leerEmpresasDelDespacho(accountId).then((l) => { setEmpresas(l); setLeidas(true) }).catch((e: Error) => { setEmpresas([]); setFrase({ ok: false, texto: e.message }) })
  }, [accountId, vuelta])

  const deOtra = esDeOtraCuenta(elegida, empresas, leidas)

  function elegir(id: string) {
    setFrase(null)
    setParams(id ? { empresa: id } : {}, { replace: true })
  }

  function eliminada(texto: string) {
    setFrase({ ok: true, texto })
    setParams({}, { replace: true })
    setVuelta((n) => n + 1)
  }

  return (
    <div className="a01-fondo">
      <div className="a01-ventana" role="dialog" aria-label="Eliminar empresa" data-prueba="a02-ventana">
        <div className="a01-titulo"><span className="a01-logo">S</span>Eliminar empresa</div>
        <div className="a01-barra" />
        <div className="a01-grupo">
          <div className="a01-cab">Empresa a eliminar</div>
          <label className="a01-lab" htmlFor="a02-empresa">Empresa</label>
          <div className="a01-fila">
            <select id="a02-empresa" className="a02-lista" value={deOtra ? '' : elegida} onChange={(e) => elegir(e.target.value)} disabled={empresas === null}>
              <option value="">{empresas === null ? 'Leyendo las empresas…' : 'Elige la empresa'}</option>
              {(empresas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.nif ? ` · ${c.nif}` : ''}{c.activa ? '' : ' · inactiva'}</option>)}
            </select>
          </div>
        </div>
        {frase && <div className={`a02-frase ${frase.ok ? 'a01-ok' : 'a01-no'}`} role="status" data-prueba="a02-frase">{frase.texto}</div>}
        {deOtra && <DeOtraCuenta key={elegida} id={elegida} accountId={accountId} />}
        {elegida && leidas && !deOtra && <LaEmpresa key={`${elegida}-${vuelta}`} id={elegida} alEliminar={eliminada} />}
      </div>
    </div>
  )
}

/** La empresa del enlace no es de la cuenta abierta: se dice cuál es, y no se enseña otra en su lugar. */
function DeOtraCuenta({ id, accountId }: { id: string; accountId: string | null }) {
  const [texto, setTexto] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    async function mirar() {
      const nombre = await verEliminarEmpresa(id).then((v) => v.nombre)
      const cuenta = accountId ? await leerDatosDeLaCuenta(accountId).then((c) => c.nombre).catch(() => null) : null
      return textoOtraCuenta(nombre, cuenta)
    }
    mirar().catch((e: Error) => (yaNoEsta(e.message) ? textoOtraCuenta(null, null) : e.message)).then((t) => { if (vivo) setTexto(t) })
    return () => { vivo = false }
  }, [id, accountId])
  return <div className={`a02-frase ${texto ? 'a01-no' : 'a01-esp'}`} role="status" data-prueba="a02-otra-cuenta">{texto ?? 'Mirando de qué cuenta es…'}</div>
}

/** Lo que tiene la empresa elegida, por qué se puede o no eliminar, y la confirmación con su nombre. */
function LaEmpresa({ id, alEliminar }: { id: string; alEliminar: (texto: string) => void }) {
  const [vista, setVista] = useState<VistaEliminar | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [escrito, setEscrito] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  useEffect(() => {
    let vivo = true
    verEliminarEmpresa(id).then((v) => { if (vivo) setVista(v) }).catch((e: Error) => { if (vivo) setError(yaNoEsta(e.message) ? TEXTO_YA_NO_ESTA : e.message) })
    return () => { vivo = false }
  }, [id])

  async function eliminar() {
    if (!vista || !sePuedeEliminar(vista, escrito) || trabajando) return
    setTrabajando(true); setError(null)
    const r = await eliminarYComprobar(vista, escrito)
    if (r.eliminada) { alEliminar(r.texto); return }
    setError(r.texto)
    setTrabajando(false)
  }

  if (!vista) return <div className={`a02-frase ${error ? 'a01-no' : 'a01-esp'}`} role="status" data-prueba="a02-frase">{error ?? 'Mirando lo que tiene…'}</div>
  const filas = filasEnPalabras(vista.filas)
  const ayuda = ayudaNombre(escrito, vista.nombre)

  return (
    <div className="a01-varias" data-prueba="a02-vista" data-puede={vista.puede ? 'si' : 'no'}>
      <table aria-label="Lo que tiene la empresa">
        <thead><tr><th>Lo que tiene</th><th className="a02-num">Filas</th></tr></thead>
        <tbody>
          {filas.map((f) => <tr key={f.tabla} data-tabla={f.tabla}><td>{f.nombre}</td><td className="a02-num">{f.filas.toLocaleString('es-ES')}</td></tr>)}
          <tr className="a02-total"><td>Total</td><td className="a02-num">{vista.total.toLocaleString('es-ES')}</td></tr>
        </tbody>
      </table>
      {vista.puede ? (
        <div className="a02-motivo a01-ok" data-prueba="a02-por-que">Se puede eliminar: viene de «Importación empresa» y nadie la ha tocado en Sumied. Se borra todo lo de arriba y queda apuntado quién y cuándo.</div>
      ) : (
        <div className="a02-motivo a01-no" data-prueba="a02-por-que">
          No se puede eliminar:
          <ul>{vista.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {vista.puede && (
        <div className="a02-confirmar">
          <label className="a01-lab" htmlFor="a02-nombre">Para eliminarla, escribe su nombre tal cual: <b>{vista.nombre}</b></label>
          <div className="a01-fila">
            <input id="a02-nombre" className="a01-campo a02-campo" value={escrito} autoComplete="off" spellCheck={false}
              onChange={(e) => setEscrito(e.target.value)} disabled={trabajando} />
            <button type="button" className="a01-boton a02-eliminar" onClick={() => void eliminar()} disabled={!sePuedeEliminar(vista, escrito) || trabajando}>
              {trabajando ? 'Eliminando…' : 'Eliminar'}
            </button>
          </div>
          {ayuda && <div className="a02-frase" data-prueba="a02-ayuda">{ayuda}</div>}
          <div className={`a02-frase ${error ? 'a01-no' : 'a01-esp'}`} role={error ? 'alert' : 'status'} data-prueba="a02-estado"><b>{estadoEliminar(trabajando, error)}</b></div>
        </div>
      )}
    </div>
  )
}
