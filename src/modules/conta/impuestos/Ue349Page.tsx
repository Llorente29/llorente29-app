// src/modules/conta/impuestos/Ue349Page.tsx
//
// 349a1 · Impuestos › Operaciones con la UE (modelo 349). Sale de la casilla [10] del 303 del mismo periodo
// (REGLA 1: lo que presenta ERP10): un operador por NIF-IVA y clave (bienes A / servicios I), las rectificaciones de
// periodos anteriores aparte, y «Lo comprobado». Cada botón dice lo que ha hecho, con su cifra (regla 8).
// 349a2: «Descargar el fichero oficial» (con la confirmación guardada de los abonos sin su factura) y «Ya lo presenté fuera».
// UEV2: también las ventas a la UE de autónomos (la [59]), con clave E o S según la actividad.

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { rutaImpuestos, rutaLibros, rutaTrimestre, rutaUe349 } from '@/config/navegacion'
import { Boton, Campo, Chip, Tarjeta } from '@/modules/conta/diseno'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { aceptarAviso, calcular349, comprobacionesConAviso, fuera349, hacienda, leer349, marcarClave349 } from '@/modules/conta/services/impuestosService'
import {
  cabecera349, claveEnPalabras349, mensajeCalculado349, ordenarLineas349, origenDeClave349, plazoPorDefecto349, periodoEnPalabras, porQueNoFichero349,
  type Operador349,
} from './ue349'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Hecho = { tono: 'ok' | 'falta'; texto: string }
type Check = Awaited<ReturnType<typeof comprobacionesConAviso>>[number]
type Leido = Awaited<ReturnType<typeof leer349>>

const TRIMESTRES = ['1T', '2T', '3T', '4T']
const MESES = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']

