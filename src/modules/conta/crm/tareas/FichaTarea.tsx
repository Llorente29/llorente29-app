// src/modules/conta/crm/tareas/FichaTarea.tsx
//
// TAR5 · Una tarea a pantalla completa (diseño aprobado por Julio el 23/12). Dos columnas que se desplazan por separado:
//   · Barra: volver, anterior y siguiente, cronómetro, Seguir, Copiar enlace y Terminar.
//   · Izquierda, los datos: título, detalle, estado, vence, prioridad y personas, todo editable ahí mismo.
//   · «Qué se ve de la tarea»: listas, archivos, subtareas, avisos, personas, tiempo, etiquetas, visto bueno y resultado.
//     Lo que tiene datos sale abierto; lo demás espera detrás de su botón, sin ocupar sitio.
//   · Los pasos no mandan: «Ahora toca» es una línea y cada lista se pliega.
//   · Derecha, más de la mitad: la conversación, con «Todo lo que pasó» y la respuesta al cliente (ChatDeLaTarea).
// Cada cambio dice en pantalla lo que ha pasado (regla 8); marcar un paso ofrece Deshacer.
import { TrabajoExtraDeTarea } from '@/modules/conta/crm/clientes/ficha/TrabajoExtraFuera'
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Bell, BellRing, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, CornerDownRight, Link2, Lock, Paperclip, Pause, Play, Plus, Trash2, Users, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import ProponerPasos from '@/modules/conta/crm/tareas/ia/ProponerPasos'
import ResumenIa from '@/modules/conta/crm/tareas/ia/ResumenIa'
import { enPausaPorImpago } from '@/modules/conta/crm/suspension/motivo'
import '@/modules/conta/crm/suspension/suspension.css'
import { type PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import {
  aCampoFecha, agruparPorFase, deCampoFecha, diaCorto, diaHora, ESTADOS, estaAbierta, nombreEstado, pasosNumerados, plazo, PRIORIDADES,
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
import EspejoBitrix from '@/modules/conta/crm/tareas/EspejoBitrix'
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
  const minutosQ = useQuery({ queryKey: ['crm', 'tareas', 'minutos', id], queryFn: () => api.leerMinutos(id) })
  // El resultado es un mensaje de la conversación marcado como tal: se lee de ella (misma clave que Comentarios).
  const charlaQ = useQuery({ queryKey: ['crm', 'comentarios', 'tarea', id], queryFn: () => api.leerComentarios('tarea', id) })
  const resultado = (charlaQ.data ?? []).find((c) => c.datos?.resultado && !c.borrado_at) ?? null
  const [ocupado, setOcupado] = useState(false)
  const [menuEstado, setMenuEstado] = useState(false)
  const [trozos, setTrozos] = useState<Partial<Record<Trozo, boolean>>>({})
  const [plegadas, setPlegadas] = useState<Record<string, boolean>>({})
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

  const mas = (clave: Trozo, conDatos: boolean) => trozos[clave] ?? conDatos
  const abrirTrozo = (clave: Trozo, conDatos: boolean) => setTrozos((v) => ({ ...v, [clave]: !(v[clave] ?? conDatos) }))
  const archivos = archQ.data ?? []
  const miran = gentes.filter((g) => g.papel === 'observador')
  const TROZOS: { clave: Trozo; nombre: string; conDatos: boolean }[] = [
    { clave: 'listas', nombre: 'Listas', conDatos: true },
    { clave: 'archivos', nombre: 'Archivos', conDatos: archivos.length > 0 },
    { clave: 'subtareas', nombre: 'Subtareas y dependencias', conDatos: sub.length + deps.length > 0 },
    { clave: 'avisos', nombre: 'Avisos y repetir', conDatos: !!t.repetir },
    { clave: 'personas', nombre: 'Personas', conDatos: false },
    { clave: 'tiempo', nombre: 'Inicio y tiempo previsto', conDatos: !!t.empieza_at || t.estimado_min !== null },
    { clave: 'etiquetas', nombre: 'Etiquetas', conDatos: t.etiquetas.length > 0 },
    { clave: 'visto', nombre: 'Visto bueno', conDatos: t.pide_aprobacion },
    { clave: 'resultado', nombre: 'Resultado', conDatos: !!resultado },
  ]
  const ver = Object.fromEntries(TROZOS.map((x) => [x.clave, mas(x.clave, x.conDatos)])) as Record<Trozo, boolean>
  const abierta = estaAbierta(estado)
  const nuevoOrden = (puntos.length ? Math.max(...puntos.map((p) => p.orden)) : 0) + 1
  const archivoNuevo = (fs: File[]) => hacer(async () => {
    for (const f of fs) await api.subirArchivo(cuenta, 'tarea', id, f)
    return fs.length === 1 ? `Subido «${fs[0].name}».` : `Subidos ${fs.length} archivos.`
  })

  return (
    <Marco alCerrar={alCerrar} barra={(
      <>
        <div className="tf-donde">
          <button className="tar-icono tf-cuadro" aria-label="Cerrar la tarea y volver a la lista" title="Volver a la lista" onClick={alCerrar}><ArrowLeft size={17} /></button>
          <nav className="tf-migas" aria-label="Dónde estás">
            <button onClick={alCerrar}>Tareas</button>
            {t.registro_id && <><span aria-hidden>›</span><a href={`/conta/crm?ficha=${t.registro_id}`}>{tituloFicha ?? 'Cliente'}</a></>}
            {posicion >= 0 && <span className="tf-posicion">{posicion + 1} de {vecinas.length}</span>}
          </nav>
          <button className="tar-icono tf-cuadro" aria-label="Tarea anterior" disabled={posicion <= 0} onClick={() => alAbrir(vecinas[posicion - 1])}><ChevronLeft size={16} /></button>
          <button className="tar-icono tf-cuadro" aria-label="Tarea siguiente" disabled={posicion < 0 || posicion >= vecinas.length - 1} onClick={() => alAbrir(vecinas[posicion + 1])}><ChevronRight size={16} /></button>
        </div>
        <div className="tf-barra-botones">
          <Cronometro minutos={minutosQ.data ?? 0} previstos={t.estimado_min} desde={enMarcha ? cronometro!.inicio_at : null} ocupado={ocupado} alPulsar={() => void hacer(async () => {
            const m = await api.cronometro(enMarcha ? null : id, enMarcha ? 'parar' : 'empezar')
            return enMarcha ? `Cronómetro parado: ${tiempo(m ?? 0)} apuntados.` : 'Cronómetro en marcha en esta tarea.'
          })} />
          <button className="tar-boton tf-seguir" data-sigo={sigo} disabled={ocupado || t.responsable_id === yo || !yo} onClick={() => void seguir()}
            title={t.responsable_id === yo ? 'La llevas tú: te llega todo' : undefined}>{sigo ? <BellRing size={15} /> : <Bell size={15} />}{sigo ? 'Sigues esta tarea' : 'Seguir'}</button>
          <button className="tar-boton tf-copiar" onClick={copiar}><Link2 size={15} />Copiar enlace</button>
          {abierta
            ? <button className="tar-boton principal tf-grande" disabled={ocupado} onClick={() => cerrarEstado('hecha')}><Check size={16} />Terminar</button>
            : <button className="tar-boton tf-grande" disabled={ocupado} onClick={() => cerrarEstado('pendiente')}>Reabrir</button>}
        </div>
      </>
    )}>
      <div className="tf-cuerpo">
        <main className="tf-principal">
          {pendientesDeps.length > 0 && (
            <div className="tar-aviso" data-tono="duda"><Lock size={14} />No se puede empezar hasta que estén hechas: {pendientesDeps.map((d) => d.titulo).join(', ')}.</div>
          )}
          <EspejoBitrix tarea={id} ocupado={ocupado} hacer={hacer} />
          <CobranzaTarea tareaId={id} cuenta={cuenta} />
          {esAutomatica(t) && <TareaCreadaSola t={t} personas={personas} ocupado={ocupado} abierta={abierta} hacer={hacer} />}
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
            <textarea className="tar-titulo-campo tf-titulo" rows={1} defaultValue={t.titulo} key={`${t.id}-${t.titulo}`} aria-label="Título de la tarea"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
              onBlur={(e) => { const v = e.target.value.trim().replace(/\s+/g, ' '); if (v && v !== t.titulo) void cambiar({ titulo: v }, 'Título cambiado.') }} />
            <textarea className="tar-detalle tf-detalle" rows={1} defaultValue={t.detalle ?? ''} key={`d-${t.detalle}`} placeholder="Qué hay que hacer, para quién, qué falta…" aria-label="Detalle"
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
                <div className="tar-etiqueta">Vence{t.vence_at && <span data-plazo={abierta ? plazo({ estado, vence_at: t.vence_at }) : undefined}> · {relativoDias(t.vence_at)}</span>}</div>
                <input type="datetime-local" className="tf-campo" aria-label="Vence" defaultValue={aCampoFecha(t.vence_at)} key={`v-${t.vence_at}`}
                  onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.vence_at && aCampoFecha(t.vence_at) !== e.target.value) void cambiar({ vence_at: v }, v ? `Vence ${diaHora(v)}.` : 'Sin fecha límite.') }} />
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Prioridad</div>
                <select className="tf-campo" data-alta={t.prioridad >= 3} aria-label="Prioridad" value={t.prioridad} disabled={ocupado}
                  onChange={(e) => void cambiar({ prioridad: Number(e.target.value) }, `Prioridad: ${PRIORIDADES[Number(e.target.value)].toLowerCase()}.`)}>
                  {PRIORIDADES.map((p, i) => <option key={p} value={i}>{p}</option>)}
                </select>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">La lleva</div>
                <div className="tf-valor">
                  {t.responsable_id && <CaraDeUsuario userId={t.responsable_id} nombre={nombreDe(t.responsable_id)} tam={26} />}
                  <select className="tf-campo" aria-label="Responsable" value={t.responsable_id ?? ''} disabled={ocupado}
                    onChange={(e) => void cambiar({ responsable_id: e.target.value || null }, e.target.value ? `Ahora la lleva ${nombreDe(e.target.value)} (avisado).` : 'Sin responsable.')}>
                    <option value="">Sin responsable</option>
                    {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
                  </select>
                </div>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">La encargó</div>
                <div className="tf-valor">{t.creada_por ? <><CaraDeUsuario userId={t.creada_por} nombre={nombreDe(t.creada_por)} tam={26} /><span>{nombreDe(t.creada_por)}</span></> : <span className="tar-gris">Se creó sola</span>}</div>
              </div>
              <div className="tf-hecho">
                <div className="tar-etiqueta">Ayudan y miran</div>
                <div className="tf-valor">
                  <span className="tf-caras">{[...ayudan, ...miran].map((g) => <span key={g.user_id} title={`${nombreDe(g.user_id)}, ${g.papel === 'colaborador' ? 'ayuda' : 'mira'}`}><CaraDeUsuario userId={g.user_id} nombre={nombreDe(g.user_id)} tam={26} /></span>)}</span>
                  <button className="tf-mas-gente" aria-label="Añadir personas" title="Añadir personas" aria-expanded={ver.personas} onClick={() => abrirTrozo('personas', false)}><Plus size={14} /></button>
                </div>
              </div>
            </div>
            {estado === 'esperando' && (
              <label className="tar-fila-campo">Esperando a…
                <input className="tar-input" defaultValue={t.esperando_motivo ?? ''} key={`m-${t.esperando_motivo}`} placeholder="El cliente manda el certificado"
                  onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== t.esperando_motivo) void cambiar({ esperando_motivo: v }, 'Apuntado a qué se espera.') }} />
              </label>
            )}
          </section>

          <div className="tf-trozos" role="group" aria-label="Qué se ve de la tarea">
            {TROZOS.map((x) => (
              <button key={x.clave} type="button" aria-pressed={ver[x.clave]} onClick={() => abrirTrozo(x.clave, x.conDatos)}>{ver[x.clave] ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}{x.nombre}</button>
            ))}
          </div>

          {t.registro_id && <TrabajoExtraDeTarea cuenta={cuenta} registro={t.registro_id} />}

          {enPausaPorImpago({ estado, esperando_motivo: t.esperando_motivo }) && (
            <div className="sus-pausa" role="note" data-prueba="pausa-impago"><Ban size={15} aria-hidden />
              <p><b>En pausa por impago.</b> El cliente está suspendido: la tarea vuelve sola, como estaba, cuando pague todo lo vencido o se levante la suspensión. Si hay que hacerla igual, cámbiale el estado.</p>
            </div>
          )}

          {/* Lo que toca: una línea, para que los pasos no se coman la tarea (Julio, 23/12) */}
          {siguiente && abierta && (
            <section className="tf-ahora" aria-label="Lo que toca ahora">
              <div className="tf-ahora-texto">
                <div className="tf-ahora-etiqueta">Ahora toca · paso {siguiente.numero} de {puntos.length}</div>
                <div className="tf-ahora-titulo">{siguiente.texto}</div>
                {siguiente.rojo_si && <div className="tar-rojo">Salta en rojo si {siguiente.rojo_si}</div>}
              </div>
              <button className="tar-boton principal" disabled={ocupado} onClick={() => marcarPaso(siguiente)}>Marcar paso {siguiente.numero} hecho</button>
            </section>
          )}

          {ver.listas && (
            <section className="tf-tarjeta tf-pasos" aria-label="Listas">
              {puntos.length > 0 && (
                <div className="tf-progreso">
                  <span className="tf-avance"><i style={{ width: `${pr.porcentaje}%` }} /></span><b>{pr.texto}</b>
                  <span className="tar-gris">{siguiente ? resumenPlazo({ numero: siguiente.numero, vence_at: siguiente.vence_at }, t.vence_at) : 'Todo hecho'}</span>
                </div>
              )}
              {fases.map((fase) => {
                const plegada = plegadas[fase.nombre] ?? (fases.length > 1 && fase.hechos === fase.puntos.length)
                return (
                  <div key={fase.nombre} className="tf-fase">
                    <button type="button" className="tf-fase-cabeza" aria-expanded={!plegada} onClick={() => setPlegadas((v) => ({ ...v, [fase.nombre]: !plegada }))}>
                      <ChevronDown size={15} aria-hidden /><b>{fase.nombre}</b><span className="tar-gris">{fase.hechos} de {fase.puntos.length}</span>
                      {fase.puntos.some((p) => p.a_clientes) && <span className="tar-chip">Va a clientes: pide el sí de {nombreDe(t.responsable_id)}</span>}
                    </button>
                    {!plegada && <>
                      <ul className="tar-puntos">
                        {fase.puntos.map((p) => (
                          <PasoTarea key={p.id} paso={p} numero={p.numero} esSiguiente={p.id === siguiente?.id} abierto={abiertoId === p.id}
                            enObra={!rutaExiste(p.donde_ruta, RUTAS_DEL_MAPA)} ocupado={ocupado} nombreDe={nombreDe} hacer={hacer}
                            alAbrir={() => setAbierto(abiertoId === p.id ? null : p.id)} alMarcar={() => marcarPaso(p)}
                            alComentar={() => { setPasoChat(p.id); setPestana('conversacion') }} />
                        ))}
                      </ul>
                      <Anadir placeholder={fases.length > 1 ? `Añadir a «${fase.nombre}» y pulsar Intro` : 'Añadir un punto y pulsar Intro'}
                        alAnadir={(texto) => hacer(async () => { await api.ponerPunto(cuenta, id, texto, nuevoOrden, fase.nombre); return `Añadido a «${fase.nombre}»: ${texto}.` })} />
                    </>}
                  </div>
                )
              })}
              {!fases.length && <Anadir placeholder="Añadir un punto y pulsar Intro" alAnadir={(texto) => hacer(async () => { await api.ponerPunto(cuenta, id, texto, nuevoOrden) })} />}
              {abierta && <ProponerPasos cuenta={cuenta} tarea={id} orden={nuevoOrden} lista={fases.length === 1 ? fases[0].nombre : undefined} sinTiempo={t.estimado_min === null} ocupado={ocupado} hacer={hacer} />}
              {fases.length > 0 && <NuevaLista usadas={fases.map((f) => f.nombre)} alCrear={(lista, texto) => hacer(async () => { await api.ponerPunto(cuenta, id, texto, nuevoOrden, lista); return `Lista «${lista}» creada, con «${texto}».` })} />}
            </section>
          )}

          {ver.archivos && (
            <section className="tf-tarjeta">
              <Seccion icono={<Paperclip size={15} />} titulo="Archivos" extra={<SubirArchivo alSubir={archivoNuevo} />}>
                <ul className="tf-archivos">
                  {archivos.map((a) => (
                    <li key={a.id}>
                      <span className="tf-tipo" data-tipo={extension(a.nombre)} aria-hidden>{extension(a.nombre).slice(0, 4) || '···'}</span>
                      <span className="tf-archivo-texto">
                        <button className="tar-enlace" title={a.nombre} onClick={() => void api.enlaceArchivo(a.ruta, a.nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => decir(false, e.message))}>{a.nombre}</button>
                        <span className="tar-gris">{[a.bytes ? tamano(a.bytes) : '', nombreDe(a.subido_por)].filter(Boolean).join(' · ')}</span>
                      </span>
                      <button className="tar-icono" aria-label={`Quitar ${a.nombre}`} onClick={() => void hacer(async () => { await api.borrarArchivo(a.id); return `Quitado «${a.nombre}».` })}><Trash2 size={13} /></button>
                    </li>
                  ))}
                </ul>
                {!archivos.length && <span className="tar-gris">Sin archivos. Los que se manden en la conversación también salen aquí.</span>}
              </Seccion>
            </section>
          )}

          {ver.subtareas && (
            <section className="tf-tarjeta">
              <Seccion icono={<CornerDownRight size={15} />} titulo="Subtareas y dependencias" extra={sub.length ? <span className="tar-gris">{sub.filter((s) => !estaAbierta(s.estado)).length} de {sub.length} hechas</span> : null}>
                <ul className="tar-puntos">
                  {sub.map((s) => (
                    <li key={s.id} data-hecho={!estaAbierta(s.estado)}>
                      <button className="tar-circulo" aria-label={estaAbierta(s.estado) ? `Marcar hecha «${s.titulo}»` : `Reabrir «${s.titulo}»`} disabled={ocupado} onClick={() => void hacer(async () => {
                        const hacia: EstadoTarea = estaAbierta(s.estado) ? 'hecha' : 'pendiente'
                        await api.cambiarTarea(s.id, { estado: hacia })
                        return hacia === 'hecha' ? `Hecha: ${s.titulo}.` : `Reabierta: ${s.titulo}.`
                      })}>
                        {estaAbierta(s.estado) ? <Circle size={16} /> : <CheckCircle2 size={16} />}
                      </button>
                      <button className="tar-enlace" onClick={() => alAbrir(s.id)}>{s.titulo}</button>
                      <span className="tar-gris">subtarea · {nombreDe(s.responsable_id)}{s.vence_at ? ` · ${diaCorto(s.vence_at)}` : ''}</span>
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
                </ul>
                <Anadir placeholder="Añadir una subtarea y pulsar Intro" alAnadir={(texto) => hacer(async () => {
                  await api.crearTarea(cuenta, { titulo: texto, padre_id: id, registro_id: t.registro_id ?? undefined, responsable_id: t.responsable_id ?? undefined })
                  return `Subtarea creada: ${texto}.`
                })} />
                <BuscarTarea cuenta={cuenta} excluir={[id, ...deps.map((d) => d.depende_de)]}
                  alElegir={(otra) => hacer(async () => { await api.ponerDependencia(cuenta, id, otra.id); return `Ahora espera a «${otra.titulo}».` })} />
              </Seccion>
            </section>
          )}

          {ver.avisos && (
            <section className="tf-tarjeta tf-campos" aria-label="Avisos y repetir">
              {abierta ? <>
                <label>Recordármelo<MiRecordatorio cuenta={cuenta} t={t} ocupado={ocupado} hacer={hacer} /></label>
                <label>Se repite<Repeticion t={t} ocupado={ocupado} hacer={hacer} /></label>
              </> : <span className="tar-gris">Está cerrada: para que avise o se repita, reábrela.</span>}
            </section>
          )}

          {ver.personas && (
            <section className="tf-tarjeta">
              <Seccion icono={<Users size={15} />} titulo="Personas">
                <ul className="tar-puntos">
                  {gentes.map((g) => (
                    <li key={g.user_id}>
                      <span className="tar-persona-cara"><CaraDeUsuario userId={g.user_id} nombre={nombreDe(g.user_id)} tam={22} />{nombreDe(g.user_id)}</span>
                      <span className="tar-gris">{g.papel === 'colaborador' ? 'Ayuda' : 'Mira'}</span>
                      <button className="tar-icono" aria-label={`Quitar a ${nombreDe(g.user_id)}`} onClick={() => void hacer(async () => { await api.quitarPersona(id, g.user_id); return `${nombreDe(g.user_id)} ya no está en la tarea.` })}><X size={13} /></button>
                    </li>
                  ))}
                </ul>
                <PonerPersona personas={personas.filter((p) => p.user_id !== t.responsable_id && !gentes.some((g) => g.user_id === p.user_id))}
                  alPoner={(u, papel) => hacer(async () => { await api.ponerPersona(cuenta, id, u, papel); return `${nombreDe(u)} ${papel === 'colaborador' ? 'ayuda' : 'observa'} en la tarea.` })} />
              </Seccion>
            </section>
          )}

          {ver.tiempo && (
            <section className="tf-tarjeta tf-campos" aria-label="Inicio y tiempo previsto">
              <label>Empieza
                <input type="datetime-local" className="tar-input" aria-label="Empieza" defaultValue={aCampoFecha(t.empieza_at)} key={`e-${t.empieza_at}`}
                  onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.empieza_at) void cambiar({ empieza_at: v }, v ? `Empieza ${diaHora(v)}.` : 'Sin fecha de inicio.') }} />
              </label>
              <label>Tiempo previsto, en minutos
                <input type="number" min={0} className="tar-input" aria-label="Estimado" defaultValue={t.estimado_min ?? ''} key={`m-${t.estimado_min}`}
                  onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value)); if (v !== t.estimado_min) void cambiar({ estimado_min: v }, v === null ? 'Sin tiempo previsto.' : `Tiempo previsto: ${tiempo(v)}.`) }} />
              </label>
            </section>
          )}

          {ver.etiquetas && (
            <section className="tf-tarjeta tf-campos" aria-label="Etiquetas">
              <label>Etiquetas, separadas por comas
                <input className="tar-input" aria-label="Etiquetas" defaultValue={t.etiquetas.join(', ')} key={`t-${t.etiquetas.join()}`} placeholder="renta, laboral…"
                  onBlur={(e) => {
                    const v = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))]
                    if (v.join() !== t.etiquetas.join()) void cambiar({ etiquetas: v }, v.length ? `Etiquetas: ${v.join(', ')}.` : 'Sin etiquetas.')
                  }} />
              </label>
            </section>
          )}

          {ver.visto && (
            <section className="tf-tarjeta" aria-label="Visto bueno">
              <label className="tar-check"><input type="checkbox" checked={t.pide_aprobacion} disabled={ocupado}
                onChange={(e) => void cambiar({ pide_aprobacion: e.target.checked }, e.target.checked ? 'Al terminarla, pasará a revisión de quien la encargó.' : 'Ya no pide aprobación.')} />
                Al terminarla, {nombreDe(t.creada_por)} tiene que darle el visto bueno</label>
            </section>
          )}

          {ver.resultado && (
            <section className="tf-tarjeta" aria-label="Resultado">
              <Seccion icono={<CheckCircle2 size={15} />} titulo="Resultado">
                {resultado && <p className="tf-resultado">{resultado.texto}<span className="tar-gris">{resultado.autor}, {diaHora(resultado.creado_at)}</span></p>}
                <PonerResultado hay={!!resultado} ocupado={ocupado} alGuardar={(texto) => hacer(async () => { await api.comentar(cuenta, 'tarea', id, texto, { datos: { resultado: true } }); return 'Resultado guardado. También queda en la conversación.' })} />
              </Seccion>
            </section>
          )}
        </main>

        {/* La conversación, siempre al lado */}
        <aside className="tf-chat" aria-label="Conversación de la tarea">
          <div className="tf-chat-pestanas" role="tablist">
            <button role="tab" aria-selected={pestana === 'conversacion'} onClick={() => setPestana('conversacion')}>Conversación</button>
            <button role="tab" aria-selected={pestana === 'todo'} onClick={() => setPestana('todo')}>Todo lo que pasó</button>
          </div>
          <ResumenIa cuenta={cuenta} tarea={id} charla={charlaQ.data ?? []} />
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

