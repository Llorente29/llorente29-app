// src/modules/conta/impuestos/Ue349Page.tsx
//
// 349a1 · Impuestos › Operaciones con la UE (modelo 349). Sale de la casilla [10] del 303 del mismo periodo
// (REGLA 1: lo que presenta ERP10): un operador por NIF-IVA y clave (bienes A / servicios I), las rectificaciones de
// periodos anteriores aparte, y «Lo comprobado». Cada botón dice lo que ha hecho, con su cifra (regla 8).
// El fichero oficial y «Ya lo presenté fuera» llegan en el 349a2.

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { rutaImpuestos, rutaLibros, rutaTrimestre } from '@/config/navegacion'
import { Boton, Chip, Tarjeta } from '@/modules/conta/diseno'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { calcular349, comprobacionesConAviso, leer349, marcarClave349 } from '@/modules/conta/services/impuestosService'
import {
  cabecera349, claveEnPalabras349, mensajeCalculado349, ordenarLineas349, origenDeClave349, plazoPorDefecto349, periodoEnPalabras,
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
    const hoy = new Date()
    return <Navigate to={rutaTrimestre(hoy.getFullYear(), '1T')} replace />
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
          <Tarjeta titulo="Operadores intracomunitarios" apoyo="Lo que entró en la [10] del 303 de este periodo, por proveedor de la UE."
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
            {!decl && <p className="s-apoyo">Al calcularlo, Sumied comprueba que suma lo mismo que la [10] del 303, que cada operador tiene su NIF-IVA y su clave, y que no hay ventas a la UE sin llevar.</p>}
            {lista.length > 0 && (
              <ul className="s-trimestre-checks" aria-label="Lo que comprobó Sumied al calcularlo">
                {lista.map((c) => <li key={c.id} data-resultado={c.resultado}>{c.titulo}</li>)}
              </ul>
            )}
          </section>
          {presentado && <p className="s-apoyo">Este 349 ya está presentado: no se recalcula.</p>}
        </>
      )}
    </div>
  )
}