export default function Ue349Page() {
  const { ejercicio: ej, periodo = '' } = useParams<{ ejercicio: string; periodo: string }>()
  const { activa } = useEmpresas()
  const companyId = activa?.id ?? null
  const ejercicio = Number(ej)
  const navegar = useNavigate()
  const [vuelta, setVuelta] = useState(0)
  const [hecho, setHecho] = useState<Hecho | null>(null)
  const [haciendo, setHaciendo] = useState(false)
  const [fuera, setFuera] = useState(false)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const pedido = `${companyId}/${ejercicio}/${periodo}/${vuelta}`
  const [leido, setLeido] = useState<{ pedido: string; datos: Leido | null; checks: Check[]; error: string | null } | null>(null)
  const actual = leido?.pedido === pedido ? leido : null

  useEffect(() => {
    if (!companyId || !Number.isInteger(ejercicio) || !periodo) return
    let vivo = true
    leer349(companyId, ejercicio, periodo)
      .then(async (d) => {
        const checks = d.declaracion ? await comprobacionesConAviso(d.declaracion.id, d.declaracion.cuenta) : []
        if (vivo) setLeido({ pedido, datos: d, checks, error: null })
      })
      .catch((e: unknown) => { if (vivo) setLeido({ pedido, datos: null, checks: [], error: msg(e) }) })
    return () => { vivo = false }
  }, [companyId, ejercicio, periodo, pedido])

  const { operadores, rectificaciones } = useMemo(() => ordenarLineas349(actual?.datos?.lineas ?? []), [actual])

  if (!companyId) {
    return <div className="s-pantalla"><Tarjeta titulo="Aún no hay ninguna empresa"><p className="s-apoyo">Da de alta tu empresa y aquí verás su 349.</p></Tarjeta></div>
  }
  if (!Number.isInteger(ejercicio) || !periodo) {
    // ENT1 · Desde el botón «Modelo 349» de la cinta (sin año ni periodo): el trimestre ya cerrado más reciente.
    const hoy = new Date()
    const q = Math.floor(hoy.getMonth() / 3)
    return <Navigate to={rutaUe349(q === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear(), `${q === 0 ? 4 : q}T`)} replace />
  }

  const datos = actual?.datos ?? null
  const decl = datos?.declaracion ?? null
  const periodos = datos?.cadencia === 'monthly' ? MESES : TRIMESTRES
  const vence = decl?.vence ?? plazoPorDefecto349(ejercicio, periodo)
  const presentado = decl ? ['filed', 'booked', 'paid', 'offset', 'refunded'].includes(decl.estado) : false

  const calcular = async () => {
    setHaciendo(true); setHecho(null)
    try {
      const c = await calcular349(companyId, ejercicio, periodo)
      setHecho({ tono: 'ok', texto: mensajeCalculado349(c) })
      setVuelta((v) => v + 1)
    } catch (e) { setHecho({ tono: 'falta', texto: `No se ha calculado el 349: ${msg(e)}` }) } finally { setHaciendo(false) }
  }
  const marcar = async (o: Operador349, clave: 'A' | 'I') => {
    if (!o.nif) return
    setHaciendo(true); setHecho(null)
    try {
      await marcarClave349(companyId, o.nif, clave)
      const c = await calcular349(companyId, ejercicio, periodo)
      setHecho({ tono: 'ok', texto: `Apuntado: a ${o.nombre ?? o.nif} le compras ${clave === 'A' ? 'bienes' : 'servicios'}. ${mensajeCalculado349(c)}` })
      setVuelta((v) => v + 1)
    } catch (e) { setHecho({ tono: 'falta', texto: `No se ha apuntado la clave: ${msg(e)}` }) } finally { setHaciendo(false) }
  }
  const noFichero = porQueNoFichero349(decl ? { estado: decl.estado, calculado: decl.calculado !== null } : null, actual ? actual.checks : null, operadores.length + rectificaciones.length > 0)
  const bajar = async () => {
    if (!decl) return
    setHaciendo(true); setHecho(null)
    try {
      const s = await hacienda('fichero_349', { declaracion: decl.id })
      if (!s.ok) { setHecho({ tono: 'falta', texto: `No se ha descargado: ${s.mensaje}` }); return }
      const bytes = Uint8Array.from(String(s.fichero ?? ''), (ch) => ch.charCodeAt(0) & 0xff) // ISO-8859-1, como pide la orden
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'text/plain;charset=iso-8859-1' }))
      a.download = String(s.nombre ?? `349_${ejercicio}_${periodo}.txt`)
      a.click()
      URL.revokeObjectURL(a.href)
      setHecho({ tono: 'ok', texto: `Descargado ${a.download}: ${s.mensaje}` })
    } catch (e) { setHecho({ tono: 'falta', texto: `No se ha descargado: ${msg(e)}` }) } finally { setHaciendo(false) }
  }
  const darPorBueno = async (id: string) => {
    setHaciendo(true); setHecho(null)
    try {
      const r = await aceptarAviso(id, motivo.trim()) as { mensaje?: string }
      setHecho({ tono: 'ok', texto: r?.mensaje ?? 'Dado por bueno.' }); setAbierto(null); setMotivo(''); setVuelta((v) => v + 1)
    } catch (e) { setHecho({ tono: 'falta', texto: `No se ha dado por bueno: ${msg(e)}` }) } finally { setHaciendo(false) }
  }
  const facturas = `${rutaLibros('registro', 'recibidas')}?ejercicio=${ejercicio}&periodo=${periodo}`
  const orden = { error: 0, warning: 1, ok: 2 } as const
  const lista = [...(actual?.checks ?? [])].sort((a, b) => orden[a.resultado] - orden[b.resultado])
  const total = operadores.reduce((s, o) => s + o.base, 0)

  return (
    <div className="s-pantalla s-impuestos s-trimestre" data-prueba="ue349">
      <nav aria-label="Migas" className="s-impuestos-migas">
        <Link to={rutaImpuestos()}>Impuestos</Link> › <Link to={rutaTrimestre(ejercicio, /^[1-4]T$/.test(periodo) ? periodo : `${Math.ceil(Number(periodo) / 3)}T`)}>El trimestre</Link> › Operaciones con la UE
      </nav>
      <div className="s-trimestre-cabeza">
        <h1 className="s-impuestos-titulo">{cabecera349(ejercicio, periodo, vence)}</h1>
        <div className="s-trimestre-selector">
          <label className="s-trimestre-ano">
            <span className="cx-oculto">Ejercicio</span>
            <select className="s-control" value={ejercicio} onChange={(e) => { setHecho(null); navegar(`../${e.target.value}/${periodo}`, { relative: 'path' }) }}>
              {[ejercicio - 1, ejercicio, ejercicio + 1].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label className="s-trimestre-ano">
            <span className="cx-oculto">Periodo</span>
            <select className="s-control" value={periodo} onChange={(e) => { setHecho(null); navegar(`../${ejercicio}/${e.target.value}`, { relative: 'path' }) }}>
              {periodos.map((p) => <option key={p} value={p}>{periodoEnPalabras(p)}</option>)}
            </select>
          </label>
        </div>
      </div>

      {actual?.error && (
        <Tarjeta titulo="No se ha podido leer el 349" tono="falta" accion={<Boton onClick={() => setVuelta((v) => v + 1)}>Volver a intentar</Boton>}>
          <p className="s-apoyo">{actual.error}</p>
        </Tarjeta>
      )}
      {!actual && <Tarjeta titulo="Leyendo el 349…"><p className="s-apoyo">Un momento.</p></Tarjeta>}
      {hecho && <p className={hecho.tono === 'ok' ? 's-impuestos-hecho' : 's-impuestos-fallo'} role={hecho.tono === 'ok' ? 'status' : 'alert'} data-prueba="ue349-hecho">{hecho.texto}</p>}

      {datos && datos.cadencia === null && (
        <Tarjeta titulo="Esta empresa no presenta el 349" tono="duda">
          <p className="s-apoyo">No está entre sus modelos. Si compra o vende a empresas de la UE, añádelo en Impuestos › Tus modelos.</p>
        </Tarjeta>
      )}

      {datos && datos.cadencia !== null && (
        <>
          <Tarjeta titulo="Operadores intracomunitarios" apoyo="Lo que entró en la [10] (compras) y en la [59] (ventas) del 303 de este periodo, por empresa de la UE."
            accion={<span className="s-impuestos-fila-botones">
              <Link className="s-apoyo" to={facturas}>Facturas del periodo</Link>
              {!presentado && <Boton variante="principal" onClick={calcular} disabled={haciendo}>{haciendo ? 'Calculando…' : decl ? 'Recalcular' : 'Calcular'}</Boton>}
            </span>}>
            {!decl && <p className="s-apoyo">Aún no se ha calculado el 349 del {periodoEnPalabras(periodo)} de {ejercicio}. Pulsa «Calcular»: Sumied lo saca de los libros y lo cuadra con el 303.</p>}
            {decl && operadores.length === 0 && <p className="s-apoyo" data-prueba="ue349-vacio">Este periodo no tiene operaciones con la UE: no hay 349 que presentar.</p>}
            {operadores.length > 0 && (
              <table className="s-tabla" aria-label="Operadores del 349">
                <thead><tr><th scope="col">País</th><th scope="col">NIF-IVA</th><th scope="col">Operador</th><th scope="col">Clave</th><th scope="col" className="s-tabla-cifra">Base</th><th scope="col" className="s-tabla-cifra">Facturas</th></tr></thead>
                <tbody>
                  {operadores.map((o, i) => (
                    <tr key={`${o.nif ?? o.nombre}/${o.clave}/${i}`} data-prueba="ue349-operador">
                      <td>{o.pais ?? '—'}</td>
                      <td className="s-cifra">{o.numero ?? <Chip tono="falta">Sin NIF de la UE</Chip>}</td>
                      <td>{o.nombre ?? '—'}</td>
                      <td>
                        {o.clave
                          ? <>{claveEnPalabras349(o.clave)}{origenDeClave349(o.de_donde) && <span className="s-tabla-apoyo">{origenDeClave349(o.de_donde)}</span>}</>
                          : o.nif
                            ? <span className="s-impuestos-fila-botones">
                                <Boton variante="secundario" disabled={haciendo || presentado} onClick={() => marcar(o, 'A')}>Bienes</Boton>
                                <Boton variante="secundario" disabled={haciendo || presentado} onClick={() => marcar(o, 'I')}>Servicios</Boton>
                              </span>
                            : <span className="s-apoyo">—</span>}
                      </td>
                      <td className="s-tabla-cifra s-cifra">{eurosExactos(o.base)}</td>
                      <td className="s-tabla-cifra">{o.documentos}{o.sin_enlace ? <span className="s-tabla-apoyo">con un abono sin su factura</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><th scope="row" colSpan={4}>Total · {operadores.length} {operadores.length === 1 ? 'operador' : 'operadores'}</th><td className="s-tabla-cifra s-cifra">{eurosExactos(total)}</td><td /></tr></tfoot>
              </table>
            )}
          </Tarjeta>

          {rectificaciones.length > 0 && (
            <Tarjeta titulo="Rectificaciones" apoyo="Abonos de facturas de otros periodos: no se compensan aquí, corrigen lo declarado entonces.">
              <table className="s-tabla" aria-label="Rectificaciones del 349">
                <thead><tr><th scope="col">Operador</th><th scope="col">Clave</th><th scope="col">Periodo corregido</th><th scope="col" className="s-tabla-cifra">Base antes</th><th scope="col" className="s-tabla-cifra">Base ahora</th></tr></thead>
                <tbody>
                  {rectificaciones.map((r, i) => (
                    <tr key={`${r.nif}/${r.periodo_orig}/${i}`} data-prueba="ue349-rectificacion">
                      <td>{r.nombre ?? r.nif ?? '—'}</td>
                      <td>{claveEnPalabras349(r.clave)}</td>
                      <td>{r.periodo_orig} de {r.ejercicio_orig}</td>
                      <td className="s-tabla-cifra s-cifra">{eurosExactos(r.base_anterior)}</td>
                      <td className="s-tabla-cifra s-cifra">{eurosExactos(r.base)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tarjeta>
          )}

          <section className="s-tarjeta s-trimestre-comprobado" aria-labelledby="ue349-comp" data-prueba="comprobado">
            <h3 id="ue349-comp" className="s-trimestre-cartera-titulo">Lo comprobado</h3>
            {!decl && <p className="s-apoyo">Al calcularlo, Sumied comprueba que las compras suman lo mismo que la [10] del 303 y las ventas lo mismo que la [59], que cada operador tiene su NIF-IVA y su clave, y que no hay ventas a la UE sin llevar.</p>}
            {lista.length > 0 && (
              <ul className="s-trimestre-checks" aria-label="Lo que comprobó Sumied al calcularlo">
                {lista.map((c) => (
                  <li key={c.id} data-resultado={c.resultado}>
                    {c.titulo}
                    {c.aceptado && <span className="s-tabla-apoyo">Dado por bueno: {c.motivo}</span>}
                    {c.resultado === 'warning' && !c.aceptado && !presentado && (abierto === c.id ? (
                      <form className="s-impuestos-fila-botones" onSubmit={(e) => { e.preventDefault(); void darPorBueno(c.id) }}>
                        <Campo etiqueta={c.clave === 'eu_349_correction' ? 'Confirma que se compensan en este periodo' : 'Por qué está bien'}>
                          {(p) => <input {...p} className="s-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
                        </Campo>
                        <Boton type="submit" disabled={haciendo || !motivo.trim()}>{c.clave === 'eu_349_correction' ? 'Confirmar' : 'Dar por bueno'}</Boton>
                      </form>
                    ) : <Boton variante="enlace" onClick={() => { setAbierto(c.id); setMotivo('') }}>{c.clave === 'eu_349_correction' ? 'Confirmar…' : 'Dar por bueno…'}</Boton>)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {decl && !presentado && (
            <div className="s-impuestos-fila-botones">
              <Boton variante="secundario" onClick={bajar} disabled={haciendo || noFichero !== null} data-prueba="ue349-fichero">Descargar el fichero oficial</Boton>
              {noFichero && <p className="s-impuestos-porque-no" role="note" data-prueba="por-que-no-fichero">{noFichero}</p>}
            </div>
          )}
          {!presentado && !fuera && <p><Boton variante="enlace" onClick={() => setFuera(true)}>Ya lo presenté fuera · pegar CSV</Boton></p>}
          {!presentado && fuera && (
            <Fuera companyId={companyId} ejercicio={ejercicio} periodo={periodo}
              alCerrar={() => setFuera(false)}
              alHacer={(h) => { setHecho(h); if (h.tono === 'ok') { setFuera(false); setVuelta((v) => v + 1) } }} />
          )}
          {presentado && <p className="s-apoyo">Este 349 ya está presentado: no se recalcula.</p>}
        </>
      )}
    </div>
  )
}

/** «Ya lo presenté fuera» del 349: el CSV, la fecha y, si se tiene, el número de justificante. */
function Fuera({ companyId, ejercicio, periodo, alCerrar, alHacer }: { companyId: string; ejercicio: number; periodo: string; alCerrar: () => void; alHacer: (h: Hecho) => void }) {
  const [csv, setCsv] = useState('')
  const [fecha, setFecha] = useState('')
  const [justificante, setJustificante] = useState('')
  const [haciendo, setHaciendo] = useState(false)
  const limpio = csv.replace(/\s/g, '').toUpperCase()
  const csvVale = /^[A-Z0-9]{16}$/.test(limpio)
  return (
    <form className="s-trimestre-perceptores" data-prueba="fuera" onSubmit={async (e) => {
      e.preventDefault()
      if (!csvVale || !fecha) return
      setHaciendo(true)
      try {
        const r = await fuera349(companyId, ejercicio, periodo, limpio, fecha, justificante.trim() || null)
        alHacer({ tono: 'ok', texto: r.mensaje })
      } catch (x) { alHacer({ tono: 'falta', texto: `No se ha apuntado: ${msg(x)}` }) } finally { setHaciendo(false) }
    }}>
      <p className="s-trimestre-perceptores-titulo">Ya presenté el 349 del {periodoEnPalabras(periodo)} de {ejercicio} fuera de Sumied</p>
      <p className="s-apoyo">Con el CSV del justificante queda apuntado como presentado y ya no se recalcula.</p>
      <div className="s-trimestre-perceptores-campos">
        <Campo etiqueta="CSV del justificante" error={csv && !csvVale ? '16 letras y números, como lo da Hacienda.' : null}>
          {(p) => <input {...p} className="s-control" autoComplete="off" value={csv} onChange={(e) => setCsv(e.target.value)} />}
        </Campo>
        <Campo etiqueta="Fecha de presentación">
          {(p) => <input {...p} type="date" className="s-control" value={fecha} onChange={(e) => setFecha(e.target.value)} />}
        </Campo>
        <Campo etiqueta="Número de justificante" ayuda="Si lo tienes a mano.">
          {(p) => <input {...p} className="s-control s-cifra" inputMode="numeric" value={justificante} onChange={(e) => setJustificante(e.target.value)} />}
        </Campo>
      </div>
      <div className="s-impuestos-fila-botones">
        <Boton type="submit" variante="principal" disabled={haciendo || !csvVale || !fecha}>{haciendo ? 'Guardando…' : 'Apuntar como presentado'}</Boton>
        <Boton variante="enlace" onClick={alCerrar}>Cancelar</Boton>
      </div>
    </form>
  )
}
