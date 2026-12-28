// src/modules/conta/inicio/marco/MarcoInicio.tsx
//
// D5 · El marco del Inicio configurable, el MISMO para todos los módulos (sale del D4b, el Inicio de Contabilidad; v0_inicio
// y la maqueta «Inicio de Contabilidad», 06/12). Cada módulo pone su catálogo de tarjetas y lo que pinta cada una; el
// marco pone lo demás: el saludo, «Personalizar» (discreto), la rejilla de 12 columnas, quitar y añadir, ordenar
// arrastrando o con las flechas, el tamaño, «Restablecer estándar», «Guardar mi Inicio» y la barra de teclas.
//
// Y las piezas de dentro de una tarjeta, iguales en todos: su cabecera y su pie (Tarjeta), «No he podido leerlo» con
// «Reintentar» (Fallo; nunca un 0), «Leyendo…» y las líneas con su número, su texto y su botón a la ventana donde se
// resuelve (Lineas).

import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, EyeOff, GripVertical, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEstadoDeVentana } from '@/modules/conta/nucleo/ventanas/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { diaDeHoy, horaEnMadrid, primerNombre, saludo } from '@/modules/conta/lib/inicio'
import { BarraTeclas, Boton } from '@/modules/conta/piel/piezas'
import {
  COLUMNAS, TAMANOS, anadir, veces, cambiarTamano, esEstandar, moverA, moverUno, quePuedesAnadir, quitar,
  type Catalogo, type ConfigInicio, type Tamano,
} from './configInicio'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { useConfigInicio, type ClaveInicio } from './useConfigInicio'
import './inicio.css'

export interface PropsMarcoInicio<I extends string> {
  /** Dónde se guarda el de cada persona (sumied_inicio_<clave>). */
  clave: ClaveInicio
  /** «Contabilidad», «Despacho»…: para la barra de abajo («Inicio de Despacho · 4 tarjetas»). */
  modulo: string
  /** Las tarjetas de este módulo para esta empresa (paraElContexto: sin las que no son para ella). */
  catalogo: Catalogo<I>
  contenido: (id: I) => ReactNode
  /** Lo que va detrás del día, debajo del saludo («Noviembre está sin cerrar»). */
  frase?: string | null
  /** Los botones de la derecha, fuera de «Personalizar». */
  acciones?: ReactNode
  /** Lo que interrumpe (alta a medias, traer de ERP10…), encima de las tarjetas. */
  avisos?: ReactNode
  /** Lo que va al final de la barra de abajo («ejercicio 2026»). */
  pie?: string | null
}

