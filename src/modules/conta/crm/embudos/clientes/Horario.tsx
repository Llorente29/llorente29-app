// src/modules/conta/crm/embudos/clientes/Horario.tsx
//
// EMB11 y CHW1 · Las horas de cada día de la semana, con hasta tres ratos: las usan las agendas y el chat de la web.
import { X } from 'lucide-react'
import { DIAS, type Tramo } from './citas'

export default function Horario({ horario, alCambiar }: { horario: Tramo[]; alCambiar: (h: Tramo[]) => void }) {
  const tramo = (t: Tramo, c: Partial<Tramo> | null) => alCambiar(c ? horario.map((x) => (x === t ? { ...x, ...c } : x)) : horario.filter((x) => x !== t))
  return (
    <ul className="cit-horario">{DIAS.map((n, i) => {
      const suyos = horario.filter((t) => t.dia === i + 1)
      return <li key={n}><b>{n}</b><div>{suyos.map((t, j) => <span key={j}><input className="tar-input" type="time" step={300} aria-label={`${n}, desde`} value={t.desde} onChange={(e) => tramo(t, { desde: e.target.value })} /> a <input className="tar-input" type="time" step={300} aria-label={`${n}, hasta`} value={t.hasta} onChange={(e) => tramo(t, { hasta: e.target.value })} />
        <button type="button" className="tar-icono" aria-label={`Quitar ese rato del ${n}`} title="Quitar" onClick={() => tramo(t, null)}><X size={14} /></button></span>)}
        {suyos.length < 3 && <button type="button" className="tar-enlace" onClick={() => alCambiar([...horario, suyos.length ? { dia: i + 1, desde: '16:00', hasta: '18:00' } : { dia: i + 1, desde: '09:30', hasta: '14:00' }])}>{suyos.length ? 'Otro rato' : 'Abrir'}</button>}</div></li>
    })}</ul>
  )
}
