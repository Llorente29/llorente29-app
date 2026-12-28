// src/modules/conta/laboral/importar/TraerListadoCegid.tsx
//
// LAB3f · Laboral › Traer de Cegid. Lo normal, por la conexión con el laboral: se elige una empresa, se lee de Cegid y se
// pasa directamente a «Revisar» (3 y 4). De reserva, con un listado:
// LAB3c · «Un listado de Cegid», en cuatro pasos:
//   1. Subir el listado (Excel o CSV; se lee en el navegador).
//   2. Qué es cada columna (propuesto por el nombre; lo recuerda por cabeceras).
//   3. Revisar: UNA cifra («199 filas») y su desglose, que suma esas filas. Todas las filas a la vista.
//   4. Traer: el botón dice cuántas. Al acabar, lo hecho con números, y «Deshacer».
// No se da usuario, acceso, correo ni curso a nadie. Todo lo escribe lab_listado_aplicar (LAB3b).
// Con las piezas de Sumied (ASP7a): encabezado con un solo botón principal (lo que toca en cada paso), tarjetas y tabla.
// Traer se confirma en una ventana que dice cuántas fichas se crean y cuántas se completan.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck, Upload } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { AvisoHecho, Boton, BotonEnlace, Chip, Dialogo, Selector, Tarjeta, type TonoChip } from '@/modules/conta/diseno'
import { PestanasEstado } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { leerEmpresasConCodigo } from '@/modules/conta/despacho/api'
import { CONTA, rutaConta } from '@/config/navegacion'
import './traer.css'
import {
  ErrorDeListado, avisoDeColumna, huellaDelListado, leerListado, norm, proponerMapeo, type FilaListado, type ListadoLeido,
} from './listadoCegid'
import {
  abrirListado, aplicarListado, apartarFila, cargarListado, centroDeLote, deshacerListado, ensayarListado, leerFilasEnsayadas, mapearListado,
  type Deshecho, type FilaEnsayada, type LoteAbierto, type ResumenEnsayo, type Traidas,
  leerEmpresasAbiertas,
} from './listadoService'
import { avisosDeLectura, filasPorAclarar, listadoDeLectura, resumenDeVacios, sueldoEnCegid, type EmpresaAbierta } from './conexionCegid'
import { ensayarLectura, guardarLectura, porDecidirDeLectura } from './traerConexion'
import TraerTodas from './TraerTodas'
import LeerDeCegid from './LeerDeCegid'
import { leerConexionLaboral, leerTrabajadoresCegid, type LecturaCegid } from '@/modules/conta/services/erp10LaboralService'
import { desgloseDelEnsayo, estaPorDecidir, faltaPorDecir, filasSinContratoNiAfiliacion, filtrarFilas, textoDeTraidas, type EstadoFila, type EstadoGrupo } from './listadoRevision'

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const num = (n: number) => MILES.format(n)

type Paso = 'subir' | 'columnas' | 'revisar' | 'hecho'
const PASOS: { id: Paso; texto: string }[] = [
  { id: 'subir', texto: 'Subir' }, { id: 'columnas', texto: 'Qué es cada columna' },
  { id: 'revisar', texto: 'Revisar' }, { id: 'hecho', texto: 'Traer' },
]
const PASOS_CONEXION: { id: Paso; texto: string }[] = [
  { id: 'subir', texto: 'Elegir la empresa' }, { id: 'revisar', texto: 'Revisar' }, { id: 'hecho', texto: 'Traer' },
]

const ESTADO: Record<EstadoFila, { texto: string; tono: TonoChip }> = {
  crear: { texto: 'Se crea', tono: 'seguro' }, completar: { texto: 'Se completa', tono: 'seguro' },
  igual: { texto: 'Igual', tono: 'neutro' }, espera_empresa: { texto: 'Espera a su empresa', tono: 'duda' },
  duda: { texto: 'Con dudas', tono: 'falta' }, ignorar: { texto: 'Apartada', tono: 'neutro' },
}

