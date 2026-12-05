// src/modules/conta/administracion/EmpresasImportadas.tsx
//
// A01b · Las empresas traídas de ERP10 con «Importación empresa», con su estado (inactiva, activa, importándose, no se
// importó) y lo que se puede hacer con cada una: «Abrir» (para mirarla; si está inactiva, solo se lee), «Activar» (con
// confirmación) y «Eliminar» (lo hace «Eliminar empresa», A02: apagado hasta que esté en main). Sale en Clientes del
// despacho y en Administración › Importación empresa («ya importadas»).

import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { DialogoActivar } from '@/modules/conta/empresa/ActivarEmpresa'
import {
  diaMes, leerEmpresasImportadas, rutaEliminar, textoEstado, type EmpresaImportada,
} from '@/modules/conta/services/empresasInactivasService'

export function EmpresasImportadas({ accountId, variante, vuelta = 0 }: {
  accountId: string
  /** «erp10»: dentro de la ventana de Importación empresa (su tabla); «sumied»: en Clientes del despacho. */
  variante: 'erp10' | 'sumied'
  /** Cambia para volver a leer (al terminar una importación). */
  vuelta?: number
}) {
  const { elegir, recargar } = useEmpresas()
  const navegar = useNavigate()
  const [filas, setFilas] = useState<EmpresaImportada[] | null>(null)
  const [error, setError] = useState('')
  const [activando, setActivando] = useState<EmpresaImportada | null>(null)
  const [hecho, setHecho] = useState('')
  const [otra, setOtra] = useState(0)

  useEffect(() => {
    let vivo = true
    leerEmpresasImportadas(accountId)
      .then((f) => { if (vivo) { setFilas(f); setError('') } })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [accountId, vuelta, otra])

  const abrir = useCallback((id: string) => { elegir(id); navegar(rutaConta('')) }, [elegir, navegar])

  if (error) return <p className={variante === 'erp10' ? 'a01-no a01-nota' : 's-fallo'} role="alert">{error}</p>
  if (!filas || filas.length === 0) return null
  const inactivas = filas.filter((f) => f.estado === 'inactiva').length
  const erp10 = variante === 'erp10'
  const tabla = (
    <table className={erp10 ? undefined : 's-tabla'} data-prueba="empresas-importadas">
      <thead><tr><th>Código</th><th>Empresa</th><th>N.I.F.</th><th>Importada</th><th>Estado</th><th><span className="cx-oculto">Acciones</span></th></tr></thead>
      <tbody>
        {filas.map((f) => {
          const eliminar = f.companyId ? rutaEliminar(f.companyId) : null
          return (
            <tr key={f.codigo} data-estado={f.estado}>
              <td>{f.codigo}</td>
              <td>{f.nombre}</td>
              <td>{f.nif ?? ''}</td>
              <td>{diaMes(f.importadaEl)}</td>
              <td className={erp10 ? (f.estado === 'activa' ? 'a01-ok' : f.estado === 'fallida' ? 'a01-no' : 'a01-esp') : undefined}>{textoEstado(f)}</td>
              <td className="a01b-acciones">
                {f.companyId && <button type="button" className="a01-link" onClick={() => abrir(f.companyId!)}>Abrir</button>}
                {f.companyId && f.estado === 'inactiva' && (
                  <button type="button" className="a01-link" onClick={() => setActivando(f)} data-prueba="importada-activar">Activar</button>
                )}
                {f.companyId && f.estado !== 'importando' && (eliminar
                  ? <Link className="a01-link" to={eliminar}>Eliminar</Link>
                  : <button type="button" className="a01-link" disabled title="Llega con «Eliminar empresa» (A02), aún sin fusionar">Eliminar</button>)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
  return (
    <section className={erp10 ? 'a01-varias a01b-importadas' : 's-tarjeta a01b-importadas'} aria-label="Empresas importadas de ERP10">
      {!erp10 && (
        <header className="a01b-cabecera">
          <h2 className="s-tarjeta-titulo">Empresas importadas de ERP10</h2>
          <p className="s-apoyo">{inactivas === 0 ? 'Todas activas.' : `${inactivas} ${inactivas === 1 ? 'inactiva' : 'inactivas'}: no cuentan en nada que se facture hasta activarlas.`}</p>
        </header>
      )}
      {tabla}
      {hecho && <p className="a01b-hecho" role="status">{hecho}</p>}
      {activando?.companyId && (
        <DialogoActivar empresa={{ id: activando.companyId, nombre: activando.nombre }} alCerrar={() => setActivando(null)}
          alActivada={(n) => { setActivando(null); setHecho(`${n} ya está activa.`); setOtra((x) => x + 1); recargar() }} />
      )}
    </section>
  )
}