export function MarcoInicio<I extends string>({ clave, modulo, catalogo, contenido, frase, acciones, avisos, pie }: PropsMarcoInicio<I>) {
  const { userName } = useCuentaConta()
  const hoy = hoyEnMadrid()
  // Con el menú nuevo no hay cinta que plegar.
  const conMenuNuevo = useMenuNuevo()
  const { config, guardar } = useConfigInicio(clave, catalogo)
  // Personalizando: lo que se va cambiando (no se guarda hasta «Guardar mi Inicio»).
  const [borrador, setBorrador] = useState<ConfigInicio<I> | null>(null)
  const [elegida, setElegida] = useState<I | null>(null)
  const [arrastrando, setArrastrando] = useState<I | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const viendo = borrador ?? config
  const titulo = (id: I) => catalogo.tarjetas.find((x) => x.id === id)?.titulo ?? ''
  useEstadoDeVentana(borrador
    ? { texto: 'Personalizando · solo lo ves tú hasta guardar', tono: 'mano' }
    : { texto: esEstandar(catalogo, config) ? 'Configuración estándar' : 'Tu Inicio', tono: 'normal' })

  function empezar() { setBorrador(config); setElegida(null); setAviso(null) }
  function cancelar() { setBorrador(null); setElegida(null) }
  async function guardarMiInicio() {
    if (!borrador) return
    const donde = await guardar(esEstandar(catalogo, borrador) ? null : borrador)
    setBorrador(null); setElegida(null)
    setAviso(donde === 'perfil' ? 'Guardado: así verás tu Inicio en cualquier ordenador.' : 'Guardado en este navegador (no he podido guardarlo en tu perfil).')
  }
  useEffect(() => {
    if (!borrador) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cancelar() }
      else if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); void guardarMiInicio() }
      else if (elegida && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); setBorrador((b) => (b ? moverUno(b, elegida, e.key === 'ArrowUp' ? -1 : 1) : b)) }
      else if (elegida && e.key === 'Delete') { e.preventDefault(); setBorrador((b) => (b ? quitar(b, elegida) : b)); setElegida(null) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const soltar = (destino: I | null) => (e: DragEvent) => {
    e.preventDefault()
    const id = (e.dataTransfer.getData('text/plain') || arrastrando) as I | null
    if (id && borrador) setBorrador(moverA(borrador, id, destino))
    setArrastrando(null)
  }
  const arrastrar = (id: I) => (e: DragEvent) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; setArrastrando(id) }
  const nombre = primerNombre(userName)

  return (
    <div className="ip" data-prueba="inicio-piel" data-modulo={clave} data-personalizando={borrador ? 'si' : undefined}>
      <header className="ip-cabeza">
        <div>
          <h2>{saludo(horaEnMadrid())}{nombre ? `, ${nombre}` : ''}</h2>
          <p>{diaDeHoy(hoy)}{frase ? ` · ${frase}` : ''}</p>
        </div>
        <div className="ip-acciones">
          {borrador ? <>
            <Boton icono={<RotateCcw />} onClick={() => setBorrador(catalogo.estandar)} disabled={esEstandar(catalogo, borrador)} title="Vuelve a las tarjetas de serie (no se guarda hasta «Guardar mi Inicio»)">Restablecer estándar</Boton>
            <Boton onClick={cancelar} tecla="Esc">Cancelar</Boton>
            <Boton tipo="primario" icono={<Check />} onClick={() => void guardarMiInicio()} tecla="Ctrl ↵">Guardar mi Inicio</Boton>
          </> : <>
            <Boton icono={<SlidersHorizontal />} onClick={empezar} className="ip-personalizar" data-prueba="personalizar-inicio" title="Elige qué tarjetas ves, su orden y su tamaño">Personalizar</Boton>
            {acciones}
          </>}
        </div>
      </header>
      {avisos && !borrador && <div className="ip-avisos">{avisos}</div>}
      {aviso && !borrador && <p className="ip-aviso" role="status">{aviso} <button type="button" onClick={() => setAviso(null)}>Vale</button></p>}
      <div className="ip-cuerpo">
        <div className="ip-rejilla" onDragOver={borrador ? (e) => e.preventDefault() : undefined} onDrop={borrador ? soltar(null) : undefined}>
          {viendo.tarjetas.length === 0 && <p className="ip-nada">No tienes ninguna tarjeta. {borrador ? 'Añade alguna desde la derecha.' : <button type="button" className="ip-enlace" onClick={empezar}>Personalizar</button>}</p>}
          {viendo.tarjetas.map((t) => (
            <section key={t.id} className="ip-tarjeta" data-tarjeta={t.id} data-tamano={t.tamano} style={{ gridColumn: `span ${COLUMNAS[t.tamano]}` }}
              aria-label={titulo(t.id)} data-elegida={borrador && elegida === t.id ? 'si' : undefined} data-arrastrando={arrastrando === t.id ? 'si' : undefined}
              draggable={!!borrador} onDragStart={borrador ? arrastrar(t.id) : undefined} onDragEnd={() => setArrastrando(null)}
              onDragOver={borrador ? (e) => { e.preventDefault(); e.stopPropagation() } : undefined} onDrop={borrador ? (e) => { e.stopPropagation(); soltar(t.id)(e) } : undefined}
              onClick={borrador ? () => setElegida(t.id) : undefined}>
              {contenido(t.id)}
              {borrador && (
                <div className="ip-encima">
                  <span className="ip-asa"><GripVertical aria-hidden="true" />{titulo(t.id)}</span>
                  <span className="ip-encima-botones">
                    <span className="pl-segmentos" role="group" aria-label="Tamaño">
                      {TAMANOS.map((z) => <button key={z.clave} type="button" className="pl-segmento" aria-pressed={t.tamano === z.clave}
                        onClick={(e) => { e.stopPropagation(); setBorrador(cambiarTamano(borrador, t.id, z.clave as Tamano)) }}>{z.texto}</button>)}
                    </span>
                    <Boton icono={<EyeOff />} onClick={(e) => { e.stopPropagation(); setBorrador(quitar(borrador, t.id)) }}>Quitar</Boton>
                  </span>
                </div>
              )}
            </section>
          ))}
        </div>
        {borrador && (
          <aside className="ip-panel" aria-label="Personalizar el Inicio">
            <h3>Personalizar el Inicio</h3>
            <p className="ip-panel-sub">Marca las tarjetas que quieres ver y ordénalas.</p>
            <p className="ip-panel-nota">Lo de serie sirve para casi todos. Si no quieres complicarte, no toques nada: siempre puedes volver a ello con «Restablecer estándar». Lo que guardes es solo tuyo.</p>
            <h4>En tu Inicio <small>arrastra o usa las flechas</small></h4>
            <ul className="ip-panel-lista" onDragOver={(e) => e.preventDefault()} onDrop={soltar(null)}>
              {borrador.tarjetas.map((t, i) => {
                const d = catalogo.tarjetas.find((x) => x.id === t.id)
                if (!d) return null
                return (
                  <li key={t.id} draggable onDragStart={arrastrar(t.id)} onDragEnd={() => setArrastrando(null)} data-elegida={elegida === t.id ? 'si' : undefined}
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }} onDrop={(e) => { e.stopPropagation(); soltar(t.id)(e) }}>
                    <GripVertical className="ip-asa-i" aria-hidden="true" />
                    <input type="checkbox" checked aria-label={`Quitar «${d.titulo}»`} onChange={() => setBorrador(quitar(borrador, t.id))} />
                    <button type="button" className="ip-panel-nombre" onClick={() => setElegida(t.id)}><b>{d.titulo}</b><small>{d.dice}</small></button>
                    <span className="ip-flechas">
                      <button type="button" aria-label={`Subir «${d.titulo}»`} disabled={i === 0} onClick={() => setBorrador(moverUno(borrador, t.id, -1))}><ArrowUp aria-hidden="true" /></button>
                      <button type="button" aria-label={`Bajar «${d.titulo}»`} disabled={i === borrador.tarjetas.length - 1} onClick={() => setBorrador(moverUno(borrador, t.id, 1))}><ArrowDown aria-hidden="true" /></button>
                    </span>
                  </li>
                )
              })}
            </ul>
            {quePuedesAnadir(catalogo, borrador).length > 0 && <>
              <h4>Puedes añadir</h4>
              <ul className="ip-panel-lista ip-panel-anadir">
                {quePuedesAnadir(catalogo, borrador).map((d) => (
                  <li key={d.id}>
                    <input type="checkbox" checked={false} aria-label={`Añadir «${d.titulo}»`} onChange={() => setBorrador(anadir(catalogo, borrador, d.id))} />
                    <button type="button" className="ip-panel-nombre" onClick={() => setBorrador(anadir(catalogo, borrador, d.id))}><b>{d.titulo}</b><small>{d.dice}</small></button>
                  </li>
                ))}
              </ul>
            </>}
          </aside>
        )}
      </div>
      <BarraTeclas
        teclas={borrador
          ? [['Clic', 'elegir tarjeta'], ['Alt ↑ ↓', 'mover'], ['Supr', 'quitar'], ['Ctrl ↵', 'guardar'], ['Esc', 'cancelar']]
          : [['Intro', 'abre'], ['Tab', 'siguiente'], ...(conMenuNuevo ? [] : [['Ctrl F1', 'cinta'] as [string, string]])]}
        derecha={`Inicio de ${modulo} · ${veces(viendo.tarjetas.length, 'tarjeta', 'tarjetas')}${pie ? ` · ${pie}` : ''}`} />
    </div>
  )
}