/** Lo de una tarea que se enseña o se guarda con un botón. Lo que tiene datos sale abierto de entrada. */
type Trozo = 'listas' | 'archivos' | 'subtareas' | 'avisos' | 'personas' | 'tiempo' | 'etiquetas' | 'visto' | 'resultado'

const extension = (nombre: string): string => /\.([a-z0-9]{1,5})$/i.exec(nombre)?.[1].toLowerCase() ?? ''

/** El tiempo de la tarea: lo apuntado más lo que corre, y el botón de empezar o parar. */
function Cronometro({ minutos, previstos, desde, ocupado, alPulsar }: { minutos: number; previstos: number | null; desde: string | null; ocupado: boolean; alPulsar: () => void }) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!desde) return
    const r = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(r)
  }, [desde])
  const s = desde ? Math.max(0, Math.floor((ahora - Date.parse(desde)) / 1000)) : 0
  const dos = (n: number) => String(n).padStart(2, '0')
  const total = minutos * 60 + s
  return (
    <span className="tf-crono" data-corre={!!desde}>
      <b>{desde ? `${Math.floor(total / 3600)}:${dos(Math.floor(total / 60) % 60)}:${dos(total % 60)}` : tiempo(minutos)}</b>
      {previstos ? <span>de {tiempo(previstos)}</span> : null}
      <button type="button" disabled={ocupado} onClick={alPulsar}>{desde ? <><Pause size={13} aria-hidden />Parar</> : <><Play size={13} aria-hidden />Empezar a contar</>}</button>
    </span>
  )
}

