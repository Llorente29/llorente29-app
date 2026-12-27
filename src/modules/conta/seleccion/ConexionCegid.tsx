// src/modules/conta/seleccion/ConexionCegid.tsx
//
// LCN1b (27/12) · Despacho › «Conexión con Cegid»: las conexiones con Cegid en un sitio con botón propio. Contabilidad se
// conecta empresa por empresa (su salida a ERP10); laboral, una vez para el despacho (antes estaba al pie de la tarjeta de
// la lista de empresas, detrás del texto «Al día con ERP10»: no se encontraba).

import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { useSeleccionEmpresa } from './contexto'
import { LaboralCegid } from './LaboralCegid'
import './seleccion.css'

export default function ConexionCegid() {
  const sel = useSeleccionEmpresa()
  const activa = useEmpresasSiHay()?.activa ?? null
  const despacho = sel?.lista?.despacho ?? null
  return (
    <div className="e7 e7-conexiones" data-prueba="conexion-cegid">
      <h1>Conexión con Cegid</h1>
      <section className="e7-con10 e7-con10-pagina" aria-labelledby="cegid-contabilidad">
        <h2 id="cegid-contabilidad">Contabilidad</h2>
        <p>Se conecta empresa por empresa, en su salida a ERP10. Ahora está abierta {activa ? <b>{activa.nombre}</b> : 'ninguna empresa'}.</p>
        {activa && <Link className="e7-lk" style={{ margin: 0, justifySelf: 'start' }} to={rutaConta('libros/cierre/salida-erp10')}>Abrir su conexión de contabilidad</Link>}
      </section>
      <section className="e7-con10 e7-con10-pagina" aria-labelledby="cegid-laboral">
        <h2 id="cegid-laboral">Laboral</h2>
        {!sel?.lista
          ? <p role="status">{sel?.error ? `No se ha podido leer la lista: ${sel.error}` : 'Leyendo…'}</p>
          : !despacho?.administrador
            ? <p>La conexión del laboral la pone el administrador del despacho.</p>
            : <LaboralCegid despacho={despacho.id} empresas={sel.lista.empresas} />}
      </section>
    </div>
  )
}
