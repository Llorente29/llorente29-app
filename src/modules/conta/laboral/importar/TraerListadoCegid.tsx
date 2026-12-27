// src/modules/conta/laboral/importar/TraerListadoCegid.tsx
//
// LAB3c · Laboral › Traer de Cegid › «Un listado de Cegid», en cuatro pasos:
//   1. Subir el listado (Excel o CSV; se lee en el navegador).
//   2. Qué es cada columna (propuesto por el nombre; lo recuerda por cabeceras).
//   3. Revisar: UNA cifra («199 filas») y su desglose, que suma esas filas. Todas las filas a la vista.
//   4. Traer: el botón dice cuántas. Al acabar, lo hecho con números, y «Deshacer».
// No se da usuario, acceso, correo ni curso a nadie. Todo lo escribe lab_listado_aplicar (LAB3b).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '@/context/AppContext'
import { Boton, Chip, Selector, Tarjeta } from '@/modules/conta/diseno'
import { leerEmpresasConCodigo } from '@/modules/conta/despacho/api'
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
  { id: 'subir', texto: '1 · Subir' }, { id: 'columnas', texto: '2 · Qué es cada columna' },
  { id: 'revisar', texto: '3 · Revisar' }, { id: 'hecho', texto: '4 · Traer' },
]

const ESTADO: Record<EstadoFila, { texto: string; tono: 'seguro' | 'duda' | 'falta' | 'neutro' }> = {
  crear: { texto: 'Se crea', tono: 'seguro' }, completar: { texto: 'Se completa', tono: 'seguro' },
  igual: { texto: 'Igual', tono: 'neutro' }, espera_empresa: { texto: 'Espera a su empresa', tono: 'duda' },
  duda: { texto: 'Con dudas', tono: 'falta' }, ignorar: { texto: 'Apartada', tono: 'neutro' },
}

