// src/modules/conta/laboral/importar/LeerDeCegid.tsx
//
// LAB3f · Primer paso de «Traer de Cegid»: elegir una empresa abierta en Sumied y leer a sus trabajadores por la conexión.
// Solo elige; quien lee es TraerListadoCegid. Sin claves guardadas lo dice y lleva a ponerlas.

import { ShieldCheck } from 'lucide-react'
import { BotonEnlace, Selector, Tarjeta } from '@/modules/conta/diseno'
import { CONTA, rutaConta } from '@/config/navegacion'
import type { EmpresaAbierta } from './conexionCegid'

export default function LeerDeCegid({ empresas, conClaves, error, empresa, alElegir, conBajas, alCambiarBajas, ocupado }: {
  /** null: aún se están leyendo. */
  empresas: EmpresaAbierta[] | null
  conClaves: boolean | null
  error: string
  empresa: string
  alElegir: (id: string) => void
  conBajas: boolean
  alCambiarBajas: (si: boolean) => void
  ocupado: boolean
}) {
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
                <label className="s-campo"><span className="s-campo-etiqueta">Empresa</span>
                  <Selector valor={empresa} alCambiar={alElegir} disabled={ocupado} aria-label="Empresa que se lee de Cegid" data-prueba="conexion-empresa"
                    opciones={[{ valor: '', texto: 'Elige la empresa…' }, ...empresas.map((e) => ({ valor: e.id, texto: `${e.nombre} (${e.codigo})` }))]} />
                </label>
                <label className="lab-traer-fila">
                  <input type="checkbox" checked={conBajas} disabled={ocupado} onChange={(e) => alCambiarBajas(e.target.checked)} data-prueba="conexion-bajas" />
                  <span>Leer también a los que están de baja</span>
                </label>
              </>
            )}
        <p className="lab-traer-escudo"><ShieldCheck size={18} aria-hidden="true" />
          <span><b>Sumied solo lee: en Cegid no cambia nada.</b> Aquí tampoco se crea ninguna ficha hasta que lo revises y pulses «Traer».</span></p>
      </Tarjeta>
    </div>
  )
}
