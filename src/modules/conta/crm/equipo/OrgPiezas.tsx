// src/modules/conta/crm/equipo/OrgPiezas.tsx
//
// CRMORG3 · Las piezas comunes del organigrama (árbol, lista, clásico y ficha): la cara con su punto de usuario y la barra
// de carga con su tramo (llena, pasada).
import { iniciales } from '@/modules/conta/crm/equipo/modelo'
import { tramoDe, type Area, type PersonaOrg } from '@/modules/conta/crm/equipo/organigrama'

export function Av({ p, area, tam }: { p: Pick<PersonaOrg, 'nombre' | 'con_usuario'>; area?: Area | null; tam?: 's' | 'g' | 'xl' | 'm' }) {
  return (
    <span className={`org-av${tam ? ` org-av-${tam}` : ''}${area ? ` org-a-${area}` : ''}`} aria-hidden>
      {iniciales(p.nombre)}<span className={`org-u${p.con_usuario ? ' org-u-si' : ''}`} />
    </span>
  )
}

export function Carga({ pct, ancho }: { pct: number | null; ancho?: boolean }) {
  const t = tramoDe(pct)
  return (
    <span className={`org-carga${t && t !== 'cabe' ? ` org-carga-${t}` : ''}${ancho ? ' org-carga-ancha' : ''}`}>
      <span className="org-b"><i style={{ width: `${Math.min(100, pct ?? 0)}%` }} /></span>
      <span className="org-cn">{pct == null ? '—' : `${pct} %`}</span>
    </span>
  )
}

