// src/modules/conta/crm/clientes/ficha/Escribir.tsx
//
// CRM24 · «Escribir» en la ficha 360 (módulo 3, PR 3b), como la maqueta aprobada por Julio el 14/12: pestañas Nota,
// WhatsApp, Correo, Llamada y Tarea encima de la línea de tiempo. Nota, Llamada y Tarea se guardan aquí, colgadas del
// cliente (conta_crm_cliente_nota y conta_crm_cliente_tarea). El correo se envía desde la Bandeja, con su
// conversación: aquí se dice y se lleva allí. WAPL · El WhatsApp sí sale de aquí, con una plantilla aprobada. Regla 8: guardar confirma con
// contenido o falla en pantalla.
// Ficha v4 · PR 2: plegado en una línea («Escribe una nota interna o un mensaje al cliente…», N y T); la nota interna, en
// ámbar («solo la ve el despacho»); WhatsApp y correo dicen a quién («Para: … · Cambiar»).
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckSquare, Mail, MessageCircle, Phone, StickyNote } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import { rutaConta } from '@/config/navegacion'
import { apuntarNota, crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import EscribirPlantilla from '@/modules/conta/crm/whatsapp/EscribirPlantilla'
import { conversacionDe } from '@/modules/conta/crm/whatsapp/api'
import { dejaWhatsApp } from '@/modules/conta/crm/embudos/clientes/modelo'
import { EVENTO_ESCRIBIR, type AbrirEscritor, type Destinatario, type Pestana } from '@/modules/conta/crm/clientes/ficha/escritor'

const PESTANAS: { id: Pestana; etiqueta: string; icono: typeof Mail }[] = [
  { id: 'nota', etiqueta: 'Nota interna', icono: StickyNote },
  { id: 'wa', etiqueta: 'WhatsApp', icono: MessageCircle },
  { id: 'correo', etiqueta: 'Correo', icono: Mail },
  { id: 'llamada', etiqueta: 'Llamada', icono: Phone },
  { id: 'tarea', etiqueta: 'Tarea', icono: CheckSquare },
]

export function Escribir({ cuenta, partyId, nombre, yo, correo, alGuardar, telefonos = [], correos = [] }: {
  cuenta: string; partyId: string; nombre: string; yo: string | null; correo: string | null; alGuardar: () => Promise<unknown>
  telefonos?: readonly Destinatario[]; correos?: readonly Destinatario[]
}) {
  const [pestana, setPestana] = useState<Pestana>('nota')
  const [texto, setTexto] = useState('')
  const [para, setPara] = useState('')
  const [vence, setVence] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  // Ficha v4 · PR 2 · Plegado en una línea mientras no se usa (44 px en vez de 150). N lo abre en Nota; T, en Tarea.
  const [abierto, setAbierto] = useState(false)
  const [destino, setDestino] = useState<{ wa: number; correo: number }>({ wa: 0, correo: 0 })
  const [cambiando, setCambiando] = useState(false)
  const caja = useRef<HTMLElement | null>(null)
  // El foco va a la caja cuando ya está pintada (tras abrir o cambiar de modo desde fuera o desde la línea).
  const [foco, setFoco] = useState(0)
  useEffect(() => {
    if (!foco || !abierto) return
    caja.current?.querySelector<HTMLElement>('textarea, input.fc-esc-caja')?.focus()
  }, [foco, abierto, pestana])
  useEffect(() => {
    const f = (e: Event) => {
      const { modo, dato } = (e as CustomEvent<AbrirEscritor>).detail
      if (dato && modo === 'wa') setDestino((x) => ({ ...x, wa: Math.max(0, telefonos.findIndex((t) => t.dato === dato)) }))
      setPestana(modo); setAbierto(true); setAviso(null); setFoco((n) => n + 1)
    }
    window.addEventListener(EVENTO_ESCRIBIR, f)
    return () => window.removeEventListener(EVENTO_ESCRIBIR, f)
  }, [telefonos])
  const lista = pestana === 'wa' ? telefonos : pestana === 'correo' ? correos : []
  const elegido = lista[Math.min(pestana === 'wa' ? destino.wa : destino.correo, Math.max(0, lista.length - 1))] ?? null
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000, enabled: pestana === 'tarea' })
  const personas = personasQ.data ?? []
  // WAPL · Si ese teléfono ha escrito en las últimas 24 horas se le contesta en su conversación; si no, se le escribe desde aquí con una plantilla.
  const telefono = pestana === 'wa' ? elegido?.dato ?? null : null
  const waQ = useQuery({ queryKey: ['crm', cuenta, 'wa-de', telefono], queryFn: () => conversacionDe(cuenta, telefono!), enabled: !!telefono })
  const hacerWa = async (f: () => Promise<string | void>) => {
    setAviso(null)
    try { const t = await f(); if (t) setAviso({ ok: true, texto: t }); await alGuardar(); return true } catch (e) { setAviso({ ok: false, texto: `No se ha enviado: ${(e as Error).message}` }); return false }
  }

  const guardar = async () => {
    const t = texto.trim()
    if (!t || ocupado) return
    setOcupado(true); setAviso(null)
    try {
      if (pestana === 'tarea') {
        const responsable = para || yo || undefined
        await crearTareaDelCliente(cuenta, partyId, { titulo: t.slice(0, 200), responsable_id: responsable, vence_at: deCampoFecha(vence) ?? undefined })
        const quien = !responsable || responsable === yo ? 'para ti' : `para ${personas.find((p) => p.user_id === responsable)?.nombre ?? 'esa persona'} (avisada)`
        setAviso({ ok: true, texto: `Tarea creada ${quien} en la ficha de ${nombre}: «${t.slice(0, 200)}». Sale también en Tareas.` })
        setVence('')
      } else {
        const tipo = pestana === 'llamada' ? 'llamada' : 'nota'
        await apuntarNota(cuenta, partyId, tipo, t)
        setAviso({ ok: true, texto: `${tipo === 'llamada' ? 'Llamada apuntada' : 'Nota guardada'} en la ficha de ${nombre}. La ve todo el equipo.` })
      }
      setTexto('')
      await alGuardar()
    } catch (e) {
      setAviso({ ok: false, texto: `No se ha guardado: ${(e as Error).message}` })
    } finally {
      setOcupado(false)
    }
  }

  const escribe = pestana === 'nota' || pestana === 'llamada' || pestana === 'tarea'
  if (!abierto) {
    return (
      <button type="button" className="f4-esc-linea" onClick={() => { setPestana('nota'); setAbierto(true); setFoco((n) => n + 1) }}
        aria-label="Escribir una nota interna o un mensaje al cliente · N" title="Nota · N · Tarea · T">
        <StickyNote size={15} aria-hidden /><span>Escribe una nota interna o un mensaje al cliente…</span>
        <span className="f4-esc-teclas" aria-hidden><kbd>N</kbd><kbd>T</kbd></span>
      </button>
    )
  }
  return (
    <section className="crm-tarjeta fc-esc" aria-label="Escribir" data-modo={pestana} ref={caja}
      onKeyDown={(e) => { if (e.key === 'Escape' && !texto.trim()) { e.stopPropagation(); setAbierto(false); setCambiando(false) } }}>
      <div className="fc-esc-tipos" role="tablist" aria-label="Qué escribir">
        {PESTANAS.map((p) => {
          const I = p.icono
          return (
            <button key={p.id} role="tab" aria-selected={pestana === p.id} className="fc-esc-tipo" onClick={() => { setPestana(p.id); setAviso(null); setCambiando(false) }}>
              <I size={13} aria-hidden />{p.etiqueta}
            </button>
          )
        })}
      </div>
      {(pestana === 'wa' || pestana === 'correo') && (
        <div className="f4-esc-para">
          {elegido ? (
            <>
              <span>Para:</span><b>{elegido.nombre}</b><span className="f4-esc-canal">{pestana === 'wa' ? 'WhatsApp' : 'Correo'}</span><span className="fc-tenue">{elegido.dato}</span>
              {lista.length > 1 && <button type="button" className="cl-enlace fc-der" aria-expanded={cambiando} onClick={() => setCambiando(!cambiando)}>Cambiar</button>}
            </>
          ) : <span className="fc-tenue">{pestana === 'wa' ? 'No tiene teléfono apuntado, ni él ni sus personas de contacto.' : 'No tiene correo apuntado, ni él ni sus personas de contacto.'}</span>}
          {cambiando && (
            <div className="f4-esc-elegir" role="group" aria-label={pestana === 'wa' ? '¿A quién escribes por WhatsApp?' : '¿A quién escribes?'}>
              {lista.map((d, i) => (
                <button key={d.clave} type="button" className="f4-aquien-op" aria-pressed={d === elegido}
                  onClick={() => { setDestino((x) => (pestana === 'wa' ? { ...x, wa: i } : { ...x, correo: i })); setCambiando(false) }}>
                  <span className="f4-aquien-tx"><b>{d.nombre}</b><small>{d.dato}</small></span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {escribe ? (
        <>
          {pestana === 'tarea' ? (
            <input className="fc-esc-caja fc-esc-linea" value={texto} maxLength={200} onChange={(e) => setTexto(e.target.value)} aria-label="Qué hay que hacer"
              placeholder="Qué hay que hacer con este cliente… (Intro para crearla)" onKeyDown={(e) => { if (e.key === 'Enter') void guardar() }} />
          ) : (
            <textarea className="fc-esc-caja" value={texto} onChange={(e) => setTexto(e.target.value)} rows={3}
              aria-label={pestana === 'llamada' ? 'Qué se habló en la llamada' : 'Nota'}
              placeholder={pestana === 'llamada' ? 'Qué se habló en la llamada y qué queda pendiente…' : 'Escribe una nota sobre el cliente…'}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void guardar() }} />
          )}
          <div className="fc-esc-pie">
            {pestana === 'tarea' ? (
              <>
                <select className="fc-esc-campo" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Para quién">
                  <option value="">Para mí</option>
                  {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>Para {p.nombre}</option>)}
                </select>
                <input type="datetime-local" className="fc-esc-campo" value={vence} onChange={(e) => setVence(e.target.value)} aria-label="Vence" />
              </>
            ) : <span className={pestana === 'nota' ? 'f4-esc-interna' : undefined}>{pestana === 'nota' ? 'Nota interna · solo la ve el despacho' : 'Visible para todo el equipo'}</span>}
            <span className="fc-der">
              <button className="eq-boton eq-boton-accion" disabled={!texto.trim() || ocupado} onClick={() => void guardar()}>
                {ocupado ? 'Guardando…' : pestana === 'tarea' ? 'Crear tarea' : 'Guardar'}
              </button>
            </span>
          </div>
        </>
      ) : pestana === 'wa' ? (
        !elegido || !telefono ? null : waQ.isPending ? <p className="fc-tenue">Mirando si ya habéis hablado…</p> : waQ.isError ? <p className="eq-error" role="alert">{(waQ.error as Error).message}</p>
          : waQ.data && dejaWhatsApp(waQ.data.ultima_entrada_at, new Date()) ? (
            <div className="fc-esc-caja fc-esc-fuera">Te ha escrito en las últimas 24 horas: puedes contestarle con normalidad en <Link className="cl-enlace" to={rutaConta(`crm?conversacion=${waQ.data.id}`)}>su conversación</Link>.</div>
          ) : (
            <EscribirPlantilla key={telefono} cuenta={cuenta} destino={{ cuenta, party: partyId, telefono }} nombre={elegido.nombre} telefono={telefono} hacer={hacerWa}
              porque={waQ.data?.ultima_entrada_at ? 'Han pasado más de 24 horas desde su último mensaje.' : 'Aún no te ha escrito por WhatsApp.'} />
          )
      ) : (
        <div className="fc-esc-caja fc-esc-fuera">
          Los correos se envían desde <Link className="cl-enlace" to={rutaConta('crm')}>Conversaciones</Link>, con el buzón del despacho, para que la respuesta vuelva al mismo sitio.{(elegido?.dato ?? correo) && <> O ábrelo en tu programa de correo: <a className="cl-enlace" href={`mailto:${elegido?.dato ?? correo}`}>{elegido?.dato ?? correo}</a>.</>}
        </div>
      )}
      {aviso && <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}
