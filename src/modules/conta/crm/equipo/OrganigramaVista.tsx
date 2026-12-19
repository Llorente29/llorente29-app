// src/modules/conta/crm/equipo/OrganigramaVista.tsx
//
// CRMORG3 · La pestaña «Organigrama» de Equipo (docs/conta/crm/organigrama_diseno.md §3, §4, §14; maqueta
// organigrama_maqueta.html ?p=arbol y ?p=lista). Sustituye a «Departamentos» (D1): los equipos se siguen montando en
// «Equipos» (la vista de antes, ?vista=equipos). Árbol (?vista=arbol, por defecto) y lista (?vista=lista).
//   · Arriba, el aviso de quién aún no tiene usuario (lo que desatasca: invitar) y las cinco cifras.
//   · El árbol: el despacho, y debajo una columna por área con su jefe (o «Sin jefe»), su gente con su carga y, al pie,
//     sus clientes y su cola. La lista: lo mismo en una tabla, por área.
//   · El administrador pone el área de cada equipo y a la gente en cada área («Añadir persona»), con papel y capacidad.
//     Cada cambio dice en pantalla lo que ha hecho (regla 8). El jefe de un área cambia la capacidad en la ficha.
// Una pantalla que se abre a propósito no esconde a nadie (regla 7): la gente sin área sale en su bloque.
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ChevronDown, FolderTree, ListFilter, Mail, Network, Plus, RotateCw, Settings2, Sun, User, Users, Wand2, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { guardarPersonaArea, leerOrganigrama, ponerAreaDeEquipo } from '@/modules/conta/crm/equipo/api'
import {
  AREAS, NOMBRE_AREA, areaDe, listaNombres, cargaDe, clientesDe, columnas, diaMes, esArea, nombrePila, num, papelEn, plural, resumen, sello, sinArea, tramoDe,
  type Area, type Columna, type Organigrama, type Papel, type PersonaOrg, type VistaOrg,
} from '@/modules/conta/crm/equipo/organigrama'
import { iniciales } from '@/modules/conta/crm/equipo/modelo'
import type { AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import './organigrama.css'


const rutaFichaDePersona = (id: string): string => rutaConta(`crm/equipo/persona/${id}`)
const RUTA_INVITAR = 'crm/responsables-bitrix'

/** Árbol | Lista · Ausencias · Nuevo equipo: van en la cabecera de Equipo, a la derecha del título (como en la maqueta). */
export function BarraOrganigrama({ vista, alVista, puedo, alAusencias }: { vista: VistaOrg; alVista: (v: VistaOrg) => void; puedo: boolean; alAusencias: () => void }) {
  return (
    <div className="org org-barra">
      <span className="org-seg" role="group" aria-label="Vista del organigrama">
        <button type="button" aria-pressed={vista === 'arbol'} onClick={() => alVista('arbol')}><Network size={15} aria-hidden />Árbol</button>
        <button type="button" aria-pressed={vista === 'lista'} onClick={() => alVista('lista')}><ListFilter size={15} aria-hidden />Lista</button>
      </span>
      <button type="button" className="org-btn org-ocultar-m" onClick={alAusencias}><Sun size={15} aria-hidden />Ausencias</button>
      {/* CRMORG5 · Los departamentos y su «Corresponde a» pasan a «Ajustes avanzados»; lo de todos los días es montarlo. */}
      <button type="button" className="org-btn" aria-pressed={vista === 'equipos'} onClick={() => alVista(vista === 'equipos' ? 'arbol' : 'equipos')}>
        {vista === 'equipos' ? <><X size={15} aria-hidden />Volver al organigrama</> : puedo ? <><Settings2 size={15} aria-hidden />Ajustes avanzados</> : <><FolderTree size={15} aria-hidden />Equipos</>}
      </button>
      {puedo && <Link className="org-btn org-btn-pri" to={rutaConta('crm/equipo/empezar')}><Wand2 size={15} aria-hidden />Montar el organigrama</Link>}
    </div>
  )
}

export default function OrganigramaVista({ cuenta, vista, alVista, alAviso, equipos }: {
  cuenta: string; vista: VistaOrg; alVista: (v: VistaOrg) => void; alAviso: (a: AvisoEquipo | null) => void
  /** La vista de antes (el árbol de departamentos), para montar los equipos. */
  equipos: ReactNode
}) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'organigrama'], queryFn: () => leerOrganigrama(cuenta), staleTime: 30_000 })
  const [resumenAbierto, setResumenAbierto] = useState(false)
  const [anadirEn, setAnadirEn] = useState<Area | null>(null)
  const o = q.data
  const r = useMemo(() => (o ? resumen(o) : null), [o])
  const cols = useMemo(() => (o ? columnas(o) : []), [o])
  const puedo = o?.puedo.admin === true


  if (vista === 'equipos') {
    return (
      <div className="org">
                {o && puedo && <EquiposSinArea cuenta={cuenta} o={o} alAviso={alAviso} />}
        {equipos}
      </div>
    )
  }

  if (q.isLoading) return <div className="org"><Esqueleto /></div>
  if (q.isError || !o || !r) {
    return (
      <div className="org">        <div className="org-error" role="alert">
          <AlertTriangle size={18} aria-hidden />
          <div><b>No se ha podido leer el organigrama</b><span>{q.error instanceof Error ? q.error.message : 'La base no ha contestado.'}</span></div>
          <button type="button" className="org-btn" onClick={() => q.refetch()}><RotateCw size={15} aria-hidden />Reintentar</button>
        </div>
      </div>
    )
  }

  const nadaEnAreas = cols.length === 0

  return (
    <div className="org" data-resumen={resumenAbierto || undefined}>
      
      {r.sinUsuario.length > 0 && (
        <div className="org-aviso">
          <User size={18} aria-hidden />
          <div>
            <div className="org-aviso-t">{r.sinUsuario.length === 1 ? '1 persona aún sin usuario' : `${r.sinUsuario.length} personas aún sin usuario`}</div>
            <div className="org-aviso-s">
              {listaNombres(r.sinUsuario.map((p) => p.nombre ?? 'Sin nombre'))}, sin invitar.
              {(r.aLaEspera > 0 || r.apartadas > 0) && <> Hasta que tengan usuario, {[
                r.aLaEspera > 0 ? `${plural(r.aLaEspera, 'cliente sigue', 'clientes siguen')} a la espera` : null,
                r.apartadas > 0 ? `${plural(r.apartadas, 'tarea apartada espera', 'tareas apartadas esperan')} en la cola de su área` : null,
              ].filter(Boolean).join(' y ')}.</>}
            </div>
          </div>
          <Link className="org-btn org-btn-azul" to={rutaConta(RUTA_INVITAR)}><Mail size={15} aria-hidden />{r.sinUsuario.length === 1 ? 'Invitarla' : `Invitar a los ${r.sinUsuario.length}`}</Link>
        </div>
      )}

      <button type="button" className="org-plegar" aria-expanded={resumenAbierto} onClick={() => setResumenAbierto((v) => !v)}>
        <span className="org-plegar-q"><b>{r.cargaMedia != null ? `Carga media ${r.cargaMedia} %` : 'Sin capacidades puestas'} · {plural(r.llenas.length, 'llena', 'llenas')} · {plural(r.enColas, 'tarea', 'tareas')} en colas</b>
          {r.conUsuario} de {r.personas} con usuario{r.ausentes.length ? ` · ${r.ausentes.length} con ausencia` : ''}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <section className="org-tarjeta org-cifras" aria-label="Resumen del organigrama">
        <div title="Las personas con ficha en el equipo, sin las de baja: las que pueden estar en un área"><div className="org-v">{num(r.personas)} <small>en el organigrama</small></div>
          <div className="org-e">{r.personas === 1 ? 'persona' : 'personas'} con ficha · {plural(r.areas, 'área', 'áreas')} · {plural(r.equipos, 'equipo', 'equipos')}</div></div>
        <div><div className="org-v">{num(r.conUsuario)} <small>con usuario</small></div>
          <div className="org-e">{r.sinUsuario.length ? <>{r.sinUsuario.length} sin usuario · <Link to={rutaConta(RUTA_INVITAR)}>Invitar</Link></> : 'todas con usuario'}</div></div>
        <div><div className="org-v">{r.cargaMedia != null ? `${r.cargaMedia} %` : '—'} <small>carga media</small></div>
          <div className="org-e">{r.llenas.length ? <><span className="org-ambar">{plural(r.llenas.length, 'llena', 'llenas')}</span> ({listaNombres(r.llenas.map((p) => p.nombre ?? ''))})</> : 'nadie llena'}
            {' · '}{r.pasadas.length ? <span className="org-rojo">{plural(r.pasadas.length, 'pasada', 'pasadas')}</span> : 'nadie pasada'}</div></div>
        <div><div className="org-v">{num(r.enColas)} <small>{r.enColas === 1 ? 'tarea en colas' : 'tareas en colas'}</small></div>
          <div className="org-e">{r.colas.length ? r.colas.map((c) => `${c.area ? NOMBRE_AREA[c.area] : 'sin área'} ${num(c.tareas)}`).join(' · ') : 'ninguna esperando'}</div></div>
        <div><div className="org-v">{num(r.ausentes.length)} <small>con ausencia</small></div>
          <div className="org-e">{textoAusentes(r.ausentes)}</div></div>
      </section>

      {nadaEnAreas ? (
        <div className="org-tarjeta org-vacio">
          <Network size={28} aria-hidden />
          <b>Aún no hay áreas en el organigrama</b>
          <span>Un equipo con área (Fiscal, Contable, Laboral, Renta, General o Mercantil) es un equipo del área, y su responsable es el jefe.
            {puedo ? ' Ponle el área a cada equipo y añade a la gente de cada área.' : ' Lo monta el administrador del CRM.'}</span>
          {puedo && <button type="button" className="org-btn org-btn-pri" onClick={() => alVista('equipos')}><FolderTree size={15} aria-hidden />Poner las áreas a los equipos</button>}
        </div>
      ) : vista === 'arbol' ? (
        <>
          <div className="org-arbol-caja">
            <div className="org-arbol">
              <div className="org-raiz">
                <div className="org-tarjeta org-nodo-raiz">
                  <div className="org-logo" aria-hidden>{sello(o.despacho)}</div>
                  <div><div className="org-n">{o.despacho ?? 'El despacho'}</div>
                    <div className="org-s">{plural(r.personas, 'persona', 'personas')} · {plural(r.areas, 'área', 'áreas')} · {plural(r.equipos, 'equipo', 'equipos')}</div></div>
                  <div className="org-dir">
                    <span className="org-av org-av-dir" aria-hidden><Users size={14} /></span>
                    <div className="org-q"><b>Dirección</b>{puedo ? 'tú cambias el organigrama' : 'cambia el organigrama'}</div>
                  </div>
                </div>
              </div>
              <div className="org-ramas" style={{ ['--n' as string]: cols.length }}>
                {cols.map((c) => <Rama key={c.area} o={o} c={c} puedo={puedo} alAnadir={() => setAnadirEn(c.area)} />)}
              </div>
            </div>
          </div>
          <div className="org-leyenda">
            <span><span className="org-barra-l" />Carga: clientes del área ÷ capacidad en el área</span>
            <span><span className="org-barra-l org-barra-llena" />Llena: 100 %, el reparto ya no le da más</span>
            <span><span className="org-sin-u">sin usuario</span>Sus clientes, a la espera</span>
            <span><Sun size={13} aria-hidden />De vacaciones o fuera</span>
          </div>
        </>
      ) : (
        <Lista o={o} cols={cols} />
      )}

      {!nadaEnAreas && sinArea(o).length > 0 && (
        <section className="org-tarjeta org-sin-area" aria-label="Sin área">
          <div className="org-sin-area-t"><b>Sin área</b><span>{plural(sinArea(o).length, 'persona', 'personas')} que aún no están en ningún área: no reciben clientes en el reparto.</span></div>
          <ul>{sinArea(o).map((p) => (
            <li key={p.id}><Link to={rutaFichaDePersona(p.id)} className="org-chip-p"><Av p={p} />{p.nombre ?? 'Sin nombre'}</Link></li>
          ))}</ul>
        </section>
      )}

      {anadirEn && <HojaAnadir cuenta={cuenta} o={o} area={anadirEn} alCerrar={() => setAnadirEn(null)} alAviso={alAviso} />}
    </div>
  )
}

