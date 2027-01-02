// src/modules/conta/automatizacion/AutomatizacionDespacho.tsx
//
// AUT1 · Administración › Configuración › Automatización: las conexiones del despacho y, desde la AUT2, lo normal en sus empresas y cuáles lo siguen. Lo de una
// empresa se cambia en la suya (Ajustes › Automatización).
import { Link } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { GuardarEnDrive } from '@/modules/conta/puerta/GuardarEnDrive'
import { CarpetasDeClientes } from './CarpetasDeClientes'
import { DocumentosSinGuardar } from './DocumentosSinGuardar'
import { LoNormalDespacho } from './LoNormalDespacho'
import { Bloque, FilaEntrada } from './piezas'

export function AutomatizacionDespacho({ cuenta }: { cuenta: string }) {
  const { userName } = useCuentaConta()
  return (
    <div className="aut" data-prueba="automatizacion-despacho">
      <p className="aut-nota">Las conexiones del despacho y lo normal en sus empresas. Lo de una empresa se cambia en la suya, en Ajustes › Automatización.</p>
      <DocumentosSinGuardar cuenta={cuenta} quien={userName ?? null} />
      <Bloque titulo="1. Por dónde entran los documentos">
        <CarpetasDeClientes cuenta={cuenta} quien={userName ?? null} />
        <GuardarEnDrive cuenta={cuenta} quien={userName ?? null} />
        <ul className="aut-filas">
          <FilaEntrada nombre="Cegid (ERP10)" prueba="aut-cegid" accion={<Link to={rutaConta(CONTA.rutas.despachoConexionCegid)}>Ver la conexión</Link>} />
        </ul>
      </Bloque>
      <Bloque titulo={`2. Qué hace ${MARCA.nombre} solo`}><LoNormalDespacho cuenta={cuenta} quien={userName ?? null} /></Bloque>
    </div>
  )
}
