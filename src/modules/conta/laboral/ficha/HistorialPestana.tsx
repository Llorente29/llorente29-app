// src/modules/conta/laboral/ficha/HistorialPestana.tsx
//
// ASP3c · «Nóminas y ausencias» como la maqueta aprobada (Historial): las nóminas del año en una tabla con su total
// y, al lado, sus contratos y sus ausencias. Las nóminas son las traídas de Cegid (lab_ficha_nominas); las ausencias,
// las de Vacaciones (las mismas que allí, y una baja médica solo para quien puede verla).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { CONTA, rutaConta } from '@/config/navegacion'
import { leerAusenciasVisibles } from '@/services/vacationsService'
import { etiquetaDeAusencia } from '@/types/personal'
import { enlaceNomina, leerNominas, type HistorialNominas } from './fichaService'
import { conCodigo, fecha } from './fichaTextos'
import { aniosDe, ausenciasDelAnio, hayBase, hayOtros, importe, nombreDeNomina, pieDeNominas, type Ausencia } from './historialTextos'

const hoyISO = () => new Date().toISOString().slice(0, 10)
const pagina = (p: string) => rutaConta(CONTA.rutas.laboralPagina, { pagina: p })

export default function HistorialPestana({ id, privado, sinPermiso }: { id: string; privado: boolean; sinPermiso: string }) {
  const [vuelta, setVuelta] = useState(0)
  // undefined = leyendo; null = sin permiso de Laboral.
  const [historial, setHistorial] = useState<HistorialNominas | null | undefined>(undefined)
  const [errorNominas, setErrorNominas] = useState('')
  const [ausencias, setAusencias] = useState<Ausencia[] | null>(null)
  const [errorAusencias, setErrorAusencias] = useState('')
  const [puesto, setPuesto] = useState<number | null>(null)
  const [abriendo, setAbriendo] = useState('')
  const [errorPdf, setErrorPdf] = useState('')

  useEffect(() => {
    let vivo = true
    if (!privado) return
    leerNominas(id)
      .then((h) => { if (vivo) { setHistorial(h); setErrorNominas('') } })
      .catch((e: unknown) => { if (vivo) setErrorNominas(e instanceof Error ? e.message : 'No se han podido leer sus nóminas.') })
    return () => { vivo = false }
  }, [id, privado, vuelta])
  useEffect(() => {
    let vivo = true
    leerAusenciasVisibles({ employeeIds: [id] }).then(({ filas, error }) => {
      if (!vivo) return
      setErrorAusencias(error ?? '')
      if (!error) setAusencias(filas as unknown as Ausencia[])
    })
    return () => { vivo = false }
  }, [id, vuelta])

  const nominas = privado ? historial?.nominas ?? [] : []
  const { anios, elegido } = aniosDe(nominas, ausencias ?? [], hoyISO())
  const anio = puesto ?? elegido
  const delAnio = nominas.filter((n) => n.anio === anio)
  const pie = pieDeNominas(delAnio)
  const otros = hayOtros(delAnio)
  const base = hayBase(delAnio)
  const conPdf = delAnio.some((n) => n.pdf && n.id)
  const aus = ausenciasDelAnio(ausencias ?? [], anio)
  const sinLeer = !privado || historial === null
  // La pestaña se abre al pulsar, antes de pedir la dirección: después, el navegador la bloquearía.
  const abrirPdf = async (nomina: string) => {
    setErrorPdf(''); setAbriendo(nomina)
    const ventana = window.open('', '_blank')
    try {
      const url = await enlaceNomina(id, nomina)
      if (!ventana) throw new Error('El navegador no ha dejado abrir la pestaña del PDF. Permite las ventanas emergentes de Sumied y prueba otra vez.')
      ventana.opener = null
      ventana.location.href = url
    } catch (e) {
      ventana?.close()
      setErrorPdf(e instanceof Error ? e.message : 'Ahora mismo no se puede abrir el PDF. Prueba otra vez.')
    } finally { setAbriendo('') }
  }
  const reintentar = <Boton onClick={() => setVuelta((v) => v + 1)}>Volver a intentar</Boton>

  return (
    <div className="ficha-columna" data-prueba="ficha-historial-nominas">
      {anios.length > 1 && (
        <div className="s-pestanas-estado" role="tablist" aria-label="Año">
          {anios.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === anio} className="s-pestana-estado" onClick={() => setPuesto(a)}><span>{a}</span></button>
          ))}
        </div>
      )}
      <div className="ficha-historico">
        <Tarjeta titulo={`Nóminas de ${anio}`}>
          {sinLeer ? <p className="ficha-vacio">{sinPermiso}.</p>
            : errorNominas ? <><p className="s-apoyo" role="alert">{errorNominas}</p>{reintentar}</>
            : historial === undefined ? <p className="s-apoyo" role="status">Leyendo sus nóminas…</p>
            : delAnio.length === 0 ? <p className="ficha-vacio">No hay ninguna nómina suya de {anio} traída de Cegid.</p>
            : (
              <>
                <p className="ficha-cifra" data-prueba="ficha-nominas-cifra">
                  {pie.liquido == null
                    ? <>A alguna nómina de {anio} le falta el líquido en lo traído de Cegid: no se suma a medias.</>
                    : <><b>{importe(pie.liquido)} €</b> le han llegado al banco en {anio}, en {delAnio.length === 1 ? 'una nómina' : `${delAnio.length} nóminas`}.</>}
                </p>
                <div className="ficha-rueda">
                  <table className="s-tabla ficha-nominas" data-prueba="ficha-nominas">
                    <thead><tr>
                      <th>Mes</th><th className="s-num">Nº</th><th className="s-num">Días</th><th className="s-num">Devengado</th>{base && <th className="s-num">Base</th>}
                      <th className="s-num">Seg. Social</th><th className="s-num">IRPF</th>{otros && <th className="s-num">Otros</th>}<th className="s-num">Líquido</th><th className="s-num">Coste empresa</th>{conPdf && <th>Recibo</th>}
                    </tr></thead>
                    <tbody>
                      {delAnio.map((n) => (
                        <tr key={`${n.mes}-${n.codigo}-${n.recibo}`}>
                          <td>{nombreDeNomina(n)}</td><td className="s-num">{n.recibo}</td><td className="s-num">{n.dias ?? '—'}</td>
                          <td className="s-num">{importe(n.devengado)}</td>{base && <td className="s-num">{importe(n.base)}</td>}<td className="s-num">{importe(n.ss)}</td>
                          <td className="s-num">{importe(n.irpf)}</td>{otros && <td className="s-num">{importe(n.otros)}</td>}
                          <td className="s-num"><b>{importe(n.liquido)}</b></td><td className="s-num">{importe(n.coste)}</td>
                          {conPdf && <td>{n.pdf && n.id
                            ? <button type="button" className="s-persona-enlace" disabled={abriendo !== ''} aria-label={`Abrir el PDF de ${nombreDeNomina(n)} de ${n.anio}`} onClick={() => void abrirPdf(n.id!)}>{abriendo === n.id ? 'Abriendo…' : 'Abrir PDF'}</button>
                            : '—'}</td>}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr>
                      <th colSpan={3}>Total</th><th className="s-num">{importe(pie.devengado)}</th>{base && <th className="s-num">{importe(pie.base)}</th>}<th className="s-num">{importe(pie.ss)}</th>
                      <th className="s-num">{importe(pie.irpf)}</th>{otros && <th className="s-num">{importe(pie.otros)}</th>}<th className="s-num">{importe(pie.liquido)}</th><th className="s-num">{importe(pie.coste)}</th>{conPdf && <th />}
                    </tr></tfoot>
                  </table>
                </div>
                {errorPdf && <p className="s-apoyo" role="alert">{errorPdf}</p>}
                <p className="s-persona-nota">Importes en euros, de las nóminas traídas de Cegid. Devengado menos {otros ? 'Seguridad Social, IRPF y otros descuentos' : 'Seguridad Social e IRPF'} es el líquido.</p>
              </>
            )}
          <p className="s-persona-nota"><Link className="s-persona-enlace" to={pagina('nominas')}>El cálculo de Sumied, en Nóminas</Link></p>
        </Tarjeta>

        <div className="s-persona-lateral">
          <Tarjeta titulo="Contratos">
            {sinLeer ? <p className="ficha-vacio">{sinPermiso}.</p>
              : historial === undefined ? <p className="s-apoyo" role="status">{errorNominas || 'Leyendo…'}</p>
              : historial.contratos.length === 0 ? <p className="ficha-vacio">Aún no hay contrato en Sumied.</p> : (
                <ul className="ficha-lista" data-prueba="ficha-contratos">
                  {historial.contratos.map((c) => (
                    <li key={c.id}>
                      <span>
                        <b>Nº {c.numero}</b> · {c.desde ? `desde el ${fecha(c.desde)}` : 'sin fecha de alta'}{c.hasta ? ` hasta el ${fecha(c.hasta)}` : ''}
                        <small>{[c.tipo ? conCodigo(c.tipo) : null, c.categoria].filter(Boolean).join(' · ') || 'Sin tipo ni categoría'}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
          </Tarjeta>
          <Tarjeta titulo={`Ausencias de ${anio}`} accion={<Link className="s-persona-enlace" to={pagina('solicitudes')}>Abrir Vacaciones</Link>}>
            {errorAusencias ? <><p className="s-apoyo" role="alert">No se han podido leer sus ausencias: {errorAusencias}</p>{reintentar}</>
              : ausencias === null ? <p className="s-apoyo" role="status">Leyendo…</p>
              : aus.filas.length === 0 ? <p className="ficha-vacio">Ninguna apuntada que empiece en {anio}.</p> : (
                <table className="s-tabla ficha-ausencias" data-prueba="ficha-ausencias">
                  <thead><tr><th>Motivo</th><th>Desde</th><th>Hasta</th><th className="s-num">Días</th></tr></thead>
                  <tbody>
                    {aus.filas.map((a) => (
                      <tr key={a.id}>
                        <td>{etiquetaDeAusencia(a.type)}{a.estado && <small>{a.estado}, {a.dias} {a.dias === 1 ? 'día' : 'días'}</small>}</td>
                        <td>{fecha(a.start_date).slice(0, 5)}</td><td>{fecha(a.end_date).slice(0, 5)}</td>
                        <td className="s-num">{a.aprobada ? a.dias : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th colSpan={3}>Días aprobados</th><th className="s-num">{aus.aprobados}</th></tr></tfoot>
                </table>
              )}
          </Tarjeta>
        </div>
      </div>
    </div>
  )
}
