// src/modules/conta/despacho/SemaforoPage.tsx
//
// SEM1b · Despacho › Empresas › «Semáforo de autónomos» (/conta/despacho/semaforo-autonomos). SEM1_especificacion.md §6.
// Dice, de cada autónomo de la lista, qué situaciones usa que Sumied aún no hace y quién puede pasar ya. Las reglas viven en
// semaforo.ts (puras). Regla 7: la lista se ORDENA (rojo, ámbar, verde), no se filtra; los quitados siguen a la vista.
// Regla 8: cada botón confirma con contenido. El semáforo nunca escribe en ERP10 (solo lee) ni da de alta a nadie.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { clasesBoton } from '@/modules/conta/diseno/valores'
import { Dialogo } from '@/modules/conta/proveedor/piezas'
import * as api from '@/modules/conta/despacho/api'
import { leerListaErp10 } from '@/modules/conta/services/erp10ListaService'
import {
  ambarMarcables, calcular, codigosALeer, diasDesde, fraseDelResumen, loQueHaceFalta, NOMBRE_SITUACION, preseleccion, resumen, separarCodigos, textoDeActividad, textoDeAnadir, textoDeLectura,
  type Estado, type FilaAutonomo, type FilaCalculada, type SituacionMarcable,
} from '@/modules/conta/despacho/semaforo'
import { PorConfirmarSeccion } from '@/modules/conta/despacho/PorConfirmarSeccion'
import { AltaBloque } from '@/modules/conta/despacho/AltaBloque'
import './semaforo.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const fecha = (iso: string) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' }).format(new Date(iso))
const hace = (iso: string | null, hoy: Date) => { const d = diasDesde(iso, hoy); return d === null ? 'nunca' : d === 0 ? 'hoy' : `hace ${d} día${d === 1 ? '' : 's'}` }
const nombreDe = (f: FilaAutonomo) => f.nombre ?? '(sin leer)'

