// src/modules/conta/crm/tareas/PanelTarea.tsx
//
// TAR3 · Una tarea abierta AL LADO de la lista, sin perderla: lo que más se usa (marcarla hecha, la fecha, la persona, el
// estado, sus pasos y su conversación). Todo lo demás (campos, archivos, subtareas, la lista de cobranza…) sigue en la
// ficha entera, a un clic. Cada cambio dice en pantalla lo que ha pasado (regla 8).
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Lock, Maximize2, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { cobranzaDeTarea } from '@/modules/conta/crm/cobranza/api'
import { enPausaPorImpago } from '@/modules/conta/crm/suspension/motivo'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import ChatDeLaTarea from '@/modules/conta/crm/tareas/ChatDeLaTarea'
import { MiRecordatorio, Repeticion } from '@/modules/conta/crm/tareas/Vuelve'
import TareaCreadaSola from '@/modules/conta/crm/tareas/TareaCreadaSola'
import { esAutomatica } from '@/modules/conta/crm/tareas/automatica'
import { BotonEstado, BotonFecha, BotonPersona, type AbrirCelda, type TareaCorta } from '@/modules/conta/crm/tareas/celdas'
import ProponerPasos from '@/modules/conta/crm/tareas/ia/ProponerPasos'
import ResumenIa from '@/modules/conta/crm/tareas/ia/ResumenIa'
import { Anadir } from '@/modules/conta/crm/tareas/piezasTarea'
import { diaCorto, estaAbierta, nombreEstado, pasosNumerados, type EstadoTarea } from '@/modules/conta/crm/tareas/modelo'

