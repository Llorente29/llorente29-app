// src/modules/conta/laboral/importar/LeerDeCegid.tsx
//
// LAB3f · Primer paso de «Traer de Cegid»: elegir una empresa abierta en Sumied y leer a sus trabajadores por la conexión.
// Solo elige; quien lee es TraerListadoCegid. Sin claves guardadas lo dice y lleva a ponerlas.

import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Boton, BotonEnlace, Selector, Tarjeta } from '@/modules/conta/diseno'
import { CONTA, rutaConta } from '@/config/navegacion'
import type { EmpresaAbierta } from './conexionCegid'
import { norm } from './listadoCegid'

export default function LeerDeCegid({ empresas, conClaves, error, empresa, alElegir, conBajas, alCambiarBajas, ocupado, alTraerTodas }: {
  /** null: aún se están leyendo. */
  empresas: EmpresaAbierta[] | null
  conClaves: boolean | null
  error: string
  empresa: string
  alElegir: (id: string) => void
  conBajas: boolean
  alCambiarBajas: (si: boolean) => void
  ocupado: boolean
  alTraerTodas: () => void
}) {
  const [buscar, setBuscar] = useState('')
  const q = norm(buscar)
  const vistas = (empresas ?? []).filter((e) => !q || norm(e.nombre).includes(q) || e.codigo.startsWith(q))
  function alBuscar(t: string) {
    setBuscar(t)
    const n = norm(t)
    const caben = n ? (empresas ?? []).filter((e) => norm(e.nombre).includes(n) || e.codigo.startsWith(n)) : []
    // Con el código entero o si solo cabe una, queda elegida; si la de antes ya no sale en la lista, se suelta.
    const una = caben.find((e) => e.codigo === n) ?? (caben.length === 1 ? caben[0] : undefined)
    if (una) alElegir(una.id)
    else if (n && !caben.some((e) => e.id === empresa)) alElegir('')
  }
  return (
    <div data-prueba="conexion-cegid">
      <Tarjeta titulo="Leer los trabajadores de una empresa" apoyo="Se leen del laboral de Cegid con la conexión del despacho. No hace falta sacar ningún fichero.">
        {error ? <p className="s-aviso-lista" data-tono="falta" role="alert">{error}</p>
          : conClaves === null || empresas === null ? <p className="lab-traer-gris" role="status">Mirando la conexión…</p>
            : !conClaves ? (
              <div className="lab-traer-fila">
                <span>Faltan las claves del laboral de Cegid.</span>
                <BotonEnlace a={rutaConta(CONTA.rutas.despachoConexionCegid)}>Poner las claves</BotonEnlace>
              </div>
            ) : empresas.length === 0 ? <p className="lab-traer-gris">Ninguna empresa abierta en Sumied tiene código de Cegid.</p> : (
              <>
                <label className="s-campo"><span className="s-campo-etiqueta">Busca la empresa por su nombre o su código</span>
                  <input className="s-control" type="search" value={buscar} disabled={ocupado} onChange={(e) => alBuscar(e.target.value)} data-prueba="conexion-buscar" />
                </label>
                <label className="s-campo"><span className="s-campo-etiqueta">Empresa{q ? ` (${vistas.length} de ${empresas.length})` : ''}</span>
                  <Selector valor={empresa} alCambiar={alElegir} disabled={ocupado} aria-label="Empresa que se lee de Cegid" data-prueba="conexion-empresa"
                    opciones={[{ valor: '', texto: 'Elige la empresa…' }, ...vistas.map((e) => ({ valor: e.id, texto: `${e.nombre} (${e.codigo})` }))]} />
                </label>
                <label className="lab-traer-fila">
                  <input type="checkbox" checked={conBajas} disabled={ocupado} onChange={(e) => alCambiarBajas(e.target.checked)} data-prueba="conexion-bajas" />
                  <span>Leer también a los que están de baja</span>
                </label>
                <div className="lab-traer-fila">
                  <Boton onClick={alTraerTodas} disabled={ocupado} data-prueba="conexion-todas">Traer todas las empresas</Boton>
                  <span className="lab-traer-gris">Las {empresas.length} abiertas en Sumied, con los de alta, los de baja y sus contratos anteriores.</span>
                </div>
              </>
            )}
        <p className="lab-traer-escudo"><ShieldCheck size={18} aria-hidden="true" />
          <span><b>Sumied solo lee: en Cegid no cambia nada.</b> Aquí tampoco se crea ninguna ficha hasta que lo revises y pulses «Traer».</span></p>
      </Tarjeta>
    </div>
  )
}
