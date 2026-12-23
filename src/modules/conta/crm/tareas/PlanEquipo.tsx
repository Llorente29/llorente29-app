// src/modules/conta/crm/tareas/PlanEquipo.tsx
//
// TAR5 · El plan: una fila por persona y los próximos diez días laborables. Cada tarea es una barra de cuándo empieza a
// cuándo vence; arrastrarla a otro día o a otra persona la cambia, con «Deshacer». A la izquierda, las horas previstas
// frente a las que esa persona trabaja esos días (su horario, menos sus ausencias y los festivos).
// Nada se esconde (regla 7): lo que no tiene fecha y lo que cae más adelante se despliega debajo de cada persona, y las
// tareas sin tiempo previsto se cuentan, porque sin él las horas se quedan cortas.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { leerHorarios } from '@/modules/conta/crm/equipo/api'
import { capacidadDe, diaHora, diasDelPlan, estaAbierta, planDe, tiempo, type PersonaPlan, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const DIA = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric' })
const MES = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long' })
const deDia = (d: string) => new Date(`${d}T12:00:00Z`)
const VACIA = (userId: string): PersonaPlan => ({ userId, barras: [], filas: 0, fuera: [], sinFecha: [], previstos: 0, sinPrever: 0 })

export default function PlanEquipo({ cuenta, tareas, personas, nombreDe, abierta, alAbrir, alMover, alVerEquipo }: {
  cuenta: string; tareas: TareaFila[]
  /** Quien sale aunque no tenga tareas, para poder soltarle una. */
  personas: { user_id: string }[]
  nombreDe: (u: string | null) => string; abierta: string | null
  alAbrir: (id: string) => void; alMover: (t: TareaFila, dia: string, persona: string | null) => void
  /** Si no se está viendo a todo el equipo, el botón que lo enseña. */
  alVerEquipo: (() => void) | null
}) {
  const [llevando, setLlevando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [desplegadas, setDesplegadas] = useState<Record<string, boolean>>({})
  const horariosQ = useQuery({ queryKey: ['crm', cuenta, 'horarios'], queryFn: () => leerHorarios(cuenta), staleTime: 300_000, retry: false })
  const dias = diasDelPlan()
  const conTareas = planDe(tareas, dias)
  const filas = [...conTareas, ...personas.filter((p) => !conTareas.some((x) => x.userId === p.user_id)).map((p) => VACIA(p.user_id))]
    .sort((a, b) => Number(b.userId === null) - Number(a.userId === null) || b.barras.length - a.barras.length || nombreDe(a.userId).localeCompare(nombreDe(b.userId), 'es'))

  return (
    <div className="plan-eq">
      {alVerEquipo && <p className="plan-nota">Estás viendo solo parte de las tareas. <button type="button" className="tar-enlace" onClick={alVerEquipo}>Ver el plan de todo el equipo</button></p>}
      <div className="plan-marco" data-llevando={!!llevando}>
        <div className="plan-fila plan-cabeza">
          <div className="plan-quien">Persona</div>
          <div className="plan-dias">
            {dias.map((d, i) => (
              <div key={d} data-hoy={i === 0} data-lunes={i > 0 && deDia(d).getUTCDay() === 1}>
                <span>{DIA.format(deDia(d)).replace(',', '')}</span>{(i === 0 || d.slice(0, 7) !== dias[i - 1].slice(0, 7)) && <small>{MES.format(deDia(d))}</small>}
              </div>
            ))}
          </div>
        </div>
        {filas.map((p) => {
          const clave = p.userId ?? 'nadie'
          const cabe = p.userId && horariosQ.data ? capacidadDe(p.userId, dias, horariosQ.data) : null
          const total = cabe?.reduce((s, x) => s + x, 0) ?? 0
          const pasada = !!cabe && p.previstos > total
          const resto = [...p.sinFecha, ...p.fuera]
          return (
            <section key={clave} className="plan-fila" aria-label={nombreDe(p.userId)} data-persona={clave}>
              <div className="plan-quien">
                <div className="plan-nombre">{p.userId ? <CaraDeUsuario userId={p.userId} nombre={nombreDe(p.userId)} tam={30} /> : <span className="tl-nadie" aria-hidden>?</span>}<b>{nombreDe(p.userId)}</b></div>
                {p.userId && (
                  <div className="plan-carga" data-pasada={pasada}>
                    {cabe && total > 0 && <span className="plan-barra-carga"><i style={{ width: `${Math.min(100, Math.round((100 * p.previstos) / total))}%` }} /></span>}
                    <span>{tiempo(p.previstos)}{cabe ? total > 0 ? ` de ${tiempo(total)}` : ', sin horas esos días' : ' previstas'}</span>
                  </div>
                )}
                {p.sinPrever > 0 && <small>{p.sinPrever === 1 ? '1 tarea sin tiempo previsto' : `${p.sinPrever} tareas sin tiempo previsto`}</small>}
                {resto.length > 0 && (
                  <button type="button" className="tar-enlace plan-resto" aria-expanded={!!desplegadas[clave]} onClick={() => setDesplegadas((v) => ({ ...v, [clave]: !v[clave] }))}>
                    {[p.sinFecha.length ? `${p.sinFecha.length} sin fecha` : '', p.fuera.length ? `${p.fuera.length} más adelante` : ''].filter(Boolean).join(' y ')}
                  </button>
                )}
              </div>
              <div className="plan-dias" style={{ gridTemplateRows: `repeat(${Math.max(1, p.filas)}, 32px) ${desplegadas[clave] ? 'auto' : 'minmax(0, 1fr)'}` }}>
                {dias.map((d, i) => (
                  <div key={d} className="plan-hueco" data-dia={d} data-hoy={i === 0} data-libre={cabe?.[i] === 0} data-lunes={i > 0 && deDia(d).getUTCDay() === 1} data-sobre={!!llevando && sobre === `${clave}|${d}`}
                    title={cabe?.[i] === 0 ? 'No trabaja ese día' : undefined} style={{ gridColumn: i + 1, gridRow: '1 / -1' }}
                    onDragOver={(e) => { if (llevando) { e.preventDefault(); setSobre(`${clave}|${d}`) } }}
                    onDrop={(e) => {
                      e.preventDefault()
                      const t = tareas.find((x) => x.id === llevando)
                      setLlevando(null); setSobre(null)
                      if (t) alMover(t, d, p.userId)
                    }} />
                ))}
                {p.barras.map((b) => (
                  <Barra key={b.t.id} t={b.t} abierta={abierta === b.t.id} vencida={b.vencida} sigue={b.sigue} corta={b.desde === b.hasta} alAbrir={alAbrir} alLlevar={setLlevando}
                    estilo={{ gridColumn: `${b.desde + 1} / ${b.hasta + 2}`, gridRow: b.fila + 1 }} />
                ))}
                {desplegadas[clave] && (
                  <div className="plan-sueltas" style={{ gridColumn: '1 / -1', gridRow: Math.max(1, p.filas) + 1 }}>
                    {resto.map((t) => <Barra key={t.id} t={t} abierta={abierta === t.id} alAbrir={alAbrir} alLlevar={setLlevando} />)}
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>
      {tareas.some((t) => !estaAbierta(t.estado)) && <p className="plan-nota">Las cerradas no salen en el plan: están en la lista.</p>}
    </div>
  )
}

function Barra({ t, abierta, vencida, sigue, corta, estilo, alAbrir, alLlevar }: {
  t: TareaFila; abierta: boolean; vencida?: boolean; sigue?: boolean; /** De un solo día: sin sitio para las horas, que van en el título. */ corta?: boolean; estilo?: React.CSSProperties; alAbrir: (id: string) => void; alLlevar: (id: string | null) => void
}) {
  return (
    <button type="button" className="plan-tarea tl-titulo" draggable data-estado={t.estado} data-vencida={vencida} data-sigue={sigue} data-abierta={abierta} style={estilo}
      title={`${t.titulo}${t.registro_titulo ? `, ${t.registro_titulo}` : ''}. ${t.vence_at ? `Vence ${diaHora(t.vence_at)}` : 'Sin fecha'}${t.estimado_min ? `. Previsto: ${tiempo(t.estimado_min)}` : ''}`}
      onClick={() => alAbrir(t.id)}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => alLlevar(t.id), 0) }}
      onDragEnd={() => alLlevar(null)}>
      <span>{t.titulo}</span>{t.estimado_min && !corta ? <em>{tiempo(t.estimado_min)}</em> : null}
    </button>
  )
}
