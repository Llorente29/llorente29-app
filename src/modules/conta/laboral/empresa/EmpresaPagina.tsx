// src/modules/conta/laboral/empresa/EmpresaPagina.tsx
//
// Laboral › Ficha de empresa (ASP5): los datos laborales de la empresa abierta. Sus centros, en la pestaña de al lado.

import { useSumiedConEmpresa } from '../EmpresaLaboral'
import { CabeceraEmpresa } from './Cabecera'
import DatosEmpresa from './DatosEmpresa'

export default function EmpresaPagina() {
  const { producto } = useSumiedConEmpresa()
  const id = producto.empresaId
  return (
    <div className="s-pagina s-ficha lab-empresa" data-prueba="laboral-empresa">
      <CabeceraEmpresa actual="empresa" />
      {id && <DatosEmpresa key={id} companyId={id} />}
    </div>
  )
}
