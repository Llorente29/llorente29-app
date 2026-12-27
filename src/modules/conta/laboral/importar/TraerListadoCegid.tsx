// src/modules/conta/laboral/importar/TraerListadoCegid.tsx
//
// LAB3c · Laboral › Traer de Cegid › «Un listado de Cegid», en cuatro pasos:
//   1. Subir el listado (Excel o CSV; se lee en el navegador).
//   2. Qué es cada columna (propuesto por el nombre; lo recuerda por cabeceras).
//   3. Revisar: UNA cifra («199 filas») y su desglose, que suma esas filas. Todas las filas a la vista.
//   4. Traer: el botón dice cuántas. Al acabar, lo hecho con números, y «Deshacer».
// No se da usuario, acceso, correo ni curso a nadie. Todo lo escribe lab_listado_aplicar (LAB3b).
// El aspecto es el de la maqueta aprobada el 27/12: banda con los pasos, tarjetas y barra fija abajo con lo que se va a hacer.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, ChevronRight, FileSpreadsheet, ShieldCheck, Upload } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { Boton, Selector } from '@/modules/conta/diseno'
import { leerEmpresasConCodigo } from '@/modules/conta/despacho/api'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Avatar, Caja, CifraBarra, PantallaLaboral, type Pestana } from '../piezas/Piezas'
import type { Parte } from '../piezas/piezas'
import './traer.css'
import {
  ErrorDeListado, huellaDelListado, leerListado, norm, proponerMapeo, type FilaListado, type ListadoLeido,
} from './listadoCegid'
import {
  abrirListado, aplicarListado, apartarFila, cargarListado, centroDeLote, deshacerListado, ensayarListado, leerFilasEnsayadas, mapearListado,
  type Deshecho, type FilaEnsayada, type LoteAbierto, type ResumenEnsayo, type Traidas,
} from './listadoService'
import { desgloseDelEnsayo, estaPorDecidir, faltaPorDecir, filasSinContratoNiAfiliacion, filtrarFilas, textoDeTraidas, type EstadoFila, type EstadoGrupo } from './listadoRevision'

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const num = (n: number) => MILES.format(n)

type Paso = 'subir' | 'columnas' | 'revisar' | 'hecho'
const PASOS: { id: Paso; texto: string }[] = [
  { id: 'subir', texto: 'Subir' }, { id: 'columnas', texto: 'Qué es cada columna' },
  { id: 'revisar', texto: 'Revisar' }, { id: 'hecho', texto: 'Traer' },
]

const ESTADO: Record<EstadoFila, { texto: string; tono: 'seguro' | 'duda' | 'falta' | 'neutro' }> = {
  crear: { texto: 'Se crea', tono: 'seguro' }, completar: { texto: 'Se completa', tono: 'seguro' },
  igual: { texto: 'Igual', tono: 'neutro' }, espera_empresa: { texto: 'Espera a su empresa', tono: 'duda' },
  duda: { texto: 'Con dudas', tono: 'falta' }, ignorar: { texto: 'Apartada', tono: 'neutro' },
}

const TONO_GRUPO: Record<EstadoGrupo, Parte['tono']> = {
  crear: 'ok', completar: 'medio', igual: 'claro', espera_empresa: 'sol', duda: 'naranja', por_decidir: 'falta', ignorar: 'gris',
}

