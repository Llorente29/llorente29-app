// src/modules/conta/notificaciones/cartas/Vistas.tsx
//
// NOT5 · Las cartas pendientes por semanas (qué vence cada día) y por persona (quién lleva cuántas y cuándo). Salen todas: lo que no tiene fecha, lo
// pasado y lo de más adelante van en su propio bloque. Pulsar una la abre.
import { rutaConta } from '@/config/navegacion'
import { Link } from 'react-router-dom'
import type { Persona } from '@/modules/conta/crm/canal'
import { diaMadrid } from '@/modules/conta/certificados/modelo'
import { plazo, type Notificacion } from '../modelo'
import { diaCorto, esFinde, porPersona, semanas, type Ausencias } from '../trabajo/modelo'

interface Comun { filas: readonly Notificacion[]; ahora: Date; abrir: (id: string) => void }

const Carta = ({ n, ahora, abrir, conPlazo = false }: { n: Notificacion; ahora: Date; abrir: (id: string) => void; conPlazo?: boolean }) => {
  const p = plazo(n, ahora)
  return <button type="button" className="ntv-carta" data-prisa={p.prisa} onClick={() => abrir(n.id)}><strong>{n.cliente ?? '¿De quién es?'}</strong><small>{n.asunto}</small>{conPlazo && <small>{p.texto} · {p.detalle}</small>}</button>
}

export function Semanas({ filas, ahora, abrir }: Comun) {
  const s = semanas(filas, ahora), hoy = diaMadrid(ahora)
  const monton = (titulo: string, l: Notificacion[], prisa?: 'falta') => l.length > 0 && (
    <section className="ntv-sin" data-prisa={prisa} aria-label={titulo}><h3>{titulo} · {l.length.toLocaleString('es-ES')}</h3><div className="ntv-monton">{l.map((n) => <Carta key={n.id} n={n} ahora={ahora} abrir={abrir} conPlazo />)}</div></section>)
  return (
    <div className="ntv">
      {monton('Sin fecha o ya pasadas', s.sinFecha, 'falta')}
      <div className="ntv-mes" role="group" aria-label="Lo que vence en tres semanas">{s.dias.map((d) => (
        <div key={d.dia} className="ntv-dia" data-finde={esFinde(d.dia) ? '' : undefined} data-vacio={d.filas.length || d.dia === hoy ? undefined : ''}>
          <h3 data-hoy={d.dia === hoy ? '' : undefined}>{diaCorto(d.dia)}{d.dia === hoy ? ' · Hoy' : ''}</h3>
          {d.filas.map((n) => <Carta key={n.id} n={n} ahora={ahora} abrir={abrir} />)}
        </div>))}</div>
      {monton('Más adelante', s.despues)}
    </div>
  )
}

export function Personas({ filas, ahora, abrir, personas, fuera }: Comun & { personas: readonly Persona[]; fuera: Ausencias }) {
  const falta = (id: string | null) => { const a = id ? fuera.get(id) : undefined; return a ? <small className={a.cubre ? undefined : 'nbz-falta'}>{a.texto}. {a.cubre ? `Le cubre ${personas.find((x) => x.user_id === a.cubre)?.nombre ?? 'su suplente'}.` : 'Nadie le cubre.'}</small> : null }
  const todas = porPersona(filas, personas, ahora), libres = todas.filter((p) => !p.total)
  const columna = (titulo: string, l: Notificacion[]) => <div data-vacio={l.length ? undefined : ''}><h3 className="ntv-solo-movil">{titulo}</h3>{l.map((n) => <Carta key={n.id} n={n} ahora={ahora} abrir={abrir} conPlazo />)}</div>
  return (
    <div className="ntv ntv-personas" role="group" aria-label="Cartas por persona">
      <div className="ntv-fila ntv-cabeza"><h3>Quién</h3><h3>Ya, o esta semana</h3><h3>La semana que viene</h3><h3>Más adelante</h3></div>
      {todas.filter((p) => p.total).map((p) => (
        <section key={p.id ?? 'nadie'} className="ntv-fila" aria-label={p.nombre}>
          <div><span className="nbz-dos"><strong className={p.id ? undefined : 'nbz-falta'}>{p.nombre}</strong><small><Link to={rutaConta(`despacho/notificaciones?ver=pendientes&de=${p.id ?? 'nadie'}`)}>{p.total === 1 ? '1 carta' : `${p.total.toLocaleString('es-ES')} cartas`}</Link></small>{falta(p.id)}</span></div>
          {columna('Ya, o esta semana', p.ya)}{columna('La semana que viene', p.esta)}{columna('Más adelante', p.despues)}
        </section>))}
      <p className="nbz-nota">¿Se va alguien? Pon su ausencia y su suplente, y sus cartas y sus avisos le llegarán también a quien le cubra. <Link to={rutaConta('crm/equipo?pestana=horarios')}>Poner una ausencia</Link></p>
      {libres.length > 0 && <p className="nbz-nota">No llevan ninguna: {libres.map((p) => p.nombre).join(', ')}.</p>}
    </div>
  )
}
