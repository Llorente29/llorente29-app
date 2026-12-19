// src/modules/conta/crm/equipo/OrganigramaClasico.tsx
//
// CRMORG3b · El organigrama «de toda la vida» (Julio, 19/12): cajas de arriba abajo unidas por líneas ortogonales. Arriba,
// el despacho (dirección); debajo, cada área con su jefe; debajo del jefe, su gente apilada en columna. Es la vista que
// abre la pestaña Organigrama; el árbol por columnas y la lista siguen en el mismo selector.
//   · Cada caja lleva la cara (iniciales), el nombre, su función y sus indicadores (carga, sin usuario, ausencia); al
//     pulsarla se abre la ficha de la persona.
//   · Zoom (− / + / Ajustar, y Ctrl + rueda) y arrastrar para moverse. Al abrir, se ajusta al ancho.
//   · En el móvil (≤ 760 px), la misma jerarquía apilada por niveles, con sus líneas: se lee bajando, sin zoom.
// Sin librerías: SVG para las líneas y cajas HTML encima (disposicionClasica, en organigrama.ts, dice dónde va cada una).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Maximize2, Minus, Plus, Sun, Users } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import {
  NOMBRE_AREA, ZOOM_MAX, ZOOM_MIN, areaDe, cargaDe, clientesDe, columnas, diaMes, disposicionClasica, num, plural, resumen, sello, zoomQueCabe,
  type Area, type CajaClasica, type Organigrama, type PersonaOrg,
} from '@/modules/conta/crm/equipo/organigrama'
import { Av, Carga } from '@/modules/conta/crm/equipo/OrgPiezas'
import './organigrama.css'

const ruta = (id: string) => rutaConta(`crm/equipo/persona/${id}`)

