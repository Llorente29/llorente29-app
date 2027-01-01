// src/modules/conta/crm/hoy/Tabla.tsx
//
// HOY4 · La tabla de lo que hay para hoy, con las piezas de la lista de Tareas (lista.css): una fila por cosa y los grupos que se pliegan.
import { useState, type ReactNode } from 'react'
import { Bell, ChevronDown, ChevronRight, Mail, MessageCircle } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Prioridad } from '@/modules/conta/crm/tareas/ListaTareas'
import { GRUPOS, type Pendiente } from '@/modules/conta/crm/hoy/pendiente'

const BOTON = { notificacion: 'Abrir', mensaje: 'Contestar', tarea: 'Abrir' } as const

export function Tabla({ filas, persona, conPersona, elegida, abierta, alHacer, alPulsar, detalle, porGrupo, alAsignar }: {
  filas: readonly Pendiente[]; persona: (u: string) => PersonaEquipo | null; conPersona: boolean; elegida: string | null; abierta: string | null
  alHacer: (f: Pendiente) => void; alPulsar: (f: Pendiente) => void; detalle: (f: Pendiente) => ReactNode; porGrupo: Record<string, number>
  alAsignar: (f: Pendiente, ancla: HTMLElement) => void
}) {
  const [plegados, setPlegados] = useState<Record<string, boolean>>({}), [enteros, setEnteros] = useState<Record<string, boolean>>({})
  const grupos = Object.keys(GRUPOS).map((g) => ({ g, suyas: filas.filter((f) => f.grupo === g) })).filter((x) => x.suyas.length)
  return (
    <div className="ht" data-persona={conPersona}>
      <div className="ht-cabeza" aria-hidden><span>Asunto</span><span>Cliente</span><span>Origen</span><span>Plazo</span><span>Estado</span>{conPersona && <span>La lleva</span>}<span /></div>
      {grupos.map(({ g, suyas }) => {
        const ver = plegados[g] ? [] : enteros[g] ? suyas : suyas.slice(0, porGrupo[g])
        return (
          <section key={g} aria-label={GRUPOS[g]}>
            <h2><button type="button" className="tl-plegar" aria-expanded={!plegados[g]} onClick={() => setPlegados({ ...plegados, [g]: !plegados[g] })}>{plegados[g] ? <ChevronRight size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}{GRUPOS[g]}<span>{suyas.length}</span></button></h2>
            {ver.map((f) => {
              const p = f.usuario ? persona(f.usuario) : null
              return (
                <div key={f.clave} className="ht-bloque" data-clave={f.clave} data-abierta={abierta === f.clave} data-elegida={elegida === f.clave}>
                  <div className="ht-fila">
                    <button type="button" className="ht-asunto" aria-expanded={abierta === f.clave} onClick={() => alPulsar(f)}>
                      <span className="ht-titulo">{f.titulo}</span>{f.tarea && <Prioridad t={f.tarea} />}
                    </button>
                    <span className="ht-cliente" title={f.cliente ?? undefined}>{f.cliente}</span>
                    <span className="ht-via" data-clase={f.clase}>{f.clase === 'notificacion' ? <Bell size={14} aria-hidden /> : f.clase === 'tarea' ? <button type="button" className="ht-circulo" aria-label={`Marcar como hecha: ${f.titulo}`} onClick={() => alHacer(f)} /> : f.via === 'WhatsApp' ? <MessageCircle size={14} aria-hidden /> : <Mail size={14} aria-hidden />}<span>{f.via}</span></span>
                    <span className="ht-plazo" data-tarde={f.tarde} data-hoy={f.plazo === 'Hoy' && !f.tarde}>{f.plazo}</span>
                    <span className="ht-estado" data-tono={f.tono}>{f.estado}</span>
                    {conPersona && <button type="button" className="ht-quien" data-sin={!f.usuario} aria-label={`La lleva ${f.usuario ? p?.nombre ?? 'alguien que ya no está' : 'nadie'}. Cambiar: ${f.titulo}`} onClick={(e) => alAsignar(f, e.currentTarget)}>{f.usuario ? <><Cara persona={p} nombre={p?.nombre} tam={22} titulo={false} /><span>{p?.nombre ?? 'Ya no está'}</span></> : <><span className="hp-hueco" aria-hidden /><span>Asignar</span></>}</button>}
                    <button type="button" className="hp-ir" onClick={() => alPulsar(f)}>{BOTON[f.clase]}</button>
                  </div>
                  {abierta === f.clave && detalle(f)}
                </div>)
            })}
            {!plegados[g] && suyas.length > ver.length && <button type="button" className="ht-mas" onClick={() => setEnteros({ ...enteros, [g]: true })}>Ver {suyas.length - ver.length} más</button>}
          </section>)
      })}
    </div>
  )
}
