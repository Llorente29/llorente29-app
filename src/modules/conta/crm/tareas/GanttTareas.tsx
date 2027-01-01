// src/modules/conta/crm/tareas/GanttTareas.tsx
//
// GAN1 · El Gantt: una fila por tarea y una barra de cuándo empieza a cuándo vence, con flechas entre las que se esperan.
//   · Se arrastra la barra para moverla, sus puntas para alargarla, y el punto del final hasta otra tarea para que esa la espere.
//     Con el teclado, sobre la barra: ← y → la mueven un día; con Mayúsculas, cambian el final. Todo con «Deshacer».
//   · La que empieza antes de que acabe la que espera sale con la flecha en rojo, y «Colocarlas detrás» las ordena.
//   · Nada se esconde (regla 7): lo que no tiene fecha está en su fila con «Poner fecha», y lo que cae fuera de los días
//     dibujados, pegado al borde. Solo se pintan las filas que se ven, para que mil tareas vayan igual de ligeras.
// En el móvil, el dedo desplaza y un toque abre la tarea; las fechas se cambian allí.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, CornerDownRight, Lock } from 'lucide-react'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import type { AbrirCelda } from '@/modules/conta/crm/tareas/celdas'
import { avance, choca, diasEntre, ESCALAS, pegaDelLazo, rangoGantt, renglones, type Escala, type Lazo } from '@/modules/conta/crm/tareas/gantt'
import { diaCorto, diaMadrid, estaAbierta, nombreEstado, quienTarea, sumarDias, type GrupoTareas, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

const ALTO = 36
const MES = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const MES_CORTO = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short' })
const DIA_SEMANA = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'narrow' })
const deDia = (d: string) => new Date(`${d}T12:00:00Z`)

type Arrastre = { id: string; que: 'mover' | 'inicio' | 'fin' | 'lazo'; x0: number; dias: number; movido: boolean; hasta?: { x: number; y: number }; sobre?: string | null }