export default function SemaforoPage() {
  const { accountId: cuenta, esAdmin } = useCuentaConta()
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<Aviso>(null)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [leyendo, setLeyendo] = useState<string | null>(null)
  const [pegar, setPegar] = useState(false)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [quienes, setQuienes] = useState<string[] | null>(null)
  const [sinConexion, setSinConexion] = useState(false)
  const [buscar, setBuscar] = useState('')
  const hoy = useMemo(() => new Date(), [])

  const lista = useQuery({ queryKey: ['sem-lista', cuenta], queryFn: () => api.leerLista(cuenta!), enabled: !!cuenta })
  const marcas = useQuery({ queryKey: ['sem-marcas', cuenta], queryFn: () => api.leerMarcas(cuenta!), enabled: !!cuenta })
  const empresas = useQuery({ queryKey: ['sem-empresas', cuenta], queryFn: () => api.leerEmpresasConCodigo(cuenta!), enabled: !!cuenta })
  const nombres = useQuery({ queryKey: ['sem-nombres', cuenta], queryFn: () => api.leerNombres(cuenta!), enabled: !!cuenta })
  const conexion = useQuery({ queryKey: ['sem-conexion', cuenta], queryFn: () => api.hayConexionErp10(cuenta!), enabled: !!cuenta })
  const fichas = useQuery({ queryKey: ['sem-fichas', cuenta], queryFn: () => api.leerFichasImpuestos(cuenta!), enabled: !!cuenta })
  const recargar = () => Promise.all(['sem-lista', 'sem-marcas', 'sem-empresas', 'sem-fichas'].map((k) => qc.invalidateQueries({ queryKey: [k, cuenta] })))

  const quien = (id: string | null) => (id && nombres.data?.[id]) || 'una persona del despacho'
  const calc = useMemo(
    () => {
      const sin = new Set(empresas.data?.sinServicios ?? [])
      return calcular((lista.data ?? []).map((f) => ({ ...f, sinServicios: sin.has(f.codigo) })), marcas.data ?? [], new Set(empresas.data?.enSumied ?? []), hoy, quien)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista.data, marcas.data, empresas.data, nombres.data, hoy],
  )
  const res = resumen(calc.activos, calc.sinLibros.length)
  const falta = loQueHaceFalta(calc.activos)
  const propuestos = preseleccion(calc.activos)
  const porCodigo = new Map(calc.activos.map((x) => [x.fila.codigo, x]))

  const fallo = (e: unknown) => setAviso({ tono: 'mal', texto: msg(e) })
  const anadir = useMutation({
    mutationFn: (codigos: string[]) => api.anadir(cuenta!, codigos),
    onSuccess: async (r) => { await recargar(); setPegar(false); setAviso({ tono: 'bien', texto: textoDeAnadir(r) }) }, onError: fallo,
  })
  // «Traer»: primero lee la lista de empresas de ERP10 (si hay conexión y es quien administra) y luego añade los autónomos de ella.
  const traer = useMutation({
    mutationFn: async () => {
      let previo = ''
      if (esAdmin && conexion.data) {
        try { await leerListaErp10(cuenta!) } catch (e) { previo = `No se ha podido leer la lista de ERP10 (${msg(e)}); se usa la ya guardada. ` }
      }
      return { r: await api.desdeLista(cuenta!), previo }
    },
    onSuccess: async ({ r, previo }) => { await recargar(); setAviso({ tono: 'bien', texto: previo + textoDeAnadir(r) }) }, onError: fallo,
  })
  const quitar = useMutation({
    mutationFn: async (codigos: string[]) => { for (const c of codigos) await api.quitar(cuenta!, c); return codigos },
    onSuccess: async (c) => { await recargar(); setMarcados(new Set()); setAviso({ tono: 'bien', texto: `Quitados ${c.length}: ${c.join(', ')}. Siguen abajo, en «Quitados»` }) }, onError: fallo,
  })

  async function leer() {
    const codigos = codigosALeer(calc.activos, marcados)
    if (!codigos.length) { setAviso({ tono: 'mal', texto: 'No hay códigos que leer: añade alguno primero.' }); return }
    setAviso(null)
    const todos: api.ResultadoLectura[] = []
    let seguidosMal = 0
    let ultimoError: string | null = null
    const hechos = new Set<string>()
    for (let i = 0; i < codigos.length; i += 2) {
      const tanda = codigos.slice(i, i + 2)
      setLeyendo(`Leyendo ${Math.min(i + 2, codigos.length)} de ${codigos.length}`)
      // Cada 20, las cifras de la pantalla se ponen al día: se ve que lo leído queda guardado.
      if (i && i % 20 === 0) await recargar()
      let r = await api.leerDeErp10(cuenta!, tanda)
      // Un corte de la red o de ERP10 sin ninguna respuesta: una vez más, tras una pausa, antes de seguir con la siguiente tanda.
      if (!r.sinConexion && r.error && !r.resultados.length) { await new Promise((ok) => setTimeout(ok, 2000)); r = await api.leerDeErp10(cuenta!, tanda) }
      todos.push(...r.resultados)
      r.resultados.forEach((x) => hechos.add(x.codigo))
      if (r.sinConexion) { setSinConexion(true); setLeyendo(null); await recargar(); setAviso({ tono: 'mal', texto: r.error ?? 'Conecta ERP10 en Conectores.' }); return }
      if (r.error && !r.resultados.length) {
        ultimoError = r.error
        // Tres tandas seguidas sin respuesta: ERP10 no está contestando; se para y se dice cuántos quedan.
        if (++seguidosMal >= 3) break
      } else seguidosMal = 0
    }
    setLeyendo(null); await recargar()
    const quedan = codigos.filter((c) => !hechos.has(c)).length
    const cola = quedan ? ` Quedan ${quedan} sin leer${ultimoError ? ` (${ultimoError})` : ''}: pulsa «Leer de ERP10» otra vez y sigue donde lo dejó.` : ''
    setAviso({ tono: quedan || todos.some((x) => !x.bien) ? 'mal' : 'bien', texto: `${todos.length ? textoDeLectura(todos) : 'No se ha leído ninguno'}.${cola}` })
  }

  if (!cuenta) return <p className="s-sem-apoyo" style={{ padding: 24 }}>Cargando…</p>
  const sinCon = sinConexion || conexion.data === false
  const abiertoFila = abierto ? porCodigo.get(abierto) ?? null : null
  const hayLista = (empresas.data?.codigos ?? 0) > 0
  const q = buscar.trim().toLowerCase()
  const visibles = q ? calc.activos.filter((x) => x.fila.codigo.toLowerCase().includes(q) || nombreDe(x.fila).toLowerCase().includes(q)) : calc.activos
  const alternar = (c: string) => setMarcados((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n })

  return (
    <div className="s-sem cx">
      <header>
        <h1>Semáforo de autónomos</h1>
        <p className="s-sem-apoyo">
          De cada autónomo de ERP10: qué usa que Sumied aún no hace y quién puede pasar ya. Deciden los libros: si en ERP10 no hay ni una
          operación de una clase en el año en curso ni en el anterior, «no lo usa» sin preguntar; solo se pregunta (ámbar) cuando hay una
          señal o falta leer un año. Cada alta entra en prueba y el cuadre al céntimo con ERP10 para lo que se escape. Solo lee de ERP10; no escribe en ERP10. Dar de alta es el panel «Alta en bloque», con el OK de un administrador.
        </p>
      </header>

      {sinCon && (
        <p className="s-sem-aviso" data-tono="duda" role="status">
          Este despacho aún no tiene la conexión con ERP10. <Link to="/integraciones">Conecta ERP10 en Conectores</Link> para poder leer. La lista y las marcas siguen aquí.
        </p>
      )}
      {lista.isError && <p className="s-sem-aviso" data-tono="mal" role="alert">{msg(lista.error)}</p>}

      <p className="s-sem-resumen" data-testid="sem-resumen">
        {fraseDelResumen(res)}
      </p>

      {fichas.isError && <p className="s-sem-aviso" data-tono="mal" role="alert">{msg(fichas.error)}</p>}
      {lista.data && fichas.data && empresas.data && (
        <PorConfirmarSeccion filas={lista.data} fichas={fichas.data} empresaDeCodigo={empresas.data.empresaDeCodigo} marcas={marcas.data ?? []} hoy={hoy} quien={quien} alAbrir={setAbierto} />
      )}

      <div className="s-sem-barra">
        <button type="button" className={clasesBoton({ variante: 'principal' })} onClick={() => { setPegar(true); setAviso(null) }}>Añadir códigos</button>
        {(hayLista || conexion.data === true) && <button type="button" className={clasesBoton({})} disabled={traer.isPending} onClick={() => traer.mutate()}>Traer de la lista del despacho</button>}
        <button type="button" className={clasesBoton({ variante: 'principal' })} disabled={!!leyendo || !esAdmin || !calc.activos.length} onClick={leer}
          title={esAdmin ? undefined : 'Solo el administrador del despacho lee de ERP10.'}>
          {leyendo ?? (marcados.size ? `Leer de ERP10 (${marcados.size} marcado${marcados.size === 1 ? '' : 's'})` : 'Leer de ERP10')}
        </button>
        <button type="button" className={clasesBoton({})} disabled={!propuestos.length} onClick={() => setMarcados(new Set(propuestos))}>
          Marcar los {propuestos.length} propuestos
        </button>
        <button type="button" className={clasesBoton({})} disabled={!marcados.size || quitar.isPending} onClick={() => quitar.mutate([...marcados])}>
          Quitar{marcados.size ? ` (${marcados.size})` : ''}
        </button>
      </div>
      {aviso && <p className="s-sem-aviso" data-tono={aviso.tono} role={aviso.tono === 'bien' ? 'status' : 'alert'}>{aviso.texto}</p>}

      <section className="s-sem-caja" aria-label="Lo que hace falta">
        <h2>Lo que hace falta</h2>
        {falta.length === 0
          ? <p className="s-sem-apoyo">{res.total ? 'Ningún autónomo usa nada que Sumied no haga.' : 'Añade códigos y léelos de ERP10 para ver qué le falta todavía a Sumied.'}</p>
          : (
            <div className="s-sem-tabla-envoltura">
              <table className="s-sem-tabla">
                <thead><tr><th>Situación</th><th>Autónomos</th><th>Qué falta en Sumied</th></tr></thead>
                <tbody>
                  {falta.map((f) => (
                    <tr key={f.clave}>
                      <td>{f.nombre}</td>
                      <td>
                        <button type="button" className={clasesBoton({ variante: 'enlace' })} aria-expanded={quienes?.[0] === f.clave}
                          onClick={() => setQuienes(quienes?.[0] === f.clave ? null : [f.clave, ...f.autonomos.map((a) => `${a.codigo} · ${a.nombre ?? 'sin nombre (aún sin leer de ERP10)'}`)])}>
                          {f.autonomos.length} autónomo{f.autonomos.length === 1 ? '' : 's'}
                        </button>
                        {quienes?.[0] === f.clave && <span className="s-sem-apoyo"> {quienes.slice(1).join(' · ')}</span>}
                      </td>
                      <td>{f.cubre}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(() => {
                const filas = falta.reduce((s, f) => s + f.autonomos.length, 0)
                const distintos = new Set(falta.flatMap((f) => f.autonomos.map((a) => a.codigo))).size
                return filas === distintos ? null
                  : <p className="s-sem-apoyo">Las filas suman {filas} porque un mismo autónomo sale en cada situación que usa; son {distintos} autónomos distintos.</p>
              })()}
            </div>
          )}
      </section>

      {esAdmin && <AltaBloque cuenta={cuenta} activos={calc.activos} />}

      <section className="s-sem-caja" aria-label="Los autónomos">
        <h2>Los autónomos</h2>
        {lista.isLoading ? <p className="s-sem-apoyo">Cargando…</p> : calc.activos.length === 0
          ? <p className="s-sem-apoyo">Aún no hay ninguno. Pulsa «Añadir códigos» y pega los códigos de ERP10 («1, 22 78»).</p>
          : (
            <>
            <div className="cx-formulario">
              <input type="search" className="s-sem-campo" aria-label="Buscar autónomo por código o nombre" placeholder="Buscar por código de ERP10 o nombre"
                value={buscar} onChange={(e) => setBuscar(e.target.value)} />
              {q && <span className="cx-ayuda">{visibles.length} de {calc.activos.length}</span>}
            </div>
            <div className="s-sem-tabla-envoltura">
              <table className="s-sem-tabla">
                <thead><tr><th aria-label="Marcar" /><th>Puesto</th><th>Código</th><th>Nombre</th><th>Leído</th><th>Lo que mueve</th><th>¿Puede pasar?</th><th>Lo que pide atención</th><th>Resueltas</th></tr></thead>
                <tbody>
                  {visibles.map((x) => (
                    <FilaLista key={x.fila.codigo} x={x} propuesto={propuestos.includes(x.fila.codigo)} hoy={hoy} marcado={marcados.has(x.fila.codigo)} alMarcar={() => alternar(x.fila.codigo)} alAbrir={() => setAbierto(x.fila.codigo)} />
                  ))}
                </tbody>
              </table>
              {q && visibles.length === 0 && <p className="s-sem-apoyo">Ningún autónomo coincide con «{buscar.trim()}».</p>}
            </div>
            </>
          )}
      </section>

      {calc.sinLibros.length > 0 && (
        <section className="s-sem-caja" aria-label="Sin libros en ERP10">
          <details>
            <summary>Sin libros en ERP10 ({calc.sinLibros.length})</summary>
            <p className="s-sem-apoyo">ERP10 no tiene su contabilidad (no abre la empresa y en la lista no consta que se le lleven obligaciones ni facturación): suelen ser clientes solo de laboral. No se vuelven a leer. Si ERP10 empieza a llevarlos, pulsa «Traer de la lista del despacho» y vuelven solos a la lectura.</p>
            <div className="s-sem-tabla-envoltura">
              <table className="s-sem-tabla">
                <tbody>
                  {calc.sinLibros.map((f) => <tr key={f.codigo}><td>{f.codigo}</td><td>{nombreDe(f)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      {calc.quitados.length > 0 && (
        <section className="s-sem-caja" aria-label="Quitados">
          <h2>Quitados ({calc.quitados.length})</h2>
          <div className="s-sem-tabla-envoltura">
            <table className="s-sem-tabla">
              <tbody>
                {calc.quitados.map((q) => (
                  <tr key={q.codigo}>
                    <td>{q.codigo}</td><td>{nombreDe(q)}</td>
                    <td>{q.quitado_motivo === 'no_es_autonomo' ? 'Es de contabilidad general' : 'Quitado a mano'}</td>
                    <td><button type="button" className={clasesBoton({ variante: 'enlace' })} disabled={anadir.isPending} onClick={() => anadir.mutate([q.codigo])}>Volver a poner</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {pegar && <DialogoPegar ocupado={anadir.isPending} alCerrar={() => setPegar(false)} alAnadir={(c) => anadir.mutate(c)} />}
      {abiertoFila && (
        <Panel x={abiertoFila} cuenta={cuenta} hoy={hoy} quien={quien} alCerrar={() => setAbierto(null)} avisar={setAviso} recargar={recargar} />
      )}
    </div>
  )
}

function FilaLista({ x, propuesto, hoy, marcado, alMarcar, alAbrir }: { x: FilaCalculada; propuesto: boolean; hoy: Date; marcado: boolean; alMarcar: () => void; alAbrir: () => void }) {
  const sinLeer = !x.fila.leido_en || !!x.fila.error
  const atencion = x.estados.filter((e) => e.color !== 'verde')
  const orden = (a: Estado, b: Estado) => (a.color === b.color ? 0 : a.color === 'rojo' ? -1 : 1)
  return (
    <tr data-clicable="1" onClick={alAbrir}>
      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Marcar ${x.fila.codigo}`} checked={marcado} onChange={alMarcar} /></td>
      <td data-testid={`sem-puesto-${x.fila.codigo}`}>{x.puesto}{propuesto && <> <span className="s-sem-sumied">Propuesto</span></>}</td>
      <td>
        <button type="button" className={clasesBoton({ variante: 'enlace' })} onClick={(e) => { e.stopPropagation(); alAbrir() }}>{x.fila.codigo}</button>
      </td>
      <td>{nombreDe(x.fila)} {x.enSumied && <span className="s-sem-sumied">Ya en Sumied</span>}</td>
      <td>{hace(x.fila.leido_en, hoy)}</td>
      <td>{textoDeActividad(x.fila)}</td>
      <td><span className="s-sem-punto" data-color={x.v.color} />{x.v.texto}</td>
      <td>
        <span className="s-sem-chips">
          {sinLeer
            ? <span className="s-sem-chip" data-color="ambar">{x.fila.error ? `Sin leer · ${x.fila.error}` : 'Sin leer de ERP10'}</span>
            : [...atencion].sort(orden).map((e) => <span key={e.clave} className="s-sem-chip" data-color={e.color}>{NOMBRE_SITUACION[e.clave]}</span>)}
        </span>
      </td>
      <td>{x.v.resueltas} resuelta{x.v.resueltas === 1 ? '' : 's'}</td>
    </tr>
  )
}

function DialogoPegar({ ocupado, alCerrar, alAnadir }: { ocupado: boolean; alCerrar: () => void; alAnadir: (c: string[]) => void }) {
  const [texto, setTexto] = useState('')
  const codigos = separarCodigos(texto)
  return (
    <Dialogo titulo="Añadir códigos" alCerrar={alCerrar} cerrable>
      <form className="cx-formulario" onSubmit={(e) => { e.preventDefault(); if (codigos.length) alAnadir(codigos) }}>
        <p className="cx-ayuda">Pega los códigos de ERP10, separados por coma, espacio o línea («1, 22 78»).</p>
        <textarea className="s-sem-area s-sem-ancho" aria-label="Códigos de ERP10" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus placeholder="1, 22 78" />
        <div className="cx-pie">
          <button type="button" className="cx-boton-sec" onClick={alCerrar}>Cancelar</button>
          <button type="submit" className="cx-boton" disabled={!codigos.length || ocupado}>{ocupado ? 'Añadiendo…' : `Añadir ${codigos.length || ''}`.trim()}</button>
        </div>
      </form>
    </Dialogo>
  )
}

function Panel({ x, cuenta, hoy, quien, alCerrar, avisar, recargar }: {
  x: FilaCalculada; cuenta: string; hoy: Date; quien: (id: string | null) => string; alCerrar: () => void
  avisar: (a: Aviso) => void; recargar: () => Promise<unknown>
}) {
  const codigo = x.fila.codigo
  const [notas, setNotas] = useState<Record<string, string>>({})
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const historial = useQuery({ queryKey: ['sem-historial', cuenta, codigo], queryFn: () => api.leerHistorial(cuenta, codigo) })
  const ambar = ambarMarcables(x.estados)

  async function marcar(marcas: Record<string, { valor: 'si' | 'no'; nota?: string }>, texto: (n: number) => string) {
    setOcupado(true)
    try {
      const r = await api.marcar(cuenta, codigo, marcas)
      await Promise.all([recargar(), historial.refetch()])
      avisar({ tono: 'bien', texto: texto(r.marcadas) })
      setConfirmar(false)
    } catch (e) { avisar({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false) }
  }

  return (
    <Dialogo titulo={`${codigo} · ${nombreDe(x.fila)}`} alCerrar={alCerrar} cerrable>
      <div className="s-sem-ancho">
        <p className="s-sem-apoyo">{x.v.texto} · leído {hace(x.fila.leido_en, hoy)}{x.fila.nif ? ` · ${x.fila.nif}` : ''}</p>
        <div className="s-sem-situaciones">
          {x.estados.map((e) => (
            <div key={e.clave} className="s-sem-situacion" data-clave={e.clave}>
              <div><span className="s-sem-punto" data-color={e.color} /><strong>{NOMBRE_SITUACION[e.clave]}</strong></div>
              <div>
                <span>{e.texto}</span>
                {e.prueba && <span className="s-sem-apoyo"> · {e.prueba}</span>}
                {e.clave !== 'regimen' && (
                  <>
                    <div className="s-sem-acciones">
                      <input className="s-sem-campo" aria-label={`Nota de ${NOMBRE_SITUACION[e.clave]}`} placeholder="Nota (opcional)" value={notas[e.clave] ?? ''}
                        onChange={(ev) => setNotas({ ...notas, [e.clave]: ev.target.value })} />
                      <button type="button" className={clasesBoton({})} disabled={ocupado}
                        onClick={() => marcar({ [e.clave]: { valor: 'si', nota: notas[e.clave] } }, () => `Marcada «${NOMBRE_SITUACION[e.clave]}» como «lo usa»`)}>Lo usa</button>
                      <button type="button" className={clasesBoton({})} disabled={ocupado}
                        onClick={() => marcar({ [e.clave]: { valor: 'no', nota: notas[e.clave] } }, () => `Marcada «${NOMBRE_SITUACION[e.clave]}» como «no lo usa»`)}>No lo usa</button>
                    </div>
                    {e.marca?.nota && <p className="s-sem-apoyo">Nota: {e.marca.nota}</p>}
                    {(historial.data ?? []).filter((h) => h.situacion === e.clave).map((h) => (
                      <p key={h.cambiado_en} className="s-sem-apoyo">Antes: {h.valor === 'si' ? 'lo usa' : 'no lo usa'} · {quien(h.marcado_por)}, {fecha(h.marcado_en)}{h.nota ? ` · ${h.nota}` : ''}</p>
                    ))}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="s-sem-acciones" style={{ marginTop: 'var(--s-3)' }}>
          <button type="button" className={clasesBoton({ variante: 'principal' })} disabled={!ambar.length || ocupado} onClick={() => setConfirmar(true)}>No usa nada de lo que falta</button>
          {!ambar.length && <span className="s-sem-apoyo">No quedan situaciones en ámbar.</span>}
        </div>
      </div>
      {confirmar && (
        <Dialogo titulo="No usa nada de lo que falta" alCerrar={() => setConfirmar(false)} cerrable>
          <div className="s-sem-ancho">
            <p className="cx-ayuda">Se marcarán «no lo usa», con tu nombre y la fecha de hoy, estas {ambar.length} situaciones sin dato:</p>
            <ul>{ambar.map((c: SituacionMarcable) => <li key={c}>{NOMBRE_SITUACION[c]}</li>)}</ul>
            <div className="cx-pie">
              <button type="button" className="cx-boton-sec" onClick={() => setConfirmar(false)}>Cancelar</button>
              <button type="button" className="cx-boton" disabled={ocupado}
                onClick={() => marcar(Object.fromEntries(ambar.map((c) => [c, { valor: 'no' as const }])), (n) => `Marcadas ${n} situaciones de ${codigo} como «no lo usa»`)}>
                {ocupado ? 'Guardando…' : `Marcar ${ambar.length} como «no lo usa»`}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </Dialogo>
  )
}
