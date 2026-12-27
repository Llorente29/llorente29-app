// src/modules/conta/laboral/ficha/Pendiente.tsx
//
// ASP3a · Lo que Sumied aún no hace, dicho en una tarjeta de Sumied (antes, la caja de rayas «Todavía no»): qué será y cuándo llega.

import { Chip, Tarjeta } from '@/modules/conta/diseno'

export function Pendiente({ titulo, que, cuando }: { titulo: string; que: string; cuando: string }) {
  return (
    <Tarjeta titulo={titulo} apoyo={que}>
      <p className="s-apoyo"><Chip tono="neutro">Pendiente</Chip> Llega con {cuando}.</p>
    </Tarjeta>
  )
}