// ── Las piezas de dentro de una tarjeta ──────────────────────────────────────────────────────────────────────────────

export function Tarjeta({ titulo, nota, accion, pie, children }: { titulo: string; nota?: ReactNode; accion?: ReactNode; pie?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="ip-t-cabeza"><h3>{titulo}</h3>{nota && <span className="ip-t-nota">{nota}</span>}{accion}</header>
      <div className="ip-t-cuerpo">{children}</div>
      {pie && <footer className="ip-t-pie">{pie}</footer>}
    </>
  )
}

export function Fallo({ texto, reintentar }: { texto: string; reintentar: () => void }) {
  return <p className="ip-fallo" role="alert">No he podido leerlo: {texto} <button type="button" className="ip-enlace" onClick={reintentar}>Reintentar</button></p>
}
export const Leyendo = () => <p className="ip-leyendo" aria-busy="true">Leyendo…</p>

/** Una línea: su número (o «—» si no se ha podido contar), lo que es, de dónde sale y su botón a la ventana donde se resuelve. */
export interface Linea {
  id: string; n: number | null; titulo: string; apoyo: string; boton: string; ir: () => void; tono?: 'ambar' | 'rojo'
  /** En vez del número, una marca corta (el modelo: «303»). */
  marca?: string
}

export function Lineas({ lineas, etiqueta }: { lineas: readonly Linea[]; etiqueta?: string }) {
  return (
    <ul className="ip-lineas" aria-label={etiqueta}>
      {lineas.map((l) => (
        <li key={l.id} data-linea={l.id}>
          <span className="ip-num" data-tono={l.tono}>{l.marca ?? (l.n === null ? '—' : l.n.toLocaleString('es-ES'))}</span>
          <span className="ip-linea-texto"><b title={l.titulo}>{l.titulo}</b><small title={l.apoyo}>{l.apoyo}</small></span>
          <Boton onClick={l.ir}>{l.boton}</Boton>
        </li>
      ))}
    </ul>
  )
}
