// src/modules/conta/documentos/PorRevisarPorMotivo.tsx
//
// IVA1 · «Por revisar», por motivo (Julio, 26/12): cuántas esperan por cada cosa, y las dos que se arreglan de una vez aquí
// mismo: la cuenta de gasto de cada proveedor y si se deduce el IVA de cada factura. No contabiliza ninguna: lo hace la
// pasada de cada media hora, con sus comprobaciones de siempre.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaFichaProveedor, rutaRevisarFactura } from '@/config/navegacion'
import { Boton } from '@/modules/conta/diseno'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { cuentasPorProveedor, gruposConNumero, type CuentaPorProveedor, type GrupoMotivo } from '@/modules/conta/lib/esperaFactura'
import { guardarCuentaEnFicha, responderIvaDudoso } from '@/modules/conta/services/esperaFacturaService'
import './esperaFactura.css'

export interface FacturaQueEspera {
  id: string; proveedorId: string | null; nombre: string; numero: string | null; total: number | null; iva: number | null; motivo: string | null
  cuenta: { codigo: string; nombre: string } | null
}

export function PorRevisarPorMotivo({ todas, elegido, elegir, accountId, companyId, quien, leyendoCuentas, alHacer }: {
  /** Las de «Por revisar» con los filtros puestos, menos el del motivo. */
  todas: readonly FacturaQueEspera[]
  elegido: GrupoMotivo | null
  elegir: (g: GrupoMotivo | null) => void
  accountId: string
  companyId: string
  quien: string | null
  /** Aún no se sabe qué cuenta propone Sumied en cada una. */
  leyendoCuentas: boolean
  alHacer: (texto: string) => void
}) {
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const grupos = gruposConNumero(todas.map((x) => x.motivo))
  if (!todas.length || (grupos.length === 1 && grupos[0].id === 'sin-mirar')) return null
  const deEste = elegido ? todas.filter((x) => gruposConNumero([x.motivo])[0].id === elegido) : []

  async function hacer(que: () => Promise<string>) {
    setOcupado(true); setFallo(null)
    try { alHacer(await que()) } catch (e) { setFallo(`No se ha guardado: ${e instanceof Error ? e.message : String(e)}`) } finally { setOcupado(false) }
  }
  const guardar = (p: CuentaPorProveedor) => guardarCuentaEnFicha({ accountId, companyId, proveedorId: p.proveedorId, nombre: p.nombre, codigo: p.cuenta!.codigo, quien })
  const provs = elegido === 'cuenta' ? cuentasPorProveedor(deEste) : []
  const conCuenta = provs.filter((p) => p.cuenta)
  /** Una que falla no para las demás; al final se dice cuántas y cuál no. */
  async function guardarTodas(): Promise<string> {
    const mal: string[] = []
    for (const p of conCuenta) { try { await guardar(p) } catch (e) { mal.push(`${p.nombre} (${e instanceof Error ? e.message : String(e)})`) } }
    const bien = conCuenta.length - mal.length
    if (!bien) throw new Error(mal.join(' · '))
    return `${bien === 1 ? 'Guardada la cuenta de 1 proveedor' : `Guardadas las cuentas de ${bien} proveedores`}.${mal.length ? ` No se ha podido con: ${mal.join(' · ')}.` : ''}`
  }

  return (
    <>
      <div className="cxso-que" role="group" aria-label="Por qué esperan" data-prueba="por-motivo">
        <span>Por qué esperan:</span>
        <button type="button" className="cxso-que-chip" aria-pressed={!elegido} onClick={() => elegir(null)}>Todas · {todas.length}</button>
        {grupos.map((g) => <button key={g.id} type="button" className="cxso-que-chip" aria-pressed={elegido === g.id} onClick={() => elegir(g.id)}>{g.texto} · {g.n}</button>)}
      </div>
      {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
      {elegido === 'cuenta' && provs.length > 0 && (
        <section className="cx-motivos-panel" aria-label="La cuenta de gasto de cada proveedor" data-prueba="motivo-cuentas">
          <p>Guarda la cuenta en la ficha de cada proveedor: estas facturas y las próximas ya la llevan. Las que tengan todo lo demás bien se contabilizan solas en la próxima media hora.</p>
          <ul>
            {provs.map((p) => (
              <li key={p.proveedorId}>
                <span>{p.nombre}<small>{p.facturas === 1 ? '1 factura' : `${p.facturas} facturas`}{p.cuenta ? ` · propongo ${p.cuenta.codigo} ${p.cuenta.nombre}` : leyendoCuentas ? ' · mirando qué cuenta le va…' : ' · sin una cuenta clara: elígela en su ficha'}</small></span>
                {p.cuenta && <Boton disabled={ocupado} onClick={() => void hacer(() => guardar(p))}>Guardar la {p.cuenta.codigo}</Boton>}
                <Link to={rutaFichaProveedor(p.proveedorId)}>{p.cuenta ? 'Otra cuenta' : 'Abrir su ficha'}</Link>
              </li>
            ))}
          </ul>
          {conCuenta.length > 1 && <p><Boton disabled={ocupado} onClick={() => void hacer(guardarTodas)}>{ocupado ? 'Guardando…' : `Guardar las ${conCuenta.length} propuestas`}</Boton></p>}
        </section>
      )}
      {elegido === 'iva' && deEste.length > 0 && (
        <section className="cx-motivos-panel" aria-label="Si se deduce el IVA de cada factura" data-prueba="motivo-iva">
          <p>El IVA de un regalo a un cliente o a un empleado, en general, no se deduce. El de un restaurante o un hotel, solo si es un gasto de la actividad.</p>
          <ul>
            {deEste.map((x) => (
              <li key={x.id}>
                <span><Link to={rutaRevisarFactura(x.id)}>{x.nombre}{x.numero ? ` · ${x.numero}` : ''}</Link>
                  <small>{x.motivo?.replace(/^Falta decir si su IVA se deduce: p/, 'P')}{x.iva ? ` IVA: ${eurosExactos(x.iva)}` : ''}{x.total !== null ? ` de ${eurosExactos(x.total)}.` : ''}</small></span>
                <Boton disabled={ocupado} onClick={() => void hacer(() => responderIvaDudoso(x.id, false, quien))}>No se deduce</Boton>
                <Boton disabled={ocupado} onClick={() => void hacer(() => responderIvaDudoso(x.id, true, quien))}>Sí se deduce</Boton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
