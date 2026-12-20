// src/modules/conta/crm/tareas/PasoTarea.tsx
//
// TAR1 · Un paso de la lista de verificación de una tarea, con sus datos: quién, dónde, para cuándo y «salta en rojo si».
// Pulsar «Cambiar quién o cuándo» abre el editor del paso. Toda acción confirma con contenido (regla 8) a través de `hacer`.
import { useState } from 'react'
import { CheckCircle2, Circle, Pencil, Trash2 } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { aCampoFecha, deCampoFecha, relativoDias } from '@/modules/conta/crm/tareas/modelo'

type Hacer = (f: () => Promise<string | void>) => Promise<void>

export default function PasoTarea(props: {
  paso: api.Punto; numero: number; ocupado: boolean; nombreDe: (u: string | null) => string; hacer: Hacer
}) {
  const { paso: p, numero, ocupado, nombreDe, hacer } = props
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
  const cuando = p.vence_at ? relativoDias(p.vence_at) : ''
  return (
    <li data-hecho={!!p.hecho_at} className="tar-paso">
      <div className="tar-paso-fila">
        <button className="tar-circulo" aria-label={p.hecho_at ? 'Marcar como no hecho' : 'Marcar como hecho'} disabled={ocupado}
          onClick={() => void hacer(async () => { await api.cambiarPunto(p.id, { hecho_at: p.hecho_at ? null : new Date().toISOString() }) })}>
          {p.hecho_at ? <CheckCircle2 size={16} /> : <Circle size={16} />}
        </button>
        <span>{numero} · {p.texto}</span>
        {p.a_clientes && <span className="tar-chip" title="Este paso hace llegar algo a clientes">Va a clientes</span>}
        {p.responsable_id && !p.quien_texto && <span className="tar-gris tar-persona-cara"><CaraDeUsuario userId={p.responsable_id} nombre={nombreDe(p.responsable_id)} tam={16} />{nombreDe(p.responsable_id)}</span>}
        <button className="tar-icono" aria-label="Cambiar quién o cuándo" title="Cambiar quién o cuándo" onClick={() => setEditando((v) => !v)}><Pencil size={13} /></button>
        <button className="tar-icono" aria-label="Quitar punto" onClick={() => void hacer(async () => { await api.quitarPunto(p.id) })}><Trash2 size={13} /></button>
      </div>
      {(p.quien_texto || p.donde_texto || p.vence_at || p.rojo_si) && (
        <div className="tar-paso-datos tar-gris">
          {p.quien_texto && <span><b>Quién:</b> {p.quien_texto}</span>}
          {p.vence_at && <span><b>Para:</b> {new Date(p.vence_at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {cuando}</span>}
          {p.donde_texto && <span><b>Dónde:</b> {p.donde_ruta ? <a href={p.donde_ruta}>{p.donde_texto}</a> : p.donde_texto}</span>}
          {p.rojo_si && <span className="tar-rojo">Salta en rojo si {p.rojo_si}</span>}
        </div>
      )}
      {editando && (
        <div className="tar-paso-editor">
          <label>Quién (texto)<input value={f.quien_texto} onChange={(e) => setF({ ...f, quien_texto: e.target.value })} placeholder="Julio y Anny" /></label>
          <label>Para cuándo<input type="datetime-local" value={f.vence} onChange={(e) => setF({ ...f, vence: e.target.value })} /></label>
          <label>Dónde (texto)<input value={f.donde_texto} onChange={(e) => setF({ ...f, donde_texto: e.target.value })} placeholder="Revisar el cobro › Pausar suscripciones" /></label>
          <label>Dónde (ruta interna)<input value={f.donde_ruta} onChange={(e) => setF({ ...f, donde_ruta: e.target.value })} placeholder="Ruta que empieza por /" aria-invalid={rutaMala} /></label>
          {rutaMala && <span className="tar-rojo">La ruta tiene que empezar por «/».</span>}
          <label>Salta en rojo si…<input value={f.rojo_si} onChange={(e) => setF({ ...f, rojo_si: e.target.value })} /></label>
          <label className="tar-check"><input type="checkbox" checked={f.a_clientes} onChange={(e) => setF({ ...f, a_clientes: e.target.checked })} /> Hace llegar algo a clientes</label>
          <div><button className="tar-boton" disabled={ocupado || rutaMala} onClick={() => void guardar()}>Guardar paso</button>{' '}
            <button className="tar-boton tar-secundario" onClick={() => setEditando(false)}>Cancelar</button></div>
        </div>
      )}
    </li>
  )
}