export default function TraerListadoCegid({ asesoria, otroOrigen }: {
  asesoria: boolean
  /** La otra forma de traer (el paquete de nueve hojas), plegada en el primer paso. */
  otroOrigen?: ReactNode
}) {
  const { activeAccountId, locations } = useApp()
  const [paso, setPaso] = useState<Paso>('subir')
  const [leido, setLeido] = useState<ListadoLeido | null>(null)
  const [nombre, setNombre] = useState('')
  const [huella, setHuella] = useState('')
  const [lote0, setLote0] = useState<LoteAbierto | null>(null)
  const [mapeo, setMapeo] = useState<Record<string, string>>({})
  const [soloEmpresa, setSoloEmpresa] = useState('')
  const [soloUna, setSoloUna] = useState(false)
  const [encima, setEncima] = useState(false)
  const [lote, setLote] = useState<string | null>(null)
  const [filasEnviadas, setFilasEnviadas] = useState<FilaListado[]>([])
  const [resumen, setResumen] = useState<ResumenEnsayo | null>(null)
  const [ensayadas, setEnsayadas] = useState<FilaEnsayada[]>([])
  const [traidas, setTraidas] = useState<Traidas | null>(null)
  const [deshecho, setDeshecho] = useState<Deshecho | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set())
  const [estadoFiltro, setEstadoFiltro] = useState<'todos' | EstadoGrupo | 'con_aviso'>('todos')
  const [buscar, setBuscar] = useState('')
  const [tope, setTope] = useState(500)
  const yaDecididas = useRef<Set<string>>(new Set())
  // ── La conexión (LAB3f) ──
  const [conClaves, setConClaves] = useState<boolean | null>(null)
  const [empresasCegid, setEmpresasCegid] = useState<EmpresaAbierta[] | null>(null)
  const [errorConexion, setErrorConexion] = useState('')
  const [empresaCegid, setEmpresaCegid] = useState('')
  const [conBajas, setConBajas] = useState(false)
  const [lectura, setLectura] = useState<LecturaCegid | null>(null)
  const [contratosNuevos, setContratosNuevos] = useState(0)
  // «Todas las empresas» se queda montada mientras se mira una sola: lo leído de las demás no se pierde.
  const [todas, setTodas] = useState(false)
  const [hayTodas, setHayTodas] = useState(false)

  useEffect(() => {
    if (!activeAccountId || !asesoria) return
    let vivo = true
    Promise.all([leerConexionLaboral(activeAccountId), leerEmpresasAbiertas(activeAccountId)])
      .then(([c, es]) => { if (vivo) { setConClaves(c.conClaves); setEmpresasCegid(es); setErrorConexion('') } })
      .catch((e: unknown) => { if (vivo) setErrorConexion(e instanceof Error ? e.message : 'No se ha podido mirar la conexión con Cegid.') })
    return () => { vivo = false }
  }, [activeAccountId, asesoria])

  useEffect(() => {
    if (!activeAccountId) return
    leerEmpresasConCodigo(activeAccountId).then((r) => setAbiertas(new Set(r.enSumied))).catch(() => undefined)
  }, [activeAccountId])

  /** Lo leído y no traído lleva datos personales: al dejarlo se borra. Un lote del que ya se trajo gente no se toca. */
  async function descartarLectura() {
    if (!lectura || !lote || traidas || lote0?.estado === 'aplicado') return
    await deshacerListado(lote)
    setLote(null); setLectura(null); setResumen(null); setEnsayadas([]); setPaso('subir')
  }
  async function elegirOtra() {
    setConfirmando(false); setError(''); setOcupado('Quitando lo leído…')
    try { await descartarLectura(); setPaso('subir') } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido quitar lo leído.') } finally { setOcupado('') }
  }

  async function volverATodas() {
    setError(''); setOcupado('Volviendo a todas las empresas…')
    try { await descartarLectura(); setPaso('subir'); setTodas(true) } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido quitar lo leído.') } finally { setOcupado('') }
  }

  // ── 1 · Leer de Cegid por la conexión: las columnas ya se saben, así que va directamente a revisar ──
  async function leerDeCegid(bajas = conBajas, cual = empresaCegid) {
    const e = empresasCegid?.find((x) => x.id === cual)
    if (!activeAccountId || !e) return
    setError(''); setConfirmando(false); setConBajas(bajas)
    try {
      await descartarLectura()
      setOcupado(`Leyendo de Cegid a los trabajadores de ${e.nombre}…`)
      const l = await leerTrabajadoresCegid(activeAccountId, e.id, bajas, (n, t) => setOcupado(`Leyendo de Cegid: ${num(n)} de ${num(t)} trabajadores…`))
      if (!l.filas.length) {
        setError(`En Cegid, ${e.nombre} no tiene a nadie de alta${l.deBaja ? ` y tiene ${num(l.deBaja)} de baja` : ''}.`)
        setPaso('subir')
        return
      }
      const { leido: como, mapeo: m } = listadoDeLectura(l)
      setOcupado('Guardando lo leído para revisarlo…')
      const abierto = await guardarLectura(activeAccountId, e, l)
      await ensayar(abierto.id, como.filas, l)
      setLectura(l); setLeido(como); setMapeo(m); setLote0(abierto); setLote(abierto.id); setFilasEnviadas(como.filas)
      setEstadoFiltro('todos'); setBuscar(''); setTraidas(null); setDeshecho(null); setPaso('revisar')
    } catch (x) { setError(x instanceof Error ? x.message : 'No se ha podido leer de Cegid.') } finally { setOcupado('') }
  }

  // ── 1 · Subir un listado ──
  async function subir(f: File | null) {
    setError(''); setLeido(null); setLectura(null)
    if (!f) return
    setOcupado('Leyendo el listado…')
    try {
      const bytes = await f.arrayBuffer()
      const l = leerListado(bytes, f.name)
      const h = await huellaDelListado(bytes)
      const abierto = await abrirListado(f.name, h, l.columnas)
      const propuesto = proponerMapeo(l.columnas)
      const guardado = abierto.mapeo?.trabajadores ?? {}
      setLeido(l); setNombre(f.name); setHuella(h); setLote0(abierto)
      setMapeo(Object.fromEntries(l.columnas.map((c) => [c, guardado[c] ?? (abierto.recordado ? '' : propuesto[c]) ?? ''])))
      setSoloEmpresa(''); setSoloUna(false); setEstadoFiltro('todos'); setBuscar(''); setResumen(null); setTraidas(null); setDeshecho(null); setConfirmando(false)
      setPaso('columnas')
    } catch (e) {
      setError(e instanceof ErrorDeListado || e instanceof Error ? e.message : 'No se ha podido leer el listado.')
    } finally { setOcupado('') }
  }

  // ── 2 · Qué es cada columna ──
  const datos = lote0?.datos ?? []
  const faltan = useMemo(() => faltaPorDecir(mapeo), [mapeo])
  const columnaDe = useCallback((dato: string) => Object.entries(mapeo).find(([, v]) => v === dato)?.[0], [mapeo])

  function asignar(col: string, dato: string) {
    setMapeo((m) => {
      const x = { ...m }
      if (dato) for (const k of Object.keys(x)) if (x[k] === dato) x[k] = ''
      x[col] = dato
      return x
    })
  }

  /** Las empresas del listado, con cuántas filas trae cada una, para traer solo una. */
  const empresas = useMemo(() => {
    if (!leido) return []
    const cEmp = columnaDe('empresa_codigo'); const cNif = columnaDe('empresa_nif')
    const cNom = leido.columnas.find((c) => norm(c) === 'empresa nombre')
    const m = new Map<string, { clave: string; codigo: string; nombre: string; filas: number }>()
    for (const f of leido.filas) {
      const codigo = cEmp ? f.datos[cEmp] : undefined
      const clave = codigo ?? (cNif ? f.datos[cNif] : undefined)
      if (!clave) continue
      const x = m.get(clave) ?? { clave, codigo: codigo ?? '', nombre: cNom ? f.datos[cNom] ?? '' : '', filas: 0 }
      x.filas++; m.set(clave, x)
    }
    return [...m.values()].sort((a, b) => a.filas - b.filas || a.clave.localeCompare(b.clave))
  }, [leido, columnaDe])

  async function revisar() {
    if (!leido || !lote0) return
    setError(''); setConfirmando(false)
    try {
      let filas = leido.filas
      let abierto = lote0
      if (soloEmpresa) {
        const cEmp = columnaDe('empresa_codigo'); const cNif = columnaDe('empresa_nif')
        filas = filas.filter((f) => (cEmp && f.datos[cEmp] ? f.datos[cEmp] : cNif ? f.datos[cNif] : undefined) === soloEmpresa)
        // Un lote propio para esa empresa: su huella es la del fichero más la empresa.
        const h = await huellaDelListado(new TextEncoder().encode(`${huella}|${soloEmpresa}`).buffer as ArrayBuffer)
        abierto = await abrirListado(`${nombre} · solo empresa ${soloEmpresa}`, h, leido.columnas)
      }
      const id = abierto.id
      setOcupado('Guardando las filas del listado…')
      // Si es el mismo listado de otra vez y aún no se trajo nada, se vuelve a leer entero; ya traído, solo se ponen al día las filas.
      await cargarListado(id, filas, (h, t) => setOcupado(`Guardando las filas: ${num(h)} de ${num(t)}…`), abierto.repetido && abierto.estado !== 'aplicado')
      setOcupado('Guardando qué es cada columna…')
      await mapearListado(id, Object.fromEntries(Object.entries(mapeo).filter(([, v]) => v)))
      await ensayar(id, filas)
      setLote(id); setFilasEnviadas(filas); setPaso('revisar')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido revisar el listado.') } finally { setOcupado('') }
  }

  async function ensayar(id: string, filas: FilaListado[], l: LecturaCegid | null = lectura) {
    const col = (dato: string) => Object.entries(mapeo).find(([, v]) => v === dato)?.[0]
    setOcupado('Mirando qué pasaría con cada fila…')
    if (l) {
      const x = await ensayarLectura(id, l, yaDecididas.current)
      // Lo que se ha visto al leer Cegid va con los avisos de su fila: se ve y se filtra igual.
      const vistos = avisosDeLectura(l)
      setResumen(x.resumen); setContratosNuevos(x.contratos)
      setEnsayadas(x.personas.map((f) => ({ ...f, mensajes: [...f.mensajes, ...(vistos.get(f.fila_n) ?? [])] })))
      return
    }
    let r = await ensayarListado(id, filas.length)
    let fs = await leerFilasEnsayadas(id)
    // Regla 9: quien no trae ni contrato ni afiliación no entra solo como trabajador; se aparta y lo elige una persona.
    const sin = filasSinContratoNiAfiliacion(filas, col('contrato_codigo'), col('naf'))
    const aApartar = fs.filter((f) => sin.has(f.fila_n) && f.accion !== 'ignorar' && f.elegido === null && !yaDecididas.current.has(f.id))
    if (aApartar.length) {
      setOcupado(`Apartando ${num(aApartar.length)} filas sin contrato ni afiliación…`)
      for (const f of aApartar) yaDecididas.current.add(f.id)
      for (let i = 0; i < aApartar.length; i += 10) await Promise.all(aApartar.slice(i, i + 10).map((f) => apartarFila(id, f.id, 'ignorar')))
      r = await ensayarListado(id, filas.length)
      fs = await leerFilasEnsayadas(id)
    }
    setResumen(r); setEnsayadas(fs)
  }

  /** Traer (o volver a apartar) filas sin contrato ni afiliación: lo elige una persona, fila a fila o todas. */
  async function decidir(ids: string[], traer: boolean) {
    if (!lote || !ids.length) return
    setError('')
    try {
      setOcupado(traer ? 'Marcando para traer…' : 'Apartando…')
      for (const id of ids) yaDecididas.current.add(id)
      for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map((id) => apartarFila(lote, id, traer ? null : 'ignorar')))
      await ensayar(lote, filasEnviadas)
    } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido cambiar.') } finally { setOcupado('') }
  }

  async function volverAMirar() {
    if (!lote) return
    setError('')
    try { await ensayar(lote, filasEnviadas) } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido revisar.') } finally { setOcupado('') }
  }

  // ── 4 · Traer y deshacer ──
  async function traer() {
    if (!lote || !resumen) return
    if (!confirmando) { setConfirmando(true); return }
    setConfirmando(false); setError(''); setOcupado('Trayendo las fichas…')
    try {
      const t = await aplicarListado(lote, resumen)
      // La base cuenta filas, y por la conexión un contrato es una fila: lo traído se dice en personas, como al revisarlo.
      const n = resumen.acciones
      setTraidas(lectura ? { ...t, creadas: n.crear, completadas: n.completar, iguales: n.igual, dudas: n.duda, apartadas: n.ignorar, filas: resumen.filas, contratos: contratosNuevos } : t)
      setPaso('hecho')
    }
    catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido traer.') } finally { setOcupado('') }
  }

  async function deshacer() {
    if (!lote) return
    setError(''); setOcupado('Deshaciendo…')
    try { setDeshecho(await deshacerListado(lote)); setTraidas(null) }
    catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido deshacer.') } finally { setOcupado('') }
  }

  // Lo que se ve de cada fila: empresa y trabajador, leídos del propio listado con el mapeo.
  const porFila = useMemo(() => new Map(filasEnviadas.map((f) => [f.fila, f.datos])), [filasEnviadas])
  const cEmpresa = columnaDe('empresa_codigo') ?? columnaDe('empresa_nif')
  const cNombre = columnaDe('nombre')
  const cApellidos = [columnaDe('apellido1'), columnaDe('apellido2')]
  const cNomEmpresa = leido?.columnas.find((c) => norm(c) === 'empresa nombre')
  const cCodigo = columnaDe('trabajador_codigo')
  const quien = (fila: number) => {
    const d = porFila.get(fila) ?? {}
    return { empresa: (cEmpresa && d[cEmpresa]) || '', nombreEmpresa: (cNomEmpresa && d[cNomEmpresa]) || '', persona: [cNombre, ...cApellidos].map((c) => (c && d[c]) || '').filter(Boolean).join(' '), codigo: (cCodigo && d[cCodigo]) || '' }
  }
  const sinCyA = useMemo(() => (lectura ? porDecidirDeLectura(lectura) : filasSinContratoNiAfiliacion(filasEnviadas, columnaDe('contrato_codigo'), columnaDe('naf'))), [filasEnviadas, columnaDe, lectura])
  const porAclarar = useMemo(() => (lectura ? filasPorAclarar(lectura).size : 0), [lectura])
  const vistas = useMemo(() => filtrarFilas(ensayadas, estadoFiltro, buscar, (n) => { const q = quien(n); return `${q.empresa} ${q.nombreEmpresa} ${q.codigo} ${q.persona}` }, sinCyA),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensayadas, estadoFiltro, buscar, porFila, cEmpresa, cNombre, cCodigo, sinCyA])
  const porDecidirIds = useMemo(() => ensayadas.filter((f) => estaPorDecidir(f, sinCyA)).map((f) => f.id), [ensayadas, sinCyA])
  const traerlasIds = useMemo(() => ensayadas.filter((f) => sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa').map((f) => f.id), [ensayadas, sinCyA])
  const sinContrato = useMemo(() => { const c = columnaDe('contrato_codigo'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const sinAfiliacion = useMemo(() => { const c = columnaDe('naf'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const faltas = useMemo(() => (lectura ? resumenDeVacios(lectura) : []), [lectura])
  const desglose = resumen ? desgloseDelEnsayo(resumen, porDecidirIds.length) : null
  const locales = useMemo(() => locations.map((l) => ({ id: l.id, nombre: l.name, empresa: l.companyId ?? null })), [locations])

  const empresasEnviadas = new Set(cEmpresa ? filasEnviadas.map((f) => f.datos[cEmpresa]).filter(Boolean) : []).size
  const reconocidas = leido ? leido.columnas.filter((c) => mapeo[c]).length : 0

  const apoyo = paso === 'subir' ? (asesoria ? 'Elige una empresa: se leen sus trabajadores de Cegid y ves qué pasaría con cada uno antes de traerlos.' : 'Un listado de Cegid con todas tus empresas y cada persona queda en la suya, con su contrato.')
    : paso === 'columnas' && leido ? `Reconocidas ${num(reconocidas)} de ${num(leido.columnas.length)} columnas. Lo que dejes sin asignar no se usa.`
      : paso === 'revisar' ? 'Esto es lo que va a pasar, fila a fila. No se crea ni se cambia ninguna ficha hasta que pulses «Traer», nadie recibe usuario, acceso, correo ni curso, y se puede deshacer.'
        : deshecho ? 'Deshecho: todo vuelve a como estaba.'
          : traidas ? `${num(traidas.creadas)} ${traidas.creadas === 1 ? 'nueva' : 'nuevas'} y ${num(traidas.completadas)} ${traidas.completadas === 1 ? 'completada' : 'completadas'}. Nadie ha recibido ningún acceso ni correo.`
            : undefined
  const pasos = asesoria && (paso === 'subir' || lectura) ? PASOS_CONEXION : PASOS
  const indice = pasos.findIndex((p) => p.id === paso)
  const filasDeUna = leido ? num(soloUna ? empresas.find((e) => e.clave === soloEmpresa)?.filas ?? 0 : leido.filas.length) : ''

  const principal = paso === 'subir' && asesoria && conClaves && empresasCegid?.length ? (
    <Boton variante="principal" onClick={() => leerDeCegid()} disabled={!empresaCegid || !!ocupado} data-prueba="conexion-leer">
      {empresaCegid ? 'Leer de Cegid' : 'Elige la empresa'}
    </Boton>
  ) : paso === 'columnas' && leido ? (
    <Boton variante="principal" onClick={revisar} disabled={faltan.length > 0 || !!ocupado || (soloUna && !soloEmpresa)} data-prueba="listado-revisar">
      {soloUna && !soloEmpresa ? 'Elige la empresa' : `Revisar las ${filasDeUna} filas`}
    </Boton>
  ) : paso === 'revisar' && desglose ? (
    <Boton variante="principal" onClick={traer} disabled={!!ocupado || (desglose.crear + desglose.completar === 0)} data-prueba="listado-traer">
      {`Traer: ${textoDeTraer(desglose)}`}
    </Boton>
  ) : paso === 'hecho' && traidas ? (
    <BotonEnlace a={rutaConta(CONTA.rutas.laboral)} variante="principal">Ver el equipo</BotonEnlace>
  ) : undefined
  const secundarios = hayTodas && (lectura || paso === 'subir') ? <Boton onClick={() => void volverATodas()} disabled={!!ocupado} data-prueba="volver-a-todas">Volver a todas las empresas</Boton>
    : paso === 'columnas' ? <Boton onClick={() => { setPaso('subir'); setLeido(null) }}>Cambiar de listado</Boton>
    : paso === 'revisar' ? (
      <>
        {lectura ? <Boton onClick={() => void elegirOtra()} disabled={!!ocupado}>Elegir otra empresa</Boton>
          : <Boton onClick={() => { setConfirmando(false); setPaso('columnas') }}>Cambiar columnas</Boton>}
        {traidas && <Boton onClick={() => setPaso('hecho')}>Volver a lo traído</Boton>}
      </>
    ) : undefined

  return (
    <>
    {hayTodas && activeAccountId && empresasCegid && (
      <div style={{ display: todas ? 'contents' : 'none' }}>
        <TraerTodas cuenta={activeAccountId} empresas={empresasCegid} visible={todas} alSalir={() => setTodas(false)}
          alRevisar={(id) => { setTodas(false); setEmpresaCegid(id); void leerDeCegid(true, id) }} />
      </div>
    )}
    {!todas && <div className="s-pagina lab-traer" data-prueba="laboral-importar">
      <EncabezadoPagina titulo="Traer de Cegid" frase={apoyo} principal={principal} secundarios={secundarios} />
      <ol className="lab-traer-pasos" aria-label="Pasos" data-prueba="listado-pasos" data-tres={pasos.length === 3 || undefined}>
        {pasos.map((p, i) => (
          <li key={p.id} aria-current={p.id === paso ? 'step' : undefined} data-hecho={i < indice ? '' : undefined}>{i + 1}. {p.texto}</li>
        ))}
      </ol>
      {ocupado && <p className="lab-traer-gris" role="status" data-prueba="listado-ocupado">{ocupado}</p>}
      {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="listado-error">{error}</p>}

      <div className="lab-traer-cuerpo" data-prueba="listado-cegid">
        {paso === 'subir' && (() => {
          const conListado = (
            <div className="lab-traer-dos">
              <Tarjeta titulo="Sube el listado de trabajadores" apoyo="Excel o CSV de Cegid (.xls, .xlsx, .csv). Un PDF no sirve.">
                <label className="lab-traer-suelta" data-encima={encima || undefined}
                  onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
                  onDragLeave={() => setEncima(false)}
                  onDrop={(e) => { e.preventDefault(); setEncima(false); if (!ocupado) void subir(e.dataTransfer.files?.[0] ?? null) }}>
                  <Upload size={24} aria-hidden="true" />
                  <b>Suelta aquí el listado o pulsa para elegirlo</b>
                  <input type="file" accept=".xls,.xlsx,.csv,.txt" disabled={!!ocupado} data-prueba="listado-fichero" aria-label="Listado de trabajadores"
                    onChange={(e) => { void subir(e.target.files?.[0] ?? null); e.target.value = '' }} />
                </label>
              </Tarjeta>
              <Tarjeta titulo="Cómo sacarlo de Cegid">
                <ol className="lab-traer-guia">
                  <li><b>Listado de trabajadores</b><span>En la parte laboral, con todas las empresas marcadas.</span></li>
                  <li><b>Marca «Incluir autónomos»</b><span>Y los datos que quieras traer.</span></li>
                  <li><b>Pulsa el botón XLS</b><span>Se descarga y lo sueltas aquí.</span></li>
                </ol>
                <p className="lab-traer-escudo"><ShieldCheck size={18} aria-hidden="true" />
                  <span><b>El fichero no sale de tu ordenador.</b> Se lee en este navegador; a Sumied van solo las filas, y las ve el administrador.</span></p>
              </Tarjeta>
            </div>
          )
          if (!asesoria) return <>{conListado}{otroOrigen}</>
          return (
            <>
              <LeerDeCegid empresas={empresasCegid} conClaves={conClaves} error={errorConexion} empresa={empresaCegid} alElegir={setEmpresaCegid}
                conBajas={conBajas} alCambiarBajas={setConBajas} ocupado={!!ocupado} alTraerTodas={() => { setError(''); setHayTodas(true); setTodas(true) }} />
              <details className="lab-traer-paquete" data-prueba="traer-modo-listado">
                <summary><b>Con un listado de Cegid</b><small>De reserva, si la conexión no va: el «Listado de trabajadores» en Excel o CSV</small></summary>
                {conListado}
              </details>
              {otroOrigen}
            </>
          )
        })()}

        {paso === 'columnas' && leido && (
          <>
            <Tarjeta titulo="Tus columnas"
              apoyo={`${nombre} · ${num(leido.filas.length)} filas. ${lote0?.recordado ? 'Se ha puesto lo que elegiste la última vez con estas mismas columnas.' : 'Propuesto por el nombre de cada columna.'} Una columna sin asignar se guarda igual, pero no se usa. ${leido.avisos.join(' ')}`}>
              {faltan.length > 0 && <p className="s-aviso-lista" data-tono="duda" role="status" data-prueba="listado-faltan">Falta decir: {faltan.map((f) => f.texto).join(' · ')}.</p>}
              <div className="lab-traer-columnas" data-prueba="listado-columnas">
                {leido.columnas.map((c) => (
                  <div key={c} className="lab-traer-columna" data-sin={!mapeo[c] || undefined} data-prueba="listado-columna">
                    <b>{c}</b>
                    <small>{leido.ejemplos[c].join(' · ') || 'vacía'}</small>
                    <Selector valor={mapeo[c] ?? ''} alCambiar={(v) => asignar(c, v)} aria-label={`Qué es la columna ${c}`}
                      opciones={[{ valor: '', texto: 'Sin asignar' }, ...datos.map((d) => ({ valor: d.dato, texto: d.nombre }))]} />
                    {avisoDeColumna(mapeo[c] ?? '', leido.ejemplos[c]) && (
                      <small data-prueba="listado-columna-aviso" role="status" style={{ whiteSpace: 'normal', color: 'var(--s-aviso, #8a5a00)' }}>
                        {avisoDeColumna(mapeo[c] ?? '', leido.ejemplos[c])} Mira que sea la columna que quieres.
                      </small>
                    )}
                  </div>
                ))}
              </div>
            </Tarjeta>
            <Tarjeta titulo="¿A quién traemos?">
              <div className="lab-traer-quien" role="radiogroup" aria-label="¿A quién traemos?">
                <label>
                  <input type="radio" name="lab-traer-quien" checked={!soloUna} onChange={() => { setSoloUna(false); setSoloEmpresa('') }} />
                  <span><b>Todas las empresas</b><small>Las {num(leido.filas.length)} filas{empresas.length ? `, de ${num(empresas.length)} ${empresas.length === 1 ? 'empresa' : 'empresas'}` : ''}, cada persona en la suya.</small></span>
                </label>
                <label>
                  <input type="radio" name="lab-traer-quien" checked={soloUna} onChange={() => setSoloUna(true)} data-prueba="listado-solo-una" />
                  <span><b>Solo una, para probar</b><small>La primera vez, mejor una pequeña y ya abierta en Sumied.</small></span>
                </label>
              </div>
              {soloUna && (
                <Selector valor={soloEmpresa} alCambiar={setSoloEmpresa} aria-label="Empresa que se trae" data-prueba="listado-solo-empresa"
                  opciones={[{ valor: '', texto: 'Elige la empresa…' },
                    ...empresas.map((e) => ({ valor: e.clave, texto: `${e.nombre || `Empresa ${e.clave}`} (${e.codigo || e.clave}) · ${num(e.filas)} ${e.filas === 1 ? 'fila' : 'filas'}${abiertas.has(e.codigo.replace(/^0+/, '')) ? ' · abierta en Sumied' : ''}` }))]} />
              )}
              <p className="lab-traer-gris">Todavía no se ha traído a nadie. En el paso siguiente ves fila a fila qué va a pasar.</p>
            </Tarjeta>
          </>
        )}

        {paso === 'revisar' && resumen && desglose && (
          <>
            <div data-prueba="listado-resumen">
              <Tarjeta titulo={lectura ? `${num(resumen.filas)} ${resumen.filas === 1 ? 'trabajador leído' : 'trabajadores leídos'} de Cegid, de ${lectura.empresa.nombre ?? `la empresa ${lectura.empresa.codigo}`}` : `${num(resumen.filas)} ${resumen.filas === 1 ? 'fila' : 'filas'} en el listado${empresasEnviadas ? `, de ${num(empresasEnviadas)} ${empresasEnviadas === 1 ? 'empresa' : 'empresas'}` : ''}`}>
                <p className="lab-traer-gris" data-prueba="listado-suma">Las pestañas de abajo suman {desglose.grupos.map((g) => num(g.n)).join(' + ')} = {num(desglose.total)}: cada fila cae en un solo grupo.</p>
                <p className="lab-traer-gris">Se {desglose.crear === 1 ? 'crea 1 ficha' : `crean ${num(desglose.crear)} fichas`} y se {desglose.completar === 1 ? 'completa 1' : `completan ${num(desglose.completar)}`}. Nadie recibe usuario, acceso, correo ni curso. Se puede deshacer.</p>
                {lectura && contratosNuevos > 0 && <p className="lab-traer-gris" data-prueba="conexion-contratos">Con ellos {contratosNuevos === 1 ? 'entra 1 contrato' : `entran ${num(contratosNuevos)} contratos`}, contando los que ya acabaron.</p>}
                {lectura && (
                  <p className="lab-traer-gris" data-prueba="conexion-cuenta">
                    En Cegid hay {num(lectura.total)}: {num(lectura.deAlta)} de alta y {num(lectura.deBaja)} de baja.{' '}
                    {lectura.pedidos === lectura.total ? 'Están todos aquí.' : `Aquí están los de alta; ${lectura.deBaja === 1 ? 'el de baja no se ha leído' : `los ${num(lectura.deBaja)} de baja no se han leído`}.`}
                    {lectura.avisos.length > 0 && ` ${lectura.avisos.join(' ')}`}
                    {lectura.pedidos < lectura.total && <> <Boton onClick={() => leerDeCegid(true)} disabled={!!ocupado} data-prueba="conexion-leer-bajas">Leer también a los de baja</Boton></>}
                  </p>
                )}
                {lectura && (
                  <p className="lab-traer-gris" data-prueba="conexion-aparte">
                    <b>Se leen y no pasan a la ficha:</b> el sueldo y el IRPF del contrato, que salen en cada fila junto a su última nómina para compararlos; y el sexo, la nacionalidad y la parcialidad, que Cegid da con claves que faltan por confirmar.
                  </p>
                )}
                {(sinContrato !== null || sinAfiliacion !== null) && (
                  <p className="lab-traer-gris" data-prueba="listado-notas">
                    De {lectura ? 'ellos' : 'esas filas'}{sinContrato !== null ? `, ${num(sinContrato)} no ${sinContrato === 1 ? 'trae' : 'traen'} contrato` : ''}{sinAfiliacion !== null ? `${sinContrato !== null ? ' y ' : ', '}${num(sinAfiliacion)} no ${sinAfiliacion === 1 ? 'trae' : 'traen'} número de afiliación` : ''}.
                    {' '}{lectura ? 'Cegid' : 'El listado'} no dice quién es autónomo: {lectura ? 'los' : 'las'} que no traen ni contrato ni afiliación se apartan hasta que elijas.
                  </p>
                )}
              </Tarjeta>
            </div>

            {lectura && faltas.length > 0 && (
              <div data-prueba="conexion-faltas">
                <Tarjeta tono="duda" titulo="Lo que Cegid tiene vacío o a cero"
                  apoyo="No se guarda como bueno: en Sumied queda en blanco para completarlo. ">
                  <ul className="lab-traer-faltas">
                    {faltas.map((x) => <li key={x.que}><span>{x.que.charAt(0).toUpperCase() + x.que.slice(1)}</span><b>{num(x.n)} de {num(lectura.filas.length)}</b></li>)}
                  </ul>
                </Tarjeta>
              </div>
            )}

            {(porDecidirIds.length > 0 || traerlasIds.length > 0 || resumen.centros_sin_casar.length > 0 || resumen.ya_no_vienen.length > 0) && (
              <div className="lab-traer-dos">
                {(porDecidirIds.length > 0 || traerlasIds.length > 0) && (
                  <div data-prueba="listado-por-decidir">
                    <Tarjeta tono="duda"
                      titulo={`${porAclarar ? 'Por decidir' : 'Sin contrato ni afiliación'}: ${num(porDecidirIds.length + traerlasIds.length)}. ¿Los traemos?`}
                      apoyo={(porAclarar ? `De ${porAclarar === 1 ? 'uno' : num(porAclarar)} no se sabe si sigue de alta: el motivo está en su fila. Los demás no traen contrato ni afiliación. ` : '') + "Pueden ser autónomos, administradores u otras personas que no son trabajadores. No se traen salvo que lo elijas." + (lectura ? '' : ' Para saberlo, saca el listado otra vez en Cegid con «Autónomos» en «Excluir autónomos» y súbelo: quien no salga ahí es autónomo.')}>
                      <div className="lab-traer-fila">
                        {porDecidirIds.length > 0 && <Boton onClick={() => decidir(porDecidirIds, true)} disabled={!!ocupado} data-prueba="listado-traer-todas-sin">{porDecidirIds.length === 1 ? 'Traerla como ficha' : `Traer las ${num(porDecidirIds.length)} como fichas`}</Boton>}
                        {traerlasIds.length > 0 && <Boton onClick={() => decidir(traerlasIds, false)} disabled={!!ocupado} data-prueba="listado-apartar-todas-sin">{traerlasIds.length === 1 ? 'Apartar la que se trae' : `Apartar las ${num(traerlasIds.length)} que se traen`}</Boton>}
                      </div>
                      <p className="lab-traer-gris">Ahora: {num(porDecidirIds.length)} {porDecidirIds.length === 1 ? 'apartada' : 'apartadas'} y {num(traerlasIds.length)} que se {traerlasIds.length === 1 ? 'trae' : 'traen'}. También se elige fila a fila en la lista de abajo.</p>
                    </Tarjeta>
                  </div>
                )}
                {(resumen.centros_sin_casar.length > 0 || resumen.ya_no_vienen.length > 0) && (
                  <Tarjeta titulo="También hemos visto">
                    {resumen.centros_sin_casar.length > 0 && (
                      <div data-prueba="listado-centros">
                        <p><b>{num(resumen.centros_sin_casar.length)} {resumen.centros_sin_casar.length === 1 ? 'centro sin casar' : 'centros sin casar'}.</b> <span className="lab-traer-gris">Elige su local y se vuelve a mirar. Sin elegir, esas personas entran sin centro.</span></p>
                        <ul className="lab-traer-centros">
                          {resumen.centros_sin_casar.map((c) => (
                            <li key={`${c.company_id}-${c.centro}`}>
                              <span><b>{c.centro}</b><small>{num(c.filas)} {c.filas === 1 ? 'fila' : 'filas'}</small></span>
                              {c.company_id ? (
                                <Selector valor="" aria-label={`Local para ${c.centro}`}
                                  alCambiar={(loc) => { if (loc && lote) { setError(''); centroDeLote(lote, c.company_id!, c.centro, loc).then(volverAMirar).catch((e: Error) => setError(e.message)) } }}
                                  opciones={[{ valor: '', texto: 'Elige el local…' }, ...locales.filter((l) => l.empresa === c.company_id).map((l) => ({ valor: l.id, texto: l.nombre }))]} />
                              ) : <span className="lab-traer-gris">Cuando su empresa esté en Sumied</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {resumen.ya_no_vienen.length > 0 && (
                      <div data-prueba="listado-ya-no-vienen">
                        <p><b>{num(resumen.ya_no_vienen.length)} {resumen.ya_no_vienen.length === 1 ? 'persona está en Sumied y no viene' : 'personas están en Sumied y no vienen'}.</b> <span className="lab-traer-gris">No se toca a nadie. Si no vienen es porque ya no están de alta en Cegid, o porque falta su fila.</span></p>
                        <p>{resumen.ya_no_vienen.map((y) => y.nombre).join(' · ')}</p>
                      </div>
                    )}
                  </Tarjeta>
                )}
              </div>
            )}

            <PestanasEstado etiqueta="Qué pasa con cada fila" actual={estadoFiltro === 'con_aviso' ? 'todos' : estadoFiltro}
              alCambiar={(id) => { setEstadoFiltro(id as typeof estadoFiltro); setTope(500) }}
              pestanas={[{ id: 'todos', etiqueta: 'Todas', n: desglose.total }, ...desglose.grupos.map((g) => ({ id: g.estado, etiqueta: g.texto.charAt(0).toUpperCase() + g.texto.slice(1), n: g.n }))]} />
            <div className="lab-traer-fila">
              <input className="s-control lab-traer-buscar" type="search" placeholder="Buscar persona, empresa o código" value={buscar} aria-label="Buscar en las filas"
                onChange={(e) => { setBuscar(e.target.value); setTope(500) }} data-prueba="listado-buscar" />
              <Boton aria-pressed={estadoFiltro === 'con_aviso'} data-prueba="listado-filtro-aviso"
                onClick={() => { setEstadoFiltro(estadoFiltro === 'con_aviso' ? 'todos' : 'con_aviso'); setTope(500) }}>Con algún aviso</Boton>
              <span className="lab-traer-gris">{vistas.length === ensayadas.length ? `Las ${num(ensayadas.length)} filas` : `${num(vistas.length)} de ${num(ensayadas.length)} filas`}</span>
            </div>
            <Tarjeta compacta>
              <div className="lab-traer-rollo">
                <table className="s-tabla" data-prueba="listado-filas">
                  <thead><tr><th scope="col">Trabajador</th><th scope="col" className="lab-traer-ancho">Empresa</th><th scope="col" className="lab-traer-ancho">Fila y código</th><th scope="col">Qué pasa</th></tr></thead>
                  <tbody>
                    {vistas.slice(0, tope).map((f) => {
                      const q = quien(f.fila_n)
                      const sueldo = lectura ? sueldoEnCegid(porFila.get(f.fila_n) ?? {}) : null
                      const e = f.accion ? ESTADO[f.accion] : null
                      const empresa = q.nombreEmpresa || q.empresa
                      return (
                        <tr key={f.id} data-prueba="listado-fila" data-estado={f.accion ?? ''}>
                          <td><b>{q.persona}</b><small className="lab-traer-estrecho">{empresa} · fila {f.fila_n}{q.codigo ? ` · ${q.codigo}` : ''}</small></td>
                          <td className="lab-traer-ancho">{empresa}{q.nombreEmpresa && q.empresa ? <span className="lab-traer-gris"> · {q.empresa}</span> : null}</td>
                          <td className="lab-traer-ancho lab-traer-gris">{f.fila_n}{q.codigo ? ` · ${q.codigo}` : ''}</td>
                          <td>
                            <div className="lab-traer-fila">
                              {estaPorDecidir(f, sinCyA)
                                ? <><Chip tono="falta">Por decidir</Chip><Boton onClick={() => decidir([f.id], true)} disabled={!!ocupado} data-prueba="listado-fila-traer">Traer</Boton></>
                                : e && <Chip tono={e.tono}>{e.texto}</Chip>}
                              {sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa' && <Boton onClick={() => decidir([f.id], false)} disabled={!!ocupado} data-prueba="listado-fila-apartar">Apartar</Boton>}
                              {lectura && f.accion === 'duda' && <Boton onClick={() => decidir([f.id], false)} disabled={!!ocupado} data-prueba="listado-duda-apartar">Apartar</Boton>}
                              {lectura && f.accion === 'ignorar' && f.elegido?.accion === 'ignorar' && !sinCyA.has(f.fila_n) && <Boton onClick={() => decidir([f.id], true)} disabled={!!ocupado}>No apartar</Boton>}
                              {f.diferencias > 0 && <span className="lab-traer-gris">{f.diferencias} {f.diferencias === 1 ? 'diferencia' : 'diferencias'} con Sumied</span>}
                            </div>
                            {sueldo?.contrato && <small className="lab-traer-gris lab-traer-linea" data-prueba="conexion-sueldo"><b>Contrato:</b> {sueldo.contrato}</small>}
                            {sueldo?.nomina && <small className="lab-traer-gris lab-traer-linea" data-prueba="conexion-nomina"><b>Nómina {sueldo.nomina.split(':')[0]}:</b>{sueldo.nomina.slice(sueldo.nomina.indexOf(':') + 1)}</small>}
                            {f.mensajes.length > 0 && <small className="lab-traer-gris lab-traer-linea">{f.mensajes.join(' ')}</small>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Tarjeta>
            {vistas.length > tope && <div><Boton onClick={() => setTope((t) => t + 500)}>Mostrar las siguientes 500 ({num(vistas.length - tope)} más)</Boton></div>}
            {confirmando && (
              <Dialogo titulo="¿Traemos estas fichas?" alCerrar={() => setConfirmando(false)}
                acciones={(
                  <>
                    <Boton onClick={() => setConfirmando(false)}>Cancelar</Boton>
                    <Boton variante="principal" onClick={traer} disabled={!!ocupado} data-prueba="listado-traer-si">{`Sí, traer: ${textoDeTraer(desglose)}`}</Boton>
                  </>
                )}>
                <p data-prueba="listado-confirmar">
                  Se van a crear {num(desglose.crear)} fichas en {num(resumen.empresas.crear)} {resumen.empresas.crear === 1 ? 'empresa' : 'empresas'} y completar {num(desglose.completar)}.{porDecidirIds.length > 0 ? ` ${porDecidirIds.length === 1 ? 'Queda' : 'Quedan'} fuera ${num(porDecidirIds.length)} por decidir.` : ''}
                </p>
              </Dialogo>
            )}
          </>
        )}

        {paso === 'hecho' && traidas && (
          <div data-prueba="listado-hecho">
            <Tarjeta titulo="Ya está en Sumied">
              <div data-prueba="listado-traidas"><AvisoHecho tono="ok">{textoDeTraidas(traidas)}</AvisoHecho></div>
              <div className="lab-traer-tres">
                {traidas.esperan > 0 && (
                  <div>
                    <b>{num(traidas.esperan)} {traidas.esperan === 1 ? 'fila espera' : 'filas esperan'}</b>
                    <span className="lab-traer-gris">Su empresa aún no está en Sumied. Cuando esté, vuelve a traerlas y entran.</span>
                    {asesoria && <Link className="s-boton s-boton-secundario" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'empresas' })}>Ver las empresas</Link>}
                  </div>
                )}
                {traidas.dudas > 0 && (
                  <div>
                    <b>{num(traidas.dudas)} con dudas</b>
                    <span className="lab-traer-gris">No se han traído. Mira qué pasa con cada una.</span>
                    <Boton onClick={() => { setEstadoFiltro('duda'); setPaso('revisar'); void volverAMirar() }}>Verlas</Boton>
                  </div>
                )}
                <div>
                  <b>¿No era esto?</b>
                  <span className="lab-traer-gris">Se quita lo que acaba de entrar y todo queda como estaba. Las fichas salen en los Trabajadores de cada empresa; nadie tiene usuario, acceso, correo ni curso.</span>
                  <Boton onClick={deshacer} disabled={!!ocupado} data-prueba="listado-deshacer">Deshacer</Boton>
                </div>
              </div>
            </Tarjeta>
          </div>
        )}

        {deshecho && (
          <div data-prueba="listado-deshecho">
            <Tarjeta titulo="Deshecho">
              <p className="s-aviso-lista" data-tono={deshecho.sin_deshacer.length ? 'duda' : 'seguro'} role="status">
                Quitadas {num(deshecho.borradas)} {deshecho.borradas === 1 ? 'ficha' : 'fichas'}; devueltos {num(deshecho.devueltos)} {deshecho.devueltos === 1 ? 'dato' : 'datos'} a como estaban.
                {deshecho.sin_deshacer.length > 0 && ` No se ha podido deshacer ${num(deshecho.sin_deshacer.length)}: ${deshecho.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}.`}
              </p>
              <div><Boton onClick={() => { setPaso('subir'); setLeido(null); setLectura(null); setDeshecho(null) }}>{lectura ? 'Volver a empezar' : 'Subir otro listado'}</Boton></div>
            </Tarjeta>
          </div>
        )}
      </div>
      {principal && <BotonPulgar>{principal}</BotonPulgar>}
    </div>}
    </>
  )
}

const textoDeTraer = (d: { crear: number; completar: number }) => {
  const p = [d.crear ? `crear ${num(d.crear)} ${d.crear === 1 ? 'ficha' : 'fichas'}` : '', d.completar ? `completar ${num(d.completar)}` : ''].filter(Boolean)
  return p.join(' y ') || 'nada'
}
