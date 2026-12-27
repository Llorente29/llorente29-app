// src/modules/conta/laboral/equipo/EquipoPagina.tsx
//
// «Trabajadores» en Sumied (ASP2). Con las piezas de Sumied (EncabezadoPagina, PestanasEstado, FiltrosLista, TablaLista, Tarjeta), como Notificaciones
// o Facturas; de la maqueta aprobada por Julio el 27/12 valen el contenido y la disposición: la cuenta a la vista («12 trabajadores: 9 de alta,
// 1 pendiente de empezar, 2 de baja»), un solo botón principal («Dar de alta»), filtros que suman, tabla (no tarjetas con avatar) y, al lado,
// lo próximo. Los datos laborales de la empresa siguen debajo hasta ASP5. Folvy no pasa por aquí. No escribe nada.
// Nº, Seguridad Social y convenio salen de lab_persona y del contrato vigente (lab_contrato_condicion); si no están, la casilla va vacía.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, BotonEnlace, Chip, Tarjeta } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { useProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { resumenPlantilla, situacionHoy, type SituacionHoy } from '@/modules/personal/laboral/personas'
import {
  diaCorto, diaMesAno, enCuanto, filasDeExcel, filtrarEquipo, loProximo, ordenarEquipo,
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

interface DatosLab { codigo: string; naf: string; convenio: string }

/** Nº de trabajador, afiliación y convenio de cada persona (lab_persona y su contrato vigente). Solo lo lee quien ve Laboral (RLS). */
async function leerDatosLab(ids: string[]): Promise<Map<string, DatosLab>> {
  const fuera = new Map<string, DatosLab>()
  if (!supabase || !ids.length) return fuera
  // Las tablas lab_* aún no están en database.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const de = (t: string) => (supabase!.from as any)(t)
  const ok = <T,>(r: { data: T[] | null; error: { message: string } | null }): T[] => { if (r.error) throw new Error(r.error.message); return r.data ?? [] }
  const personas = ok<{ employee_id: string; naf: string | null; codigo_cegid: string | null }>(await de('lab_persona').select('employee_id, naf, codigo_cegid').in('employee_id', ids))
  const contratos = ok<{ id: string; employee_id: string; fecha_alta: string | null; fecha_baja: string | null }>(await de('lab_contrato').select('id, employee_id, fecha_alta, fecha_baja').in('employee_id', ids))
  // El contrato de cada persona: el que no tiene baja y, si no, el último.
  const elegido = new Map<string, (typeof contratos)[number]>()
  for (const c of contratos) {
    const a = elegido.get(c.employee_id)
    if (!a || (!c.fecha_baja && a.fecha_baja) || (!!c.fecha_baja === !!a.fecha_baja && (c.fecha_alta ?? '') > (a.fecha_alta ?? ''))) elegido.set(c.employee_id, c)
  }
  const cids = [...elegido.values()].map((c) => c.id)
  const conds = cids.length
    ? ok<{ contrato_id: string; convenio_codigo: string | null; vigente_desde: string; vigente_hasta: string | null }>(
      await de('lab_contrato_condicion').select('contrato_id, convenio_codigo, vigente_desde, vigente_hasta').in('contrato_id', cids))
    : []
  const convenios = new Map(ok<{ codigo: string; nombre: string | null }>(await de('lab_convenio').select('codigo, nombre')).map((c) => [c.codigo, c.nombre ?? c.codigo]))
  const condDe = new Map<string, (typeof conds)[number]>()
  for (const k of conds) {
    const a = condDe.get(k.contrato_id)
    if (!a || (!k.vigente_hasta && a.vigente_hasta) || (!!k.vigente_hasta === !!a.vigente_hasta && k.vigente_desde > a.vigente_desde)) condDe.set(k.contrato_id, k)
  }
  for (const p of personas) fuera.set(p.employee_id, { codigo: p.codigo_cegid ?? '', naf: p.naf ?? '', convenio: '' })
  for (const [emp, c] of elegido) {
    const cod = condDe.get(c.id)?.convenio_codigo
    if (!cod) continue
    const d = fuera.get(emp) ?? { codigo: '', naf: '', convenio: '' }
    d.convenio = convenios.get(cod) ?? cod
    fuera.set(emp, d)
  }
  return fuera
}

export default function EquipoPagina({
  personas, centros, avisos, hoy, centro, alElegirCentro, contratos, abrirPersona, puedeGestionar, arriba, abajo, sinNadie,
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
  /** Lo que va debajo de la lista (los permisos). */
  abajo?: ReactNode
  /** Lo que sale en vez de la lista en una empresa sin nadie de alta. Recibe cómo ver las bajas. */
  sinNadie: ((verBajas: () => void) => ReactNode) | null
}) {
  const { empresaId } = useProductoLaboral()
  const movil = useIsMobile()
  const ids = personas.map((p) => p.id)
  const autonomos = useLeer(() => leerAutonomos(ids), `${ids.join(',')}:equipo-autonomos`)
  const datosLab = useLeer(() => leerDatosLab(ids), `${ids.join(',')}:equipo-datoslab`)
  const lab = (id: string): DatosLab | undefined => datosLab.datos?.get(id)

  const [buscar, setBuscar] = useState('')
  const [contrato, setContrato] = useState('todos')
  const [situacion, setSituacion] = useState<SituacionHoy | null>(null)
  const [quienes, setQuienes] = useState<FiltroAutonomos>('')

  const resumen = resumenPlantilla(personas, hoy)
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
  const avisosDe = (p: PersonaConFoto) => (
    <>
      {p.fichando && <Chip tono="seguro">Trabajando ahora</Chip>}
      {avisos.filter((a) => a.employeeId === p.id).map((a, i) => <Chip key={i} tono={a.urgency === 'red' ? 'falta' : 'duda'}>{a.shortLabel}</Chip>)}
    </>
  )
  const sinPoner = (t: string) => <span className="lab-eq-gris">{t}</span>

  const columnas: ColumnaLista<PersonaConFoto>[] = [
    { id: 'nombre', titulo: 'Trabajador', prioridad: 1, minimo: 220, celda: (p) => <strong className="lab-eq-nombre">{p.name || 'Sin nombre'}</strong> },
    { id: 'situacion', titulo: 'Situación', prioridad: 1, minimo: 90, celda: (p) => <Chip tono={situacionHoy(p, hoy) === 'activo' ? 'seguro' : 'neutro'}>{textoSituacion(p)}</Chip> },
    { id: 'numero', titulo: 'Nº', prioridad: 3, minimo: 70, celda: (p) => lab(p.id)?.codigo ?? '' },
    { id: 'puesto', titulo: 'Puesto', prioridad: 2, celda: (p) => p.position || sinPoner('Sin puesto') },
    { id: 'avisos', titulo: 'Avisos', prioridad: 2, minimo: 120, celda: avisosDe },
    { id: 'empieza', titulo: 'Empieza', prioridad: 3, minimo: 90, celda: (p) => diaMesAno(p.startDate) },
    { id: 'acaba', titulo: 'Acaba', prioridad: 3, minimo: 90, celda: (p) => diaMesAno(p.endDate) },
    { id: 'contrato', titulo: 'Contrato', prioridad: 4, minimo: 120, celda: (p) => p.contractType || sinPoner('Sin poner') },
    { id: 'jornada', titulo: 'Jornada', prioridad: 4, minimo: 110, celda: (p) => (p.weeklyHours > 0 ? `${p.weeklyHours.toLocaleString('es-ES')} h` : sinPoner('Sin poner')) },
    { id: 'centro', titulo: 'Centro', prioridad: 5, minimo: 120, celda: (p) => nombreCentro(p.locationId) || sinPoner('Sin centro') },
    { id: 'naf', titulo: 'Seguridad Social', prioridad: 5, minimo: 150, celda: (p) => lab(p.id)?.naf ?? '' },
    { id: 'convenio', titulo: 'Convenio', prioridad: 5, minimo: 160, celda: (p) => lab(p.id)?.convenio ?? '' },
    { id: 'nif', titulo: 'NIF', prioridad: 5, minimo: 100, celda: (p) => p.dni },
  ]

  function excel() {
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasDeExcel(visibles, nombreCentro, hoy)), 'Equipo')
    XLSX.writeFile(libro, `equipo-${hoy}.xlsx`)
  }

  const nuevaAlta = `${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}${empresaId ? `?empresa=${empresaId}` : ''}`
  const alta = puedeGestionar ? <BotonEnlace a={nuevaAlta} variante="principal" etiqueta="Dar de alta" ><span data-prueba="equipo-alta">Dar de alta</span></BotonEnlace> : undefined
  const n = (x: number) => x.toLocaleString('es-ES')
  const cuenta = `${n(resumen.total)} ${resumen.total === 1 ? 'trabajador' : 'trabajadores'}: ${n(resumen.activos)} de alta, ${n(resumen.empiezan)} ${resumen.empiezan === 1 ? 'pendiente' : 'pendientes'} de empezar, ${n(resumen.bajas)} de baja. En pantalla, ${n(visibles.length)}.`

  const lista = vacio ? sinNadie(() => setSituacion('baja')) : (
    <>
      <PestanasEstado etiqueta="Situación" actual={situacion ?? 'todos'} alCambiar={(id) => setSituacion(id === 'todos' ? null : (id as SituacionHoy))}
        pestanas={[
          { id: 'todos', etiqueta: 'Todos', n: resumen.total },
          { id: 'activo', etiqueta: 'Alta', n: resumen.activos },
          { id: 'empieza', etiqueta: 'Pendientes', n: resumen.empiezan },
          { id: 'baja', etiqueta: 'Baja', n: resumen.bajas },
        ]} />
      <FiltrosLista>
        <FiltroBuscar etiqueta="Buscar nombre, DNI o puesto" placeholder="Nombre, NIF o puesto" valor={buscar} alCambiar={setBuscar} />
        <FiltroSelector etiqueta="Centro" valor={centro} alCambiar={alElegirCentro}
          opciones={[{ valor: 'todas', texto: 'Todos' }, ...centros.map((c) => ({ valor: c.id, texto: c.name }))]} />
        <FiltroSelector etiqueta="Contrato" valor={contrato} alCambiar={setContrato}
          opciones={[{ valor: 'todos', texto: 'Todos' }, { valor: 'sin_contrato', texto: 'Sin tipo de contrato' }, ...contratos.map((c) => ({ valor: c, texto: c }))]} />
        <FiltroSelector etiqueta="Autónomos" valor={quienes} alCambiar={(v) => setQuienes(v as FiltroAutonomos)}
          opciones={[{ valor: '', texto: 'Con autónomos' }, { valor: 'sin', texto: 'Sin autónomos' }, { valor: 'solo', texto: 'Solo autónomos' }]} />
      </FiltrosLista>
      {autonomos.error && quienes !== '' && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido leer quién es autónomo: {autonomos.error}</p>}
      <TablaLista etiqueta="Trabajadores" columnas={columnas} filas={visibles} clave={(p) => p.id} nombre={(p) => p.name || 'sin nombre'}
        alAbrir={(p) => abrirPersona(p.id)} movil={movil}
        tarjeta={(p) => (
          <span className="lab-eq-tarjeta"><strong>{p.name || 'Sin nombre'}</strong>
            <span>{p.position || 'Sin puesto'} · {nombreCentro(p.locationId) || 'Sin centro'}</span>
            <span className="lab-eq-chips"><Chip tono={situacionHoy(p, hoy) === 'activo' ? 'seguro' : 'neutro'}>{textoSituacion(p)}</Chip>{avisosDe(p)}</span>
          </span>
        )}
        vacio={personas.length ? 'No se encontraron trabajadores con esos filtros.' : 'No hay nadie todavía.'} />
    </>
  )

  const proximo = (
    <Tarjeta titulo="Lo próximo en este equipo" nivel={2}>
      <div data-prueba="equipo-proximos">
        {proximos.length === 0 ? <p className="lab-eq-gris">Nada en los próximos 30 días.</p> : (
          <ul className="lab-eq-proximos">{proximos.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => abrirPersona(x.employeeId)} data-prueba="equipo-proximo">
                <strong>{diaCorto(x.fecha)}</strong> <span>{enCuanto(x.dias)}</span><em>{x.texto}</em>
              </button>
            </li>
          ))}</ul>
        )}
      </div>
      <Link className="lab-eq-enlace" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'vencimientos' })}>Ver todos los contratos que vencen</Link>
    </Tarjeta>
  )

  return (
    <div className="s-pagina" data-prueba="laboral-equipo">
      <EncabezadoPagina titulo="Trabajadores" frase={cuenta} principal={alta}
        secundarios={(
          <>
            {puedeGestionar && <Boton onClick={excel} disabled={!visibles.length} data-prueba="equipo-excel">Excel</Boton>}
            <BotonEnlace a={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' })}>Traer de Cegid</BotonEnlace>
          </>
        )} />
      {arriba}
      <div className="lab-eq-cuerpo" data-panel={vacio ? undefined : ''}>
        <div className="lab-eq-lista">{lista}</div>
        {!vacio && <aside className="lab-eq-lado" aria-label="Lo próximo">{proximo}</aside>}
      </div>
      {abajo}
      {/* También en una empresa sin nadie de alta: el régimen, la cuenta y el convenio van antes de la primera alta. */}
      {empresaId && <DatosEmpresa key={empresaId} companyId={empresaId} />}
      {alta && <BotonPulgar>{alta}</BotonPulgar>}
    </div>
  )
}
