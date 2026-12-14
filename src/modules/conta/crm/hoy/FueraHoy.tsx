// src/modules/conta/crm/hoy/FueraHoy.tsx
//
// CRM19 · En «Hoy», quién del equipo está fuera (de vacaciones, de baja, el despacho cerrado…) y quién le cubre, y si
// hoy cubres tú a alguien: lo suyo te llega a ti. Los que solo están fuera de horario se cuentan al final, con su
// número (no se esconden: están en Equipo › Horarios, a un clic). Sin nadie fuera, no ocupa sitio.
import { useQuery } from '@tanstack/react-query'
import { CalendarOff, ShieldCheck } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { leerHorarios } from '@/modules/conta/crm/equipo/api'
import { ordenFuera } from '@/modules/conta/crm/equipo/horarios'

export default function FueraHoy({ cuenta, yo, equipo, alAbrir }: {
  cuenta: string; yo: string | null; equipo: readonly PersonaEquipo[]; alAbrir: () => void
}) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'horarios'], staleTime: 30_000, refetchInterval: 5 * 60_000, retry: 1, queryFn: () => leerHorarios(cuenta) })
  const fuera = ordenFuera(q.data?.fuera ?? [])
  const ausentes = fuera.filter((f) => f.motivo !== 'horario')
  const enHorario = fuera.length - ausentes.length
  const cubro = ausentes.filter((f) => f.cubre && f.cubre === yo)
  if (ausentes.length === 0) return null
  const persona = (u: string) => equipo.find((p) => p.user_id === u) ?? null
  const nombre = (u: string) => persona(u)?.nombre ?? 'alguien'
  return (
    <section className="hoy-fuera" aria-label="Quién está fuera hoy">
      {cubro.length > 0 && (
        <p className="hoy-fuera-cubro"><ShieldCheck size={14} aria-hidden />
          Hoy cubres a {cubro.map((f) => nombre(f.user_id)).join(' y ')}: te llegan sus avisos y ves lo suyo.</p>
      )}
      <div className="hoy-fuera-fila">
        <span className="hoy-fuera-titulo"><CalendarOff size={14} aria-hidden />Fuera hoy</span>
        <ul>
          {ausentes.map((f) => (
            <li key={f.user_id}><Cara persona={persona(f.user_id)} nombre={nombre(f.user_id)} tam={22} titulo={false} />
              <span><b>{nombre(f.user_id)}</b> · {f.texto.charAt(0).toLowerCase() + f.texto.slice(1)}{f.cubre ? ` · le cubre ${f.cubre === yo ? 'tú' : nombre(f.cubre)}` : ''}</span></li>
          ))}
        </ul>
        <button type="button" className="hoy-enlace" onClick={alAbrir}>{enHorario > 0 ? `y ${enHorario} fuera de horario · ` : ''}Ver horarios</button>
      </div>
    </section>
  )
}
