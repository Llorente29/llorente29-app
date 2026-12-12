// src/modules/conta/crm/equipo/Cara.tsx
//
// CRM08 · La cara de una persona del equipo: su foto de Bitrix24 o, si no hay, sus iniciales en su color (siempre el
// mismo para la misma persona). La pieza común para tareas, bandeja, fichas e informes: un responsable nunca va sin cara.
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import './equipo.css'

export function Cara({ persona, nombre, tam = 24, titulo = true }: {
  persona: PersonaEquipo | null | undefined; nombre?: string | null; tam?: number; titulo?: boolean
}) {
  const n = persona?.nombre ?? nombre ?? null
  const clave = persona?.clave ?? n ?? '?'
  const estilo = { width: tam, height: tam, fontSize: Math.max(9, Math.round(tam * 0.4)) }
  const t = titulo && n ? [n, persona?.cargo].filter(Boolean).join(' · ') : undefined
  return persona?.foto
    ? <img className="eq-cara" src={persona.foto} alt={n ?? ''} title={t} style={estilo} loading="lazy" />
    : <span className={`eq-cara eq-cara-${colorDe(clave)}`} role="img" aria-label={n ?? 'Sin nombre'} title={t} style={estilo}>{iniciales(n)}</span>
}

/** Cara y nombre juntos, en una línea (lo que va en una tarjeta o en una fila). */
export function ConCara({ persona, nombre, tam = 20, vacio = 'Sin responsable' }: {
  persona: PersonaEquipo | null | undefined; nombre?: string | null; tam?: number; vacio?: string
}) {
  const n = persona?.nombre ?? nombre ?? null
  if (!n) return <span className="eq-concara eq-concara-vacio">{vacio}</span>
  return <span className="eq-concara"><Cara persona={persona} nombre={n} tam={tam} titulo={false} /><span className="eq-concara-nombre">{n}</span></span>
}
