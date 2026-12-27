// src/modules/conta/laboral/LlegaPage.tsx
//
// LS1 (28/10/2026) · Lo que aún no existe en Laboral no se esconde: sale en el menú y aquí dice que todavía no está.
// ASP1 (27/12) · Qué funciones son y cómo se llaman: menu/menuLaboral.ts, un solo sitio.

import { useParams } from 'react-router-dom'
import { Tarjeta } from '@/modules/conta/diseno'
import { funcionQueLlega } from '@/modules/conta/menu/menuLaboral'
import { SUMIED, conProductoLaboral } from '@/modules/personal/laboral/productoLaboral'

export default function LlegaPage() {
  const { que = '' } = useParams<{ que?: string }>()
  const x = funcionQueLlega(que)
  return conProductoLaboral(SUMIED, (
    <div className="s-laboral-llega" data-prueba="laboral-llega">
      <Tarjeta titulo={x ? `${x.funcion.nombre} · Todavía no` : 'Todavía no'}
        apoyo={x ? x.funcion.nota ?? `«${x.apartado.nombre} › ${x.grupo.titulo} › ${x.funcion.nombre}» aún no está hecho en Sumied.` : 'Esta parte de Laboral aún no está hecha.'} />
    </div>
  ))
}