// ── Piezas ────────────────────────────────────────────────────────────────────────────────────────────────────────

export function Av({ p, area, tam }: { p: Pick<PersonaOrg, 'nombre' | 'con_usuario'>; area?: Area | null; tam?: 's' | 'g' | 'xl' | 'm' }) {
  return (
    <span className={`org-av${tam ? ` org-av-${tam}` : ''}${area ? ` org-a-${area}` : ''}`} aria-hidden>
      {iniciales(p.nombre)}<span className={`org-u${p.con_usuario ? ' org-u-si' : ''}`} />
    </span>
  )
}

export function Carga({ pct, ancho }: { pct: number | null; ancho?: boolean }) {
  const t = tramoDe(pct)
  return (
    <span className={`org-carga${t && t !== 'cabe' ? ` org-carga-${t}` : ''}${ancho ? ' org-carga-ancha' : ''}`}>
      <span className="org-b"><i style={{ width: `${Math.min(100, pct ?? 0)}%` }} /></span>
      <span className="org-cn">{pct == null ? '—' : `${pct} %`}</span>
    </span>
  )
}

function MarcaFuera({ p, hoy }: { p: PersonaOrg; hoy: string }) {
  if (!p.ausencia) return null
  const ya = p.ausencia.desde <= hoy
  return <span className="org-fuera" title={`${ya ? 'Fuera' : 'Se va'} del ${diaMes(p.ausencia.desde)} al ${diaMes(p.ausencia.hasta)}`}><Sun size={11} aria-hidden />{ya ? `hasta ${diaMes(p.ausencia.hasta)}` : diaMes(p.ausencia.desde)}</span>
}