export default function TraerListadoCegid({ pestanas, asesoria, otroOrigen }: {
  pestanas: readonly Pestana[]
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

  useEffect(() => {
    if (!activeAccountId) return
    leerEmpresasConCodigo(activeAccountId).then((r) => setAbiertas(new Set(r.enSumied))).catch(() => undefined)
  }, [activeAccountId])

  // ── 1 · Subir ──
  async function subir(f: File | null) {
    setError(''); setLeido(null)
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

  async function ensayar(id: string, filas: FilaListado[]) {
    setOcupado('Mirando qué pasaría con cada fila…')
    let r = await ensayarListado(id, filas.length)
    let fs = await leerFilasEnsayadas(id)
    // Regla 9: quien no trae ni contrato ni afiliación no entra solo como trabajador; se aparta y lo elige una persona.
    const sin = filasSinContratoNiAfiliacion(filas, columnaDe('contrato_codigo'), columnaDe('naf'))
    const aApartar = fs.filter((f) => sin.has(f.fila_n) && f.accion !== 'ignorar' && f.elegido === null && !yaDecididas.current.has(f.id))
    if (aApartar.length) {
      setOcupado(`Apartando ${num(aApartar.length)} filas sin contrato ni afiliación…`)
      for (const f of aApartar) yaDecididas.current.add(f.id)
      for (let i = 0; i < aApartar.length; i += 10) await Promise.all(aApartar.slice(i, i + 10).map((f) => apartarFila(id, f.id, 'ignorar')))
      r = await ensayarListado(id, filas.length)
      fs = await leerFilasEnsayadas(id)
    }
    setResumen(r)
    setEnsayadas(fs)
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
    try { setTraidas(await aplicarListado(lote, resumen)); setPaso('hecho') }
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
  const cNomEmpresa = leido?.columnas.find((c) => norm(c) === 'empresa nombre')
  const cCodigo = columnaDe('trabajador_codigo')
  const quien = (fila: number) => {
    const d = porFila.get(fila) ?? {}
    return { empresa: (cEmpresa && d[cEmpresa]) || '', nombreEmpresa: (cNomEmpresa && d[cNomEmpresa]) || '', persona: (cNombre && d[cNombre]) || '', codigo: (cCodigo && d[cCodigo]) || '' }
  }
  const sinCyA = useMemo(() => filasSinContratoNiAfiliacion(filasEnviadas, columnaDe('contrato_codigo'), columnaDe('naf')), [filasEnviadas, columnaDe])
  const vistas = useMemo(() => filtrarFilas(ensayadas, estadoFiltro, buscar, (n) => { const q = quien(n); return `${q.empresa} ${q.nombreEmpresa} ${q.codigo} ${q.persona}` }, sinCyA),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensayadas, estadoFiltro, buscar, porFila, cEmpresa, cNombre, cCodigo, sinCyA])
  const porDecidirIds = useMemo(() => ensayadas.filter((f) => estaPorDecidir(f, sinCyA)).map((f) => f.id), [ensayadas, sinCyA])
  const traerlasIds = useMemo(() => ensayadas.filter((f) => sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa').map((f) => f.id), [ensayadas, sinCyA])
  const sinContrato = useMemo(() => { const c = columnaDe('contrato_codigo'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const sinAfiliacion = useMemo(() => { const c = columnaDe('naf'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const desglose = resumen ? desgloseDelEnsayo(resumen, porDecidirIds.length) : null
  const locales = useMemo(() => locations.map((l) => ({ id: l.id, nombre: l.name, empresa: l.companyId ?? null })), [locations])

  const empresasEnviadas = new Set(cEmpresa ? filasEnviadas.map((f) => f.datos[cEmpresa]).filter(Boolean) : []).size
  const partes: Parte[] = desglose
    ? desglose.grupos.map((g) => ({ id: g.estado, texto: g.texto, cantidad: g.n, tono: TONO_GRUPO[g.estado] }))
    : []
  const nuevas = useMemo(
    () => (paso === 'hecho' ? ensayadas.filter((f) => f.accion === 'crear').slice(0, 6) : []),
    [paso, ensayadas])
  const reconocidas = leido ? leido.columnas.filter((c) => mapeo[c]).length : 0

  const titulo = paso === 'subir' ? <>Trae a <b>toda la plantilla</b> de una vez</>
    : paso === 'columnas' && leido ? <>Hemos reconocido <b>{num(reconocidas)} de {num(leido.columnas.length)} columnas</b></>
      : paso === 'revisar' ? <>Esto es lo que va a pasar, <b>fila a fila</b></>
        : deshecho ? <>Deshecho: <b>todo vuelve a como estaba</b></>
          : traidas ? <><b>{num(traidas.creadas)} {traidas.creadas === 1 ? 'nueva' : 'nuevas'}</b> y {num(traidas.completadas)} {traidas.completadas === 1 ? 'completada' : 'completadas'}</>
            : <>Traer de Cegid</>
  const apoyo = paso === 'subir' ? 'Un listado de Cegid con todas tus empresas y cada persona queda en la suya, con su contrato.'
    : paso === 'columnas' ? 'Comprueba que cada una va a su sitio. Lo que dejes sin asignar no se usa.'
      : paso === 'revisar' ? 'Nada se guarda en las fichas hasta que pulses «Traer». Nadie recibe usuario, acceso, correo ni curso, y se puede deshacer.'
        : deshecho ? undefined : 'Cada ficha está ya en su empresa. Nadie ha recibido ningún acceso ni correo.'
  const indice = PASOS.findIndex((p) => p.id === paso)

  const pasos = (
    <ol className="lab-pasos" aria-label="Pasos" data-prueba="listado-pasos">
      {PASOS.map((p, i) => (
        <li key={p.id} aria-current={p.id === paso ? 'step' : undefined}>
          <i aria-hidden="true">{i < indice ? <Check size={15} /> : i + 1}</i><span>{p.texto}</span>
        </li>
      ))}
    </ol>
  )
  const avisoDeAhora = (
    <>
      {ocupado && <p className="lab-ocupado" role="status" data-prueba="listado-ocupado">{ocupado}</p>}
      {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="listado-error">{error}</p>}
    </>
  )

  return (
    <PantallaLaboral pestanas={pestanas} actual="importar-historial" titulo={titulo} apoyo={apoyo} bajoTitulo={pasos} prueba="laboral-importar">
      <div className="lab-traer" data-prueba="listado-cegid">
        {paso !== 'revisar' && (ocupado || error) && <Caja>{avisoDeAhora}</Caja>}

        {paso === 'subir' && (
          <>
            <div className="lab-traer-dos">
              <Caja etiqueta="Sube el listado de trabajadores">
                <label className="lab-suelta" data-encima={encima || undefined}
                  onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
                  onDragLeave={() => setEncima(false)}
                  onDrop={(e) => { e.preventDefault(); setEncima(false); if (!ocupado) void subir(e.dataTransfer.files?.[0] ?? null) }}>
                  <span className="lab-suelta-dibujo" aria-hidden="true">
                    <FileSpreadsheet size={64} /><ChevronRight size={30} />
                    <span><Avatar nombre="Carmen Ejemplo" /><Avatar nombre="Marcos Ejemplo" /><Avatar nombre="Yusuf Demo" /></span>
                  </span>
                  <b>Suelta aquí el listado de trabajadores</b>
                  <span className="lab-suelta-boton"><Upload size={20} aria-hidden="true" />Elegir el fichero</span>
                  <small>Excel o CSV de Cegid (.xls, .xlsx, .csv). Un PDF no sirve.</small>
                  <input type="file" accept=".xls,.xlsx,.csv,.txt" disabled={!!ocupado} data-prueba="listado-fichero" aria-label="Listado de trabajadores"
                    onChange={(e) => { void subir(e.target.files?.[0] ?? null); e.target.value = '' }} />
                </label>
              </Caja>
              <Caja titulo="Cómo sacarlo de Cegid">
                <ol className="lab-guia">
                  <li><i aria-hidden="true">1</i><div><b>Listado de trabajadores</b><span>En la parte laboral, con todas las empresas marcadas.</span></div></li>
                  <li><i aria-hidden="true">2</i><div><b>Marca «Incluir autónomos»</b><span>Y los datos que quieras traer.</span></div></li>
                  <li><i aria-hidden="true">3</i><div><b>Pulsa el botón XLS</b><span>Se descarga y lo sueltas aquí.</span></div></li>
                </ol>
                <p className="lab-escudo"><ShieldCheck size={24} aria-hidden="true" />
                  <span><b>El fichero no sale de tu ordenador.</b> Se lee en este navegador; a Sumied van solo las filas, y las ve el administrador.</span></p>
              </Caja>
            </div>
            {otroOrigen}
          </>
        )}

        {paso === 'columnas' && leido && (
          <>
            <Caja>
              <div className="lab-traer-fila">
                <div className="lab-caja-cabeza">
                  <h2>Tus columnas</h2>
                  <p>{lote0?.recordado ? 'Se ha puesto lo que elegiste la última vez con estas mismas columnas.' : 'Propuesto por el nombre de cada columna.'} Una columna sin asignar se guarda igual, pero no se usa. {leido.avisos.join(' ')}</p>
                </div>
                <span className="lab-chip"><FileSpreadsheet size={15} aria-hidden="true" />{nombre} · {num(leido.filas.length)} filas</span>
              </div>
              {faltan.length > 0 && <p className="s-aviso-lista" data-tono="duda" role="status" data-prueba="listado-faltan">Falta decir: {faltan.map((f) => f.texto).join(' · ')}.</p>}
              <div className="lab-columnas" data-prueba="listado-columnas">
                {leido.columnas.map((c) => (
                  <div key={c} className="lab-columna" data-sin={!mapeo[c] || undefined} data-prueba="listado-columna">
                    <b>{c}</b>
                    <small>{leido.ejemplos[c].join(' · ') || 'vacía'}</small>
                    <Selector valor={mapeo[c] ?? ''} alCambiar={(v) => asignar(c, v)} aria-label={`Qué es la columna ${c}`}
                      opciones={[{ valor: '', texto: 'Sin asignar' }, ...datos.map((d) => ({ valor: d.dato, texto: d.nombre }))]} />
                  </div>
                ))}
              </div>
            </Caja>
            <Caja titulo="¿A quién traemos?">
              <div className="lab-quien" role="group" aria-label="¿A quién traemos?">
                <button type="button" aria-pressed={!soloUna} onClick={() => { setSoloUna(false); setSoloEmpresa('') }}>
                  <b>Todas las empresas</b><small>Las {num(leido.filas.length)} filas{empresas.length ? `, de ${num(empresas.length)} ${empresas.length === 1 ? 'empresa' : 'empresas'}` : ''}, cada persona en la suya.</small>
                </button>
                <button type="button" aria-pressed={soloUna} onClick={() => setSoloUna(true)} data-prueba="listado-solo-una">
                  <b>Solo una, para probar</b><small>La primera vez, mejor una pequeña y ya abierta en Sumied.</small>
                </button>
              </div>
              {soloUna && (
                <Selector valor={soloEmpresa} alCambiar={setSoloEmpresa} aria-label="Empresa que se trae" data-prueba="listado-solo-empresa"
                  opciones={[{ valor: '', texto: 'Elige la empresa…' },
                    ...empresas.map((e) => ({ valor: e.clave, texto: `${e.nombre || `Empresa ${e.clave}`} (${e.codigo || e.clave}) · ${num(e.filas)} ${e.filas === 1 ? 'fila' : 'filas'}${abiertas.has(e.codigo.replace(/^0+/, '')) ? ' · abierta en Sumied' : ''}` }))]} />
              )}
            </Caja>
            <div className="lab-pie">
              <div>
                <b>Todavía no se ha traído a nadie</b>
                <small>En el paso siguiente ves fila a fila qué va a pasar.</small>
              </div>
              <button type="button" className="lab-pie-atras" onClick={() => { setPaso('subir'); setLeido(null) }}>Cambiar de listado</button>
              <button type="button" className="lab-pie-sol" onClick={revisar} disabled={faltan.length > 0 || !!ocupado || (soloUna && !soloEmpresa)} data-prueba="listado-revisar">
                {soloUna && !soloEmpresa ? 'Elige la empresa' : `Revisar las ${num(soloUna ? empresas.find((e) => e.clave === soloEmpresa)?.filas ?? 0 : leido.filas.length)} filas`}
              </button>
            </div>
          </>
        )}

        {paso === 'revisar' && resumen && desglose && (
          <>
            <Caja prueba="listado-resumen">
              <CifraBarra texto={`${resumen.filas === 1 ? 'fila' : 'filas'} en el listado${empresasEnviadas ? `, de ${num(empresasEnviadas)} ${empresasEnviadas === 1 ? 'empresa' : 'empresas'}` : ''}`}
                partes={partes} elegida={estadoFiltro === 'todos' || estadoFiltro === 'con_aviso' ? null : estadoFiltro}
                alElegir={(id) => { setEstadoFiltro((id ?? 'todos') as typeof estadoFiltro); setTope(500) }} />
              <div className="lab-traer-fila">
                <p className="lab-gris" data-prueba="listado-suma">{desglose.grupos.map((g) => num(g.n)).join(' + ')} = {num(desglose.total)}. Cada fila cae en un solo grupo; pulsa uno para ver sus filas.</p>
                <button type="button" className="lab-enlace" onClick={() => setPaso('columnas')}><ArrowLeft size={16} aria-hidden="true" />Cambiar columnas</button>
              </div>
              {(sinContrato !== null || sinAfiliacion !== null) && (
                <p className="lab-gris" data-prueba="listado-notas">
                  De esas filas{sinContrato !== null ? `, ${num(sinContrato)} no traen contrato` : ''}{sinAfiliacion !== null ? `${sinContrato !== null ? ' y ' : ', '}${num(sinAfiliacion)} no traen número de afiliación` : ''}.
                  {' '}El listado no dice quién es autónomo: las que no traen ni contrato ni afiliación se apartan hasta que elijas.
                </p>
              )}
            </Caja>

            {(porDecidirIds.length > 0 || traerlasIds.length > 0 || resumen.centros_sin_casar.length > 0 || resumen.ya_no_vienen.length > 0) && (
              <div className="lab-traer-dos">
                {(porDecidirIds.length > 0 || traerlasIds.length > 0) && (
                  <Caja className="lab-por-decidir" prueba="listado-por-decidir"
                    titulo={`Sin contrato ni afiliación: ${num(porDecidirIds.length + traerlasIds.length)}. ¿Los traemos?`}
                    apoyo="Pueden ser autónomos, administradores u otras personas que no son trabajadores. No se traen salvo que lo elijas. Para saberlo, saca el listado otra vez en Cegid con «Autónomos» en «Excluir autónomos» y súbelo: quien no salga ahí es autónomo.">
                    <div className="lab-traer-fila">
                      {porDecidirIds.length > 0 && <Boton variante="principal" onClick={() => decidir(porDecidirIds, true)} disabled={!!ocupado} data-prueba="listado-traer-todas-sin">{porDecidirIds.length === 1 ? 'Traerla como ficha' : `Traer las ${num(porDecidirIds.length)} como fichas`}</Boton>}
                      {traerlasIds.length > 0 && <Boton variante="secundario" onClick={() => decidir(traerlasIds, false)} disabled={!!ocupado} data-prueba="listado-apartar-todas-sin">{traerlasIds.length === 1 ? 'Apartar la que se trae' : `Apartar las ${num(traerlasIds.length)} que se traen`}</Boton>}
                    </div>
                    <p className="lab-gris">Ahora: {num(porDecidirIds.length)} {porDecidirIds.length === 1 ? 'apartada' : 'apartadas'} y {num(traerlasIds.length)} que se {traerlasIds.length === 1 ? 'trae' : 'traen'}. También se elige fila a fila en la lista de abajo.</p>
                  </Caja>
                )}
                {(resumen.centros_sin_casar.length > 0 || resumen.ya_no_vienen.length > 0) && (
                  <Caja titulo="También hemos visto">
                    {resumen.centros_sin_casar.length > 0 && (
                      <div data-prueba="listado-centros">
                        <p><b>{num(resumen.centros_sin_casar.length)} {resumen.centros_sin_casar.length === 1 ? 'centro sin casar' : 'centros sin casar'}.</b> <span className="lab-gris">Elige su local y se vuelve a mirar. Sin elegir, esas personas entran sin centro.</span></p>
                        <ul className="lab-centros">
                          {resumen.centros_sin_casar.map((c) => (
                            <li key={`${c.company_id}-${c.centro}`}>
                              <span><b>{c.centro}</b><small>{num(c.filas)} {c.filas === 1 ? 'fila' : 'filas'}</small></span>
                              {c.company_id ? (
                                <Selector valor="" aria-label={`Local para ${c.centro}`}
                                  alCambiar={(loc) => { if (loc && lote) { setError(''); centroDeLote(lote, c.company_id!, c.centro, loc).then(volverAMirar).catch((e: Error) => setError(e.message)) } }}
                                  opciones={[{ valor: '', texto: 'Elige el local…' }, ...locales.filter((l) => l.empresa === c.company_id).map((l) => ({ valor: l.id, texto: l.nombre }))]} />
                              ) : <span className="lab-gris">Cuando su empresa esté en Sumied</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {resumen.ya_no_vienen.length > 0 && (
                      <div data-prueba="listado-ya-no-vienen">
                        <p><b>{num(resumen.ya_no_vienen.length)} {resumen.ya_no_vienen.length === 1 ? 'persona está en Sumied y no viene' : 'personas están en Sumied y no vienen'}.</b> <span className="lab-gris">No se toca a nadie. Si no vienen es porque ya no están de alta en Cegid, o porque falta su fila.</span></p>
                        <p>{resumen.ya_no_vienen.map((y) => y.nombre).join(' · ')}</p>
                      </div>
                    )}
                  </Caja>
                )}
              </div>
            )}

            <Caja>
              <div className="lab-traer-fila">
                <h2 className="lab-traer-h2">{vistas.length === ensayadas.length ? `Las ${num(ensayadas.length)} filas` : `${num(vistas.length)} de ${num(ensayadas.length)} filas`}</h2>
                <button type="button" className="lab-filtro" aria-pressed={estadoFiltro === 'con_aviso'} data-prueba="listado-filtro-aviso"
                  onClick={() => { setEstadoFiltro(estadoFiltro === 'con_aviso' ? 'todos' : 'con_aviso'); setTope(500) }}>Con algún aviso</button>
                {estadoFiltro !== 'todos' && <button type="button" className="lab-enlace" onClick={() => setEstadoFiltro('todos')}>Ver todas</button>}
                <input className="s-control" type="search" placeholder="Buscar persona, empresa o código" value={buscar} aria-label="Buscar en las filas"
                  onChange={(e) => { setBuscar(e.target.value); setTope(500) }} data-prueba="listado-buscar" />
              </div>
              <div className="lab-tabla-rollo">
                <table className="lab-tabla" data-prueba="listado-filas">
                  <thead><tr><th scope="col">Trabajador</th><th scope="col" className="lab-ancho">Empresa</th><th scope="col" className="lab-ancho">Fila y código</th><th scope="col">Qué pasa</th></tr></thead>
                  <tbody>
                    {vistas.slice(0, tope).map((f) => {
                      const q = quien(f.fila_n)
                      const e = f.accion ? ESTADO[f.accion] : null
                      const empresa = q.nombreEmpresa || q.empresa
                      return (
                        <tr key={f.id} data-prueba="listado-fila" data-estado={f.accion ?? ''}>
                          <td>
                            <div className="lab-persona">
                              <Avatar nombre={q.persona} />
                              <span><b>{q.persona}</b><small className="lab-estrecho">{empresa} · fila {f.fila_n}{q.codigo ? ` · ${q.codigo}` : ''}</small></span>
                            </div>
                          </td>
                          <td className="lab-ancho">{empresa}{q.nombreEmpresa && q.empresa ? <span className="lab-gris"> · {q.empresa}</span> : null}</td>
                          <td className="lab-ancho lab-gris">{f.fila_n}{q.codigo ? ` · ${q.codigo}` : ''}</td>
                          <td>
                            <div className="lab-que">
                              {estaPorDecidir(f, sinCyA)
                                ? <><span className="lab-chip" data-tono="falta">Por decidir</span><Boton variante="secundario" onClick={() => decidir([f.id], true)} disabled={!!ocupado} data-prueba="listado-fila-traer">Traer</Boton></>
                                : e && <span className="lab-chip" data-tono={e.tono}>{e.texto}</span>}
                              {sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa' && <Boton variante="secundario" onClick={() => decidir([f.id], false)} disabled={!!ocupado} data-prueba="listado-fila-apartar">Apartar</Boton>}
                              {f.diferencias > 0 && <span className="lab-gris">{f.diferencias} {f.diferencias === 1 ? 'diferencia' : 'diferencias'} con Sumied</span>}
                            </div>
                            {f.mensajes.length > 0 && <small className="lab-gris">{f.mensajes.join(' ')}</small>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {vistas.length > tope && <p><Boton variante="secundario" onClick={() => setTope((t) => t + 500)}>Mostrar las siguientes 500 ({num(vistas.length - tope)} más)</Boton></p>}
            </Caja>

            <div className="lab-pie">
              <div>
                {confirmando ? (
                  <p role="alert" data-prueba="listado-confirmar">
                    Se van a crear {num(desglose.crear)} fichas en {num(resumen.empresas.crear)} {resumen.empresas.crear === 1 ? 'empresa' : 'empresas'} y completar {num(desglose.completar)}.{porDecidirIds.length > 0 ? ` Quedan fuera ${num(porDecidirIds.length)} sin contrato ni afiliación.` : ''} Pulsa otra vez para traer.
                  </p>
                ) : <b>Se {desglose.crear === 1 ? 'crea 1 ficha' : `crean ${num(desglose.crear)} fichas`} y se {desglose.completar === 1 ? 'completa 1' : `completan ${num(desglose.completar)}`}</b>}
                <small>Nadie recibe usuario, acceso, correo ni curso. Se puede deshacer.</small>
                {avisoDeAhora}
              </div>
              {traidas && <button type="button" className="lab-pie-atras" onClick={() => setPaso('hecho')}>Volver a lo traído</button>}
              <button type="button" className="lab-pie-sol" onClick={traer} disabled={!!ocupado || (desglose.crear + desglose.completar === 0)} data-prueba="listado-traer">
                {confirmando ? `Sí, traer: ${textoDeTraer(desglose)}` : `Traer: ${textoDeTraer(desglose)}`}
              </button>
            </div>
          </>
        )}

        {paso === 'hecho' && traidas && (
          <Caja prueba="listado-hecho">
            <div className="lab-traer-fila">
              {nuevas.length > 0 && <div className="lab-caras" aria-hidden="true">{nuevas.map((f) => <Avatar key={f.id} nombre={quien(f.fila_n).persona} />)}</div>}
              <h2 className="lab-traer-h2">Ya está en Sumied</h2>
            </div>
            <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="listado-traidas">{textoDeTraidas(traidas)}</p>
            <div className="lab-tres">
              {traidas.esperan > 0 && (
                <div>
                  <b>{num(traidas.esperan)} {traidas.esperan === 1 ? 'fila espera' : 'filas esperan'}</b>
                  <span>Su empresa aún no está en Sumied. Cuando esté, sube otra vez este listado y entran.</span>
                  {asesoria && <Link className="s-boton s-boton-secundario" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'empresas' })}>Ver las empresas</Link>}
                </div>
              )}
              {traidas.dudas > 0 && (
                <div>
                  <b>{num(traidas.dudas)} con dudas</b>
                  <span>No se han traído. Mira qué pasa con cada una.</span>
                  <Boton variante="secundario" onClick={() => { setEstadoFiltro('duda'); setPaso('revisar'); void volverAMirar() }}>Verlas</Boton>
                </div>
              )}
              <div>
                <b>¿No era esto?</b>
                <span>Se quita lo que acaba de entrar y todo queda como estaba. Las fichas salen en el Equipo de cada empresa; nadie tiene usuario, acceso, correo ni curso.</span>
                <Boton variante="secundario" onClick={deshacer} disabled={!!ocupado} data-prueba="listado-deshacer">Deshacer</Boton>
              </div>
            </div>
            <p><Link className="lab-pie-sol" to={rutaConta(CONTA.rutas.laboral)}>Ver el equipo</Link></p>
          </Caja>
        )}

        {deshecho && (
          <Caja titulo="Deshecho" prueba="listado-deshecho">
            <p className="s-aviso-lista" data-tono={deshecho.sin_deshacer.length ? 'duda' : 'seguro'} role="status">
              Quitadas {num(deshecho.borradas)} {deshecho.borradas === 1 ? 'ficha' : 'fichas'}; devueltos {num(deshecho.devueltos)} {deshecho.devueltos === 1 ? 'dato' : 'datos'} a como estaban.
              {deshecho.sin_deshacer.length > 0 && ` No se ha podido deshacer ${num(deshecho.sin_deshacer.length)}: ${deshecho.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}.`}
            </p>
            <p><Boton variante="secundario" onClick={() => { setPaso('subir'); setLeido(null); setDeshecho(null) }}>Subir otro listado</Boton></p>
          </Caja>
        )}
      </div>
    </PantallaLaboral>
  )
}

const textoDeTraer = (d: { crear: number; completar: number }) => {
  const p = [d.crear ? `crear ${num(d.crear)} ${d.crear === 1 ? 'ficha' : 'fichas'}` : '', d.completar ? `completar ${num(d.completar)}` : ''].filter(Boolean)
  return p.join(' y ') || 'nada'
}
