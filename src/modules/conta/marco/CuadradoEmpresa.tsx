// src/modules/conta/marco/CuadradoEmpresa.tsx

import { inicialDeEmpresa } from './colorEmpresa'

/** El cuadrado de la empresa: su logo si lo subió; si no, su inicial en su color. */
export function CuadradoEmpresa({ nombre, color, logo }: { nombre: string; color: string; logo: string | null }) {
  if (logo) return <img className="s-empresa-cuadrado" src={logo} alt="" aria-hidden="true" />
  return <span className="s-empresa-cuadrado" style={{ background: color }} aria-hidden="true">{inicialDeEmpresa(nombre)}</span>
}
