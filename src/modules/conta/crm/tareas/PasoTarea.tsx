// src/modules/conta/crm/tareas/PasoTarea.tsx
//
// TAR1/TAR2 · Un paso de la guía de una tarea, como en la maqueta: círculo para marcarlo, número, título, «Pantalla en construcción»
// si su pantalla no existe todavía, quién (caras o texto) y su fecha corta. Al pulsarlo se despliega Dónde, Quién y cuándo,
// «Salta en rojo si…» y los botones «Comentar este paso» y «Cambiar quién o cuándo» (el editor del paso). Toda acción confirma
// con contenido (regla 8) a través de `hacer`.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Trash2 } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { aCampoFecha, deCampoFecha, diaCorto, diaHora, relativoDias } from '@/modules/conta/crm/tareas/modelo'

type Hacer = (f: () => Promise<string | void>) => Promise<void>

export default function PasoTarea(props: {
  paso: api.Punto; numero: number; esSiguiente: boolean; abierto: boolean; enObra: boolean; ocupado: boolean
  nombreDe: (u: string | null) => string; hacer: Hacer
  alAbrir: () => void; alMarcar: () => void; alComentar: () => void
}) {
  const { paso: p, numero, esSiguiente, abierto, enObra, ocupado, nombreDe, hacer } = props
  const [editando, setEditando] = useState(false)
  const [f, setF] = useState({
    quien_texto: p.quien_texto ?? '', donde_texto: p.donde_texto ?? '', donde_ruta: p.donde_ruta ?? '', rojo_si: p.rojo_si ?? '',
    vence: aCampoFecha(p.vence_at), a_clientes: p.a_clientes,
  })
  const ruta = f.donde_ruta.trim()
  const rutaMala = ruta !== '' && !ruta.startsWith('/')
  const guardar = () => hacer(async () => {
    await api.cambiarPunto(p.id, {
      quien_texto: f.quien_texto.trim() || null, donde_texto: f.donde_texto.trim() || null, donde_ruta: ruta || null,
      rojo_si: f.rojo_si.trim() || null, vence_at: deCampoFecha(f.vence), a_clientes: f.a_clientes,
    })
    setEditando(false)
    return `Paso ${numero} guardado.`
  })
  const hecho = !!p.hecho_at
  const rel = p.vence_at ? relativoDias(p.vence_at) : ''
  const urgente = !hecho && !!p.vence_at && (['hoy', 'mañana', 'ayer'].includes(rel) || rel.startsWith('hace'))
  const quien = p.quien_texto ?? (p.responsable_id ? nombreDe(p.responsable_id) : null)
  return (
    <li data-hecho={hecho} data-siguiente={esSiguiente} className="tar-paso" data-prueba={`paso-${numero}`}>
      <div className="tar-paso-fila">
        <button className="tar-paso-circulo" data-hecho={hecho} data-siguiente={esSiguiente} disabled={ocupado} onClick={props.alMarcar}
          aria-label={hecho ? `Volver a abrir el paso ${numero}` : `Marcar hecho el paso ${numero}`}>{hecho && <Check size={12} strokeWidth={3} />}</button>
        <button className="tar-paso-titulo" aria-expanded={abierto} onClick={props.alAbrir}>
          <span className="tar-paso-num">{numero}</span>
          <span className="tar-paso-texto">{p.texto}</span>
          {p.a_clientes && <span className="tar-chip" title="Este paso hace llegar algo a clientes">Va a clientes</span>}
          {enObra && !hecho && <span className="tar-obra">Pantalla en construcción</span>}
        </button>
        <span className="tar-paso-quien tar-gris">
          {p.quien_texto ? <span title={p.quien_texto}>{p.quien_texto.length > 24 ? `${p.quien_texto.slice(0, 22)}…` : p.quien_texto}</span>
            : p.responsable_id ? <CaraDeUsuario userId={p.responsable_id} nombre={nombreDe(p.responsable_id)} tam={22} /> : null}
        </span>
        <span className="tar-paso-fecha" data-urgente={urgente} data-hecho={hecho}>{hecho ? 'hecho' : p.vence_at ? diaCorto(p.vence_at) : ''}</span>
      </div>
      {abierto && (
        <div className="tar-paso-detalle">
          {(p.donde_texto || p.donde_ruta) && (
            <div><div className="tar-etiqueta">Dónde</div>
              {p.donde_ruta ? <Link to={p.donde_ruta} className="tar-enlace">{p.donde_texto ?? p.donde_ruta} →</Link> : <span>{p.donde_texto}</span>}
            </div>
          )}
          {(quien || p.vence_at) && (
            <div><div className="tar-etiqueta">Quién y para cuándo</div>
              <span>{[quien, p.vence_at ? `${diaHora(p.vence_at)}${rel ? ` (${rel})` : ''}` : null].filter(Boolean).join(' · ')}</span></div>
          )}
          {p.rojo_si && <div className="tar-rojo">Salta en rojo si {p.rojo_si}</div>}
          <div className="tar-paso-botones">
            <button className="tar-boton" onClick={props.alComentar}>Comentar este paso</button>
            <button className="tar-boton" onClick={() => setEditando((v) => !v)}>Cambiar quién o cuándo</button>
          </div>
        </div>
      )}
      {abierto && editando && (
        <div className="tar-paso-editor">
          <label>Quién (texto)<input value={f.quien_texto} onChange={(e) => setF({ ...f, quien_texto: e.target.value })} placeholder="Julio y Anny" /></label>
          <label>Para cuándo<input type="datetime-local" value={f.vence} onChange={(e) => setF({ ...f, vence: e.target.value })} /></label>
          <label>Dónde (texto)<input value={f.donde_texto} onChange={(e) => setF({ ...f, donde_texto: e.target.value })} placeholder="Revisar el cobro › Pausar suscripciones" /></label>
          <label>Dónde (ruta interna)<input value={f.donde_ruta} onChange={(e) => setF({ ...f, donde_ruta: e.target.value })} placeholder="Ruta que empieza por /" aria-invalid={rutaMala} /></label>
          {rutaMala && <span className="tar-rojo">La ruta tiene que empezar por «/».</span>}
          <label>Salta en rojo si…<input value={f.rojo_si} onChange={(e) => setF({ ...f, rojo_si: e.target.value })} /></label>
          <label className="tar-check"><input type="checkbox" checked={f.a_clientes} onChange={(e) => setF({ ...f, a_clientes: e.target.checked })} /> Hace llegar algo a clientes</label>
          <div className="tar-paso-botones">
            <button className="tar-boton principal" disabled={ocupado || rutaMala} onClick={() => void guardar()}>Guardar paso</button>
            <button className="tar-boton" onClick={() => setEditando(false)}>Cancelar</button>
            <button className="tar-boton" style={{ marginLeft: 'auto' }} aria-label="Quitar punto" disabled={ocupado}
              onClick={() => void hacer(async () => { await api.quitarPunto(p.id); return `Paso ${numero} quitado.` })}><Trash2 size={13} />Quitar paso</button>
          </div>
        </div>
      )}
    </li>
  )
}