export default function PanelTarea({ cuenta, id, yo, cartera, personas, nombreDe, ocupado, hacer, alMarcar, abrirCelda, alAbrirEntera, alCerrar }: {
  cuenta: string; id: string; yo: string | null; cartera: string | null; personas: PersonaChat[]; nombreDe: (u: string | null) => string; ocupado: boolean
  /** Hace algo, dice la frase que devuelva (con «Deshacer» si la trae) y vuelve a leer las tareas. */
  hacer: (f: () => Promise<string | { texto: string; deshacer: () => Promise<string> } | void>) => Promise<void>
  alMarcar: (t: TareaCorta) => void; abrirCelda: AbrirCelda; alAbrirEntera: () => void; alCerrar: () => void
}) {
  // Las mismas consultas que la ficha entera: comparten caché.
  const tareaQ = useQuery({ queryKey: ['crm', 'tareas', 'una', id], queryFn: () => api.leerTarea(id) })
  const puntosQ = useQuery({ queryKey: ['crm', 'tareas', 'puntos', id], queryFn: () => api.leerPuntos(id) })
  const gentesQ = useQuery({ queryKey: ['crm', 'tareas', 'personas', id], queryFn: () => api.leerPersonas(id) })
  const depsQ = useQuery({ queryKey: ['crm', 'tareas', 'deps', id], queryFn: () => api.leerDependencias(id) })
  // La misma que lee la conversación, para saber cuántos mensajes hay.
  const charlaQ = useQuery({ queryKey: ['crm', 'comentarios', 'tarea', id], queryFn: () => api.leerComentarios('tarea', id) })
  const cobranzaQ = useQuery({ queryKey: ['crm', 'cobranza', 'mes', id], queryFn: () => cobranzaDeTarea(id) })
  const registro = tareaQ.data?.registro_id ?? null
  const fichaQ = useQuery({ queryKey: ['crm', 'tareas', 'ficha-titulo', registro], queryFn: () => api.leerTituloFicha(registro!), enabled: !!registro, staleTime: 300_000 })
  const pasos = useMemo(() => pasosNumerados(puntosQ.data ?? []), [puntosQ.data])

  const t = tareaQ.data
  const cerrar = <button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar el panel" onClick={alCerrar}><X size={16} /></button>
  if (!t) {
    return (
      <aside className="tp" role="region" aria-label="Tarea al lado">
        <header className="tp-cabeza"><p className="tar-gris">{tareaQ.isPending ? 'Cargando la tarea…' : (tareaQ.error as Error | null)?.message ?? 'Esta tarea no existe o no la puedes ver.'}</p>{cerrar}</header>
      </aside>
    )
  }

  const estado: EstadoTarea = t.estado ?? (t.hecha_at ? 'hecha' : t.archivado_at ? 'cancelada' : 'pendiente')
  const corta: TareaCorta = { ...t, estado, repetir: t.repetir ?? null }
  const hechos = pasos.filter((p) => p.hecho_at).length
  const esperan = (depsQ.data ?? []).filter((d) => estaAbierta(d.estado))
  const avisadas = [...new Set([t.responsable_id, t.creada_por, ...(gentesQ.data ?? []).map((g) => g.user_id)].filter((u): u is string => !!u && u !== yo))].map(nombreDe)

  const marcarPaso = (p: (typeof pasos)[number]) => hacer(async () => {
    await api.marcarPaso(p.id, !p.hecho_at)
    if (p.hecho_at) return `Paso ${p.numero} abierto otra vez.`
    return {
      texto: `Paso ${p.numero} hecho.${avisadas.length ? ` Se avisa a ${avisadas.join(', ')}.` : ''}`,
      deshacer: async () => { await api.marcarPaso(p.id, false); return `Paso ${p.numero} abierto otra vez.` },
    }
  })

  return (
    <aside className="tp" role="region" aria-label="Tarea al lado">
      <header className="tp-cabeza">
        <textarea className="tar-titulo-campo" rows={1} defaultValue={t.titulo} key={`${t.id}-${t.titulo}`} aria-label="Título de la tarea"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.titulo) void hacer(async () => { await api.cambiarTarea(id, { titulo: v }); return 'Título cambiado.' }) }} />
        {cerrar}
      </header>
      <div className="tp-botones">
        <button type="button" className={`tar-boton${estaAbierta(estado) ? ' principal' : ''}`} disabled={ocupado} onClick={() => alMarcar(corta)}><Check size={14} aria-hidden />{estaAbierta(estado) ? 'Marcar hecha' : 'Reabrir'}</button>
        <button type="button" className="tar-boton" onClick={alAbrirEntera}><Maximize2 size={13} aria-hidden />Abrir entera</button>
      </div>

      <div className="tp-datos">
        {estado === 'revision' && t.creada_por === yo && (
          <div className="tar-aviso" data-tono="accion"><span>{nombreDe(t.responsable_id)} la ha terminado y espera tu visto bueno.</span>
            <button type="button" className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { await api.revisarTarea(id, true); return 'Aceptada: la tarea queda hecha.' })}>Aceptar</button></div>
        )}
        {esperan.length > 0 && <div className="tar-aviso" data-tono="duda"><Lock size={14} aria-hidden /><span>Espera a que se haga: {esperan.map((d) => d.titulo).join(', ')}.</span></div>}
        {enPausaPorImpago({ estado, esperando_motivo: t.esperando_motivo }) && <div className="tar-aviso" data-tono="duda">En pausa por impago: vuelve sola cuando el cliente pague lo vencido.</div>}
        {cobranzaQ.data && <div className="tar-aviso" data-tono="accion"><span>Los clientes que deben están en la tarea entera.</span><button type="button" className="tar-boton" onClick={alAbrirEntera}>Ver la lista</button></div>}
        {esAutomatica(t) && <TareaCreadaSola t={t} personas={personas} ocupado={ocupado} abierta={estaAbierta(estado)} hacer={hacer} />}

        <dl className="tp-hechos">
          <dt>Cuándo</dt><dd><BotonFecha t={corta} abrir={abrirCelda} /></dd>
          <dt>La lleva</dt><dd><BotonPersona t={{ ...corta, cartera_responsable: cartera }} yo={yo} nombreDe={nombreDe} abrir={abrirCelda} /></dd>
          <dt>Estado</dt><dd><BotonEstado t={corta} abrir={abrirCelda} /></dd>
          {estaAbierta(estado) && <>
            <dt>Se repite</dt><dd><Repeticion t={t} ocupado={ocupado} hacer={hacer} /></dd>
            <dt>Recordármelo</dt><dd><MiRecordatorio cuenta={cuenta} t={t} ocupado={ocupado} hacer={hacer} /></dd>
          </>}
          {registro && <><dt>Cliente</dt><dd><a className="tar-enlace" href={`/conta/crm?ficha=${registro}`}>{fichaQ.data ?? 'Ver la ficha'}</a></dd></>}
          {t.creada_por && <><dt>La encargó</dt><dd>{t.creada_por === yo ? 'Tú' : nombreDe(t.creada_por)}</dd></>}
        </dl>
        {t.detalle && <p className="tp-detalle">{t.detalle}</p>}

        <section aria-label="Pasos">
          <h3>Pasos{pasos.length > 0 && <span className="tar-num">{hechos} de {pasos.length}</span>}</h3>
          {puntosQ.isError && <p className="tar-error" role="alert">{(puntosQ.error as Error).message}</p>}
          {pasos.map((p) => (
            <button key={p.id} type="button" className="tp-paso" data-hecho={!!p.hecho_at} aria-pressed={!!p.hecho_at} disabled={ocupado} onClick={() => void marcarPaso(p)}>
              <span className="tl-circulo" data-hecha={!!p.hecho_at}><Check size={12} strokeWidth={3} aria-hidden /></span><span>{p.texto}</span>
              {(p.quien_texto || p.responsable_id || p.vence_at) && <em>{[p.quien_texto ?? (p.responsable_id ? nombreDe(p.responsable_id) : ''), diaCorto(p.vence_at)].filter(Boolean).join(' · ')}</em>}
            </button>
          ))}
          <Anadir placeholder="Añadir un paso y pulsar Intro" alAnadir={(texto) => hacer(async () => {
            await api.ponerPunto(cuenta, id, texto, Math.max(0, ...(puntosQ.data ?? []).map((p) => p.orden)) + 1)
            return `Paso añadido: ${texto}.`
          })} />
          {estaAbierta(estado) && <ProponerPasos cuenta={cuenta} tarea={id} orden={Math.max(0, ...(puntosQ.data ?? []).map((p) => p.orden)) + 1} sinTiempo={t.estimado_min == null} ocupado={ocupado} hacer={hacer} />}
        </section>
      </div>
      <section className="tp-chat" aria-label={`Conversación de la tarea (${nombreEstado(estado)})`}>
        <h3>Conversación</h3>
        <ResumenIa cuenta={cuenta} tarea={id} charla={charlaQ.data ?? []} />
        <div><ChatDeLaTarea cuenta={cuenta} t={t} personas={personas} yo={yo} /></div>
      </section>
    </aside>
  )
}
