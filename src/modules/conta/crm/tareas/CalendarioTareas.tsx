// src/modules/conta/crm/tareas/CalendarioTareas.tsx
//
// CRM05 · Las tareas del mes: arrastrar una a otro día le cambia la fecha (conserva su hora), y las que no tienen fecha
// esperan al lado para ponérsela. (TAR3: sale de TareasPage tal cual.)
import { useMemo, type DragEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { diaMadrid, estaAbierta, plazo, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export default function CalendarioTareas({ mes, setMes, dias, tareas, sinFecha, alAbrir, alMover }: {
  mes: { anio: number; mes: number }; setMes: (m: { anio: number; mes: number }) => void; dias: { dia: string; delMes: boolean }[]
  tareas: TareaFila[]; sinFecha: TareaFila[]; alAbrir: (id: string) => void; alMover: (t: TareaFila, dia: string) => void
}) {
  const hoy = diaMadrid(new Date())
  const porDia = useMemo(() => {
    const m = new Map<string, TareaFila[]>()
    for (const t of tareas) {
      const cuando = t.vence_at ?? t.empieza_at
      if (!cuando) continue
      const d = diaMadrid(new Date(cuando))
      m.set(d, [...(m.get(d) ?? []), t])
    }
    return m
  }, [tareas])
  const todas = [...tareas, ...sinFecha]
  const mover = (paso: number) => {
    const total = mes.anio * 12 + (mes.mes - 1) + paso
    setMes({ anio: Math.floor(total / 12), mes: (total % 12) + 1 })
  }
  const soltar = (e: DragEvent, dia: string) => {
    e.preventDefault()
    const t = todas.find((x) => x.id === e.dataTransfer.getData('text/plain'))
    if (t) alMover(t, dia)
  }
  return (
    <div className="tar-calendario-marco">
      <div className="tar-calendario">
        <div className="tar-cal-cabecera">
          <button className="tar-icono" onClick={() => mover(-1)} aria-label="Mes anterior"><ChevronLeft size={16} /></button>
          <h2>{MESES[mes.mes - 1]} de {mes.anio}</h2>
          <button className="tar-icono" onClick={() => mover(1)} aria-label="Mes siguiente"><ChevronRight size={16} /></button>
        </div>
        <div className="tar-cal-rejilla">
          {['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => <div key={d} className="tar-cal-dia-nombre">{d}</div>)}
          {dias.map((d) => (
            <div key={d.dia} className="tar-cal-dia" data-fuera={!d.delMes} data-hoy={d.dia === hoy}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, d.dia)}>
              <span className="tar-cal-num">{Number(d.dia.slice(8))}</span>
              {(porDia.get(d.dia) ?? []).slice(0, 4).map((t) => (
                <button key={t.id} className="tar-cal-tarea" data-cerrada={!estaAbierta(t.estado)} data-plazo={plazo(t)} draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => alAbrir(t.id)} title={t.titulo}>{t.titulo}</button>
              ))}
              {(porDia.get(d.dia)?.length ?? 0) > 4 && <span className="tar-gris">y {porDia.get(d.dia)!.length - 4} más</span>}
            </div>
          ))}
        </div>
      </div>
      <aside className="tar-sin-fecha">
        <h2>Sin fecha <span className="tar-gris">{sinFecha.length}</span></h2>
        <p className="tar-gris">Arrástralas a un día para ponerles fecha.</p>
        {sinFecha.map((t) => (
          <button key={t.id} className="tar-cal-tarea" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => alAbrir(t.id)}>{t.titulo}</button>
        ))}
      </aside>
    </div>
  )
}