function Rama({ o, c, puedo, alAnadir }: { o: Organigrama; c: Columna; puedo: boolean; alAnadir: () => void }) {
  const [abierta, setAbierta] = useState(false)
  const nav = useNavigate()
  const ir = (id: string) => nav(rutaFichaDePersona(id))
  return (
    <section className={`org-rama org-a-${c.area}${abierta ? ' org-abierta' : ''}`} aria-label={`Área ${NOMBRE_AREA[c.area]}`}>
      <div className="org-tarjeta org-rama-t">
        <button type="button" className="org-ca" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
          <h3>{NOMBRE_AREA[c.area]}</h3><span className="org-cuenta">{c.personas}</span><ChevronDown size={16} className="org-chev" aria-hidden />
        </button>
        {c.jefes.length === 0 && (
          <div className="org-jefe org-vacante"><span className="org-av" aria-hidden>?</span>
            <div className="org-q"><b>Sin jefe</b><span className="org-q-s">Su cola la reparte dirección</span></div></div>
        )}
        {c.jefes.map((j) => {
          const a = j.persona ? areaDe(j.persona, c.area) : null
          return j.persona ? (
            <button type="button" key={j.equipo.id} className="org-jefe" onClick={() => ir(j.persona!.id)}>
              <Av p={j.persona} area={c.area} />
              <div className="org-q"><span className="org-et">{c.jefes.length > 1 ? `Jefe · ${j.equipo.nombre}` : 'Jefe'}</span><b>{j.persona.nombre}</b>
                {a ? <Carga pct={cargaDe(a)} /> : <span className="org-marca">sin capacidad en el área</span>}</div>
            </button>
          ) : (
            <div key={j.equipo.id} className="org-jefe org-vacante"><span className="org-av" aria-hidden>?</span>
              <div className="org-q"><b>{c.jefes.length > 1 ? `${j.equipo.nombre}: sin jefe` : 'Sin jefe'}</b><span className="org-q-s">Su cola la reparte dirección</span></div></div>
          )
        })}
        <ul>
          {c.gente.map((p) => {
            const a = areaDe(p, c.area)!
            return (
              <li key={p.id}><button type="button" onClick={() => ir(p.id)}>
                <Av p={p} area={c.area} />
                <span className="org-q"><b><span>{p.nombre ?? 'Sin nombre'}</span><MarcaFuera p={p} hoy={o.hoy} /></b>
                  {a.papel === 'apoyo' ? <span className="org-marca">apoyo · solo cubre</span>
                    : !p.con_usuario ? <><span className="org-sin-u">sin usuario</span>{cargaDe(a) != null && <Carga pct={cargaDe(a)} />}</>
                    : a.papel == null ? <span className="org-marca">{num(clientesDe(a))} clientes · sin capacidad</span>
                    : <Carga pct={cargaDe(a)} />}
                </span>
              </button></li>
            )
          })}
        </ul>
        {c.area === 'mercantil' && c.clientes === 0 && <div className="org-nota-a">Aún sin responsables por cliente: sus tareas van a su cola.</div>}
        {puedo && <button type="button" className="org-anadir" onClick={alAnadir}><Plus size={13} aria-hidden />Añadir persona</button>}
        <div className="org-pa">
          {(c.clientes > 0 || c.cola === 0) && <span><b>{num(c.clientes)}</b> {c.clientes === 1 ? 'cliente' : 'clientes'}{c.a_la_espera > 0 && <> · <span className="org-ambar">{num(c.a_la_espera)} a la espera</span></>}</span>}
          {c.cola > 0 && <span className="org-cola" title={`${c.cola} en la cola de ${NOMBRE_AREA[c.area]}`}><ListFilter size={13} aria-hidden />{num(c.cola)}{c.clientes === 0 ? ' en cola' : ''}</span>}
        </div>
      </div>
    </section>
  )
}