export default function GanttTareas({ grupos, tareas, lazos, escala, alEscala, nombreDe, abierta, alAbrir, abrirCelda, alCorrer, alEstirar, alEnlazar, alColocar }: {
  grupos: GrupoTareas[]; tareas: TareaFila[]; lazos: readonly Lazo[]
  escala: Escala; alEscala: (e: Escala) => void
  nombreDe: (u: string | null) => string; abierta: string | null; alAbrir: (id: string) => void; abrirCelda: AbrirCelda
  alCorrer: (t: TareaFila, dias: number) => void; alEstirar: (t: TareaFila, punta: 'inicio' | 'fin', dias: number) => void
  /** «tarea» esperará a «previa». */
  alEnlazar: (tarea: TareaFila, previa: TareaFila) => void
  alColocar: () => void
}) {
  const marco = useRef<HTMLDivElement>(null)
  const cuerpo = useRef<HTMLDivElement>(null)
  const [plegados, setPlegados] = useState<ReadonlySet<string>>(new Set())
  const [ventana, setVentana] = useState({ desde: 0, hasta: 40 })
  const [arrastre, setArrastre] = useState<Arrastre | null>(null)
  const callarClic = useRef(false)
  const { px, delante } = ESCALAS.find((e) => e.clave === escala)!
  const rango = useMemo(() => rangoGantt(tareas, new Date(), delante), [tareas, delante])
  const filas = useMemo(() => renglones(grupos, rango, plegados), [grupos, rango, plegados])
  const ancho = rango.dias * px
  const xHoy = diasEntre(rango.inicio, diaMadrid(new Date())) * px
  const porId = useMemo(() => new Map(tareas.map((t) => [t.id, t] as const)), [tareas])
  const sitio = useMemo(() => new Map(filas.flatMap((f, i) => (f.que === 'tarea' ? [[f.t.id, i] as const] : []))), [filas])
  const chocan = useMemo(() => new Set(lazos.filter((l) => choca(porId.get(l.tarea_id), porId.get(l.depende_de))).map((l) => l.tarea_id)).size, [lazos, porId])

  const mirar = () => {
    const m = marco.current
    if (!m) return
    // De diez en diez, para no repintar a cada píxel.
    const desde = Math.max(0, Math.floor(m.scrollTop / ALTO / 10) * 10 - 10), hasta = Math.ceil((m.scrollTop + m.clientHeight) / ALTO / 10) * 10 + 10
    setVentana((v) => (v.desde === desde && v.hasta === hasta ? v : { desde, hasta }))
  }
  const irAHoy = () => marco.current?.scrollTo({ left: Math.max(0, xHoy - 4 * px) })
  // Al entrar y al cambiar de escala, hoy queda a la vista.
  useEffect(() => { irAHoy(); mirar() }, [px, rango.inicio]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.addEventListener('resize', mirar); return () => window.removeEventListener('resize', mirar) }, [])

  const dias = useMemo(() => Array.from({ length: rango.dias }, (_, i) => sumarDias(rango.inicio, i)), [rango])
  const meses = useMemo(() => {
    const m: { clave: string; desde: number; dias: number }[] = []
    dias.forEach((d, i) => { const u = m[m.length - 1]; if (u?.clave === d.slice(0, 7)) u.dias++; else m.push({ clave: d.slice(0, 7), desde: i, dias: 1 }) })
    return m
  }, [dias])

  const empezar = (e: React.PointerEvent<HTMLElement>, id: string, que: Arrastre['que']) => {
    if (e.button !== 0 || e.pointerType === 'touch') return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setArrastre({ id, que, x0: e.clientX, dias: 0, movido: false })
  }
  const llevar = (e: React.PointerEvent<HTMLElement>) => {
    if (!arrastre) return
    const movido = arrastre.movido || Math.abs(e.clientX - arrastre.x0) > 4
    if (arrastre.que !== 'lazo') { setArrastre({ ...arrastre, movido, dias: Math.round((e.clientX - arrastre.x0) / px) }); return }
    const c = cuerpo.current!.getBoundingClientRect()
    const sobre = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-gantt]')?.dataset.gantt ?? null
    setArrastre({ ...arrastre, movido: true, hasta: { x: e.clientX - c.left, y: e.clientY - c.top }, sobre: sobre === arrastre.id ? null : sobre })
  }
  const soltar = () => {
    const a = arrastre
    setArrastre(null)
    if (!a?.movido) return
    callarClic.current = true
    setTimeout(() => { callarClic.current = false }, 0)
    const t = porId.get(a.id)
    if (!t) return
    if (a.que === 'lazo') { const otra = a.sobre ? porId.get(a.sobre) : undefined; if (otra) alEnlazar(otra, t); return }
    if (!a.dias) return
    if (a.que === 'mover') alCorrer(t, a.dias); else alEstirar(t, a.que, a.dias)
  }
  const gestos = { onPointerMove: llevar, onPointerUp: soltar, onPointerCancel: () => setArrastre(null) }
  const tecla = (e: React.KeyboardEvent, t: TareaFila) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const d = e.key === 'ArrowRight' ? 1 : -1
    if (e.shiftKey) alEstirar(t, 'fin', d); else alCorrer(t, d)
  }

  /** La barra tal y como se ve ahora, contando lo que se está arrastrando. */
  const caja = (id: string): { x: number; w: number } | null => {
    const i = sitio.get(id)
    const f = i === undefined ? undefined : filas[i]
    if (f?.que !== 'tarea' || !f.barra) return null
    let x = f.barra.desde * px, w = f.barra.dias * px
    if (arrastre?.id === id && arrastre.que !== 'lazo') {
      const d = arrastre.dias * px
      if (arrastre.que === 'mover') x += d
      else if (arrastre.que === 'fin') w = Math.max(px, w + d)
      else { const n = Math.min(d, w - px); x += n; w -= n }
    }
    return { x, w }
  }
  const flechas = lazos.flatMap((l) => {
    const i = sitio.get(l.depende_de), j = sitio.get(l.tarea_id)
    if (i === undefined || j === undefined || Math.max(i, j) < ventana.desde || Math.min(i, j) > ventana.hasta) return []
    const a = caja(l.depende_de), b = caja(l.tarea_id)
    if (!a || !b) return []
    const x1 = a.x + a.w - 3, y1 = (i + 0.5) * ALTO, x2 = b.x + 3, y2 = (j + 0.5) * ALTO
    const medio = (i < j ? i + 1 : i) * ALTO
    const camino = x2 - x1 >= 18 ? `M${x1} ${y1}H${x1 + 9}V${y2}H${x2}` : `M${x1} ${y1}h9V${medio}H${x2 - 11}V${y2}H${x2}`
    return [{ clave: `${l.tarea_id}|${l.depende_de}`, camino, mal: choca(porId.get(l.tarea_id), porId.get(l.depende_de)) }]
  })
  const origen = arrastre?.que === 'lazo' && arrastre.hasta ? { caja: caja(arrastre.id)!, fila: sitio.get(arrastre.id)!, hasta: arrastre.hasta } : null
  const pega = arrastre?.que === 'lazo' && arrastre.sobre ? pegaDelLazo(arrastre.sobre, arrastre.id, lazos) : null

  return (
    <div className="gan">
      <div className="gan-barra">
        <div className="tar-formas gan-escala" role="group" aria-label="Escala">
          {ESCALAS.map((e) => <button key={e.clave} type="button" aria-pressed={escala === e.clave} onClick={() => alEscala(e.clave)}>{e.nombre}</button>)}
        </div>
        <button type="button" className="tar-boton" onClick={irAHoy}>Hoy</button>
        {chocan > 0 && (
          <span className="gan-choques">
            {chocan === 1 ? '1 tarea empieza antes de que acabe la que espera.' : `${chocan} tareas empiezan antes de que acabe la que esperan.`}
            <button type="button" className="tar-enlace" onClick={alColocar}>{chocan === 1 ? 'Colocarla detrás' : 'Colocarlas detrás'}</button>
          </span>
        )}
        <span className="gan-ayuda">Arrastra una barra para moverla, sus puntas para alargarla y el punto del final hasta la tarea que tiene que esperarla.</span>
      </div>
      <div className="gan-marco" ref={marco} onScroll={mirar} data-llevando={arrastre?.movido ? arrastre.que : undefined} style={{ '--gan-px': `${px}px`, '--gan-w': `${ancho}px`, '--gan-alto': `${ALTO}px` } as React.CSSProperties}>
        <div className="gan-cabeza">
          <div className="gan-quien">Tarea</div>
          <div className="gan-tiempo" aria-hidden>
            <div className="gan-meses">{meses.map((m) => <div key={m.clave} style={{ left: m.desde * px, width: m.dias * px }}><span>{m.dias * px < 90 ? MES_CORTO.format(deDia(`${m.clave}-01`)) : MES.format(deDia(`${m.clave}-01`))}</span></div>)}</div>
            <div className="gan-dias">
              {dias.map((d, i) => {
                const semana = deDia(d).getUTCDay()
                if (escala !== 'dia' && semana !== 1) return null
                return <div key={d} data-hoy={i * px === xHoy} data-libre={escala === 'dia' && (semana === 0 || semana === 6)} style={{ left: i * px, width: escala === 'dia' ? px : 7 * px }}>{escala === 'dia' ? <><small>{DIA_SEMANA.format(deDia(d))}</small>{Number(d.slice(8))}</> : Number(d.slice(8))}</div>
              })}
            </div>
          </div>
        </div>
        <div className="gan-cuerpo" style={{ height: filas.length * ALTO }}>
          {filas.slice(ventana.desde, ventana.hasta).map((f, n) => {
            const i = ventana.desde + n
            if (f.que === 'grupo') {
              return (
                <div key={`g-${f.clave}`} className="gan-fila gan-grupo" style={{ top: i * ALTO }}>
                  <button type="button" className="gan-quien" aria-expanded={!f.plegado} onClick={() => setPlegados((s) => { const x = new Set(s); if (!x.delete(f.clave)) x.add(f.clave); return x })}>
                    {f.plegado ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}<b>{f.nombre}</b><small>{f.cuantas}</small>
                  </button>
                </div>
              )
            }
            const { t } = f
            const c = caja(t.id)
            const hecho = avance(t)
            const x = f.barra
            const dentro = !!c && c.w >= Math.min(240, 26 + t.titulo.length * 6.4)
            const cuando = !x ? 'Sin fecha' : t.empieza_at && t.vence_at ? `Del ${diaCorto(t.empieza_at)} al ${diaCorto(t.vence_at)}` : t.vence_at ? `Vence el ${diaCorto(t.vence_at)}` : `Empieza el ${diaCorto(t.empieza_at)}`
            return (
              <div key={t.id} className="gan-fila" data-gantt={t.id} data-sobre={arrastre?.que === 'lazo' && arrastre.sobre === t.id ? (pega ? 'no' : 'si') : undefined} data-abierta={abierta === t.id} style={{ top: i * ALTO }}>
                <button type="button" className="gan-quien tl-titulo" data-hija={f.hija} onClick={() => alAbrir(t.id)} title={t.registro_titulo ? `${t.titulo}, ${t.registro_titulo}` : t.titulo}>
                  {f.hija && <CornerDownRight size={13} aria-hidden />}
                  <span data-cerrada={!estaAbierta(t.estado)}>{t.titulo}</span>
                  {t.bloqueada && <Lock size={12} aria-label="Espera a otra tarea" />}
                  {quienTarea(t) && <CaraDeUsuario userId={quienTarea(t)!} nombre={nombreDe(quienTarea(t))} tam={20} />}
                </button>
                <div className="gan-carril">
                  {!c ? <button type="button" className="gan-sin" style={{ left: Math.max(0, xHoy) }} onClick={(e) => abrirCelda('fecha', t, e.currentTarget)} aria-label={`Poner fecha a «${t.titulo}»`}>Poner fecha</button> : (
                    <>
                      <div className="gan-tarea" data-estado={t.estado} data-vencida={f.vencida} data-antes={x!.antes} data-despues={x!.despues} style={{ left: c.x, width: c.w }}>
                        {hecho > 0 && <i className="gan-hecho" style={{ width: `${hecho}%` }} />}
                        <button type="button" className="gan-mover" aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight"
                          aria-label={`${t.titulo}. ${cuando}. ${nombreEstado(t.estado)}${hecho ? `, ${hecho} % hecho` : ''}`}
                          title={`${t.titulo}\n${cuando}${f.vencida ? ', vencida' : ''}\n${nombreEstado(t.estado)}${hecho ? `, ${hecho} % hecho` : ''}, ${nombreDe(quienTarea(t))}`}
                          onClick={() => { if (!callarClic.current) alAbrir(t.id) }} onKeyDown={(e) => tecla(e, t)} onPointerDown={(e) => empezar(e, t.id, 'mover')} {...gestos}>
                          {dentro ? t.titulo : ''}
                        </button>
                        <span className="gan-punta" data-punta="inicio" onPointerDown={(e) => empezar(e, t.id, 'inicio')} {...gestos} />
                        <span className="gan-punta" data-punta="fin" onPointerDown={(e) => empezar(e, t.id, 'fin')} {...gestos} />
                        <span className="gan-enlace" title="Arrástralo hasta la tarea que tiene que esperar a esta" onPointerDown={(e) => empezar(e, t.id, 'lazo')} {...gestos} />
                      </div>
                      {arrastre?.id === t.id && arrastre.movido && arrastre.que !== 'lazo'
                        && <span className="gan-fuera gan-llevando" style={{ left: c.x + c.w + 14 }}>{`${diaCorto(`${sumarDias(rango.inicio, Math.round(c.x / px))}T12:00:00Z`)} a ${diaCorto(`${sumarDias(rango.inicio, Math.round((c.x + c.w) / px) - 1)}T12:00:00Z`)}`}</span>}
                    </>
                  )}
                </div>
              </div>
            )
          })}
          <div className="gan-encima" ref={cuerpo} aria-hidden>
            <svg width={ancho} height={filas.length * ALTO}>
              <defs>
                {(['bien', 'mal'] as const).map((k) => <marker key={k} id={`gan-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className={`gan-punta-${k}`} /></marker>)}
              </defs>
              <line className="gan-hoy" x1={xHoy + px / 2} x2={xHoy + px / 2} y1={0} y2={filas.length * ALTO} />
              {flechas.map((l) => <path key={l.clave} className="gan-flecha" data-mal={l.mal} d={l.camino} markerEnd={`url(#gan-${l.mal ? 'mal' : 'bien'})`} />)}
              {origen && <path className="gan-flecha gan-nueva" data-mal={!!pega} d={`M${origen.caja.x + origen.caja.w} ${(origen.fila + 0.5) * ALTO}L${origen.hasta.x} ${origen.hasta.y}`} />}
            </svg>
          </div>
        </div>
      </div>
    </div>
  )
}
