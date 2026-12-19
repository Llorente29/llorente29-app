// src/modules/conta/crm/clientes/ficha/v4/AtencionFicha.tsx
//
// Ficha v4 · «Necesita atención», arriba de Actividad: una tarjeta con su cuenta («Necesita atención 6 · 1 urgente») y, dentro,
// lo de hoy, sin cambiar su lógica: los avisos que registra cada módulo (secciones/registro.ts) y los de serie de FD9
// (ZonaAvisos, con descarte, huella y «Ver N avisos más»). El orden y los tipos nuevos de la regla (a) van en el PR 2.
// Sin avisos, la tarjeta no ocupa sitio (caso «sinavisos» de la maqueta).
import type { ReactNode } from 'react'
import { ZonaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/ZonaAvisos'

export function AtencionFicha({ cuenta, partyId, ir, otros, total, urgentes }: {
  cuenta: string; partyId: string; ir: (id: string) => void; otros?: ReactNode; total: number | null; urgentes: number | null
}) {
  if (total === 0) return null
  return (
    <section className="f4-tarjeta f4-atencion" aria-labelledby="f4-atencion-t">
      <header className="f4-atencion-cab">
        <h2 id="f4-atencion-t">Necesita atención</h2>
        {total !== null && <span className="f4-cuenta">{total}</span>}
        {!!urgentes && <span className="f4-urgentes">· {urgentes} {urgentes === 1 ? 'urgente' : 'urgentes'}</span>}
      </header>
      <ZonaAvisos cuenta={cuenta} partyId={partyId} ir={ir} otros={otros} />
    </section>
  )
}
