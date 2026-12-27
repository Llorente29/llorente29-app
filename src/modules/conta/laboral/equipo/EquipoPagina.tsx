// src/modules/conta/laboral/equipo/EquipoPagina.tsx
//
// «Trabajadores» en Sumied (ASP2, maqueta aprobada por Julio el 27/12): título con su cuenta (12 trabajadores: 9 de alta, 1 pendiente,
// 2 de baja), acciones de texto con un solo botón macizo («Dar de alta»), filtros que suman, tabla de rayas y, a la derecha, lo próximo.
// Los datos laborales de la empresa siguen debajo hasta ASP5. Folvy no pasa por aquí: StaffPage la usa solo dentro de Sumied.
// No escribe nada. Faltan a propósito las columnas que la base aún no guarda por persona (número, Seguridad Social, convenio): no se simulan.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { resumenPlantilla, situacionHoy, type SituacionHoy } from '@/modules/personal/laboral/personas'
import { Accion, Bloque, CampoCodigo, CampoFiltro, FiltroSuma, LineaCuenta, Panel, Separador, Tabla, Ventana, type ColumnaV } from '../piezas/Ventana'
import {
  diaCorto, diaMesAno, enCuanto, filasDeExcel, filtrarEquipo, loProximo, ordenarEquipo, textoJornada,
  type Aviso, type FiltroAutonomos, type PersonaDelEquipo,
} from './equipo'
import DatosEmpresa from './DatosEmpresa'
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
  const empresaFicha = empresas.find((e) => e.id === empresaId)
  const empresa = empresaFicha?.nombre ?? ''
  const taxId = empresaFicha?.nif ?? ''
  const soy = useLeer(activeAccountId ? () => leerSoyAsesoria(activeAccountId) : null, `${activeAccountId}:equipo-soy`)
  const ids = personas.map((p) => p.id)
  const autonomos = useLeer(() => leerAutonomos(ids), `${ids.join(',')}:equipo-autonomos`)

  const [buscar, setBuscar] = useState('')
  const [contrato, setContrato] = useState('todos')
  const [situacion, setSituacion] = useState<SituacionHoy | null>(null)
  const [quienes, setQuienes] = useState<FiltroAutonomos>('')

  const resumen = resumenPlantilla(personas, hoy)
  const fichando = personas.filter((p) => p.fichando).length
  const proximos = loProximo(personas, avisos, hoy)
  const visibles = ordenarEquipo(filtrarEquipo(personas, {
    buscar, centro, contrato, situacion, autonomos: quienes, esAutonomo: autonomos.datos ?? new Set(), hoy,
  }), hoy)
  const nombreCentro = (id: string) => centros.find((c) => c.id === id)?.name ?? ''
  const conFiltro = !!buscar || contrato !== 'todos' || situacion !== null || quienes !== '' || centro !== 'todas'
  const vacio = sinNadie && (personas.length === 0 || (!conFiltro && resumen.activos + resumen.empiezan === 0))

  const textoSituacion = (p: PersonaConFoto) => {
    const s = situacionHoy(p, hoy)
    return s === 'baja' ? 'Baja' : s === 'empieza' ? 'Pendiente' : 'Alta'
  }
  const avisosDe = (p: PersonaConFoto) =>
    [p.fichando ? 'Trabajando ahora' : '', ...avisos.filter((a) => a.employeeId === p.id).map((a) => a.shortLabel)].filter(Boolean).join(' · ')

  const columnas: ColumnaV<PersonaConFoto>[] = [
    { id: 'nombre', titulo: 'Trabajador', celda: (p) => <button type="button" className="lv-enlace" onClick={() => abrirPersona(p.id)} data-prueba="equipo-persona">{p.name || 'Sin nombre'}</button> },
    { id: 'situacion', titulo: 'Situación', celda: textoSituacion },
    { id: 'puesto', titulo: 'Puesto', celda: (p) => p.position || <span className="lv-gris">Sin puesto</span> },
    { id: 'contrato', titulo: 'Contrato', secundaria: true, celda: (p) => p.contractType || <span className="lv-gris">Sin poner</span> },
    { id: 'jornada', titulo: 'Jornada', secundaria: true, celda: (p) => textoJornada(p.weeklyHours) },
    { id: 'empieza', titulo: 'Empieza', celda: (p) => diaMesAno(p.startDate) },
    { id: 'acaba', titulo: 'Acaba', celda: (p) => diaMesAno(p.endDate) },
    { id: 'nif', titulo: 'NIF', secundaria: true, celda: (p) => p.dni },
    { id: 'centro', titulo: 'Centro', secundaria: true, celda: (p) => nombreCentro(p.locationId) || <span className="lv-gris">Sin centro</span> },
    { id: 'avisos', titulo: 'Avisos', celda: avisosDe },
  ]

  function excel() {
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasDeExcel(visibles, nombreCentro, hoy)), 'Equipo')
    XLSX.writeFile(libro, `equipo-${hoy}.xlsx`)
  }

  const nuevaAlta = `${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}${empresaId ? `?empresa=${empresaId}` : ''}`
  const filtroSituacion = situacion ?? 'todos'

  return (
    <Ventana prueba="laboral-equipo"
      titulo="Trabajadores"
      cuenta={<LineaCuenta total={resumen.total} nombre={resumen.total === 1 ? 'trabajador' : 'trabajadores'} enPantalla={visibles.length}
        partes={[
          { texto: resumen.activos === 1 ? 'de alta' : 'de alta', cantidad: resumen.activos },
          { texto: resumen.empiezan === 1 ? 'pendiente de empezar' : 'pendientes de empezar', cantidad: resumen.empiezan },
          { texto: 'de baja', cantidad: resumen.bajas },
        ]} />}
      acciones={(
        <>
          <Accion a={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'vencimientos' })} texto="Vencimientos" />
          <Accion a={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' })} texto="Traer de Cegid" />
          {puedeGestionar && <><Separador /><Accion alPulsar={excel} apagada={!visibles.length} texto="Excel" prueba="equipo-excel" /></>}
        </>
      )}
      principal={puedeGestionar ? <Accion a={nuevaAlta} texto="Dar de alta" macizo prueba="equipo-alta" /> : undefined}
      panel={vacio ? undefined : (
        <Panel titulo="Lo próximo en este equipo">
          <div data-prueba="equipo-proximos">
            {proximos.length === 0 ? <p className="lv-gris">Nada en los próximos 30 días.</p> : (
              <ul className="lv-proximos">{proximos.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => abrirPersona(x.employeeId)} data-prueba="equipo-proximo">
                    <b>{diaCorto(x.fecha)}</b> <span>{enCuanto(x.dias)}</span><em>{x.texto}</em>
                  </button>
                </li>
              ))}</ul>
            )}
          </div>
          <Link className="lv-accion" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'vencimientos' })}>Ver todos los vencimientos</Link>
        </Panel>
      )}>
      {arriba}
      {vacio ? sinNadie(() => setSituacion('baja')) : (
        <>
          <div className="lv-fila">
            <FiltroSuma etiqueta="Situación" valor={filtroSituacion} alElegir={(id) => setSituacion(id === 'todos' ? null : (id as SituacionHoy))} prueba="equipo-cifra"
              opciones={[
                { id: 'todos', texto: 'Todos', cantidad: resumen.total },
                { id: 'activo', texto: 'Alta', cantidad: resumen.activos },
                { id: 'empieza', texto: 'Pendientes', cantidad: resumen.empiezan },
                { id: 'baja', texto: 'Baja', cantidad: resumen.bajas },
              ]} />
            <CampoFiltro etiqueta="Buscar por nombre, NIF o puesto" ancho={260}>
              <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar nombre, DNI o puesto" data-prueba="equipo-buscar" />
            </CampoFiltro>
            <CampoCodigo etiqueta="Empresa" codigo={taxId} nombre={empresa} ancho={240} />
            <CampoFiltro etiqueta="Centro de trabajo" ancho={170}>
              <select value={centro} onChange={(e) => alElegirCentro(e.target.value)} aria-label="Centro">
                <option value="todas">Todos</option>
                {centros.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </CampoFiltro>
            <CampoFiltro etiqueta="Contrato" ancho={190}>
              <select value={contrato} onChange={(e) => setContrato(e.target.value)} aria-label="Contrato">
                <option value="todos">Todos</option>
                <option value="sin_contrato">Sin tipo de contrato</option>
                {contratos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </CampoFiltro>
            <CampoFiltro etiqueta="Autónomos" ancho={150}>
              <select value={quienes} onChange={(e) => setQuienes(e.target.value as FiltroAutonomos)} aria-label="Autónomos">
                <option value="">Con autónomos</option>
                <option value="sin">Sin autónomos</option>
                <option value="solo">Solo autónomos</option>
              </select>
            </CampoFiltro>
          </div>
          {autonomos.error && quienes !== '' && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer quién es autónomo: {autonomos.error}</p>}
          <Tabla etiqueta="Trabajadores" columnas={columnas} filas={visibles} clave={(p) => p.id}
            vacia={personas.length ? 'No se encontraron trabajadores con esos filtros.' : 'No hay nadie todavía.'} />
        </>
      )}
      {/* También en una empresa sin nadie de alta: el régimen, la cuenta y el convenio van antes de la primera alta. */}
      {empresaId && (
        <Bloque titulo="Datos laborales de la empresa">
          <DatosEmpresa key={empresaId} companyId={empresaId} />
        </Bloque>
      )}
    </Ventana>
  )
}
