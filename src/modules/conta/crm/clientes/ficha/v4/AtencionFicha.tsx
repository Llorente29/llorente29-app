// src/modules/conta/crm/clientes/ficha/v4/AtencionFicha.tsx
//
// Ficha v4 · «Necesita atención», arriba de Actividad: una tarjeta con su cuenta («Necesita atención 6 · 1 urgente») y,
// dentro, la zona de avisos (avisos/ZonaAvisos.tsx) con la regla (a) del PR 2: plazos legales primero, por gravedad y
// fecha, tres a la vista y la fila «N más · …». Sin avisos (ni pospuestos ni descartados), no ocupa sitio (caso
// «sinavisos» de la maqueta).
import type { ReactNode } from 'react'
import { ZonaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/ZonaAvisos'
import type { Atencion } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'

export function AtencionFicha({ cuenta, partyId, ir, otros, atencion, hoy, error, alReintentar, enCurso = 0 }: {
  cuenta: string; partyId: string; ir: (id: string) => void; otros?: ReactNode; atencion: Atencion | null; hoy: string
  error: string | null; alReintentar: () => void
  /** Los trámites abiertos que van al día: no urgen (no entran), pero se cuentan en el pie para que no parezcan perdidos. */
  enCurso?: number
}) {
  if (!atencion) return null
  const { total, urgentes } = atencion
  if (total === 0 && !otros && !error && !atencion.pospuestos.length && !atencion.descartados.length) return null
  return (
    <section className="f4-tarjeta f4-atencion" aria-labelledby="f4-atencion-t">
      <header className="f4-atencion-cab">
        <h2 id="f4-atencion-t">Necesita atención</h2>
        <span className="f4-cuenta">{total}</span>
        {!!urgentes && <span className="f4-urgentes">· {urgentes} {urgentes === 1 ? 'urgente' : 'urgentes'}</span>}
      </header>
      <ZonaAvisos cuenta={cuenta} partyId={partyId} ir={ir} otros={otros} atencion={atencion} hoy={hoy} error={error} alReintentar={alReintentar} />
      {enCurso > 0 && (
        <p className="f4-atencion-pie">
          <button type="button" className="f4-enlace-tenue" onClick={() => ir('tramites')}>{enCurso} {enCurso === 1 ? 'trámite abierto en curso' : 'trámites abiertos en curso'}</button>
        </p>
      )}
    </section>
  )
}