function Lista({ o, cols }: { o: Organigrama; cols: Columna[] }) {
  const nav = useNavigate()
  const porId = new Map(o.personas.map((p) => [p.id, p]))
  const filas = (c: Columna) => [...c.jefes.map((j) => j.persona).filter((p): p is PersonaOrg => !!p), ...c.gente]
  return (
    <div className="org-tarjeta org-lista">
      <table className="org-tabla">
        <thead><tr><th>Persona</th><th>Función</th><th>Usuario de Sumied</th><th className="org-der">Clientes</th><th style={{ width: 180 }}>Carga</th>
          <th className="org-der">Tareas abiertas</th><th>Suplente</th><th>Ausencia</th></tr></thead>
        <tbody>
          {cols.map((c) => [
            <tr key={`g-${c.area}`} className="org-grupo"><td colSpan={8}><span className="org-g">
              <span className={`org-chip-a org-a-${c.area}`}>{NOMBRE_AREA[c.area]}</span>
              <span className="org-tenue">{[`${num(c.clientes)} clientes`, c.a_la_espera ? `${num(c.a_la_espera)} a la espera` : null, c.cola ? `${num(c.cola)} en cola` : null].filter(Boolean).join(' · ')}</span>
            </span></td></tr>,
            ...filas(c).map((p) => {
              const a = areaDe(p, c.area)
              const papel = papelEn(o, p, c.area)
              const sup = p.suplente_id ? porId.get(p.suplente_id) : null
              return (
                <tr key={`${c.area}-${p.id}`} className={`org-a-${c.area}`} tabIndex={0} onClick={() => nav(rutaFichaDePersona(p.id))}
                  onKeyDown={(e) => { if (e.key === 'Enter') nav(rutaFichaDePersona(p.id)) }}>
                  <td><span className="org-per"><Av p={p} area={c.area} /><span><b>{p.nombre ?? 'Sin nombre'}</b><span className="org-sub">{p.cargo ?? 'Sin cargo'}</span></span></span></td>
                  <td className="org-m-ocultar"><span className={`org-papel${papel === 'jefe' ? ' org-papel-jefe' : ''}`}>{papel === 'jefe' ? 'Jefe del equipo' : papel === 'apoyo' ? 'Apoyo' : papel === 'miembro' ? 'Miembro' : 'Sin función'}</span></td>
                  <td>{p.con_usuario ? <span className="org-us"><span className="org-punto org-punto-verde" />Con usuario</span>
                    : <span className="org-us"><span className="org-punto" />Sin usuario · <Link to={rutaConta(RUTA_INVITAR)} onClick={(e) => e.stopPropagation()}>Invitar</Link></span>}</td>
                  <td className="org-der org-numero">{!a || papel === 'apoyo' ? '—' : a.a_la_espera && !a.vigentes ? <>{num(a.a_la_espera)} <span className="org-ambar org-peq">a la espera</span></> : num(clientesDe(a))}</td>
                  <td className="org-m-carga">{a && papel !== 'apoyo' ? <Carga pct={cargaDe(a)} ancho /> : <span className="org-tenue">{papel === 'apoyo' ? 'solo cubre' : '—'}</span>}</td>
                  <td className="org-der org-numero org-m-ocultar">{papel === 'apoyo' ? '—' : !p.con_usuario ? <span className="org-tenue">{num(p.tareas_abiertas)}{p.apartadas ? ` · ${num(p.apartadas)} apartadas` : ''}</span> : num(p.tareas_abiertas)}</td>
                  <td className="org-m-ocultar">{sup ? <span className="org-per"><Av p={sup} area={c.area} tam="m" />{nombrePila(sup.nombre)}</span> : <span className="org-tenue">—</span>}</td>
                  <td className="org-m-ocultar">{p.ausencia ? <span className="org-chip-aus"><Sun size={11} aria-hidden />{diaMes(p.ausencia.desde)} → {diaMes(p.ausencia.hasta)}</span> : <span className="org-tenue">—</span>}</td>
                </tr>
              )
            }),
          ])}
        </tbody>
      </table>
    </div>
  )
}

