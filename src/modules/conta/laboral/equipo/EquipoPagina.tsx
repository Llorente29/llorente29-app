// src/modules/conta/laboral/equipo/EquipoPagina.tsx
//
// «Equipo» en Sumied, con la maqueta aprobada por Julio el 27/12: banda con la empresa, UNA cifra (las personas) y su barra
// (activas, empiezan, de baja), lo próximo, los datos laborales plegados y la gente en tarjetas o en lista.
// Folvy no pasa por aquí: StaffPage la usa solo dentro de Sumied. No escribe nada.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { Building2, Download, Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, Selector } from '@/modules/conta/diseno'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { useProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { resumenPlantilla, situacionHoy, type SituacionHoy } from '@/modules/personal/laboral/personas'
import { Avatar, Caja, CifraBarra, PantallaLaboral, Plegado, Segmentado, TodaviaNo } from '../piezas/Piezas'
import { pestanasLaboral } from '../piezas/pestanas'
import {
  diaCorto, diaMesAno, enCuanto, filasDeExcel, filtrarEquipo, loProximo, mesLargo, ordenarEquipo, textoJornada,
  type Aviso, type FiltroAutonomos, type PersonaDelEquipo,
} from './equipo'
import './equipo.css'

export type PersonaConFoto = PersonaDelEquipo & { photo: string; fichando: boolean }

interface Centro { id: string; name: string; address?: string }

/** Quién consta como autónomo. Solo lo lee quien ve Laboral (RLS). */
async function leerAutonomos(ids: string[]): Promise<Set<string>> {
  if (!supabase || !ids.length) return new Set()
  // lab_persona.autonomo aún no está en database.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from as any)('lab_persona').select('employee_id').eq('autonomo', true).in('employee_id', ids)
  if (error) throw new Error(error.message)
  return new Set((data as { employee_id: string }[]).map((f) => f.employee_id))
}