export default function TraerListadoCegid() {
  const { activeAccountId, locations } = useApp()
  const [paso, setPaso] = useState<Paso>('subir')
  const [leido, setLeido] = useState<ListadoLeido | null>(null)
  const [nombre, setNombre] = useState('')
  const [huella, setHuella] = useState('')
  const [lote0, setLote0] = useState<LoteAbierto | null>(null)
  const [mapeo, setMapeo] = useState<Record<string, string>>({})
  const [soloEmpresa, setSoloEmpresa] = useState('')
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
      setSoloEmpresa(''); setResumen(null); setTraidas(null); setDeshecho(null); setConfirmando(false)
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
  const cCodigo = columnaDe('trabajador_codigo')
  const quien = (fila: number) => {
    const d = porFila.get(fila) ?? {}
    return { empresa: (cEmpresa && d[cEmpresa]) || '', persona: (cNombre && d[cNombre]) || '', codigo: (cCodigo && d[cCodigo]) || '' }
  }
  const sinCyA = useMemo(() => filasSinContratoNiAfiliacion(filasEnviadas, columnaDe('contrato_codigo'), columnaDe('naf')), [filasEnviadas, columnaDe])
  const vistas = useMemo(() => filtrarFilas(ensayadas, estadoFiltro, buscar, (n) => { const q = quien(n); return `${q.empresa} ${q.codigo} ${q.persona}` }, sinCyA),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensayadas, estadoFiltro, buscar, porFila, cEmpresa, cNombre, cCodigo, sinCyA])
  const porDecidirIds = useMemo(() => ensayadas.filter((f) => estaPorDecidir(f, sinCyA)).map((f) => f.id), [ensayadas, sinCyA])
  const traerlasIds = useMemo(() => ensayadas.filter((f) => sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa').map((f) => f.id), [ensayadas, sinCyA])
  const sinContrato = useMemo(() => { const c = columnaDe('contrato_codigo'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const sinAfiliacion = useMemo(() => { const c = columnaDe('naf'); return c ? filasEnviadas.filter((f) => !f.datos[c]).length : null }, [filasEnviadas, columnaDe])
  const desglose = resumen ? desgloseDelEnsayo(resumen, porDecidirIds.length) : null
  const locales = useMemo(() => locations.map((l) => ({ id: l.id, nombre: l.name, empresa: l.companyId ?? null })), [locations])

  return (
    <div data-prueba="listado-cegid">
      <nav className="s-apoyo" aria-label="Pasos" data-prueba="listado-pasos" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {PASOS.map((p) => <span key={p.id} aria-current={p.id === paso ? 'step' : undefined} style={{ fontWeight: p.id === paso ? 600 : 400 }}>{p.texto}</span>)}
      </nav>
      {ocupado && <p className="s-apoyo" role="status" data-prueba="listado-ocupado">{ocupado}</p>}
      {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="listado-error">{error}</p>}

      {paso === 'subir' && (
        <Tarjeta titulo="Sube el listado de trabajadores" nivel={3}
          apoyo="En Cegid: Listado de trabajadores, con todas las empresas, «Incluir autónomos» y los datos que quieras traer; pulsa el botón XLS. El fichero se lee en este navegador; a Sumied van solo las filas, y las ve el administrador. Un PDF no vale.">
          <label className="s-campo"><span className="s-campo-etiqueta">Listado (.xls, .xlsx o .csv)</span>
            <input className="s-control" type="file" accept=".xls,.xlsx,.csv,.txt" disabled={!!ocupado} data-prueba="listado-fichero"
              onChange={(e) => { void subir(e.target.files?.[0] ?? null); e.target.value = '' }} />
          </label>
        </Tarjeta>
      )}

      {paso === 'columnas' && leido && (
        <Tarjeta titulo={`Qué es cada columna · ${num(leido.filas.length)} filas`} nivel={3}
          apoyo={`${lote0?.recordado ? 'Se ha puesto lo que elegiste la última vez con estas mismas columnas. ' : 'Propuesto por el nombre de cada columna. '}Una columna sin asignar se guarda igual, pero no se usa. ${leido.avisos.join(' ')}`}
          accion={<Boton variante="principal" onClick={revisar} disabled={faltan.length > 0 || !!ocupado} data-prueba="listado-revisar">Revisar el listado</Boton>}>
          {faltan.length > 0 && <p className="s-aviso-lista" data-tono="duda" role="status" data-prueba="listado-faltan">Falta decir: {faltan.map((f) => f.texto).join(' · ')}.</p>}
          <div style={{ overflowX: 'auto' }}>
            <table className="s-tabla" data-prueba="listado-columnas">
              <thead><tr><th>Columna del listado</th><th>Ejemplos</th><th>Qué es</th></tr></thead>
              <tbody>
                {leido.columnas.map((c) => (
                  <tr key={c} data-prueba="listado-columna">
                    <td>{c}</td>
                    <td>{leido.ejemplos[c].join(' · ') || <span className="s-apoyo">vacía</span>}</td>
                    <td>
                      <Selector valor={mapeo[c] ?? ''} alCambiar={(v) => asignar(c, v)} aria-label={`Qué es la columna ${c}`}
                        opciones={[{ valor: '', texto: 'Sin asignar' }, ...datos.map((d) => ({ valor: d.dato, texto: d.nombre }))]} />
                      {!mapeo[c] && <Chip tono="neutro">Sin asignar</Chip>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="s-campo" style={{ marginTop: 12 }}><span className="s-campo-etiqueta">Traer</span>
            <Selector valor={soloEmpresa} alCambiar={setSoloEmpresa} data-prueba="listado-solo-empresa"
              opciones={[{ valor: '', texto: `Todas las empresas del listado${empresas.length ? ` (${num(empresas.length)})` : ''}` },
                ...empresas.map((e) => ({ valor: e.clave, texto: `Solo ${e.nombre || `la empresa ${e.clave}`} (${e.codigo || e.clave}) · ${num(e.filas)} ${e.filas === 1 ? 'fila' : 'filas'}${abiertas.has(e.codigo.replace(/^0+/, '')) ? ' · abierta en Sumied' : ''}` }))]} />
            <span className="s-apoyo">La primera vez, mejor una sola empresa pequeña y ya abierta en Sumied.</span>
          </label>
          <p style={{ marginTop: 8 }}><Boton variante="secundario" onClick={() => { setPaso('subir'); setLeido(null) }}>Cambiar de listado</Boton></p>
        </Tarjeta>
      )}

      {paso === 'revisar' && resumen && desglose && (
        <>
          <Tarjeta titulo={`${num(resumen.filas)} ${resumen.filas === 1 ? 'fila' : 'filas'}`} nivel={3} data-prueba="listado-resumen"
            apoyo="Cada fila cae en un solo grupo; los grupos suman las filas. Revisa los que no sean «Se crea» o «Igual» antes de traer."
            accion={<Boton variante="principal" icono="subir" onClick={traer} disabled={!!ocupado || (desglose.crear + desglose.completar === 0)} data-prueba="listado-traer">
              {confirmando ? `Sí, traer: ${textoDeTraer(desglose)}` : `Traer: ${textoDeTraer(desglose)}`}</Boton>}>
            <ul className="s-importar-lotes" data-prueba="listado-desglose">
              {desglose.grupos.map((g) => <li key={g.estado}><b>{num(g.n)}</b> {g.texto}</li>)}
            </ul>
            <p className="s-apoyo" data-prueba="listado-suma">{desglose.grupos.map((g) => num(g.n)).join(' + ')} = {num(desglose.total)}</p>
            {(sinContrato !== null || sinAfiliacion !== null) && (
              <p className="s-apoyo" data-prueba="listado-notas">
                De esas filas{sinContrato !== null ? `, ${num(sinContrato)} no traen contrato` : ''}{sinAfiliacion !== null ? `${sinContrato !== null ? ' y ' : ', '}${num(sinAfiliacion)} no traen número de afiliación` : ''}.
                {' '}El listado no dice quién es autónomo: las que no traen ni contrato ni afiliación se apartan hasta que elijas.
              </p>
            )}
            {confirmando && (
              <p className="s-aviso-lista" data-tono="duda" role="alert" data-prueba="listado-confirmar">
                Se van a crear {num(desglose.crear)} fichas en {num(resumen.empresas.crear)} {resumen.empresas.crear === 1 ? 'empresa' : 'empresas'} y completar {num(desglose.completar)}.{porDecidirIds.length > 0 ? ` Quedan fuera ${num(porDecidirIds.length)} sin contrato ni afiliación.` : ''} Nadie recibe usuario, acceso, correo ni curso. Pulsa otra vez para traer; se puede deshacer.
              </p>
            )}
          </Tarjeta>

          {(porDecidirIds.length > 0 || traerlasIds.length > 0) && (
            <Tarjeta titulo={`Sin contrato ni afiliación · ${num(porDecidirIds.length + traerlasIds.length)}`} nivel={3} data-prueba="listado-por-decidir"
              apoyo="Pueden ser autónomos, administradores u otras personas que no son trabajadores. Para no ensuciar el número de trabajadores, no se traen salvo que lo elijas. Para saberlo, saca el listado otra vez en Cegid con «Autónomos» en «Excluir autónomos» y súbelo: quien no salga ahí es autónomo.">
              <p>
                {porDecidirIds.length > 0 && <Boton variante="secundario" onClick={() => decidir(porDecidirIds, true)} disabled={!!ocupado} data-prueba="listado-traer-todas-sin">Traer las {num(porDecidirIds.length)} como fichas</Boton>}
                {' '}
                {traerlasIds.length > 0 && <Boton variante="secundario" onClick={() => decidir(traerlasIds, false)} disabled={!!ocupado} data-prueba="listado-apartar-todas-sin">Apartar las {num(traerlasIds.length)} que se traen</Boton>}
              </p>
              <p className="s-apoyo">Ahora: {num(porDecidirIds.length)} apartadas y {num(traerlasIds.length)} que se traen. También se elige fila a fila en la tabla de abajo.</p>
            </Tarjeta>
          )}

          {resumen.centros_sin_casar.length > 0 && (
            <Tarjeta titulo={`Centros de Cegid sin local en Sumied · ${num(resumen.centros_sin_casar.length)}`} nivel={3}
              apoyo="Elige el local de cada uno y se vuelve a mirar. Sin elegir, esas personas entran sin centro.">
              <table className="s-tabla" data-prueba="listado-centros">
                <thead><tr><th>Centro en Cegid</th><th>Filas</th><th>Local en Sumied</th></tr></thead>
                <tbody>
                  {resumen.centros_sin_casar.map((c) => (
                    <tr key={`${c.company_id}-${c.centro}`}>
                      <td>{c.centro}</td><td>{num(c.filas)}</td>
                      <td>
                        {c.company_id ? (
                          <Selector valor="" aria-label={`Local para ${c.centro}`}
                            alCambiar={(loc) => { if (loc && lote) { setError(''); centroDeLote(lote, c.company_id!, c.centro, loc).then(volverAMirar).catch((e: Error) => setError(e.message)) } }}
                            opciones={[{ valor: '', texto: 'Elige el local…' }, ...locales.filter((l) => l.empresa === c.company_id).map((l) => ({ valor: l.id, texto: l.nombre }))]} />
                        ) : <span className="s-apoyo">Cuando su empresa esté en Sumied</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tarjeta>
          )}

          {resumen.ya_no_vienen.length > 0 && (
            <Tarjeta titulo={`Están en Sumied y no vienen en el listado · ${num(resumen.ya_no_vienen.length)}`} nivel={3}
              apoyo="No se toca a nadie: es solo para que lo sepas. Si no vienen es porque ya no están de alta en Cegid, o porque falta su fila.">
              <p data-prueba="listado-ya-no-vienen">{resumen.ya_no_vienen.map((y) => y.nombre).join(' · ')}</p>
            </Tarjeta>
          )}

          <Tarjeta titulo={`Todas las filas · ${num(vistas.length)}${vistas.length !== ensayadas.length ? ` de ${num(ensayadas.length)}` : ''}`} nivel={3}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <Selector valor={estadoFiltro} alCambiar={(v) => { setEstadoFiltro(v as typeof estadoFiltro); setTope(500) }} aria-label="Filtrar por estado" data-prueba="listado-filtro-estado"
                opciones={[{ valor: 'todos', texto: 'Todas' }, ...desglose.grupos.map((g) => ({ valor: g.estado, texto: `${g.texto} (${num(g.n)})` })), { valor: 'con_aviso', texto: 'Con algún aviso' }]} />
              <input className="s-control" type="search" placeholder="Empresa, código o nombre" value={buscar} aria-label="Buscar en las filas"
                onChange={(e) => { setBuscar(e.target.value); setTope(500) }} data-prueba="listado-buscar" />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="s-tabla" data-prueba="listado-filas">
                <thead><tr><th>Fila</th><th>Empresa</th><th>Código</th><th>Trabajador</th><th>Qué pasa</th><th>Avisos</th></tr></thead>
                <tbody>
                  {vistas.slice(0, tope).map((f) => {
                    const q = quien(f.fila_n)
                    const e = f.accion ? ESTADO[f.accion] : null
                    return (
                      <tr key={f.id} data-prueba="listado-fila" data-estado={f.accion ?? ''}>
                        <td className="s-num">{f.fila_n}</td><td>{q.empresa}</td><td>{q.codigo}</td><td>{q.persona}</td>
                        <td>{sinCyA.has(f.fila_n) && f.accion === 'ignorar' && estaPorDecidir(f, sinCyA)
                          ? <><Chip tono="duda">Por decidir</Chip> <Boton variante="secundario" onClick={() => decidir([f.id], true)} disabled={!!ocupado} data-prueba="listado-fila-traer">Traer</Boton></>
                          : e && <Chip tono={e.tono}>{e.texto}</Chip>}
                          {sinCyA.has(f.fila_n) && f.accion !== 'ignorar' && f.accion !== 'espera_empresa' && <Boton variante="secundario" onClick={() => decidir([f.id], false)} disabled={!!ocupado} data-prueba="listado-fila-apartar">Apartar</Boton>}{f.diferencias > 0 && <span className="s-apoyo"> · {f.diferencias} {f.diferencias === 1 ? 'diferencia' : 'diferencias'} con Sumied</span>}</td>
                        <td>{f.mensajes.join(' ')}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {vistas.length > tope && <p><Boton variante="secundario" onClick={() => setTope((t) => t + 500)}>Mostrar las siguientes 500 ({num(vistas.length - tope)} más)</Boton></p>}
          </Tarjeta>
          <p><Boton variante="secundario" onClick={() => setPaso('columnas')}>Volver a las columnas</Boton></p>
        </>
      )}

      {paso === 'hecho' && traidas && (
        <Tarjeta titulo="Traído" nivel={3} data-prueba="listado-hecho"
          accion={<Boton variante="secundario" onClick={deshacer} disabled={!!ocupado} data-prueba="listado-deshacer">Deshacer</Boton>}>
          <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="listado-traidas">{textoDeTraidas(traidas)}</p>
          <p className="s-apoyo">Las fichas salen en Todas las empresas y en el Equipo de cada empresa. Nadie tiene usuario, acceso, correo ni curso.</p>
        </Tarjeta>
      )}

      {deshecho && (
        <Tarjeta titulo="Deshecho" nivel={3} data-prueba="listado-deshecho">
          <p className="s-aviso-lista" data-tono={deshecho.sin_deshacer.length ? 'duda' : 'seguro'} role="status">
            Quitadas {num(deshecho.borradas)} {deshecho.borradas === 1 ? 'ficha' : 'fichas'}; devueltos {num(deshecho.devueltos)} {deshecho.devueltos === 1 ? 'dato' : 'datos'} a como estaban.
            {deshecho.sin_deshacer.length > 0 && ` No se ha podido deshacer ${num(deshecho.sin_deshacer.length)}: ${deshecho.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}.`}
          </p>
        </Tarjeta>
      )}
    </div>
  )
}

const textoDeTraer = (d: { crear: number; completar: number }) => {
  const p = [d.crear ? `crear ${num(d.crear)} ${d.crear === 1 ? 'ficha' : 'fichas'}` : '', d.completar ? `completar ${num(d.completar)}` : ''].filter(Boolean)
  return p.join(' y ') || 'nada'
}
