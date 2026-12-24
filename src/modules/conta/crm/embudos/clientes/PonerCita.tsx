// src/modules/conta/crm/embudos/clientes/PonerCita.tsx
//
// EMB11 · Poner una cita con un cliente, o cambiar y anular una que ya está. Si esa persona está ocupada se dice en qué, y se puede poner igual.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { diaMadrid } from '@/modules/conta/crm/tareas/modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { diaLargo, horaMadrid, momento, SITIOS, type Cita, type Sitio } from './citas'

const DURAN = [15, 20, 30, 45, 60, 90, 120]

export default function PonerCita({ cuenta, cita, ficha, dia, hora, yo, personas, hacer, ocupado, cerrar, alAcabar, abrirFicha }: {
  cuenta: string; cita?: Cita; ficha?: { id: string; nombre: string; responsableId: string | null }; dia?: string; hora?: string; yo: string | null; personas: PersonaChat[]
  hacer: Hacer; ocupado: boolean; cerrar: () => void; alAcabar: () => Promise<unknown>; abrirFicha?: (id: string) => void
}) {
  const duraba = cita ? Math.round((Date.parse(cita.hasta) - Date.parse(cita.desde)) / 60_000) : 30
  const [v, setV] = useState({
    titulo: cita?.titulo ?? ficha?.nombre ?? '', dia: cita ? diaMadrid(new Date(cita.desde)) : dia ?? '', hora: cita ? horaMadrid(cita.desde) : hora ?? '10:00', minutos: duraba,
    user: cita?.user_id ?? ficha?.responsableId ?? yo ?? '', sitio: (cita?.sitio ?? 'llamada') as Sitio, donde: cita?.donde ?? '', nota: cita?.nota ?? '',
  })
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [anulando, setAnulando] = useState(false)
  const [avisar, setAvisar] = useState(!!cita?.agenda && !!cita.correo)
  const puedeAvisar = !!cita?.agenda && !!cita.correo, sitio = SITIOS.find((s) => s.clave === v.sitio)!
  const poner = (c: Partial<typeof v>) => { setV({ ...v, ...c }); setOcupada(null); setAviso(null) }
  const acabar = (ok: boolean) => { if (ok) { void alAcabar(); cerrar() } }

  const guardar = (encima: boolean) => {
    if (!v.titulo.trim()) return setAviso('Escribe con quién es la cita.')
    if (!v.dia || !v.hora) return setAviso('Elige el día y la hora.')
    let quieta: string | null = null
    void hacer(async () => {
      const r = await api.guardarCita(cuenta, {
        id: cita?.id, registro_id: ficha?.id, user_id: v.user || null, desde: momento(v.dia, v.hora), minutos: v.minutos, titulo: v.titulo.trim(), sitio: v.sitio, donde: v.sitio === 'llamada' ? null : v.donde.trim() || null,
        nota: v.nota.trim() || null, encima, avisar: puedeAvisar && avisar,
      })
      if ('ocupada' in r) { quieta = r.ocupada; return }
      return `Cita con ${v.titulo.trim()}, el ${diaLargo(v.dia)} a las ${v.hora}.${puedeAvisar && avisar ? (r.correo ? ' Se lo hemos dicho por correo.' : ' El correo no ha podido salir: díselo tú.') : ''}`
    }).then((ok) => { if (quieta) setOcupada(quieta); else acabar(ok) })
  }
  const anular = () => void hacer(async () => {
    const r = await api.guardarCita(cuenta, { id: cita!.id, anular: true, avisar: puedeAvisar && avisar })
    return `Cita con ${cita!.titulo} anulada.${puedeAvisar && avisar ? ('correo' in r && r.correo ? ' Se lo hemos dicho por correo.' : ' El correo no ha podido salir: díselo tú.') : ''}`
  }).then(acabar)

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn ped" role="dialog" aria-modal="true" aria-label={cita ? 'Cita' : 'Poner una cita'} onSubmit={(e) => { e.preventDefault(); if (!ocupado) guardar(false) }}>
        <header><h2>{cita ? cita.titulo : ficha ? `Cita con ${ficha.nombre}` : 'Nueva cita'}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar" onClick={cerrar}><X size={16} /></button></header>
        {cita && <p className="tar-gris">{[cita.origen === 'cliente' ? `La ha reservado el cliente${cita.agenda ? ` en «${cita.agenda}»` : ''}` : 'La puso el despacho', cita.telefono, cita.correo].filter(Boolean).join(' · ')}{cita.registro_id && abrirFicha && <> · <button type="button" className="tar-enlace" onClick={() => abrirFicha(cita.registro_id!)}>Abrir su ficha</button></>}</p>}
        {!ficha && !cita && <label className="tn-campo"><span>Con quién</span><input className="tar-input" autoFocus value={v.titulo} maxLength={200} onChange={(e) => poner({ titulo: e.target.value })} /></label>}
        <div className="tn-dos"><label className="tn-campo"><span>Día</span><input className="tar-input" type="date" value={v.dia} min={cita ? undefined : diaMadrid(new Date())} onChange={(e) => poner({ dia: e.target.value })} /></label>
          <label className="tn-campo"><span>Hora</span><input className="tar-input" type="time" step={300} value={v.hora} onChange={(e) => poner({ hora: e.target.value })} /></label></div>
        <div className="tn-dos"><label className="tn-campo"><span>Dura</span><select className="tar-select" value={v.minutos} onChange={(e) => poner({ minutos: Number(e.target.value) })}>{[...new Set([...DURAN, duraba])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : `${String(m / 60).replace('.', ',')} horas`}</option>)}</select></label>
          <label className="tn-campo"><span>Con</span><select className="tar-select" value={v.user} onChange={(e) => poner({ user: e.target.value })}>{personas.map((x) => <option key={x.user_id} value={x.user_id}>{x.user_id === yo ? 'Conmigo' : x.nombre}</option>)}</select></label></div>
        <label className="tn-campo"><span>Dónde</span><select className="tar-select" value={v.sitio} onChange={(e) => poner({ sitio: e.target.value as Sitio })}>{SITIOS.map((s) => <option key={s.clave} value={s.clave}>{s.nombre}</option>)}</select></label>
        {sitio.donde && <label className="tn-campo"><span>{sitio.donde}</span><input className="tar-input" value={v.donde} maxLength={300} onChange={(e) => poner({ donde: e.target.value })} /></label>}
        <label className="tn-campo"><span>Nota</span><textarea className="tar-input pre-texto" rows={2} maxLength={1000} value={v.nota} onChange={(e) => poner({ nota: e.target.value })} /></label>
        {puedeAvisar && <label className="ede-visto"><input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />Decírselo por correo</label>}
        {aviso && <p className="tar-error" role="alert">{aviso}</p>}
        {ocupada && <div className="tar-aviso" data-tono="duda" role="alert"><span>{ocupada}.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={() => guardar(true)}>Ponerla igualmente</button></div>}
        <footer>{cita && (anulando ? <><button type="button" className="tar-boton" disabled={ocupado} onClick={anular}>Sí, anularla</button><button type="button" className="tar-boton" onClick={() => setAnulando(false)}>No</button></>
          : <button type="button" className="tar-boton" onClick={() => setAnulando(true)}>Anular la cita</button>)}
          <button type="submit" className="tar-boton principal" disabled={ocupado}>{cita ? 'Guardar cambios' : 'Poner la cita'}</button></footer>
      </form>
    </div>
  )
}
