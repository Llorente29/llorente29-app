// src/modules/conta/crm/buscar/Buscador.tsx
//
// CRM14 · El buscador del CRM (Ctrl K o «Buscar o hacer…» en el menú). Como en Linear, Attio o HubSpot: se escribe y
// salen a la vez personas (también las que solo están en Bitrix24), fichas (propias y copiadas de Bitrix24),
// conversaciones, tareas y lo que se puede hacer. Flechas para moverse, Intro para abrir, Esc para cerrar. Sin escribir
// nada, lo de cada día (nueva tarea, mensajes sin contestar, ir a cada pantalla).
//
// Cada grupo de la base va por su lado: el que tarda dice «Buscando…» y el que falla lo dice en su sitio, sin tapar a
// los demás (regla 8). Nada se esconde: lo archivado, lo hecho y lo desactivado sale en gris al final (regla 7).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight, CheckCircle2, Globe, Inbox, Kanban, Mail, MessageCircle, Moon, Plus, Rows3, Search, Sun, Users, type LucideIcon,
} from 'lucide-react'
import { NOMBRE_CANAL } from '@/modules/conta/crm/web/canales'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Ico } from '@/modules/conta/crm/piel/Piel'
import type { ColorCrm } from '@/modules/conta/crm/piel/navegacion'
import { useForma } from '@/modules/conta/crm/piel/forma'
import { estaAbierta, nombreEstado, plazo } from '@/modules/conta/crm/tareas/modelo'
import {
  acciones, accionesQueEncajan, enFila, MINIMO_BASE, nadaCon, NOMBRE_GRUPO, nombrePlazo, ordenDeGrupos, personasQueEncajan,
  type Grupo, type Hacer, type Opcion, type TipoGrupo,
} from '@/modules/conta/crm/buscar/modelo'
import { chipSuspendido } from '@/modules/conta/crm/suspension/modelo'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import { buscarConversaciones, buscarFichas, buscarTareas, leerNombres, type FichaBuscada, type Nombres } from '@/modules/conta/crm/buscar/api'
import './buscar.css'

const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 })

/** El icono y el color de cada acción y de cada grupo (los mismos que en el menú para las pantallas). */
const ASPECTO: Record<string, { icono: LucideIcon; color: ColorCrm }> = {
  'hacer:tarea': { icono: Plus, color: 'verde' }, 'hacer:sin-contestar': { icono: Inbox, color: 'azul' },
  'hacer:oscuro': { icono: Moon, color: 'gris' }, 'hacer:claro': { icono: Sun, color: 'gris' },
  'hacer:compacto': { icono: Rows3, color: 'gris' }, 'hacer:comodo': { icono: Rows3, color: 'gris' },
  'ir:hoy': { icono: Sun, color: 'ambar' }, 'ir:bandeja': { icono: Inbox, color: 'azul' }, 'ir:tareas': { icono: CheckCircle2, color: 'verde' },
  'ir:informes': { icono: Kanban, color: 'gris' }, 'ir:equipo': { icono: Users, color: 'rosa' }, 'ir:copiaBitrix': { icono: ArrowRight, color: 'turquesa' },
  'ir:clientes': { icono: Users, color: 'violeta' }, 'ir:chat': { icono: MessageCircle, color: 'verde' }, 'ir:responsablesBitrix': { icono: Users, color: 'turquesa' },
  'ir:sumied': { icono: ArrowRight, color: 'gris' },
  ficha: { icono: Kanban, color: 'violeta' }, tarea: { icono: CheckCircle2, color: 'verde' },
  whatsapp: { icono: MessageCircle, color: 'verde' }, correo: { icono: Mail, color: 'azul' }, web: { icono: Globe, color: 'turquesa' },
}

/** Lo escrito, con un respiro de 180 ms antes de preguntar a la base (no una consulta por tecla). */
function useConRespiro(texto: string, ms = 180): string {
  const [v, setV] = useState(texto)
  useEffect(() => { const t = window.setTimeout(() => setV(texto), ms); return () => window.clearTimeout(t) }, [texto, ms])
  return v
}

function opcionDeFicha(f: FichaBuscada, n: Nombres | undefined, suspendida: string | null): Opcion {
  const paso = f.paso_id ? n?.pasos.get(f.paso_id) : undefined
  const embudo = f.embudo_id ? n?.embudos.get(f.embudo_id) : paso ? n?.embudos.get(paso.embudo_id) : undefined
  const apagado = !!f.archivado_at || !!f.externo_borrado_at
  const donde = [embudo, paso?.nombre].filter(Boolean).join(' · ')
  return {
    clave: `ficha:${f.id}`, tipo: 'ficha', titulo: f.titulo || 'Ficha sin nombre',
    apoyo: [apagado ? (f.externo_borrado_at ? 'Borrada en Bitrix24' : 'Archivada') : null, donde || null, f.telefono, f.correo].filter(Boolean).join(' · ') || null,
    derecha: [suspendida ? `🔴 ${suspendida}` : null, f.importe ? euros(Number(f.importe)) : null, f.externo_crm === 'bitrix24' ? 'de Bitrix24' : null].filter(Boolean).join(' · ') || null,
    apagado, hacer: { ficha: f.id },
  }
}


