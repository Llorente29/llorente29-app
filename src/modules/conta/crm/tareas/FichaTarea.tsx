// src/modules/conta/crm/tareas/FichaTarea.tsx
//
// TAR2 · La ficha de una tarea en el escritorio (maqueta aprobada 20/12). Una página a dos columnas: a la izquierda lo de la tarea
// y a la derecha su conversación, siempre al lado y pegada a la derecha (580 px como mucho), con la caja de escribir fija.
//   · Barra: migas, «Tarea N de M en esta vista» con anterior y siguiente, Seguir, Copiar enlace y cerrar.
//   · Cabecera: chips, título, detalle y la fila de hechos (estado, responsable, ayudan, termina, cliente) + «Más campos».
//   · «Ahora toca» (el siguiente paso, con quién, cuándo, dónde y «salta en rojo si») y el botón «Marcar paso N hecho»;
//     sin pasos, «Marcar hecha». Con todos hechos, la banda verde y «Cerrar la tarea».
//   · Progreso en el tiempo y los pasos por fase (la fase que va a clientes lo dice).
//   · Conversación (mensajes y pasos hechos) y «Todo lo que pasó». «Comentar este paso» ata el mensaje a ese paso.
//   · «Más campos» guarda lo que la maqueta no enseña de entrada: empieza, estimado, prioridad, etiquetas, aprobación, «esperando a…»,
//     cronómetro, dependencias, personas… No se pierde ninguno de los campos de antes.
// Cada cambio dice en pantalla lo que ha pasado (regla 8); marcar un paso ofrece Deshacer.
import { TrabajoExtraDeTarea } from '@/modules/conta/crm/clientes/ficha/TrabajoExtraFuera'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellRing, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Link2, Lock, MoreHorizontal, Paperclip, Pause, Play, Trash2, Users, X, Ban } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { enPausaPorImpago } from '@/modules/conta/crm/suspension/motivo'
import '@/modules/conta/crm/suspension/suspension.css'
import { type PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import {
  aCampoFecha, agruparPorFase, deCampoFecha, diaHora, diaMadrid, ESTADOS, estaAbierta, hitosDe, nombreEstado, pasosNumerados, PRIORIDADES,
  progreso, relativoDias, resumenPlazo, rutaExiste, siguientePaso, tiempo, type EstadoTarea,
} from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import PasoTarea from '@/modules/conta/crm/tareas/PasoTarea'
import ChatDeLaTarea from '@/modules/conta/crm/tareas/ChatDeLaTarea'
import { MiRecordatorio, Repeticion } from '@/modules/conta/crm/tareas/Vuelve'
import TareaCreadaSola from '@/modules/conta/crm/tareas/TareaCreadaSola'
import { esAutomatica } from '@/modules/conta/crm/tareas/automatica'
import CobranzaTarea from '@/modules/conta/crm/cobranza/CobranzaTarea'
import { Anadir, BuscarTarea, PonerPersona, Seccion, SubirArchivo } from '@/modules/conta/crm/tareas/piezasTarea'
import { TODAS_LAS_PANTALLAS } from '@/modules/conta/mapa/vistas'

export type Decir = (ok: boolean, texto: string, deshacer?: () => void) => void

/** Las rutas del mapa de pantallas (relativas al módulo): con ellas se sabe si «Dónde» de un paso ya existe. */
const RUTAS_DEL_MAPA: readonly string[] = TODAS_LAS_PANTALLAS.filter((p) => p.tipo !== 'apagado' && p.ruta).map((p) => p.ruta!.split('?')[0])

const TINTA_ESTADO: Record<EstadoTarea, string> = {
  pendiente: 'gris', en_curso: 'azul', esperando: 'ambar', revision: 'violeta', hecha: 'verde', cancelada: 'gris',
}

export default function FichaTarea(props: {
  cuenta: string; id: string; yo: string | null; personas: PersonaChat[]; decir: Decir
  cronometro: { tarea_id: string; inicio_at: string } | null
  vecinas: string[]; alCerrar: () => void; alAbrir: (id: string) => void; alMisAvisos: () => void
}) {
  const { cuenta, id, yo, personas, decir, cronometro, vecinas, alCerrar, alAbrir } = props
  const qc = useQueryClient()
  const tareaQ = useQuery({ queryKey: ['crm', 'tareas', 'una', id], queryFn: () => api.leerTarea(id) })
  const puntosQ = useQuery({ queryKey: ['crm', 'tareas', 'puntos', id], queryFn: () => api.leerPuntos(id) })
  const gentesQ = useQuery({ queryKey: ['crm', 'tareas', 'personas', id], queryFn: () => api.leerPersonas(id) })
  const depsQ = useQuery({ queryKey: ['crm', 'tareas', 'deps', id], queryFn: () => api.leerDependencias(id) })
  const subQ = useQuery({ queryKey: ['crm', 'tareas', 'sub', id], queryFn: () => api.leerTareas(cuenta, 'subtareas', { padre_id: id }) })
  const fichaQ = useQuery({ queryKey: ['crm', 'tareas', 'ficha-titulo', tareaQ.data?.registro_id], queryFn: () => api.leerTituloFicha(tareaQ.data!.registro_id!), enabled: !!tareaQ.data?.registro_id, staleTime: 300_000 })
  const archQ = useQuery({ queryKey: ['crm', 'archivos', 'tarea', id], queryFn: () => api.leerArchivos('tarea', id) })
  const [ocupado, setOcupado] = useState(false)
  const [menuEstado, setMenuEstado] = useState(false)
  const [masCampos, setMasCampos] = useState(false)
  const [pestana, setPestana] = useState<'conversacion' | 'todo'>('conversacion')
  const [pasoChat, setPasoChat] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<string | null | undefined>(undefined)

  const nombreDe = (u: string | null) => (u ? personas.find((p) => p.user_id === u)?.nombre ?? 'Alguien' : 'Nadie')
  const puntos = useMemo(() => puntosQ.data ?? [], [puntosQ.data])
  const numerados = useMemo(() => pasosNumerados(puntos), [puntos])
  const numeroDe = useMemo(() => new Map(numerados.map((p) => [p.id, p.numero] as const)), [numerados])
  const numerosDePaso = useMemo(() => Object.fromEntries(numerados.map((p) => [p.id, p.numero])), [numerados])

  const hacer = async (f: () => Promise<string | void>) => {
    setOcupado(true)
    try {
      const t = await f()
      if (t) decir(true, t)
      await qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
      await qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'tarea', id] })
      await qc.invalidateQueries({ queryKey: ['crm', 'archivos', 'tarea', id] })
    } catch (e) {
      decir(false, e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  const t = tareaQ.data
  if (tareaQ.isPending) return <Marco alCerrar={alCerrar}><p className="tar-gris">Cargando la tarea…</p></Marco>
  if (tareaQ.error || !t) {
    return <Marco alCerrar={alCerrar}><p role="alert" className="tar-error">{tareaQ.error ? (tareaQ.error as Error).message : 'Esta tarea no existe o no la puedes ver.'}</p></Marco>
  }

  const tituloFicha = fichaQ.data ?? null
  const estado: EstadoTarea = t.estado ?? (t.hecha_at ? 'hecha' : t.archivado_at ? 'cancelada' : 'pendiente')
  const cambiar = (cambios: Parameters<typeof api.cambiarTarea>[1], texto: string) => hacer(async () => { await api.cambiarTarea(id, cambios); return texto })
  const gentes = gentesQ.data ?? []
  const ayudan = gentes.filter((g) => g.papel === 'colaborador')
  const sigo = t.responsable_id === yo || gentes.some((g) => g.user_id === yo)
  const soloObservo = gentes.some((g) => g.user_id === yo && g.papel === 'observador')
  const sub = subQ.data ?? []
  const deps = depsQ.data ?? []
  const pendientesDeps = deps.filter((d) => estaAbierta(d.estado))
  const enMarcha = cronometro?.tarea_id === id
  const puedoRevisar = estado === 'revision' && t.creada_por === yo
  const hechos = puntos.filter((p) => p.hecho_at).length
  const pr = progreso(hechos, puntos.length)
  const fases = agruparPorFase(numerados)
  const siguiente = siguientePaso(numerados)
  const hitos = hitosDe(numerados)
  const posicion = vecinas.indexOf(id)
  const abiertoId = abierto === undefined ? siguiente?.id ?? null : abierto

  const aCuantos = (excluyendoA: string | null) => {
    const ids = [...new Set([t.responsable_id, t.creada_por, ...gentes.map((g) => g.user_id)].filter((u): u is string => !!u && u !== excluyendoA))]
    return ids.map(nombreDe)
  }
  const lista = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n.at(-1)}`)

  const marcarPaso = (p: api.Punto & { numero: number }) => {
    const hacia = !p.hecho_at
    const avisadas = aCuantos(yo)
    void hacer(async () => {
      await api.marcarPaso(p.id, hacia)
      setAbierto(undefined)
      if (!hacia) return `Paso ${p.numero} abierto otra vez.`
      decir(true, avisadas.length
        ? `Paso ${p.numero} hecho. Avisadas ${avisadas.length} ${avisadas.length === 1 ? 'persona' : 'personas'}: ${lista(avisadas)}.`
        : `Paso ${p.numero} hecho. No hay nadie más a quien avisar.`,
      () => void hacer(async () => { await api.marcarPaso(p.id, false); return `Paso ${p.numero} abierto otra vez.` }))
    })
  }
  const cerrarEstado = (nuevo: EstadoTarea) => {
    setMenuEstado(false)
    const texto = nuevo === 'hecha' && t.pide_aprobacion && t.creada_por !== yo
      ? `Enviada a revisión: ${nombreDe(t.creada_por)} tiene que darle el visto bueno.` : `Estado: ${nombreEstado(nuevo)}.`
    void cambiar({ estado: nuevo }, texto)
  }
  const seguir = () => hacer(async () => {
    if (soloObservo) { await api.quitarPersona(id, yo!); return 'Ya no te llegan avisos de esta tarea, salvo si te mencionan.' }
    await api.ponerPersona(cuenta, id, yo!, 'observador')
    return 'Te llegarán al móvil los mensajes, menciones y pasos de esta tarea.'
  })
  const copiar = () => {
    const url = `${window.location.origin}${window.location.pathname}?tarea=${id}`
    void navigator.clipboard.writeText(url).then(() => decir(true, 'Enlace copiado: lo abre quien tenga acceso a Sumied.'), () => decir(false, `No se pudo copiar. El enlace es ${url}`))
  }

  // La línea de tiempo: de hoy al último hito (o a la fecha límite), con los hitos de las fases.
  const hoy = Date.parse(`${diaMadrid(new Date())}T00:00:00Z`)
  const fin = Math.max(...hitos.map((h) => Date.parse(`${diaMadrid(new Date(h.vence_at))}T00:00:00Z`)), t.vence_at ? Date.parse(`${diaMadrid(new Date(t.vence_at))}T00:00:00Z`) : 0)
  const pos = (iso: string) => (fin > hoy ? Math.max(0, Math.min(100, ((Date.parse(`${diaMadrid(new Date(iso))}T00:00:00Z`) - hoy) / (fin - hoy)) * 100)) : 0)

  return (
    <Marco alCerrar={alCerrar} barra={(
      <>
        <nav className="tf-migas" aria-label="Dónde estás">
          <button onClick={alCerrar}>Tareas</button><span aria-hidden>›</span>
          {t.registro_id && <><a href={`/conta/crm?ficha=${t.registro_id}`}>{tituloFicha ?? 'Cliente'}</a><span aria-hidden>›</span></>}
          <b>{t.titulo}</b>
        </nav>
        <div className="tf-barra-botones">
          {posicion >= 0 && <span className="tar-gris">Tarea {posicion + 1} de {vecinas.length} en esta vista</span>}
          <button className="tar-icono tf-cuadro" aria-label="Tarea anterior" disabled={posicion <= 0} onClick={() => alAbrir(vecinas[posicion - 1])}><ChevronLeft size={16} /></button>
          <button className="tar-icono tf-cuadro" aria-label="Tarea siguiente" disabled={posicion < 0 || posicion >= vecinas.length - 1} onClick={() => alAbrir(vecinas[posicion + 1])}><ChevronRight size={16} /></button>
          <button className="tar-boton tf-seguir" data-sigo={sigo} disabled={ocupado || t.responsable_id === yo || !yo} onClick={() => void seguir()}
            title={t.responsable_id === yo ? 'La llevas tú: te llega todo' : undefined}>{sigo ? <BellRing size={15} /> : <Bell size={15} />}{sigo ? 'Sigues esta tarea' : 'Seguir'}</button>
          <button className="tar-boton" onClick={copiar}><Link2 size={15} />Copiar enlace</button>
          <button className="tar-icono tf-cuadro" aria-label="Cerrar la tarea y volver a la lista" onClick={alCerrar}><X size={16} /></button>
        </div>
      </>
    )}>
      <div className="tf-cuerpo">
        <main className="tf-principal">
          {pendientesDeps.length > 0 && (
            <div className="tar-aviso" data-tono="duda"><Lock size={14} />No se puede empezar hasta que estén hechas: {pendientesDeps.map((d) => d.titulo).join(', ')}.</div>
          )}
          <CobranzaTarea tareaId={id} cuenta={cuenta} />
          {esAutomatica(t) && <TareaCreadaSola t={t} personas={personas} ocupado={ocupado} abierta={estaAbierta(estado)} hacer={hacer} />}
          {puedoRevisar && (
            <div className="tar-aviso" data-tono="accion">
              <span>{nombreDe(t.responsable_id)} la ha terminado y espera tu visto bueno.</span>
              <button className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { await api.revisarTarea(id, true); return 'Aceptada: la tarea queda hecha.' })}><Check size={14} />Aceptar</button>
              <button className="tar-boton" disabled={ocupado} onClick={() => {
                const motivo = window.prompt('¿Qué falta? (se lo decimos en el chat de la tarea)')
                if (motivo !== null) void hacer(async () => { await api.revisarTarea(id, false, motivo || undefined); return `Devuelta a ${nombreDe(t.responsable_id)}.` })
              }}>Devolver</button>
            </div>
          )}

          <section className="tf-tarjeta tf-cabecera">
            <div className="tf-chips">
              {puntos.length > 0 && <span className="tf-chip" data-tono="azul">Guía</span>}
              {t.etiquetas.map((e) => <span key={e} className="tf-chip" data-tono="gris">{e}</span>)}
              {t.prioridad >= 3 && <span className="tf-chip" data-tono="rojo">Prioridad {PRIORIDADES[t.prioridad].toLowerCase()}</span>}
            </div>
            <input className="tar-titulo-campo tf-titulo" defaultValue={t.titulo} key={`${t.id}-${t.titulo}`} aria-label="Título de la tarea"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.titulo) void cambiar({ titulo: v }, 'Título cambiado.') }} />
            <textarea className="tar-detalle tf-detalle" rows={2} defaultValue={t.detalle ?? ''} key={`d-${t.detalle}`} placeholder="Qué hay que hacer, para quién, qué falta…" aria-label="Detalle"
              onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (t.detalle ?? null)) void cambiar({ detalle: v }, 'Detalle guardado.') }} />

            <div className="tf-hechos">
              <div className="tf-hecho" style={{ position: 'relative' }}>
                <div className="tar-etiqueta">Estado</div>
                <button className="tf-estado" data-tono={TINTA_ESTADO[estado]} aria-haspopup="menu" aria-expanded={menuEstado} aria-label="Estado" disabled={ocupado}
                  onClick={() => setMenuEstado((v) => !v)}><span className="tf-punto" />{nombreEstado(estado)}<ChevronDown size={14} /></button>
                {menuEstado && (
                  <div className="tf-menu" role="menu">
                    {ESTADOS.map((s) => (
                      <button key={s.clave} role="menuitem" data-tono={TINTA_ESTADO[s.clave]} onClick={() => cerrarEstado(s.clave)}><span className="tf-punto" />{s.nombre}</button>
                    ))}
                  </div>
                )}
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Responsable</div>
                <div className="tf-valor">
                  {t.responsable_id && <CaraDeUsuario userId={t.responsable_id} nombre={nombreDe(t.responsable_id)} tam={26} />}
                  <select className="tf-select" aria-label="Responsable" value={t.responsable_id ?? ''} disabled={ocupado}
                    onChange={(e) => void cambiar({ responsable_id: e.target.value || null }, e.target.value ? `Ahora la lleva ${nombreDe(e.target.value)} (avisado).` : 'Sin responsable.')}>
                    <option value="">Sin responsable</option>
                    {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
                  </select>
                </div>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Ayudan</div>
                <div className="tf-valor">
                  {ayudan.length ? ayudan.map((g) => <span key={g.user_id} className="tar-persona-cara"><CaraDeUsuario userId={g.user_id} nombre={nombreDe(g.user_id)} tam={26} />{nombreDe(g.user_id)}</span>)
                    : <span className="tar-gris">Nadie todavía</span>}
                </div>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Termina</div>
                <div className="tf-valor">{t.vence_at ? <><b>{diaHora(t.vence_at)}</b><span className="tar-gris">· {relativoDias(t.vence_at)}</span></> : <span className="tar-gris">Sin fecha</span>}</div>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Cliente</div>
                <div className="tf-valor">{t.registro_id ? <a className="tar-enlace" href={`/conta/crm?ficha=${t.registro_id}`}>{tituloFicha ?? 'Ver la ficha'}</a> : <span className="tar-gris">Ninguno</span>}</div>
              </div>
              <div className="tf-hecho" style={{ marginLeft: 'auto' }}>
                <div className="tar-etiqueta">&nbsp;</div>
                <button className="tar-boton" aria-expanded={masCampos} onClick={() => setMasCampos((v) => !v)}><MoreHorizontal size={15} />Más campos</button>
              </div>
            </div>
            {masCampos && (
              <MasCampos t={t} estado={estado} ocupado={ocupado} cambiar={cambiar} hacer={hacer} nombreDe={nombreDe} enMarcha={enMarcha} id={id}
                gentes={gentes} personas={personas} cuenta={cuenta} />
            )}
          </section>

          {t.registro_id && <TrabajoExtraDeTarea cuenta={cuenta} registro={t.registro_id} />}

          {enPausaPorImpago({ estado, esperando_motivo: t.esperando_motivo }) && (
            <div className="sus-pausa" role="note" data-prueba="pausa-impago"><Ban size={15} aria-hidden />
              <p><b>En pausa por impago.</b> El cliente está suspendido: la tarea vuelve sola, como estaba, cuando pague todo lo vencido o se levante la suspensión. Si hay que hacerla igual, cámbiale el estado.</p>
            </div>
          )}

          {/* Ahora toca */}
          {siguiente ? (
            <section className="tf-ahora" aria-label="Lo que toca ahora">
              <div className="tf-ahora-texto">
                <div className="tf-ahora-etiqueta">Ahora toca · paso {siguiente.numero} de {puntos.length}</div>
                <div className="tf-ahora-titulo">{siguiente.texto}</div>
                <div className="tf-ahora-datos">
                  {(siguiente.quien_texto || siguiente.responsable_id) && <span><b>Quién:</b> {siguiente.quien_texto ?? nombreDe(siguiente.responsable_id)}</span>}
                  {siguiente.vence_at && <span><b>Para:</b> {diaHora(siguiente.vence_at)} <span className="tf-rel" data-urgente={['hoy', 'mañana'].includes(relativoDias(siguiente.vence_at)) || relativoDias(siguiente.vence_at).startsWith('hace')}>({relativoDias(siguiente.vence_at)})</span></span>}
                  {siguiente.donde_texto && <span><b>Dónde:</b> {siguiente.donde_ruta ? <Link className="tar-enlace" to={siguiente.donde_ruta}>{siguiente.donde_texto} →</Link> : siguiente.donde_texto}</span>}
                </div>
                {siguiente.rojo_si && <div className="tar-rojo">Salta en rojo si {siguiente.rojo_si}</div>}
              </div>
              <div className="tf-ahora-botones">
                <button className="tar-boton" onClick={() => { setPasoChat(siguiente.id); setPestana('conversacion') }}>Comentar este paso</button>
                <button className="tar-boton principal tf-grande" disabled={ocupado} onClick={() => marcarPaso(siguiente)}>Marcar paso {siguiente.numero} hecho</button>
              </div>
            </section>
          ) : puntos.length > 0 ? (
            <section className="tf-todo-hecho">
              <div><b>Los {puntos.length} pasos están hechos</b><div className="tar-gris">Cierra la tarea para que se archive la guía.</div></div>
              <button className="tar-boton principal tf-grande" disabled={ocupado || !estaAbierta(estado)} onClick={() => cerrarEstado('hecha')}>Cerrar la tarea</button>
            </section>
          ) : (
            <section className="tf-ahora" aria-label="Lo que toca ahora">
              <div className="tf-ahora-texto">
                <div className="tf-ahora-etiqueta">{estaAbierta(estado) ? 'Ahora toca' : nombreEstado(estado)}</div>
                <div className="tf-ahora-titulo">{estaAbierta(estado) ? t.titulo : 'Esta tarea ya está cerrada.'}</div>
              </div>
              {estaAbierta(estado) && (
                <div className="tf-ahora-botones">
                  <button className="tar-boton principal tf-grande" disabled={ocupado} onClick={() => cerrarEstado('hecha')}>Marcar hecha</button>
                </div>
              )}
            </section>
          )}

          {/* Progreso en el tiempo */}
          {puntos.length > 0 && (
            <section className="tf-tarjeta tf-progreso" aria-label="Progreso">
              <div className="tf-progreso-cabeza">
                <b>{pr.texto.replace(' de ', ' de ')} pasos hechos</b>
                <span className="tar-gris">{resumenPlazo(siguiente ? { numero: siguiente.numero, vence_at: siguiente.vence_at } : null, t.vence_at)}</span>
              </div>
              <div className="tf-segmentos">
                {numerados.map((p) => <span key={p.id} title={`Paso ${p.numero}`} data-estado={p.hecho_at ? 'hecho' : p.id === siguiente?.id ? 'siguiente' : 'falta'} />)}
              </div>
              {hitos.length > 0 && (
                <div className="tf-linea">
                  <div className="tf-linea-raya" />
                  <div className="tf-hito tf-hito-hoy" style={{ left: '0%' }}><span className="tf-hito-punto" /><span>Hoy, {diaHora(new Date().toISOString()).split(',')[0]}</span></div>
                  {hitos.map((h) => (
                    <div key={h.numero} className="tf-hito" data-hecho={h.hecho} style={{ left: `${pos(h.vence_at)}%` }}>
                      <span className="tf-hito-punto" /><span>{h.fase} · {diaHora(h.vence_at).split(',')[0].split(' ').slice(1).join(' ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Pasos */}
          {puntos.length > 0 && (
            <section className="tf-tarjeta tf-pasos" aria-label="Pasos">
              {fases.map((fase) => (
                <div key={fase.nombre} className="tf-fase">
                  <div className="tf-fase-cabeza">
                    <b>{fase.nombre}</b><span className="tar-gris">{fase.hechos} de {fase.puntos.length}</span>
                    {fase.puntos.some((p) => p.a_clientes) && <span className="tar-chip">Va a clientes: pide el sí de {nombreDe(t.responsable_id)}</span>}
                  </div>
                  <ul className="tar-puntos">
                    {fase.puntos.map((p) => (
                      <PasoTarea key={p.id} paso={p} numero={p.numero} esSiguiente={p.id === siguiente?.id} abierto={abiertoId === p.id}
                        enObra={!rutaExiste(p.donde_ruta, RUTAS_DEL_MAPA)} ocupado={ocupado} nombreDe={nombreDe} hacer={hacer}
                        alAbrir={() => setAbierto(abiertoId === p.id ? null : p.id)} alMarcar={() => marcarPaso(p)}
                        alComentar={() => { setPasoChat(p.id); setPestana('conversacion') }} />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
          <Anadir placeholder="Añadir un punto y pulsar Intro" alAnadir={(texto) => hacer(async () => { await api.ponerPunto(cuenta, id, texto, (puntos.at(-1)?.orden ?? 0) + 1) })} />

          {/* Archivos y relacionadas */}
          <section className="tf-doble">
            <div className="tf-tarjeta">
              <Seccion icono={<Paperclip size={15} />} titulo="Archivos" extra={<SubirArchivo alSubir={(fs) => hacer(async () => {
                for (const f of fs) await api.subirArchivo(cuenta, 'tarea', id, f)
                return fs.length === 1 ? `Subido «${fs[0].name}».` : `Subidos ${fs.length} archivos.`
              })} />}>
                <ul className="tar-puntos">
                  {(archQ.data ?? []).map((a) => (
                    <li key={a.id}>
                      <Paperclip size={13} />
                      <button className="tar-enlace" onClick={() => void api.enlaceArchivo(a.ruta, a.nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => decir(false, e.message))}>{a.nombre}</button>
                      <span className="tar-gris">{a.bytes ? tamano(a.bytes) : ''} · {nombreDe(a.subido_por)}</span>
                      <button className="tar-icono" aria-label="Quitar archivo" onClick={() => void hacer(async () => { await api.borrarArchivo(a.id); return `Quitado «${a.nombre}».` })}><Trash2 size={13} /></button>
                    </li>
                  ))}
                  {!archQ.data?.length && <li className="tar-gris">Sin archivos. Los del chat también salen aquí.</li>}
                </ul>
              </Seccion>
            </div>
            <div className="tf-tarjeta">
              <Seccion icono={<Link2 size={15} />} titulo="Relacionadas" extra={sub.length ? <span className="tar-gris">{sub.filter((s) => !estaAbierta(s.estado)).length} de {sub.length}</span> : null}>
                <ul className="tar-puntos">
                  {sub.map((s) => (
                    <li key={s.id} data-hecho={!estaAbierta(s.estado)}>
                      <button className="tar-circulo" aria-label="Hecha o no" disabled={ocupado}
                        onClick={() => void cambiar({ estado: estaAbierta(s.estado) ? 'hecha' : 'pendiente' }, estaAbierta(s.estado) ? `Hecha: ${s.titulo}.` : `Reabierta: ${s.titulo}.`).then(() => qc.invalidateQueries({ queryKey: ['crm', 'tareas', 'sub', id] }))}>
                        {estaAbierta(s.estado) ? <Circle size={16} /> : <CheckCircle2 size={16} />}
                      </button>
                      <button className="tar-enlace" onClick={() => alAbrir(s.id)}>{s.titulo}</button>
                      <span className="tar-gris">subtarea · {nombreDe(s.responsable_id)}</span>
                    </li>
                  ))}
                  {deps.map((d) => (
                    <li key={d.depende_de} data-hecho={!estaAbierta(d.estado)}>
                      {estaAbierta(d.estado) ? <Lock size={14} /> : <CheckCircle2 size={14} />}
                      <button className="tar-enlace" onClick={() => alAbrir(d.depende_de)}>{d.titulo}</button>
                      <span className="tar-gris">espera a esta · {nombreEstado(d.estado)}</span>
                      <button className="tar-icono" aria-label="Quitar" onClick={() => void hacer(async () => { await api.quitarDependencia(id, d.depende_de); return 'Dependencia quitada.' })}><X size={13} /></button>
                    </li>
                  ))}
                  {!sub.length && !deps.length && <li className="tar-gris">Sin subtareas ni dependencias.</li>}
                </ul>
                <Anadir placeholder="Añadir una subtarea y pulsar Intro" alAnadir={(texto) => hacer(async () => {
                  await api.crearTarea(cuenta, { titulo: texto, padre_id: id, registro_id: t.registro_id ?? undefined, responsable_id: t.responsable_id ?? undefined })
                  return `Subtarea creada: ${texto}.`
                })} />
                <BuscarTarea cuenta={cuenta} excluir={[id, ...deps.map((d) => d.depende_de)]}
                  alElegir={(otra) => hacer(async () => { await api.ponerDependencia(cuenta, id, otra.id); return `Ahora espera a «${otra.titulo}».` })} />
              </Seccion>
            </div>
          </section>
        </main>

        {/* La conversación, siempre al lado */}
        <aside className="tf-chat" aria-label="Conversación de la tarea">
          <div className="tf-chat-pestanas" role="tablist">
            <button role="tab" aria-selected={pestana === 'conversacion'} onClick={() => setPestana('conversacion')}>Conversación</button>
            <button role="tab" aria-selected={pestana === 'todo'} onClick={() => setPestana('todo')}>Todo lo que pasó</button>
          </div>
          <div className="tf-chat-cuerpo">
            <ChatDeLaTarea cuenta={cuenta} t={t} personas={personas} yo={yo}
              extra={{ ver: pestana, paso: pasoChat && numeroDe.get(pasoChat) ? { id: pasoChat, numero: numeroDe.get(pasoChat)! } : null,
                alQuitarPaso: () => setPasoChat(null), numerosDePaso }} />
          </div>
          <div className="tf-chat-pie">
            <span className="tf-caras">{[...new Set([t.responsable_id, ...gentes.map((g) => g.user_id)].filter((u): u is string => !!u))].slice(0, 6).map((u) => <CaraDeUsuario key={u} userId={u} nombre={nombreDe(u)} tam={22} />)}</span>
            <span className="tar-gris">{sigo ? 'Te llega al móvil cada mensaje, mención y paso hecho.' : 'Solo te llega si te mencionan.'}</span>
            <button className="tar-enlace" onClick={props.alMisAvisos}>Mis avisos</button>
          </div>
        </aside>
      </div>
    </Marco>
  )
}

function Marco({ barra, alCerrar, children }: { barra?: React.ReactNode; alCerrar: () => void; children: React.ReactNode }) {
  return (
    <section className="tf" role="region" aria-label="Tarea">
      <div className="tf-barra">{barra ?? <button className="tar-boton" onClick={alCerrar}>Volver a las tareas</button>}</div>
      {children}
    </section>
  )
}

/** Lo que la maqueta no enseña de entrada y la ficha de antes sí tenía: nada se pierde. */
function MasCampos(props: {
  t: api.TareaEntera; estado: EstadoTarea; ocupado: boolean; id: string; enMarcha: boolean; cuenta: string
  cambiar: (c: Parameters<typeof api.cambiarTarea>[1], texto: string) => Promise<void>
  hacer: (f: () => Promise<string | void>) => Promise<void>; nombreDe: (u: string | null) => string
  gentes: api.PersonaTarea[]; personas: PersonaChat[]
}) {
  const { t, estado, ocupado, id, enMarcha, cuenta, cambiar, hacer, nombreDe, gentes, personas } = props
  return (
    <div className="tf-mas">
      <div className="tar-campos">
        <label>Termina
          <input type="datetime-local" className="tar-input" aria-label="Vence" defaultValue={aCampoFecha(t.vence_at)} key={`v-${t.vence_at}`}
            onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.vence_at) void cambiar({ vence_at: v }, v ? 'Fecha límite cambiada.' : 'Sin fecha límite.') }} />
        </label>
        <label>Empieza
          <input type="datetime-local" className="tar-input" aria-label="Empieza" defaultValue={aCampoFecha(t.empieza_at)} key={`e-${t.empieza_at}`}
            onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.empieza_at) void cambiar({ empieza_at: v }, 'Inicio cambiado.') }} />
        </label>
        <label>Prioridad
          <select className="tar-select" aria-label="Prioridad" value={t.prioridad} disabled={ocupado}
            onChange={(e) => void cambiar({ prioridad: Number(e.target.value) }, `Prioridad: ${PRIORIDADES[Number(e.target.value)]}.`)}>
            {PRIORIDADES.map((p, i) => <option key={p} value={i}>{p}</option>)}
          </select>
        </label>
        <label>Etiquetas
          <input className="tar-input" defaultValue={t.etiquetas.join(', ')} key={`t-${t.etiquetas.join()}`} placeholder="renta, urgente…"
            onBlur={(e) => {
              const v = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))]
              if (v.join() !== t.etiquetas.join()) void cambiar({ etiquetas: v }, 'Etiquetas guardadas.')
            }} />
        </label>
        {estaAbierta(estado) && <>
          <label>Se repite<Repeticion t={t} ocupado={ocupado} hacer={hacer} /></label>
          <label>Recordármelo<MiRecordatorio cuenta={cuenta} t={t} ocupado={ocupado} hacer={hacer} /></label>
        </>}
        <label>Estimado (minutos)
          <input type="number" min={0} className="tar-input" aria-label="Estimado" defaultValue={t.estimado_min ?? ''} key={`m-${t.estimado_min}`}
            onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value)); if (v !== t.estimado_min) void cambiar({ estimado_min: v }, v === null ? 'Sin estimación.' : `Estimado: ${tiempo(v)}.`) }} />
        </label>
      </div>
      {estado === 'esperando' && (
        <label className="tar-fila-campo">Esperando a…
          <input className="tar-input" defaultValue={t.esperando_motivo ?? ''} key={`m-${t.esperando_motivo}`} placeholder="El cliente manda el certificado"
            onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== t.esperando_motivo) void cambiar({ esperando_motivo: v }, 'Apuntado a qué se espera.') }} />
        </label>
      )}
      <div className="tar-fila-opciones">
        <label className="tar-check"><input type="checkbox" checked={t.pide_aprobacion} disabled={ocupado}
          onChange={(e) => void cambiar({ pide_aprobacion: e.target.checked }, e.target.checked ? 'Al terminarla, pasará a revisión de quien la encargó.' : 'Ya no pide aprobación.')} />
          Pide aprobación al terminar</label>
        <span className="tar-gris">Encargada por {nombreDe(t.creada_por)}</span>
        <button className="tar-boton" style={{ marginLeft: 'auto' }} disabled={ocupado}
          onClick={() => void hacer(async () => {
            const m = await api.cronometro(enMarcha ? null : id, enMarcha ? 'parar' : 'empezar')
            return enMarcha ? `Cronómetro parado: ${tiempo(m ?? 0)} apuntados.` : 'Cronómetro en marcha en esta tarea.'
          })}>
          {enMarcha ? <><Pause size={14} />Parar</> : <><Play size={14} />Empezar a contar</>}
        </button>
      </div>
      <Seccion icono={<Users size={15} />} titulo="Personas">
        <ul className="tar-puntos">
          {gentes.map((g) => (
            <li key={g.user_id}>
              <span className="tar-persona-cara"><CaraDeUsuario userId={g.user_id} nombre={nombreDe(g.user_id)} tam={20} />{nombreDe(g.user_id)}</span>
              <span className="tar-gris">{g.papel === 'colaborador' ? 'Ayuda' : 'Observa'}</span>
              <button className="tar-icono" aria-label="Quitar" onClick={() => void hacer(async () => { await api.quitarPersona(id, g.user_id); return `${nombreDe(g.user_id)} ya no está en la tarea.` })}><X size={13} /></button>
            </li>
          ))}
        </ul>
        <PonerPersona personas={personas.filter((p) => p.user_id !== t.responsable_id && !gentes.some((g) => g.user_id === p.user_id))}
          alPoner={(u, papel) => hacer(async () => { await api.ponerPersona(cuenta, id, u, papel); return `${nombreDe(u)} ${papel === 'colaborador' ? 'ayuda' : 'observa'} en la tarea.` })} />
      </Seccion>
    </div>
  )
}
