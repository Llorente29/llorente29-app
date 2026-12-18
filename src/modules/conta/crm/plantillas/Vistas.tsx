// src/modules/conta/crm/plantillas/Vistas.tsx
//
// T1b · Lo que se ve en las vistas del submenú «Ajustes · Plantillas» y en las pestañas de la biblioteca que aún no existen:
// un estado vacío que dice qué llegará, con qué entrega y detrás de cuál (orden del diseño, plantillas_diseno.md §10), no un
// «Pronto» suelto. Una entrega más, y la pieza se cambia por la pantalla real.
import { Link } from 'react-router-dom'
import { Hourglass } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import type { Llegada } from '@/modules/conta/crm/plantillas/modelo'

export function Llega({ titulo, llegada, aqui, alBiblioteca }: { titulo: string; llegada: Llegada; aqui: string; alBiblioteca?: string }) {
  return (
    <section className="pt-llega" aria-label={`${titulo}: aún no existe`}>
      <span className="crm-ico crm-ico-g crm-c-gris pt-llega-ico" aria-hidden><Hourglass size={16} strokeWidth={2.2} /></span>
      <h2>{titulo} llega con {llegada.entrega} · {llegada.nombre}</h2>
      <p className="pt-llega-sub">{aqui}</p>
      <ul className="pt-llega-lista">{llegada.traera.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="pt-llega-pie">
        <Chip tono="azul">{llegada.entrega}</Chip> Va después de {llegada.despuesDe}, en el orden del diseño.
        {alBiblioteca && <> <Link className="pt-btn" to={alBiblioteca}>Ir a la Biblioteca</Link></>}
      </p>
    </section>
  )
}
