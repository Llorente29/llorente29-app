// src/modules/conta/seleccion/piezas.tsx
//
// E7a · Las piezas que comparten la ventana «Selección de empresa» y Despacho › Empresas (maqueta E7): la barra de
// filtros (con los de ERP10 que aún no tienen datos, apagados) y la rejilla calcada de ERP10 con la estrella, el código,
// la empresa, el NIF, la población y la provincia; «Pendiente» y «En Sumied», apagadas hasta la E7b–E7d.
// E7b (09/12): con la lista leída de ERP10, se encienden los filtros de ERP10 (Laboral, General, Directa, Módulos,
// Obligaciones, Servicios), las columnas Laboral, Contabilidad, Obligaciones y Facturación y «En Sumied» («Aquí» o «Solo
// en ERP10»). «Pendiente» sigue apagada (E7d).

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Briefcase, Check, ChevronDown, Search, Star, User } from 'lucide-react'
import {
  AUN_NO, CONTABILIDAD, UMBRAL_VIRTUAL, claveDe, cuentasQueEncajan, piezasDe, posiciones, resaltar, rodarPara, rotulo, siglas, tramo,
  type Despacho, type EmpresaLista, type FiltroErp10, type Filtros, type Grupo, type Pestana,
} from './modelo'
import type { Persona } from '@/modules/conta/services/seleccionEmpresaService'

/** Un interruptor de la barra. Apagado (sin datos aún): se ve, no hace nada y dice por qué. */
function Interruptor({ rotulo: texto, puesto = false, alCambiar }: { rotulo: string; puesto?: boolean; alCambiar?: () => void }) {
  const apagado = !alCambiar
  return (
    <button type="button" className="e7-tgl" aria-pressed={puesto} aria-disabled={apagado || undefined}
      title={apagado ? `${texto}: ${AUN_NO} Llega con la lista de ERP10.` : undefined} onClick={alCambiar}>
      {texto}<span className="e7-sw" aria-hidden="true" />
    </button>
  )
}

/** Lo buscado, con lo que encaja en amarillo. */
export function Resaltado({ texto, busca }: { texto: string; busca: string }) {
  const r = resaltar(texto, busca)
  return r ? <>{r[0]}<mark>{r[1]}</mark>{r[2]}</> : <>{texto}</>
}