export default function EquipoPagina({
  personas, centros, avisos, hoy, centro, alElegirCentro, contratos, abrirPersona, puedeGestionar, arriba, sinNadie,
}: {
  personas: readonly PersonaConFoto[]
  centros: readonly Centro[]
  avisos: readonly Aviso[]
  hoy: string
  centro: string
  alElegirCentro: (id: string) => void
  contratos: readonly string[]
  abrirPersona: (id: string) => void
  puedeGestionar: boolean
  /** «Para revisar» y los permisos, como siempre. */
  arriba: ReactNode
  /** Lo que sale en vez de la lista en una empresa sin nadie de alta. Recibe cómo ver las bajas. */
  sinNadie: ((verBajas: () => void) => ReactNode) | null
}) {
  const { activeAccountId } = useApp()
  const { empresaId } = useProductoLaboral()
  const empresas = useEmpresasSiHay()?.empresas ?? []
  const empresa = empresas.find((e) => e.id === empresaId)?.nombre ?? ''
  const soy = useLeer(activeAccountId ? () => leerSoyAsesoria(activeAccountId) : null, `${activeAccountId}:equipo-soy`)
  const ids = personas.map((p) => p.id)
  const autonomos = useLeer(() => leerAutonomos(ids), `${ids.join(',')}:equipo-autonomos`)

  const [buscar, setBuscar] = useState('')
  const [contrato, setContrato] = useState('todos')
  const [situacion, setSituacion] = useState<SituacionHoy | null>(null)
  const [quienes, setQuienes] = useState<FiltroAutonomos>('')
  const [vista, setVista] = useState<'tarjetas' | 'lista'>('tarjetas')

  const resumen = resumenPlantilla(personas, hoy)
  const fichando = personas.filter((p) => p.fichando).length
  const proximos = loProximo(personas, avisos, hoy)
  const visibles = ordenarEquipo(filtrarEquipo(personas, {
    buscar, centro, contrato, situacion, autonomos: quienes, esAutonomo: autonomos.datos ?? new Set(), hoy,
  }), hoy)
  const nombreCentro = (id: string) => centros.find((c) => c.id === id)?.name ?? ''
  const conFiltro = !!buscar || contrato !== 'todos' || situacion !== null || quienes !== '' || centro !== 'todas'
  const vacio = sinNadie && (personas.length === 0 || (!conFiltro && resumen.activos + resumen.empiezan === 0))

  const comoEsta = (p: PersonaConFoto) => {
    const s = situacionHoy(p, hoy)
    const suyos = avisos.filter((a) => a.employeeId === p.id)
    return (
      <>
        {s === 'baja' && <span className="lab-chip">Baja</span>}
        {s === 'empieza' && <span className="lab-chip" data-tono="azul">Empieza el {diaMesAno(p.startDate)}</span>}
        {p.fichando && <span className="lab-chip" data-tono="seguro">Trabajando</span>}
        {suyos.map((a, i) => <span key={i} className="lab-chip" data-tono={a.urgency === 'red' ? 'falta' : 'duda'}>{a.shortLabel}</span>)}
      </>
    )
  }
  const cara = (p: PersonaConFoto) => (p.photo ? <img className="lab-eq-foto" src={p.photo} alt="" /> : <Avatar nombre={p.name} />)

  function excel() {
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasDeExcel(visibles, nombreCentro, hoy)), 'Equipo')
    XLSX.writeFile(libro, `equipo-${hoy}.xlsx`)
  }

  const proximo = (x: (typeof proximos)[number]) => (
    <button key={x.id} type="button" className="lab-eq-proximo" onClick={() => abrirPersona(x.employeeId)} data-prueba="equipo-proximo">
      <b>{diaCorto(x.fecha)}</b><small>{enCuanto(x.dias)}</small><span>{x.texto}</span>
    </button>
  )

  return (
    <PantallaLaboral pestanas={pestanasLaboral(soy.datos?.asesoria === true)} actual="equipo" prueba="laboral-equipo"
      titulo={<>El equipo{empresa ? <> de <b>{empresa}</b></> : null}</>}
      apoyo={`Quién trabaja hoy, quién llega y qué fechas vienen. ${fichando} trabajando ahora.`}
      bajoTitulo={(
        <div className="lab-eq-acciones">
          <Link className="lab-eq-traer" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' })}>Traer de Cegid</Link>
          {puedeGestionar && (
            <Link className="lab-eq-alta" data-prueba="equipo-alta"
              to={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}${empresaId ? `?empresa=${empresaId}` : ''}`}>
              <Plus size={19} aria-hidden="true" />Dar de alta
            </Link>
          )}
        </div>
      )}>
      <div className="lab-eq">
        {arriba}
        {vacio ? sinNadie(() => setSituacion('baja')) : (
          <>
            <div className="lab-eq-dos">
              <Caja prueba="equipo-cifra">
                <CifraBarra texto={resumen.total === 1 ? 'persona, contando a quien ya se fue' : 'personas, contando a quien ya se fue'}
                  elegida={situacion} alElegir={(id) => setSituacion(id as SituacionHoy | null)}
                  partes={[
                    { id: 'activo', texto: resumen.activos === 1 ? 'activa' : 'activas', cantidad: resumen.activos, tono: 'ok' },
                    { id: 'empieza', texto: resumen.empiezan === 1 ? 'empieza más adelante' : 'empiezan más adelante', cantidad: resumen.empiezan, tono: 'sol' },
                    { id: 'baja', texto: 'de baja', cantidad: resumen.bajas, tono: 'gris' },
                  ]} />
              </Caja>
              <Caja titulo="Lo próximo en este equipo" prueba="equipo-proximos">
                {proximos.length === 0 ? <p className="lab-eq-gris">Nada en los próximos 30 días.</p> : (
                  <div className="lab-eq-proximos">{proximos.slice(0, 3).map(proximo)}</div>
                )}
                {proximos.length > 3 && (
                  <Plegado titulo={`Y ${proximos.length - 3} más`} resumen="El resto de fechas que vienen">
                    <div className="lab-eq-proximos">{proximos.slice(3).map(proximo)}</div>
                  </Plegado>
                )}
                <Link className="lab-eq-enlace" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'vencimientos' })}>Ver todos los vencimientos</Link>
              </Caja>
            </div>

            <Plegado titulo="Datos laborales de la empresa" prueba="equipo-datos-empresa"
              resumen={`${centros.length} ${centros.length === 1 ? 'centro de trabajo' : 'centros de trabajo'} · Seguridad Social, convenio y Hacienda, todavía no`}>
              {centros.length > 0 && (
                <ul className="lab-eq-centros">
                  {centros.map((c) => <li key={c.id}><Building2 size={18} aria-hidden="true" /><span><b>{c.name}</b><small>{c.address || 'Sin dirección'}</small></span></li>)}
                </ul>
              )}
              <Link className="lab-eq-enlace" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'centros' })}>Abrir Centros</Link>
              <TodaviaNo titulo="Seguridad Social, convenio, representante, Hacienda y recibo"
                que="Régimen y cuentas de cotización, mutua, pagas y calendario, quién firma y el logotipo de la nómina." cuando="los datos laborales de la empresa" />
            </Plegado>

            <div className="lab-eq-barra">
              <h2>{visibles.length === personas.length
                ? `${personas.length === 1 ? 'La persona' : `Las ${personas.length} personas`}`
                : `${visibles.length} de ${personas.length}`}</h2>
              <input className="s-control" type="search" placeholder="Buscar nombre, DNI o puesto" value={buscar} aria-label="Buscar nombre, DNI o puesto"
                onChange={(e) => setBuscar(e.target.value)} data-prueba="equipo-buscar" />
              <Selector valor={centro} alCambiar={alElegirCentro} aria-label="Centro"
                opciones={[{ valor: 'todas', texto: 'Todos los centros' }, ...centros.map((c) => ({ valor: c.id, texto: c.name }))]} />
              <Selector valor={contrato} alCambiar={setContrato} aria-label="Contrato"
                opciones={[{ valor: 'todos', texto: 'Todos los contratos' }, { valor: 'sin_contrato', texto: 'Sin tipo de contrato' }, ...contratos.map((c) => ({ valor: c, texto: c }))]} />
              <Selector valor={quienes} alCambiar={(v) => setQuienes(v as FiltroAutonomos)} aria-label="Autónomos"
                opciones={[{ valor: '', texto: 'Con autónomos' }, { valor: 'sin', texto: 'Sin autónomos' }, { valor: 'solo', texto: 'Solo autónomos' }]} />
              {puedeGestionar && <Boton variante="secundario" onClick={excel} disabled={!visibles.length} data-prueba="equipo-excel"><Download size={17} aria-hidden="true" /> Excel</Boton>}
              <Segmentado etiqueta="Cómo verlo" valor={vista} alElegir={setVista} prueba="equipo-vista"
                opciones={[{ valor: 'tarjetas', texto: 'Tarjetas' }, { valor: 'lista', texto: 'Lista' }]} />
            </div>
            {autonomos.error && quienes !== '' && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer quién es autónomo: {autonomos.error}</p>}

            {visibles.length === 0 ? (
              <Caja><p className="lab-eq-gris">{personas.length ? 'No se encontraron personas con esos filtros.' : 'No hay nadie todavía.'}</p></Caja>
            ) : vista === 'tarjetas' ? (
              <div className="lab-eq-tarjetas">
                {visibles.map((p) => (
                  <button key={p.id} type="button" className="lab-eq-persona" data-baja={!p.active || undefined} onClick={() => abrirPersona(p.id)} data-prueba="equipo-persona">
                    <span className="lab-eq-cabeza">{cara(p)}<span className="lab-eq-chips">{comoEsta(p)}</span></span>
                    <b>{p.name || 'Sin nombre'}</b>
                    <span>{p.position || 'Sin puesto'}{p.contractType ? ` · ${p.contractType}` : ''}</span>
                    <small>{nombreCentro(p.locationId) || 'Sin centro'}{p.startDate ? ` · desde ${mesLargo(p.startDate)}` : ''}</small>
                    <small className="lab-eq-jornada">
                      {p.weeklyHours > 0 && <i aria-hidden="true"><i style={{ width: `${Math.min(100, (p.weeklyHours / 40) * 100)}%` }} /></i>}
                      {textoJornada(p.weeklyHours)}
                    </small>
                  </button>
                ))}
                {puedeGestionar && !conFiltro && (
                  <Link className="lab-eq-nuevo" to={`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}${empresaId ? `?empresa=${empresaId}` : ''}`}>
                    <em aria-hidden="true"><Plus size={24} /></em>Dar de alta a alguien
                  </Link>
                )}
              </div>
            ) : (
              <Caja>
                <div className="lab-eq-rollo">
                  <table className="lab-eq-tabla">
                    <thead><tr><th scope="col">Persona</th><th scope="col" className="lab-eq-ancho">Puesto y centro</th><th scope="col" className="lab-eq-ancho">Contrato</th><th scope="col" className="lab-eq-ancho">Jornada</th><th scope="col">Cómo está</th></tr></thead>
                    <tbody>
                      {visibles.map((p) => (
                        <tr key={p.id} data-baja={!p.active || undefined}>
                          <td><button type="button" className="lab-eq-nombre" onClick={() => abrirPersona(p.id)} data-prueba="equipo-persona">{cara(p)}{p.name || 'Sin nombre'}</button></td>
                          <td className="lab-eq-ancho">{p.position || 'Sin puesto'} · {nombreCentro(p.locationId) || 'Sin centro'}</td>
                          <td className="lab-eq-ancho">{p.contractType || 'Sin poner'}</td>
                          <td className="lab-eq-ancho">{textoJornada(p.weeklyHours)}</td>
                          <td><span className="lab-eq-chips">{comoEsta(p)}{situacionHoy(p, hoy) === 'activo' && !p.fichando && !avisos.some((a) => a.employeeId === p.id) && <span className="lab-chip">Activa</span>}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Caja>
            )}
          </>
        )}
      </div>
    </PantallaLaboral>
  )
}
