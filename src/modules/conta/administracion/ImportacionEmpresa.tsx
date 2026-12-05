// src/modules/conta/administracion/ImportacionEmpresa.tsx
//
// A01 · Administración › «Importación empresa», calcada de ERP10 (capturas de Julio del 05/12, maqueta
// 18a1 aprobada): la ventana con «Fichero a importar» y su botón. Lo único añadido (marcado en la
// maqueta): se eligen varios ficheros a la vez y debajo sale el resultado de cada empresa. Todas entran
// INACTIVAS. Lee las exportaciones con «Tipo destino» SQLite; una en InterBase se dice cómo rehacerla.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { importarEmpresas, leerImportadas, type Importada, type ResultadoImportacion } from '@/modules/conta/services/importarEmpresaService'

type Fila = ResultadoImportacion & { estado: 'esperando' | 'importando' | 'hecho' }

/** A02 · «Eliminar» junto a cada empresa dada de alta: lleva a «Eliminar empresa» con ella elegida. */
const aEliminar = (id: string): string => `${rutaConta(CONTA.rutas.eliminarEmpresa)}?empresa=${id}`

export default function ImportacionEmpresa() {
  const { accountId } = useCuentaConta()
  const input = useRef<HTMLInputElement>(null)
  const [filas, setFilas] = useState<Fila[]>([])
  const [ficheros, setFicheros] = useState<File[]>([])
  const [trabajando, setTrabajando] = useState(false)
  const [antes, setAntes] = useState<Importada[] | null>(null)

  useEffect(() => { if (accountId) leerImportadas(accountId).then(setAntes).catch(() => setAntes([])) }, [accountId, trabajando])

  function elegir(fs: FileList | null) {
    const xs = [...(fs ?? [])].filter((f) => /\.zip$/i.test(f.name))
    setFicheros(xs)
    setFilas(xs.map((f) => ({ fichero: f.name, ok: false, texto: '', estado: 'esperando' })))
  }

  async function importar() {
    if (!accountId || !ficheros.length || trabajando) return
    setTrabajando(true)
    try {
      let i = 0
      setFilas((fs) => fs.map((f, k) => (k === 0 ? { ...f, estado: 'importando' } : f)))
      await importarEmpresas(accountId, ficheros, (r) => {
        const k = i++
        setFilas((fs) => fs.map((f, j) => (j === k ? { ...f, ...r, estado: 'hecho' } : j === k + 1 ? { ...f, estado: 'importando' } : f)))
      })
    } finally { setTrabajando(false) }
  }

  const hechas = filas.filter((f) => f.estado === 'hecho')
  const resumen = filas.length
    ? `${filas.length} ${filas.length === 1 ? 'fichero' : 'ficheros'} · ${hechas.filter((f) => f.ok).length} dadas de alta · ${hechas.filter((f) => !f.ok).length} sin importar${trabajando ? ' · importando…' : ''}`
    : ''

  return (
    <div className="a01-fondo">
      <div className="a01-ventana" role="dialog" aria-label="Importación empresa">
        <div className="a01-titulo"><span className="a01-logo">S</span>Importación empresa</div>
        <div className="a01-barra" />
        <div className="a01-grupo">
          <div className="a01-cab">Fichero a importar</div>
          <label className="a01-lab" htmlFor="a01-fichero">Fichero de importación</label>
          <div className="a01-fila">
            <div className="a01-campo" id="a01-fichero">{ficheros.length === 1 ? ficheros[0].name : ficheros.length > 1 ? `${ficheros.map((f) => f.name).join('; ')} (${ficheros.length} ficheros)` : ''}</div>
            <button type="button" className="a01-nube" title="Elegir los ficheros (.zip de «Exportación empresa» de ERP10)" aria-label="Elegir ficheros" onClick={() => input.current?.click()} disabled={trabajando}>
              <svg viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 19h-1a5 5 0 0 1 0-10 7 7 0 0 1 13.5-1.5A5 5 0 0 1 23 19h-1" /><path d="M15 11v9M11.5 16.5 15 20l3.5-3.5" /></svg>
            </button>
            <input ref={input} type="file" accept=".zip" multiple hidden onChange={(e) => elegir(e.target.files)} />
          </div>
        </div>
        {filas.length > 0 && (
          <div className="a01-varias" data-anadido="sumied">
            <table>
              <thead><tr><th>Fichero</th><th>Empresa</th><th>N.I.F.</th><th>Tipo</th><th>Resultado</th><th /></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.fichero}>
                    <td>{f.fichero}</td><td>{f.empresa ?? ''}</td><td>{f.nif ?? ''}</td><td>{f.tipo ?? ''}</td>
                    <td className={f.estado !== 'hecho' ? 'a01-esp' : f.ok ? 'a01-ok' : 'a01-no'}>{f.estado === 'esperando' ? 'Por importar' : f.estado === 'importando' ? 'Importando…' : f.texto}</td>
                    <td>{f.estado === 'hecho' && f.company_id ? <Link className="a01-link" to={aEliminar(f.company_id)} data-prueba="a02-eliminar-link">Eliminar</Link> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="a01-pie"><span>{resumen}</span><button type="button" className="a01-boton" onClick={() => void importar()} disabled={trabajando || !ficheros.length || hechas.length === filas.length}>Importar</button></div>
          </div>
        )}
        {antes && antes.length > 0 && filas.length === 0 && (
          <div className="a01-varias">
            <table>
              <thead><tr><th>Código</th><th>Empresa ya importada</th><th>N.I.F.</th><th>Resultado</th><th /></tr></thead>
              <tbody>{antes.slice(0, 50).map((x) => <tr key={`${x.codigo}-${x.creado_en}`}><td>{x.codigo}</td><td>{x.nombre}</td><td>{x.nif ?? ''}</td><td className={x.estado === 'importada' ? 'a01-ok' : x.estado === 'fallida' ? 'a01-no' : 'a01-esp'}>{x.texto ?? x.estado}</td><td>{x.company_id && x.estado === 'importada' ? <Link className="a01-link" to={aEliminar(x.company_id)} data-prueba="a02-eliminar-link">Eliminar</Link> : ''}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