export function BarraFiltros({ busca, alBuscar, filtros, alFiltrar, despacho, personas, refBusca, compacta = false, alTeclaBusca, conErp10 = false }: {
  busca: string
  alBuscar: (q: string) => void
  filtros: Filtros
  alFiltrar: (f: Filtros) => void
  despacho: Despacho | null
  personas: Persona[]
  refBusca?: React.Ref<HTMLInputElement>
  compacta?: boolean
  alTeclaBusca?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  /** E7b · La lista trae lo de ERP10: sus filtros se encienden. Sin eso, apagados con su porqué. */
  conErp10?: boolean
}) {
  const de10 = (k: FiltroErp10, texto: string) => (
    <Interruptor rotulo={texto} puesto={conErp10 && filtros[k]} alCambiar={conErp10 ? () => alFiltrar({ ...filtros, [k]: !filtros[k] }) : undefined} />
  )
  return (
    <div className="e7-selbar" role="search">
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
        <label className="e7-selq">
          <Search aria-hidden="true" />
          <input ref={refBusca} type="search" value={busca} onChange={(e) => alBuscar(e.target.value)} onKeyDown={alTeclaBusca}
            placeholder="Código, nombre o NIF…" aria-label="Buscar empresa por código, nombre o NIF" autoComplete="off" spellCheck={false} />
        </label>
      </div>
      {!compacta && despacho && (
        <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
          <div className="e7-deslogo" title={despacho.nombre}>{despacho.logo ? <img src={despacho.logo} alt={despacho.nombre} /> : siglas(despacho.nombre)}</div>
        </div>
      )}
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b><div className="e7-tg">{de10('laboral', 'Laboral')}</div></div>
      <div className="e7-fgr"><b>Contabilidad</b><div className="e7-tg">{de10('general', 'General')}{de10('directa', 'Directa')}{de10('modulos', 'Módulos')}</div></div>
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b><div className="e7-tg">{de10('obligaciones', 'Obligaciones')}</div></div>
      <div className="e7-fgr"><b>Facturación</b><div className="e7-tg">{de10('servicios', 'Servicios')}</div></div>
      {!compacta && despacho && (
        <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
          <label className="e7-selsel" title="Las empresas de un responsable">
            <User aria-hidden="true" /><span className="e7-rotulo e7-gris">Responsable</span>
            <select value={filtros.responsable ?? ''} aria-label="Responsable"
              onChange={(e) => alFiltrar({ ...filtros, responsable: e.target.value || null })}>
              <option value="">Todos</option>
              {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              <option value="sin">Sin responsable</option>
            </select>
            <ChevronDown className="e7-flecha" aria-hidden="true" />
          </label>
        </div>
      )}
      <div className="e7-fgr e7-der"><b className="e7-nada">&nbsp;</b>
        <div className="e7-tg"><Interruptor rotulo="Incluir no activas" puesto={filtros.noActivas} alCambiar={() => alFiltrar({ ...filtros, noActivas: !filtros.noActivas })} /></div>
      </div>
    </div>
  )
}

export interface PropsRejilla {
  grupos: Grupo[]
  /** La fila marcada, por su orden al recorrer (enFila). */
  marcada: number
  busca: string
  abiertaId: string | null
  corta?: boolean
  alMarcar: (i: number) => void
  alAbrir: (i: number) => void
  alFijar?: (e: EmpresaLista) => void
  vacia: ReactNode
  /** E7b · La lista trae lo de ERP10: sus columnas y «En Sumied» se encienden. */
  conErp10?: boolean
}

/** E7b · Una marca de «sí» en una columna de ERP10 (vacía si no). */
const Tick = ({ si, que }: { si: boolean; que: string }) => (si ? <Check className="e7-tick" aria-label={`${que}: sí`} /> : null)

/** Los altos de una fila y de un título, medidos en pantalla (hasta medirlos, los del CSS: 24 y 23). */
const ALTOS = { fila: 24, grupo: 23, cabeza: 26 }

/**
 * La rejilla calcada de ERP10, con las columnas de la maqueta. E7a2: con muchas filas (más de UMBRAL_VIRTUAL), solo pinta
 * las que se ven y un hueco del alto de las demás, arriba y abajo: 1.000 empresas ruedan y se buscan como 20. Las que no
 * se pintan existen igual (el contador las cuenta, las flechas llegan y la marcada se trae a la vista).
 */
export function Rejilla({ grupos, marcada, busca, abiertaId, corta = false, alMarcar, alAbrir, alFijar, vacia, conErp10 = false }: PropsRejilla) {
  const conPendiente = !corta
  const n = conPendiente ? 12 : 11
  const h = corta ? ['Lab.', 'Contab.', 'Oblig.', 'Fact.'] : ['Laboral', 'Contabilidad', 'Obligaciones', 'Facturación']
  const piezas = useMemo(() => piezasDe(grupos), [grupos])
  const total = piezas.reduce((k, p) => k + (p.tipo === 'fila' ? 1 : 0), 0)
  const virtual = piezas.length > UMBRAL_VIRTUAL
  const tabla = useRef<HTMLTableElement>(null)
  const [altos, setAltos] = useState(ALTOS)
  const [vista, setVista] = useState({ arriba: 0, alto: 900 })
  const { desde, total: altoTotal } = useMemo(
    () => posiciones(piezas.map((p) => (p.tipo === 'grupo' ? altos.grupo : altos.fila))), [piezas, altos])

  // Lo que se ve: el contenedor que rueda (el padre de la tabla), cuánto ha rodado y cuánto mide.
  useLayoutEffect(() => {
    if (!virtual) return
    const caja = tabla.current?.parentElement
    if (!caja) return
    let marco = 0
    const mirar = () => {
      marco = 0
      const cabeza = tabla.current?.tHead?.offsetHeight ?? ALTOS.cabeza
      setVista((v) => {
        const nueva = { arriba: Math.max(0, caja.scrollTop - cabeza), alto: caja.clientHeight }
        return v.arriba === nueva.arriba && v.alto === nueva.alto ? v : nueva
      })
    }
    const alRodar = () => { if (!marco) marco = requestAnimationFrame(mirar) }
    mirar()
    caja.addEventListener('scroll', alRodar, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(alRodar)
    ro?.observe(caja)
    return () => { caja.removeEventListener('scroll', alRodar); ro?.disconnect(); if (marco) cancelAnimationFrame(marco) }
  }, [virtual])

  // Los altos de verdad (la letra y el zoom los cambian): se miden una vez pintadas.
  useLayoutEffect(() => {
    if (!virtual) return
    const t = tabla.current
    const fila = t?.querySelector<HTMLElement>('tbody tr[data-fila]')?.offsetHeight
    const grupo = t?.querySelector<HTMLElement>('tbody tr.e7-grupo')?.offsetHeight
    setAltos((a) => {
      const nuevo = { ...a, fila: fila || a.fila, grupo: grupo || a.grupo }
      return nuevo.fila === a.fila && nuevo.grupo === a.grupo ? a : nuevo
    })
  }, [virtual, piezas])

  // La marcada, siempre a la vista (también si aún no está pintada).
  useEffect(() => {
    if (marcada < 0) return
    const caja = tabla.current?.parentElement
    if (!virtual) {
      tabla.current?.querySelector(`tr[data-fila="${marcada}"]`)?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (!caja) return
    const k = piezas.findIndex((p) => p.tipo === 'fila' && p.yo === marcada)
    if (k < 0) return
    const cabeza = tabla.current?.tHead?.offsetHeight ?? ALTOS.cabeza
    // Si es la primera de su grupo, que se vea también el título.
    const y = k > 0 && piezas[k - 1].tipo === 'grupo' ? desde[k - 1] : desde[k]
    const a = rodarPara(y, desde[k] - y + altos.fila, caja.scrollTop - cabeza, caja.clientHeight - cabeza)
    if (a !== null) caja.scrollTo({ top: a + cabeza })
  }, [marcada, virtual, piezas, desde, altos.fila])

  const [ini, fin] = virtual ? tramo(desde, altoTotal, vista.arriba, vista.alto) : [0, piezas.length]
  const arribaHueco = virtual ? desde[ini] ?? 0 : 0
  const abajoHueco = virtual ? altoTotal - (fin < piezas.length ? desde[fin] : altoTotal) : 0
  const hueco = (alto: number, clave: string) => (
    <tr key={clave} className="e7-hueco" aria-hidden="true" style={{ height: alto }}><td colSpan={n} style={{ height: alto }} /></tr>
  )

  return (
    <table ref={tabla} className="e7-se" aria-label="Empresas" aria-rowcount={total} data-virtual={virtual ? 'si' : 'no'}>
      <thead>
        <tr>
          <th className="e7-str" title="Fijadas"><Star aria-label="Fijada" /></th>
          <th style={{ textAlign: 'right' }}>Código</th><th>Empresa</th><th>N.I.F.</th><th>Población</th><th>Provincia</th>
          {h.map((x) => <th key={x} className={`e7-c${conErp10 ? '' : ' e7-apagada'}`} title={conErp10 ? 'Viene de ERP10' : `${AUN_NO} Llega con la lista de ERP10.`}>{x}</th>)}
          {conPendiente && <th className="e7-mj e7-apagada" title={AUN_NO}>Pendiente <span className="e7-mejora">mejora</span></th>}
          <th className={`e7-es e7-mj${conErp10 ? '' : ' e7-apagada'}`} title={conErp10 ? 'Si lleva su contabilidad en Sumied («Aquí») o solo en ERP10' : AUN_NO}>En Sumied <span className="e7-mejora">mejora</span></th>
        </tr>
      </thead>
      <tbody>
        {total === 0 && <tr><td colSpan={n} className="e7-vacia">{vacia}</td></tr>}
        {arribaHueco > 0 && hueco(arribaHueco, 'hueco-arriba')}
        {piezas.slice(ini, fin).map((p) => {
          if (p.tipo === 'grupo') return <tr key={`t:${p.g.id}`} className="e7-grupo"><td colSpan={n}>{p.g.titulo}<span>{p.g.nota}</span></td></tr>
          const { e, yo, g } = p
          const on = yo === marcada
          return (
            <tr key={`${g.id}:${claveDe(e)}`} aria-selected={on} aria-rowindex={yo + 1} data-fila={yo} data-activa={e.activa ? 'si' : 'no'} data-prueba="fila-empresa"
              aria-label={rotulo(e)} onClick={() => alMarcar(yo)} onDoubleClick={() => alAbrir(yo)}>
              <td className="e7-str" data-fijada={e.fijada ? 'si' : 'no'}>
                {alFijar && e.empresa
                  ? <button type="button" title={e.fijada ? 'Quitar de arriba' : 'Fijar arriba'} aria-pressed={e.fijada} aria-label={e.fijada ? `Quitar ${e.nombre} de arriba` : `Fijar ${e.nombre} arriba`}
                      onClick={(ev) => { ev.stopPropagation(); alFijar(e) }}><Star aria-hidden="true" /></button>
                  : <Star aria-hidden="true" />}
              </td>
              <td className="e7-cod"><Resaltado texto={e.codigo ?? ''} busca={busca} /></td>
              <td className="e7-emp" title={e.comercial && e.comercial !== e.nombre ? `${e.nombre} · ${e.comercial}` : e.nombre}>
                <Resaltado texto={e.nombre} busca={busca} />
                {!!e.empresa && e.empresa === abiertaId && <span className="e7-abierta">abierta</span>}
                {!e.activa && <span className="e7-baja">{e.faltaEnErp10 ? 'ya no está en ERP10' : 'no activa'}</span>}
              </td>
              <td className="e7-nif"><Resaltado texto={e.nif ?? ''} busca={busca} /></td>
              <td className="e7-pob">{e.poblacion ?? ''}</td>
              <td className="e7-prov">{e.provincia ?? ''}</td>
              {conErp10 && e.erp10 ? (
                <>
                  <td className="e7-c"><Tick si={e.erp10.laboral} que="Laboral" /></td>
                  <td className="e7-c">{e.erp10.contabilidad ? CONTABILIDAD[e.erp10.contabilidad] : ''}</td>
                  <td className="e7-c"><Tick si={e.erp10.obligaciones} que="Obligaciones" /></td>
                  <td className="e7-c"><Tick si={e.erp10.facturacion} que="Facturación" /></td>
                </>
              ) : <><td className="e7-c" /><td className="e7-c" /><td className="e7-c" /><td className="e7-c" /></>}
              {conPendiente && <td className="e7-apagada" />}
              {conErp10
                ? <td className="e7-es">{e.empresa ? <span className="e7-aqui">Aquí</span> : <span className="e7-no10">Solo en ERP10</span>}</td>
                : <td className="e7-es e7-apagada" />}
            </tr>
          )
        })}
        {abajoHueco > 0 && hueco(abajoHueco, 'hueco-abajo')}
      </tbody>
    </table>
  )
}

export function Contador({ n, texto }: { n: number; texto: string }) {
  return <span className="e7-cuenta" data-prueba="contador-empresas" role="status"><b>{n}</b> <span>{texto}</span></span>
}

/**
 * Arreglo E7a (08/12) · Las cuentas de quien está en varias: una pestaña por cuenta, arriba de la ventana (los chips de la
 * maqueta E7). La elegida enseña sus empresas; la que está abierta ahora lleva un punto. Con una sola cuenta no sale.
 * E7a2: los despachos llevan su maletín; con más de cinco, en su lugar el desplegable «Cuenta» (DesplegableCuentas).
 */
export function PestanasCuentas({ pestanas, vista, alElegir, movil = false }: {
  pestanas: Pestana[]
  vista: string | null
  alElegir: (id: string) => void
  movil?: boolean
}) {
  return (
    <div className={movil ? 'e7-cuentasm' : 'e7-cuentas'} role="group" aria-label="Tus cuentas" data-prueba="cuentas-seleccion">
      {!movil && <span className="e7-cuentas-rotulo">Tus cuentas</span>}
      <div className="e7-lchips">
        {pestanas.map((p) => (
          <button key={p.id} type="button" className="e7-lchip" aria-pressed={p.id === vista} data-prueba="cuenta-seleccion" data-despacho={p.despacho ? 'si' : 'no'}
            title={`${p.despacho ? `Despacho ${p.nombre}: sus empresas` : `Ver las empresas de ${p.nombre}`}${p.abierta ? ' · la que tienes abierta' : ''}`} onClick={() => alElegir(p.id)}>
            {p.abierta && <span className="e7-punto" aria-label="abierta" />}
            {p.despacho && <Briefcase className="e7-maletin" aria-label="despacho" />}
            {p.nombre}<b>{p.n}</b>
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * E7a2 · Más de cinco cuentas: el desplegable «Cuenta», con buscador. El botón dice la elegida y cuántas empresas tiene;
 * abierto, el buscador arriba (escribir filtra al momento), ↑ ↓ e Intro eligen, Esc lo cierra sin cerrar la ventana.
 * Primero los despachos, después las demás cuentas, cada uno con su número.
 */
export function DesplegableCuentas({ pestanas, vista, alElegir, movil = false }: {
  pestanas: Pestana[]
  vista: string | null
  alElegir: (id: string) => void
  movil?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const [busca, setBusca] = useState('')
  const [marcada, setMarcada] = useState(0)
  const caja = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const elegida = pestanas.find((p) => p.id === vista) ?? null
  const ordenadas = useMemo(() => [...pestanas.filter((p) => p.despacho), ...pestanas.filter((p) => !p.despacho)], [pestanas])
  const vistas = cuentasQueEncajan(ordenadas, busca)
  const i = Math.min(marcada, Math.max(0, vistas.length - 1))

  useEffect(() => {
    if (!abierto) return
    entrada.current?.focus()
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const elegir = (id: string) => { setAbierto(false); setBusca(''); setMarcada(0); alElegir(id) }
  const teclas = (e: React.KeyboardEvent) => {
    // Lo que pasa aquí no le llega a la ventana (sus flechas mueven la rejilla; su Esc la cierra).
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAbierto(false); return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation()
      setMarcada(Math.max(0, Math.min(vistas.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); return
    }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (vistas[i]) elegir(vistas[i].id) }
  }
  return (
    <div className={movil ? 'e7-cuentasm' : 'e7-cuentas'} data-prueba="cuentas-seleccion">
      {!movil && <span className="e7-cuentas-rotulo">Cuenta</span>}
      <div className="e7-dcta" ref={caja}>
        <button type="button" className="e7-dcta-btn" aria-haspopup="listbox" aria-expanded={abierto} data-prueba="desplegable-cuenta"
          aria-label={`Cuenta: ${elegida?.nombre ?? 'elige una'}. Tienes ${pestanas.length}.`} onClick={() => setAbierto((a) => !a)}>
          {elegida?.abierta && <span className="e7-punto" aria-hidden="true" />}
          {elegida?.despacho && <Briefcase className="e7-maletin" aria-hidden="true" />}
          <span className="e7-dcta-n">{elegida?.nombre ?? 'Elige una cuenta'}</span>
          {elegida && <b>{elegida.n}</b>}
          <span className="e7-gris" style={{ fontSize: 11 }}>· {pestanas.length} cuentas</span>
          <ChevronDown aria-hidden="true" />
        </button>
        {abierto && (
          <div className="e7-dcta-pop" onKeyDown={teclas}>
            <label className="e7-dcta-q"><Search aria-hidden="true" />
              <input ref={entrada} type="search" value={busca} placeholder="Buscar cuenta…" aria-label="Buscar cuenta" autoComplete="off" spellCheck={false}
                aria-controls="e7-dcta-lista" aria-activedescendant={vistas[i] ? `e7-dcta-${vistas[i].id}` : undefined}
                onChange={(e) => { setBusca(e.target.value); setMarcada(0) }} />
            </label>
            <ul id="e7-dcta-lista" role="listbox" aria-label="Tus cuentas">
              {vistas.length === 0 && <li className="e7-dcta-nada">Ninguna cuenta encaja con «{busca}».</li>}
              {vistas.map((p, k) => {
                            const titulo = k === 0 ? (p.despacho ? 'Despachos' : 'Cuentas') : (vistas[k - 1].despacho && !p.despacho ? 'Cuentas' : null)
                return (
                  <Fragment key={p.id}>
                    {titulo && <li className="e7-dcta-tit" role="presentation">{titulo}</li>}
                    <li id={`e7-dcta-${p.id}`} role="option" aria-selected={p.id === vista} data-marcada={k === i ? 'si' : 'no'} data-prueba="cuenta-seleccion"
                      onMouseEnter={() => setMarcada(k)} onClick={() => elegir(p.id)}>
                      {p.abierta ? <span className="e7-punto" aria-label="abierta" /> : <span className="e7-punto-no" />}
                      <span className="e7-dcta-n"><Resaltado texto={p.nombre} busca={busca} /></span>
                      <b>{p.n}</b>
                    </li>
                  </Fragment>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