/** Una lista nueva nace con su primer punto: una lista vacía no existe en la base. */
function NuevaLista({ usadas, alCrear }: { usadas: string[]; alCrear: (lista: string, texto: string) => Promise<unknown> }) {
  const [abierta, setAbierta] = useState(false)
  const [nombre, setNombre] = useState('')
  const [punto, setPunto] = useState('')
  if (!abierta) return <button type="button" className="tf-nueva-lista" onClick={() => setAbierta(true)}><Plus size={14} aria-hidden />Nueva lista</button>
  const repetida = usadas.includes(nombre.trim())
  return (
    <form className="tf-nueva-lista-campos" onSubmit={(e) => {
      e.preventDefault()
      if (!nombre.trim() || !punto.trim() || repetida) return
      void alCrear(nombre.trim(), punto.trim())
      setNombre(''); setPunto(''); setAbierta(false)
    }}>
      <input className="tar-input" autoFocus maxLength={80} aria-label="Nombre de la lista" placeholder="Nombre de la lista" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <input className="tar-input" maxLength={500} aria-label="Primer punto" placeholder="Su primer punto" value={punto} onChange={(e) => setPunto(e.target.value)} />
      <button type="submit" className="tar-boton principal" disabled={!nombre.trim() || !punto.trim() || repetida}>Crear lista</button>
      <button type="button" className="tar-boton" onClick={() => setAbierta(false)}>Cancelar</button>
      {repetida && <span className="tar-rojo">Ya hay una lista con ese nombre.</span>}
    </form>
  )
}

function PonerResultado({ hay, ocupado, alGuardar }: { hay: boolean; ocupado: boolean; alGuardar: (texto: string) => Promise<unknown> }) {
  const [v, setV] = useState('')
  return (
    <div className="tf-poner-resultado">
      <textarea className="tar-input" rows={2} aria-label="Escribir el resultado" placeholder={hay ? 'Escribir otro resultado, que pasa a ser el que vale' : 'Qué se ha entregado o en qué ha quedado'} value={v} onChange={(e) => setV(e.target.value)} />
      <button type="button" className="tar-boton" disabled={ocupado || !v.trim()} onClick={() => { const x = v.trim(); setV(''); void alGuardar(x) }}>Guardar resultado</button>
    </div>
  )
}
