// src/modules/conta/laboral/AvisoSinGente.tsx
//
// LAB3a · En una empresa sin trabajadores, las pantallas de tiempo, turnos y personas lo dicen (y llevan a Equipo), en
// vez de salir en blanco sin explicación. No tapa nada: va encima de la pantalla.

import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useAppLaboral } from '@/modules/personal/laboral/useAppLaboral'
import { Boton, Tarjeta } from '@/modules/conta/diseno'

/** Equipo y Nóminas lo cuentan a su manera; el resto de estas no dependen de que la empresa tenga gente. */
const SIN_AVISO = new Set(['', 'empresas', 'vencimientos', 'envios', 'centros', 'empresa', 'importar-historial', 'alta', 'nominas', 'convenios'])

export default function AvisoSinGente({ pagina }: { pagina: string }) {
  const { staff, lastSync } = useAppLaboral()
  const navegar = useNavigate()
  if (SIN_AVISO.has(pagina) || staff.length > 0 || !lastSync) return null
  return (
    <div data-prueba="laboral-sin-gente">
      <Tarjeta compacta titulo="Esta empresa aún no tiene trabajadores" apoyo="Cuando tengan ficha, aquí saldrá lo suyo."
        accion={<Boton onClick={() => navegar(rutaConta(CONTA.rutas.laboral))}>Ir a Equipo</Boton>} />
    </div>
  )
}