export default function OrganigramaClasico({ o }: { o: Organigrama }) {
  const nav = useNavigate()
  const d = useMemo(() => disposicionClasica(o), [o])
  const r = useMemo(() => resumen(o), [o])
  const hueco = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const arrastre = useRef<{ x: number; y: number; px: number; py: number; movido: boolean } | null>(null)
  const movido = useRef(false)
  const [arrastrando, setArrastrando] = useState(false)

  const ajustar = useCallback(() => {
    const el = hueco.current
    if (!el) return
    const z = zoomQueCabe(d, { ancho: el.clientWidth - 32, alto: 0 })
    setZoom(z)
    setPan({ x: Math.max(16, (el.clientWidth - d.ancho * z) / 2), y: 16 })
  }, [d])
  useLayoutEffect(() => { ajustar() }, [ajustar])

  // Ctrl + rueda (o el pellizco del panel táctil): zoom hacia el puntero. Sin Ctrl, la rueda mueve la página como siempre.
  useEffect(() => {
    const el = hueco.current
    if (!el) return
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const caja = el.getBoundingClientRect()
      const mx = e.clientX - caja.left, my = e.clientY - caja.top
      setZoom((z0) => {
        const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z0 * (e.deltaY < 0 ? 1.1 : 1 / 1.1) * 100) / 100))
        setPan((p) => ({ x: mx - ((mx - p.x) * z) / z0, y: my - ((my - p.y) * z) / z0 }))
        return z
      })
    }
    el.addEventListener('wheel', rueda, { passive: false })
    return () => el.removeEventListener('wheel', rueda)
  }, [])

  const cambiarZoom = (f: number) => {
    const el = hueco.current
    const mx = (el?.clientWidth ?? 0) / 2, my = (el?.clientHeight ?? 0) / 2
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(zoom * f * 100) / 100))
    setPan((p) => ({ x: mx - ((mx - p.x) * z) / zoom, y: my - ((my - p.y) * z) / zoom }))
    setZoom(z)
  }

  const bajar = (e: PE<HTMLDivElement>) => {
    if (e.button !== 0) return
    arrastre.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, movido: false }
    movido.current = false
  }
  const mover = (e: PE<HTMLDivElement>) => {
    const a = arrastre.current
    if (!a) return
    const dx = e.clientX - a.x, dy = e.clientY - a.y
    if (!a.movido && Math.hypot(dx, dy) < 4) return
    if (!a.movido) { a.movido = true; movido.current = true; setArrastrando(true); e.currentTarget.setPointerCapture(e.pointerId) }
    setPan({ x: a.px + dx, y: a.py + dy })
  }
  const soltar = () => { arrastre.current = null; setArrastrando(false) }
  // Un clic que ha sido arrastrar no abre la ficha.
  const abrir = (id: string) => { if (!movido.current) nav(ruta(id)) }

  const alto = Math.min(Math.max(420, d.alto * zoom + 48), 820)

  return (
    <section className="orgc" aria-label="Organigrama">
      <div className="org-tarjeta orgc-marco">
        <div className="orgc-mandos" role="group" aria-label="Zoom del organigrama">
          <button type="button" className="orgc-mando" aria-label="Alejar" onClick={() => cambiarZoom(1 / 1.2)} disabled={zoom <= ZOOM_MIN}><Minus size={15} /></button>
          <span className="orgc-pct" aria-live="polite">{Math.round(zoom * 100)} %</span>
          <button type="button" className="orgc-mando" aria-label="Acercar" onClick={() => cambiarZoom(1.2)} disabled={zoom >= ZOOM_MAX}><Plus size={15} /></button>
          <span className="orgc-sep" aria-hidden />
          <button type="button" className="orgc-mando orgc-ajustar" onClick={ajustar}><Maximize2 size={14} aria-hidden />Ajustar</button>
        </div>
        <div ref={hueco} className="orgc-hueco" style={{ height: alto }} onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          data-arrastrando={arrastrando || undefined}>
          <div className="orgc-lienzo" style={{ width: d.ancho, height: d.alto, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            <svg className="orgc-lineas" width={d.ancho} height={d.alto} aria-hidden>
              {d.lineas.map((l, i) => <path key={i} d={l} />)}
            </svg>
            {d.cajas.map((c, i) => <Caja key={i} c={c} o={o} r={{ personas: r.personas, areas: r.areas, equipos: r.equipos }} alAbrir={abrir} />)}
          </div>
        </div>
        <div className="orgc-pie">Arrastra para moverte · Ctrl + rueda para el zoom · pulsa una caja para abrir su ficha</div>
      </div>

      {/* Móvil: la misma jerarquía, apilada por niveles. */}
      <div className="orgc-pila">
        <div className="org-tarjeta orgc-caja orgc-raiz orgc-pila-raiz"><Raiz o={o} personas={r.personas} areas={r.areas} equipos={r.equipos} /></div>
        <ol className="orgc-pila-areas">
          {columnas(o).map((c) => (
            <li key={c.area} className={`org-a-${c.area}`}>
              <span className="orgc-pila-et">{NOMBRE_AREA[c.area]} <span className="org-cuenta">{c.personas}</span></span>
              {c.jefes.length === 0 && <div className="orgc-caja orgc-vacante"><Vacante equipo={null} /></div>}
              {c.jefes.map((j) => j.persona
                ? <button type="button" key={j.equipo.id} className="orgc-caja orgc-jefe" onClick={() => nav(ruta(j.persona!.id))}><Persona o={o} p={j.persona} area={c.area} jefe={c.jefes.length > 1 ? j.equipo.nombre : true} /></button>
                : <div key={j.equipo.id} className="orgc-caja orgc-vacante"><Vacante equipo={j.equipo.nombre} /></div>)}
              {c.gente.length > 0 && <ol className="orgc-pila-gente">{c.gente.map((p) => (
                <li key={p.id}><button type="button" className="orgc-caja orgc-persona" onClick={() => nav(ruta(p.id))}><Persona o={o} p={p} area={c.area} /></button></li>
              ))}</ol>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Caja({ c, o, r, alAbrir }: { c: CajaClasica; o: Organigrama; r: { personas: number; areas: number; equipos: number }; alAbrir: (id: string) => void }) {
  const estilo = { left: c.x, top: c.y, width: c.w, height: c.h }
  if (c.tipo === 'raiz') return <div className="orgc-caja orgc-raiz" style={estilo}><Raiz o={o} {...r} /></div>
  if (c.tipo === 'vacante') return <div className={`orgc-caja orgc-vacante org-a-${c.area}`} style={estilo}><Vacante equipo={c.equipo} area={c.area} /></div>
  return (
    <button type="button" className={`orgc-caja orgc-${c.tipo} org-a-${c.area}`} style={estilo} onClick={() => alAbrir(c.persona.id)}
      aria-label={`${c.persona.nombre ?? 'Sin nombre'}, ${c.tipo === 'jefe' ? `jefe de ${NOMBRE_AREA[c.area]}` : NOMBRE_AREA[c.area]}: abrir su ficha`}>
      <Persona o={o} p={c.persona} area={c.area} jefe={c.tipo === 'jefe' ? (c.varios ? c.equipo : true) : undefined} />
    </button>
  )
}

function Raiz({ o, personas, areas, equipos }: { o: Organigrama; personas: number; areas: number; equipos: number }) {
  return (
    <>
      <span className="org-logo orgc-logo" aria-hidden>{sello(o.despacho)}</span>
      <span className="orgc-t">
        <span className="orgc-et orgc-et-dir"><Users size={11} aria-hidden />Dirección</span>
        <b>{o.despacho ?? 'El despacho'}</b>
        <span className="orgc-sub">{plural(personas, 'persona', 'personas')} · {plural(areas, 'área', 'áreas')} · {plural(equipos, 'equipo', 'equipos')}</span>
      </span>
    </>
  )
}

function Vacante({ equipo, area }: { equipo: string | null; area?: Area }) {
  return (
    <>
      <span className="org-av orgc-av-vacio" aria-hidden>?</span>
      <span className="orgc-t">
        {area && <span className="orgc-et">{NOMBRE_AREA[area]}</span>}
        <b>{equipo ? `${equipo}: sin jefe` : 'Sin jefe'}</b>
        <span className="orgc-sub">Su cola la reparte dirección</span>
      </span>
    </>
  )
}

function Persona({ o, p, area, jefe }: { o: Organigrama; p: PersonaOrg; area: Area; jefe?: true | string }) {
  const a = areaDe(p, area)
  const funcion: ReactNode = jefe ? null
    : a?.papel === 'apoyo' ? 'Apoyo · solo cubre'
    : p.cargo ?? (a?.papel === 'miembro' ? 'Miembro' : 'Sin función')
  const fuera = p.ausencia
  return (
    <>
      <Av p={p} area={area} tam={jefe ? 'g' : undefined} />
      <span className="orgc-t">
        {jefe && <span className="orgc-et">{typeof jefe === 'string' ? `Jefe · ${jefe}` : `Jefe · ${NOMBRE_AREA[area]}`}</span>}
        <b>{p.nombre ?? 'Sin nombre'}</b>
        {(funcion || fuera) && <span className="orgc-sub orgc-sub-fila"><span className="orgc-sub-t">{funcion}</span>{fuera && <Fuera o={o} f={fuera} />}</span>}
        {a && a.papel !== 'apoyo' && (
          !p.con_usuario
            ? <span className="orgc-ind"><span className="org-sin-u">sin usuario</span>{cargaDe(a) != null ? <Carga pct={cargaDe(a)} /> : null}</span>
            : cargaDe(a) != null ? <span className="orgc-ind"><Carga pct={cargaDe(a)} /></span>
            : a.papel == null ? <span className="orgc-sub">{num(clientesDe(a))} clientes · sin capacidad</span> : null
        )}
      </span>
    </>
  )
}

function Fuera({ o, f }: { o: Organigrama; f: NonNullable<PersonaOrg['ausencia']> }) {
  return <span className="orgc-fuera" title={`Fuera del ${diaMes(f.desde)} al ${diaMes(f.hasta)}`}><Sun size={11} aria-hidden />{f.desde <= o.hoy ? `hasta ${diaMes(f.hasta)}` : diaMes(f.desde)}</span>
}
