// src/modules/conta/crm/embudos/clientes/CalendarioClientes.tsx
//
// EMB2 · «Clientes nuevos» en el mes: cada uno, en el día de lo siguiente que toca con él. Arrastrarlo a otro día cambia la
// fecha de esa tarea; quien no tiene nada previsto espera al lado, y al soltarlo en un día se le crea.
import { useState, type DragEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { diaMadrid, diasDelMes } from '@/modules/conta/crm/tareas/modelo'
import { porDiaClientes, todosClientes, type ColumnaClientes, type TarjetaCliente } from './modelo'
import type { AbrirCliente } from './piezas'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const POR_DIA = 3

export default function CalendarioClientes({ cols, abrir, alDia }: { cols: ColumnaClientes[]; abrir: AbrirCliente; alDia: (t: TarjetaCliente, dia: string) => void }) {
  const hoy = diaMadrid(new Date())
  const [mes, setMes] = useState(() => ({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) }))
  const [enteros, setEnteros] = useState<ReadonlySet<string>>(new Set())
  const porDia = porDiaClientes(cols)
  const sinDia = todosClientes(cols).filter((t) => !t.paso.cierre && t.tarea !== undefined && !t.tarea?.vence)
  const mover = (n: number) => { const total = mes.anio * 12 + mes.mes - 1 + n; setMes({ anio: Math.floor(total / 12), mes: (total % 12) + 1 }) }
  const soltar = (e: DragEvent, dia: string) => {
    e.preventDefault()
    const t = todosClientes(cols).find((x) => x.id === e.dataTransfer.getData('text/plain'))
    if (t && !(porDia.get(dia) ?? []).includes(t)) alDia(t, dia)
  }
  const ficha = (t: TarjetaCliente) => (
    <button key={t.id} type="button" className="tar-cal-tarea cln-cal" data-plazo={t.tarea?.plazo} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => abrir(t.id)}
      title={`${t.nombre}: ${t.tarea?.titulo ?? 'sin nada previsto'}`}><b>{t.nombre}</b><span>{t.tarea?.titulo ?? 'Sin nada previsto'}</span></button>
  )
  return (
    <div className="tar-calendario-marco">
      <div className="tar-calendario">
        <div className="tar-cal-cabecera">
          <button type="button" className="tar-icono" onClick={() => mover(-1)} aria-label="Mes anterior"><ChevronLeft size={16} /></button>
          <h2>{MESES[mes.mes - 1]} de {mes.anio}</h2>
          <button type="button" className="tar-icono" onClick={() => mover(1)} aria-label="Mes siguiente"><ChevronRight size={16} /></button>
        </div>
        <div className="tar-cal-rejilla">
          {['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => <div key={d} className="tar-cal-dia-nombre">{d}</div>)}
          {diasDelMes(mes.anio, mes.mes).map((d) => {
            const suyos = porDia.get(d.dia) ?? []
            const pintados = enteros.has(d.dia) ? suyos : suyos.slice(0, POR_DIA)
            return (
              <div key={d.dia} className="tar-cal-dia" data-dia={d.dia} data-fuera={!d.delMes} data-hoy={d.dia === hoy} onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, d.dia)}>
                <span className="tar-cal-num">{Number(d.dia.slice(8))}</span>
                {pintados.map(ficha)}
                {pintados.length < suyos.length && <button type="button" className="tar-enlace" onClick={() => setEnteros((s) => new Set([...s, d.dia]))}>y {suyos.length - pintados.length} más</button>}
              </div>
            )
          })}
        </div>
      </div>
      <aside className="tar-sin-fecha">
        <h2>Sin día <span className="tar-gris">{sinDia.length}</span></h2>
        <p className="tar-gris">Arrástralos a un día para que no se queden olvidados.</p>
        {sinDia.map(ficha)}
      </aside>
    </div>
  )
}