export default function Buscador({ cuenta, base, volver, equipo, alHacer, alCerrar }: {
  cuenta: string; base: string; volver: string; equipo: readonly PersonaEquipo[]
  alHacer: (h: Hacer) => void; alCerrar: () => void
}) {
  const [forma, cambiarForma] = useForma()
  const [texto, setTexto] = useState('')
  const [sel, setSel] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const quieto = useConRespiro(texto)
  const conBase = quieto.trim().length >= MINIMO_BASE

  useEffect(() => { entrada.current?.focus() }, [])

  const nombres = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'nombres'], queryFn: () => leerNombres(cuenta), staleTime: 10 * 60_000 })
  const fichasQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'fichas', quieto], queryFn: () => buscarFichas(cuenta, quieto), enabled: conBase, staleTime: 30_000, retry: false })
  const convQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'conversaciones', quieto], queryFn: () => buscarConversaciones(cuenta, quieto), enabled: conBase, staleTime: 30_000, retry: false })
  // SUS1 · La marca roja del cliente suspendido por impago, en sus fichas y conversaciones.
  const { indice: susp } = useSuspendidos(cuenta)
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'tareas', quieto], queryFn: () => buscarTareas(cuenta, quieto), enabled: conBase, staleTime: 30_000, retry: false })

  const grupos = useMemo<Grupo[]>(() => {
    const t = texto.trim()
    const todasAcc = accionesQueEncajan(acciones(base, volver, forma), t)
    const delGrupo = (tipo: TipoGrupo): Grupo => {
      const g: Grupo = { tipo, nombre: NOMBRE_GRUPO[tipo], opciones: [] }
      const esperando = t.length >= MINIMO_BASE && (quieto !== texto)
      switch (tipo) {
        case 'hacer': case 'ir': g.opciones = todasAcc.filter((a) => a.tipo === tipo); break
        case 'persona': g.opciones = personasQueEncajan(equipo, t); break
        case 'ficha':
          g.opciones = (fichasQ.data ?? []).map((f) => opcionDeFicha(f, nombres.data, chipSuspendido(susp.porFicha.get(f.id))))
          g.buscando = esperando || fichasQ.isFetching; g.error = fichasQ.error ? (fichasQ.error as Error).message : null; break
        case 'conversacion':
          g.opciones = (convQ.data ?? []).map((c) => ({
            clave: `conv:${c.id}`, tipo: 'conversacion' as const, titulo: c.nombre || c.cliente_nombre || c.contacto,
            apoyo: [NOMBRE_CANAL[c.canal], c.contacto].join(' · '),
            derecha: [c.registro_id && susp.porFicha.has(c.registro_id) ? '🔴 Suspendido' : null,
              c.estado === 'sin_contestar' ? 'Sin contestar' : c.estado === 'cerrada' ? 'Cerrada' : 'Contestada'].filter(Boolean).join(' · '),
            apagado: c.estado === 'cerrada', hacer: { ruta: `${base}/crm?conversacion=${c.id}` },
          }))
          g.buscando = esperando || convQ.isFetching; g.error = convQ.error ? (convQ.error as Error).message : null; break
        case 'tarea':
          g.opciones = (tareasQ.data ?? []).map((x) => ({
            clave: `tarea:${x.id}`, tipo: 'tarea' as const, titulo: x.titulo,
            apoyo: [x.registro_titulo, estaAbierta(x.estado) ? null : nombreEstado(x.estado)].filter(Boolean).join(' · ') || null,
            derecha: estaAbierta(x.estado) ? nombrePlazo(plazo(x)) : null,
            apagado: !estaAbierta(x.estado), hacer: { ruta: `${base}/crm/tareas?tarea=${x.id}` },
          }))
          g.buscando = esperando || tareasQ.isFetching; g.error = tareasQ.error ? (tareasQ.error as Error).message : null; break
      }
      return g
    }
    return ordenDeGrupos(t).map(delGrupo).filter((g) => g.opciones.length || g.buscando || g.error)
  }, [texto, quieto, base, volver, forma, equipo, fichasQ.data, fichasQ.isFetching, fichasQ.error, convQ.data, convQ.isFetching, convQ.error,
    tareasQ.data, tareasQ.isFetching, tareasQ.error, nombres.data, susp])

  const fila = enFila(grupos)
  const i = Math.min(sel, Math.max(0, fila.length - 1))
  const elegida = fila[i] ?? null
  useEffect(() => { lista.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }) }, [i])

  const elegir = (o: Opcion) => {
    if ('forma' in o.hacer) { cambiarForma(o.hacer.forma); return }
    alHacer(o.hacer)
  }
  const tecla = (e: React.KeyboardEvent) => {
    // Las teclas del buscador no llegan a la pantalla de debajo (Hoy, Bandeja… tienen las suyas).
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); alCerrar() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(i + 1, fila.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && elegida) { e.preventDefault(); elegir(elegida) }
  }

  const buscandoAlgo = grupos.some((g) => g.buscando)
  const nada = texto.trim() && !fila.length && !buscandoAlgo && !grupos.some((g) => g.error)
  const indice = new Map(fila.map((o, k) => [o.clave, k]))

  return createPortal(
    <div className="cx"><div className="crm-piel crm-flotante" data-tema={forma.tema} data-densidad={forma.densidad}>
      <div className="bus-velo" onMouseDown={alCerrar}>
        <div className="bus-caja" role="dialog" aria-modal="true" aria-label="Buscar o hacer" onMouseDown={(e) => e.stopPropagation()} onKeyDown={tecla}>
          <label className="bus-entrada">
            <Search size={17} aria-hidden />
            <input ref={entrada} value={texto} onChange={(e) => { setTexto(e.target.value); setSel(0) }}
              placeholder="Escribe lo que quieres hacer o a quién buscas…" aria-label="Buscar o hacer"
              role="combobox" aria-expanded aria-controls="bus-lista" aria-activedescendant={elegida ? `bus-${elegida.clave}` : undefined} />
            <button type="button" className="bus-cerrar" onClick={alCerrar}><span className="bus-cerrar-tecla">Esc</span><span className="bus-cerrar-texto">Cerrar</span></button>
          </label>
          <div className="bus-lista" id="bus-lista" role="listbox" aria-label="Resultados" ref={lista}>
            {grupos.map((g) => (
              <section key={g.tipo} className="bus-grupo" aria-label={g.nombre}>
                <h3 className="bus-grupo-titulo">{g.nombre}{g.buscando && <span className="bus-buscando"> · buscando…</span>}</h3>
                {g.error && <p className="bus-falla" role="alert">{g.error}</p>}
                {g.opciones.map((o) => {
                  const k = indice.get(o.clave) ?? -1
                  return (
                    <div key={o.clave} id={`bus-${o.clave}`} role="option" aria-selected={k === i} data-i={k}
                      className={`bus-op${o.apagado ? ' bus-apagada' : ''}`} onMouseMove={() => k !== i && setSel(k)} onClick={() => elegir(o)}>
                      <Icono o={o} />
                      <span className="bus-op-texto"><span className="bus-op-titulo">{o.titulo}</span>{o.apoyo && <span className="bus-op-apoyo">{o.apoyo}</span>}</span>
                      {o.derecha && <span className="bus-op-der">{o.derecha}</span>}
                      {k === i && <kbd className="bus-tecla bus-intro" aria-hidden>Intro</kbd>}
                    </div>
                  )
                })}
              </section>
            ))}
            {nada && <p className="bus-nada">{nadaCon(texto)}</p>}
            {texto.trim().length === 1 && <p className="bus-pista">Las personas y lo que se puede hacer salen desde la primera letra; fichas, tareas y conversaciones, desde la segunda.</p>}
          </div>
          <footer className="bus-pie">
            <span><kbd className="bus-tecla">↑</kbd><kbd className="bus-tecla">↓</kbd> moverte</span>
            <span><kbd className="bus-tecla">Intro</kbd> abrir</span>
            <span><kbd className="bus-tecla">Esc</kbd> cerrar</span>
            <span className="bus-pie-der">Busca por nombre, teléfono, correo o NIF</span>
          </footer>
        </div>
      </div>
    </div></div>,
    document.body,
  )
}

function Icono({ o }: { o: Opcion }): ReactNode {
  if (o.persona) return <Cara persona={o.persona} tam={24} titulo={false} />
  const clave = o.tipo === 'conversacion' ? (o.apoyo?.startsWith('WhatsApp') ? 'whatsapp' : o.apoyo?.startsWith(NOMBRE_CANAL.web) ? 'web' : 'correo') : o.tipo === 'ficha' || o.tipo === 'tarea' ? o.tipo : o.clave
  const a = ASPECTO[clave] ?? { icono: ArrowRight, color: 'gris' as ColorCrm }
  return <Ico icono={a.icono} color={a.color} />
}