function Esqueleto() {
  return (
    <div className="org-esqueleto" aria-busy="true" aria-label="Cargando el organigrama">
      <div className="org-tarjeta org-cifras">{[0, 1, 2, 3, 4].map((i) => <div key={i}><i className="org-hueso" style={{ width: '60%' }} /><i className="org-hueso" style={{ width: '80%' }} /></div>)}</div>
      <div className="org-raiz"><div className="org-tarjeta org-nodo-raiz"><i className="org-hueso" style={{ width: 280, height: 40 }} /></div></div>
      <div className="org-ramas" style={{ ['--n' as string]: 6 }}>{[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="org-rama"><div className="org-tarjeta org-rama-t" style={{ padding: 12, gap: 10, display: 'grid' }}>
          {[0, 1, 2, 3].map((k) => <i key={k} className="org-hueso" style={{ height: k ? 28 : 18 }} />)}
        </div></div>
      ))}</div>
    </div>
  )
}

// ── Montar: el área de cada equipo y la gente de cada área (solo el administrador) ───────────────────────────────

function EquiposSinArea({ cuenta, o, alAviso }: { cuenta: string; o: Organigrama; alAviso: (a: AvisoEquipo | null) => void }) {
  const qc = useQueryClient()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  if (o.equipos.length === 0) return null
  const poner = async (id: string, area: Area | null) => {
    setOcupado(id); setFallo(null)
    try {
      const r = await ponerAreaDeEquipo(cuenta, id, area)
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] })
      alAviso({ texto: r.despues ? `«${r.nombre}» es ahora un equipo de ${NOMBRE_AREA[r.despues]}.` : `«${r.nombre}» queda sin área.`,
        deshacer: async () => { await ponerAreaDeEquipo(cuenta, id, r.antes); await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] }); alAviso({ texto: `«${r.nombre}» vuelve a ${r.antes ? NOMBRE_AREA[r.antes] : 'no tener área'}.` }) } })
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha podido guardar.') } finally { setOcupado(null) }
  }
  return (
    <section className="org-tarjeta org-areas-eq" aria-label="El área de cada equipo">
      <div className="org-sin-area-t"><b>El área de cada equipo</b><span>Un equipo con área es un equipo de esa área; su responsable es su jefe. Puede haber varios por área.</span></div>
      {fallo && <div className="org-fallo" role="alert">{fallo}</div>}
      <ul>{o.equipos.map((e) => (
        <li key={e.id}><span>{e.nombre}</span>
          <select aria-label={`Área de ${e.nombre}`} value={e.area ?? ''} disabled={ocupado === e.id} onChange={(ev) => poner(e.id, esArea(ev.target.value) ? ev.target.value : null)}>
            <option value="">Sin área</option>
            {AREAS.map((a) => <option key={a} value={a}>{NOMBRE_AREA[a]}</option>)}
          </select></li>
      ))}</ul>
    </section>
  )
}

function HojaAnadir({ cuenta, o, area, alCerrar, alAviso }: { cuenta: string; o: Organigrama; area: Area; alCerrar: () => void; alAviso: (a: AvisoEquipo | null) => void }) {
  const qc = useQueryClient()
  const candidatas = o.personas.filter((p) => !areaDe(p, area) || areaDe(p, area)!.papel == null)
  const [persona, setPersona] = useState(candidatas[0]?.id ?? '')
  const [papel, setPapel] = useState<Papel>('miembro')
  const [capacidad, setCapacidad] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const elegida = o.personas.find((p) => p.id === persona)
  const llevaYa = elegida ? areaDe(elegida, area) : null
  const guardar = async () => {
    setOcupado(true); setFallo(null)
    try {
      const cap = capacidad.trim() ? Number(capacidad) : null
      const r = await guardarPersonaArea(cuenta, persona, area, { papel, capacidad: papel === 'apoyo' ? null : cap })
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] })
      const n = elegida?.nombre ?? 'Sin nombre'
      alAviso({ texto: `${n} está en ${NOMBRE_AREA[area]} como ${papel}${r.despues?.capacidad ? `, con capacidad para ${num(r.despues.capacidad)} clientes` : ''}.`,
        deshacer: async () => { await guardarPersonaArea(cuenta, persona, area, { quitar: true }); await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] }); alAviso({ texto: `${n} ya no está en ${NOMBRE_AREA[area]}.` }) } })
      alCerrar()
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha podido guardar.') } finally { setOcupado(false) }
  }
  return (
    <div className="org-velo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="org-hoja" role="dialog" aria-modal="true" aria-label={`Añadir persona a ${NOMBRE_AREA[area]}`} onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }}>
        <div className="org-hoja-cab"><h2>Añadir a {NOMBRE_AREA[area]}</h2><button type="button" className="org-btn org-btn-ico" aria-label="Cerrar" onClick={alCerrar}><X size={16} /></button></div>
        {candidatas.length === 0 ? <p className="org-tenue">Todas las personas del despacho ya están en {NOMBRE_AREA[area]}.</p> : <>
          <label className="org-campo"><span>Persona</span>
            <select value={persona} onChange={(e) => setPersona(e.target.value)} autoFocus>
              {candidatas.map((p) => <option key={p.id} value={p.id}>{p.nombre ?? 'Sin nombre'}{p.con_usuario ? '' : ' (sin usuario)'}</option>)}
            </select></label>
          <fieldset className="org-campo"><legend>Función</legend>
            <label className="org-radio"><input type="radio" name="funcion" checked={papel === 'miembro'} onChange={() => setPapel('miembro')} /><span><b>Miembro</b>Recibe clientes en el reparto.</span></label>
            <label className="org-radio"><input type="radio" name="funcion" checked={papel === 'apoyo'} onChange={() => setPapel('apoyo')} /><span><b>Apoyo</b>No recibe clientes; solo cubre ausencias.</span></label>
          </fieldset>
          {papel === 'miembro' && <label className="org-campo"><span>Capacidad (clientes que puede llevar en {NOMBRE_AREA[area]})</span>
            <input inputMode="numeric" value={capacidad} onChange={(e) => setCapacidad(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder={llevaYa ? `lleva ${num(clientesDe(llevaYa))}` : 'por ejemplo, 120'} />
            {llevaYa && clientesDe(llevaYa) > 0 && <small className="org-tenue">Lleva {num(clientesDe(llevaYa))}: sugerida {num(Math.ceil((clientesDe(llevaYa) * 1.15) / 10) * 10)} (×1,15, a la decena).</small>}
          </label>}
          {fallo && <div className="org-fallo" role="alert">{fallo}</div>}
          <div className="org-hoja-pie"><button type="button" className="org-btn" onClick={alCerrar}>Cancelar</button>
            <button type="button" className="org-btn org-btn-pri" disabled={ocupado || !persona} onClick={guardar}>{ocupado ? 'Guardando…' : `Añadir a ${NOMBRE_AREA[area]}`}</button></div>
        </>}
      </div>
    </div>
  )
}

// ── Textos ────────────────────────────────────────────────────────────────────────────────────────────────────────


function textoAusentes(ps: PersonaOrg[]): string {
  if (!ps.length) return 'nadie en los próximos 14 días'
  const a = ps[0].ausencia!
  const iguales = ps.every((p) => p.ausencia!.desde === a.desde && p.ausencia!.hasta === a.hasta)
  const conSuplente = ps.every((p) => p.ausencia!.suplente || p.suplente_id)
  return `${iguales ? `del ${diaMes(a.desde)} al ${diaMes(a.hasta)}` : `la primera, el ${diaMes(ps.map((p) => p.ausencia!.desde).sort()[0])}`}${conSuplente ? ', con suplente' : ''}`
}
