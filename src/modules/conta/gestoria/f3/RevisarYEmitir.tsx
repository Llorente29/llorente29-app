// src/modules/conta/gestoria/f3/RevisarYEmitir.tsx
//
// F3b-2 · El paso 3 de «Facturar el mes», «Revisar y emitir», fiel a la maqueta aprobada (maquetas/facturar_mes_3pasos, paso 3):
//   · a la izquierda, «Facturas que se van a emitir»: lo que ya está listo, sin pasos intermedios (lo decidido entra solo en lo que se
//     emite: F3b-1). Fecha, número previsto, cliente, NIF, concepto, base, IVA y total, con buscador, PDF y Excel, y «Ver» en cada una
//     (abre la factura tal como saldrá);
//   · a la derecha, «Vas a emitir»: el total, cuántas, la numeración de cada serie y la regla de la fecha; el «Visto bueno de la
//     gestoría» (vale para esta lista: si cambia, se vuelve a dar) y el botón azul «Emitir N facturas», que antes pregunta;
//   · tras emitir, arriba el aviso verde «Emitidas: N facturas (…)», y el botón principal pasa a ser «Enviar N facturas a los
//     clientes», con cuántas tienen correo y cuántas no. Antes de enviar dice exactamente qué hará (a cuántos clientes y desde qué
//     dirección) y espera al «Sí, enviar». Si queda algo nuevo, «Emitir N facturas nuevas» queda como segundo botón.
// Emitir es lo mismo que «Emitir las facturas» de siempre (useEmision: leer ERP10, comprobar en seco, preguntar, emitir en segundo
// plano y hacer los PDF). Enviar, lo mismo que «Enviar las facturas» (enviarTanda). Cada botón confirma o falla en pantalla (regla 8).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAjustes } from '@/config/navegacion'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { VistoBueno } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Revision } from '../r22/borradores'
import { useEmision } from '../r23/useEmision'
import { lineaDeAvance, type FechasDeSerie } from '../r23/lote'
import { leerFechasDelLote } from '@/modules/conta/services/emitirQboService'
import { enviarTanda, leerEnvioDelMes, type EnvioDelMes, type FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'
import { fraseConfirmar as fraseEnviar, salida } from '../r23i/enviar'
import { SimplificadasQbo } from '../r23n/SimplificadasQbo'
import { filasPaso3, NOMBRE_SERIE, paraEnviar, rangoDeSerie, rangosEmitidos, vistoBuenoVale, type FilaPaso3 } from './revisarYEmitir'
import type { FraseF3 } from './LoCobrado'

export interface PropsRevisarYEmitir {
  empresa: { id: string; nombre: string }
  accountId: string
  mes: string
  /** «diciembre» */
  nombreMes: string
  /** Lo nuevo del mes (sin lo ya facturado), como sale en cada factura. */
  revision: Revision
  emisor: DatosFacturaQbo['emisor']
  quien: string | null
  /** Por qué no se puede emitir aunque todo lo demás esté bien (las vías del paso 1 no cuadran, facturas marcadas con error). */
  bloqueo: string | null
  vistoBueno: VistoBueno | null
  alVistoBueno: (totalCent: number, facturas: number) => Promise<string>
  alVer: (clave: string) => void
  alBajarPdf: () => Promise<string>
  alBajarExcel: () => Promise<string>
  /** El día de cada cobro de GoCardless (para la fecha de las de Contasimple). */
  fechaCobro?: (gcId: string) => string | null
  /** «completar»: la lista de envío, con «Ponerlo en la ficha» en cada una sin correo. */
  alCompletarCorreos: () => void
  /** Después de emitir, para que el resto de la pantalla (paso 1 y 2) vuelva a leer. */
  alEmitido: () => void
}

const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const hora = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(d)
}
const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

export function RevisarYEmitir(p: PropsRevisarYEmitir) {
  const em = useEmision({ empresa: p.empresa, accountId: p.accountId, mes: p.mes, serie: '1', revision: p.revision, emisor: p.emisor, quien: p.quien, sinRevisar: null })
  const [buscar, setBuscar] = useState('')
  const [verEmitidas, setVerEmitidas] = useState(false)
  const [fechas, setFechas] = useState<FechasDeSerie[] | null>(null)
  const [frase, setFrase] = useState<FraseF3 | null>(null)
  const [vbOcupado, setVbOcupado] = useState(false)
  const [envio, setEnvio] = useState<EnvioDelMes | null>(null)
  const [envioError, setEnvioError] = useState<string | null>(null)
  const [vueltaEnvio, setVueltaEnvio] = useState(0)
  const [preguntaEnvio, setPreguntaEnvio] = useState<readonly FacturaParaEnviar[] | null>(null)
  const [enviando, setEnviando] = useState<string | null>(null)
  const [enviado, setEnviado] = useState<{ frase: string; fallos: string[]; at: string } | null>(null)

  // La fecha de la última factura de cada serie (solo lee): con ella, la fecha y el número que llevará cada factura.
  const nLote = em.lote.facturas.length, n3 = em.contasimple.length
  useEffect(() => {
    if (!em.leido || nLote + n3 === 0) return
    let sigue = true
    leerFechasDelLote(p.empresa.id, p.mes, em.lote.facturas, n3 > 0).then((f) => { if (sigue) setFechas(f) }, () => { if (sigue) setFechas([]) })
    return () => { sigue = false }
  }, [em.leido, em.lote.facturas, nLote, n3, p.empresa.id, p.mes])

  // Lo emitido del mes, con su correo: para «Enviar N facturas a los clientes».
  const nEmitidas = em.deEsta.length
  useEffect(() => {
    if (!nEmitidas) return
    let sigue = true
    leerEnvioDelMes(p.empresa.id, p.mes).then((x) => { if (sigue) { setEnvio(x); setEnvioError(null) } }, (e: unknown) => { if (sigue) setEnvioError(e instanceof Error ? e.message : String(e)) })
    return () => { sigue = false }
  }, [nEmitidas, p.empresa.id, p.mes, vueltaEnvio, em.sinPdf])

  // Al acabar de emitir, el resto de la pantalla vuelve a leer (lo emitido pasa a «Facturado» en el paso 1).
  const { alEmitido } = p
  const acabado = em.trabajo?.estado === 'hecho' ? em.trabajo.terminadoEn : null
  useEffect(() => { if (acabado && em.hecho) alEmitido() }, [acabado, em.hecho, alEmitido])

  const filas = useMemo(() => filasPaso3({ serie1: em.lote.facturas, borradores: p.revision.facturas, contasimple: em.contasimple, fechaCobro: p.fechaCobro,
    numeracion: em.n, fechas }), [em.lote.facturas, p.revision.facturas, em.contasimple, p.fechaCobro, em.n, fechas])

  if (em.error) return <div className="f3-aviso" data-tono="mal" role="alert" data-prueba="paso3-error">No se puede leer cómo está el mes: {em.error}</div>
  if (!em.leido) return <div className="f3-caja f3e-cargando" role="status" data-prueba="paso3-leyendo">Leyendo lo que se va a emitir…</div>

  const nuevas = filas.length
  const totalCent = filas.reduce((t, f) => t + f.totalCent, 0)
  const emitidasN = em.deEsta.filter((e) => !e.prueba).length
  const vbOk = vistoBuenoVale(p.vistoBueno, nuevas, totalCent)
  const motivo = !nuevas ? null : em.bloqueo ?? p.bloqueo ?? (!vbOk ? 'Falta el visto bueno de la gestoría.' : null)
  const puede = nuevas > 0 && !motivo && !em.ocupado && !em.seVe
  const q = buscar.trim().toLowerCase()
  const nombreEmitida = (cli: number, serie: string) => (serie === '3' ? em.contasimple.find((x) => x.cliente === cli)?.nombre : p.revision.facturas.find((x) => x.cliente.codigo === cli)?.cliente.nombre)
    ?? em.csMes?.facturas.find((x) => x.cliente === cli)?.nombre ?? `Cliente ${cli}`
  const lista: FilaPaso3[] = verEmitidas
    ? em.deEsta.map((e) => ({ clave: e.invoiceId, serie: e.serie, cliente: nombreEmitida(e.cliente, e.serie), nif: '', concepto: e.prueba ? 'Factura de prueba' : '', baseCent: 0, ivaCent: 0,
        totalCent: e.totalCent, conSuplido: false, cobro: e.fecha, fecha: e.fecha, ajustada: false, numero: e.numero }))
    : filas
  const vistas = lista.filter((f) => !q || `${f.cliente} ${f.nif} ${f.concepto} ${f.numero ?? ''}`.toLowerCase().includes(q))
  const series = (['1', '3'] as const).filter((s) => filas.some((f) => f.serie === s))
  const env = envio ? paraEnviar(envio.facturas) : null
  const sal = envio ? salida(envio.ajuste, p.empresa.nombre) : null
  const envioListo = !!envio && envio.ajuste.encendido && !!sal?.lista

  const bajar = async (que: 'pdf' | 'excel') => {
    setFrase({ estado: 'trabajando', frase: que === 'pdf' ? 'Preparando el PDF…' : 'Preparando el Excel…' })
    try { setFrase({ estado: 'bien', frase: await (que === 'pdf' ? p.alBajarPdf() : p.alBajarExcel()) }) } catch (e) { setFrase({ estado: 'mal', frase: e instanceof Error ? e.message : String(e) }) }
  }
  const darVistoBueno = async () => {
    setVbOcupado(true)
    try { setFrase({ estado: 'bien', frase: await p.alVistoBueno(totalCent, nuevas) }) } catch (e) { setFrase({ estado: 'mal', frase: e instanceof Error ? e.message : String(e) }) }
    finally { setVbOcupado(false) }
  }
  const enviar = async (l: readonly FacturaParaEnviar[]) => {
    setPreguntaEnvio(null); setEnviado(null)
    try {
      const t = await enviarTanda(l, false, p.quien, setEnviando)
      setEnviado({ frase: `Enviadas ${t.bien} de ${n(t.de, 'factura', 'facturas')}${sal ? ` desde ${sal.texto}` : ''}.`, fallos: t.parada ? [t.parada, ...t.mal] : t.mal, at: new Date().toISOString() })
    } finally { setEnviando(null); setVueltaEnvio((v) => v + 1) }
  }

  const ult = em.deEsta.length ? rangosEmitidos(em.deEsta.filter((e) => !e.prueba)) : ''
  return (
    <div className="f3-cuerpo" data-prueba="revisar-emitir">
      <section className="f3e-izq">
        {emitidasN > 0 && (
          <div className="f3e-emitido" role="status" data-prueba="emitidas">
            <span className="f3e-ok" aria-hidden="true">✓</span>
            <div><b>Emitidas: {n(emitidasN, 'factura', 'facturas')}{ult ? ` (${ult})` : ''}</b>
              <div className="f3-apoyo">{euros(em.deEsta.filter((e) => !e.prueba).reduce((t, e) => t + e.totalCent, 0))} · cada una con la fecha de su cobro, o la de la última factura de su serie si es posterior.{em.sinPdf ? ` ${n(em.sinPdf, 'no tiene', 'no tienen')} su PDF todavía.` : ''}</div></div>
            {em.sinPdf > 0 && !em.enMarcha && <button type="button" className="f3-enlace f3e-der" data-prueba="hacer-pdf" disabled={em.ocupado} onClick={() => void em.pdfsQueFaltan()}>Hacer los {em.sinPdf} PDF que faltan</button>}
          </div>
        )}
        <div className="f3-caja f3e-tabla-caja">
          <div className="f3e-barra">
            <h2 data-prueba="titulo-paso3">{verEmitidas ? `Facturas emitidas en ${p.nombreMes}` : emitidasN ? `Nuevo para facturar: ${n(nuevas, 'cobro', 'cobros')}, ${euros(totalCent)}` : 'Facturas que se van a emitir'}</h2>
            <label className="f3e-buscar"><span className="f3e-lupa" aria-hidden="true">⌕</span>
              <input type="search" placeholder="Buscar cliente, NIF o concepto" aria-label="Buscar cliente, NIF o concepto" value={buscar} onChange={(e) => setBuscar(e.target.value)} data-prueba="buscar-factura" /></label>
            <div className="f3e-der">
              {emitidasN > 0 && <button type="button" className="f3-enlace" data-prueba="ver-emitidas" onClick={() => setVerEmitidas((x) => !x)}>{verEmitidas ? 'Ver lo nuevo' : 'Ver las emitidas'}</button>}
              <button type="button" className="f3-enlace" data-prueba="bajar-pdf" onClick={() => void bajar('pdf')}>PDF</button>
              <button type="button" className="f3-enlace" data-prueba="bajar-excel" onClick={() => void bajar('excel')}>Excel</button>
            </div>
          </div>
          {frase && <div className="f3-pie" style={{ paddingBottom: 0 }}><span className="f3-frase" data-tono={frase.estado} role="status" data-prueba="frase-paso3">{frase.frase}</span></div>}
          <div className="f3e-tabla">
            {vistas.length ? (
              <table>
                <colgroup><col style={{ width: 62 }} /><col style={{ width: 118 }} /><col style={{ width: '20%' }} /><col style={{ width: 104 }} /><col /><col style={{ width: 92 }} /><col style={{ width: 80 }} /><col style={{ width: 96 }} /><col style={{ width: 44 }} /></colgroup>
                <thead><tr><th>Fecha</th><th>Nº de factura</th><th>Cliente</th><th>NIF</th><th>Concepto</th><th className="f3-num">Base</th><th className="f3-num">IVA</th><th className="f3-num">Total</th><th><span className="f3e-oculto">Ver</span></th></tr></thead>
                <tbody>{vistas.map((f) => [
                  <tr key={f.clave} data-prueba="fila-factura" data-serie={f.serie} className={f.ajustada ? 'f3e-ajus' : undefined}>
                    <td className="f3e-gris">{dia(f.fecha)}</td>
                    <td className="f3e-gris f3e-nowrap">{f.numero ?? '—'}</td>
                    <td className="f3e-cli" title={f.cliente}>{f.cliente}</td>
                    <td className="f3e-gris">{f.nif || '—'}</td>
                    <td className="f3e-gris" title={f.concepto}>{f.conSuplido && <span className="f3e-chip">Suplido</span>}{f.serie === '3' && !verEmitidas && <span className="f3e-chip f3e-chip-serie">Contasimple</span>}{f.concepto}</td>
                    <td className="f3-num">{verEmitidas ? '' : euros(f.baseCent)}</td>
                    <td className="f3-num">{verEmitidas ? '' : euros(f.ivaCent)}</td>
                    <td className="f3-num f3e-fuerte">{euros(f.totalCent)}</td>
                    <td>{!verEmitidas && <button type="button" className="f3-enlace" data-prueba="ver-factura" onClick={() => p.alVer(f.clave)}>Ver</button>}</td>
                  </tr>,
                  f.ajustada && !verEmitidas && <tr key={`${f.clave}-nota`} className="f3e-nota-fila"><td /><td colSpan={8}><span className="f3-marca f3e-marca-duda">cobrado el {dia(f.cobro)}; lleva la fecha de la última factura de la serie</span></td></tr>,
                ])}</tbody>
              </table>
            ) : (
              <p className="f3e-vacio" data-prueba="nada-que-emitir">{q ? 'Ninguna factura encaja con lo que buscas.' : `✓ Todo lo cobrado ya tiene su factura. Si mañana entra algo nuevo, aparecerá aquí.`}</p>
            )}
          </div>
          <div className="f3e-pie3"><span>{vistas.length} de {n(lista.length, 'factura', 'facturas')}{q ? ' (filtradas)' : ''}</span><span>Total de la lista: <b>{euros(lista.reduce((t, f) => t + f.totalCent, 0))}</b></span></div>
        </div>
        {/* R23n · Las simplificadas (serie S, sin destinatario): se emiten aparte, con su botón. */}
        <SimplificadasQbo empresaId={p.empresa.id} accountId={p.accountId} mes={p.mes} emisor={p.emisor} quien={p.quien} encendido={em.n?.encendido ?? false} />
      </section>

      <aside className="f3-lado">
        <div className="f3-caja f3-resumen" data-prueba="resumen-3">
          <div className="f3-resumen-t">{emitidasN ? 'Nuevo para emitir' : 'Vas a emitir'}</div>
          <div className="f3-resumen-cifra" data-prueba="resumen3-total">{euros(totalCent)}</div>
          <div className="f3-apoyo" data-prueba="resumen3-facturas">{n(nuevas, 'factura', 'facturas')}</div>
          <dl>
            {series.length ? series.map((s) => <div key={s}><dt>{NOMBRE_SERIE[s]}</dt><dd className="f3e-rango" data-prueba={`rango-${s}`}>{rangoDeSerie(filas, s) ?? '—'}</dd></div>)
              : <div><dt>Numeración</dt><dd>—</dd></div>}
            <div className="f3e-regla"><dt>Fecha de cada factura</dt><dd>el día de su cobro, o la de la última factura de la serie si es posterior</dd></div>
          </dl>
        </div>
        {nuevas > 0 && (
          <button type="button" className="f3e-vb" data-si={vbOk ? 'si' : undefined} data-prueba="visto-bueno" aria-pressed={vbOk} disabled={vbOk || vbOcupado} onClick={() => void darVistoBueno()}>
            <span className="f3e-ck" aria-hidden="true">{vbOk ? '✓' : ''}</span>
            <span className="f3e-vb-tx"><b>Visto bueno de la gestoría</b>
              <small>{vbOk ? `Dado por ${p.vistoBueno?.quien ?? 'alguien de la gestoría'}${hora(p.vistoBueno?.at) ? ` · hoy ${hora(p.vistoBueno?.at)}` : ''}` : vbOcupado ? 'Guardando…' : 'He revisado la lista y está bien.'}</small></span>
          </button>
        )}
        {em.erp10Fallo && <div className="f3-aviso" data-tono="mal" role="alert" data-prueba="erp10-fallo">✕ {em.erp10Fallo}</div>}
        {em.incidencias && em.incidencias.length > 0 && (
          <div className="f3-aviso" data-tono="mal" role="region" aria-label="Antes de emitir, arregla esto" data-prueba="incidencias">
            <b>Antes de emitir, arregla esto · {em.incidencias.length}</b>
            <ul className="f3e-lista">{em.incidencias.map((x, i) => <li key={`${x.cliente ?? 'lote'}-${i}`} data-prueba="incidencia"><b>{x.nombre}</b>: {x.porque}{x.ficha && <> · <a href={x.ficha}>Completar la ficha</a></>}</li>)}</ul>
          </div>
        )}
        {em.seVe && em.trabajo && (
          <div className="f3-caja f3e-avance" data-prueba="avance-emitir">
            <div role="progressbar" aria-label="Emitiendo las facturas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={em.pct} className="f3e-barra-avance" data-tono={em.trabajo.estado === 'fallo' ? 'mal' : undefined}><div style={{ width: `${em.pct}%` }} /></div>
            <p role="status" data-prueba="linea-avance">{lineaDeAvance(em.trabajo)}</p>
            {em.trabajo.estado === 'fallo' && <button type="button" className="f3d-cambiar" disabled={em.ocupado} onClick={() => void em.seguir()} data-prueba="seguir-emitiendo">Seguir emitiendo ({em.trabajo.n - em.trabajo.hechas} que faltan)</button>}
          </div>
        )}
        {em.avance && <div className="f3-apoyo" role="status">{em.avance}</div>}
        {em.hecho && <div className="f3-aviso" data-tono="ok" role="status" data-prueba="emitir-hecho">✓ {em.hecho}</div>}
        {em.fallo && <div className="f3-aviso" data-tono="mal" role="alert" data-prueba="emitir-fallo">✕ {em.fallo}</div>}

        <div className="f3e-abajo">
          {motivo && <div className="f3-nota f3e-motivo" data-prueba="por-que-no-emitir">{motivo}</div>}
          {emitidasN > 0 && nuevas > 0 && (
            <button type="button" className="f3e-sec" disabled={!puede} onClick={() => void em.preparar()} data-prueba="emitir">Emitir {n(nuevas, 'factura nueva', 'facturas nuevas')}</button>
          )}
          {!emitidasN && (
            <button type="button" className="f3-principal" disabled={!puede} onClick={() => void em.preparar()} data-prueba="emitir">{nuevas ? `Emitir ${n(nuevas, 'factura', 'facturas')}` : 'Nada que emitir'}</button>
          )}
          {emitidasN > 0 && (
            <div className="f3e-enviar" data-prueba="bloque-enviar">
              {enviado && (
                <div className="f3-aviso" data-tono={enviado.fallos.length ? 'mal' : 'ok'} role="status" data-prueba="envio-hecho">
                  <b>{enviado.frase}</b>{env && env.sinCorreo > 0 ? ` · ${n(env.sinCorreo, 'pendiente', 'pendientes')} de correo` : ''}
                  {enviado.fallos.length > 0 && <ul className="f3e-lista">{enviado.fallos.map((x) => <li key={x}>{x}</li>)}</ul>}
                </div>
              )}
              {envioError && <div className="f3-aviso" data-tono="mal" role="alert">No se puede leer el correo de las facturas emitidas: {envioError}</div>}
              {env && (
                <>
                  <button type="button" className="f3-principal f3e-enviar-boton" data-prueba="enviar-clientes" disabled={!envioListo || !env.listas.length || !!enviando}
                    onClick={() => setPreguntaEnvio(env.listas)}>
                    {enviando ?? (env.listas.length ? `✉ Enviar ${n(env.listas.length, 'factura', 'facturas')} a los clientes` : 'No queda ninguna por enviar')}
                  </button>
                  <div className="f3e-correos" data-prueba="correos">{env.listas.length} con correo · <span className="f3d-duda">{env.sinCorreo} sin correo</span>
                    {env.sinCorreo > 0 && <>: <button type="button" className="f3-enlace" data-prueba="completar-correos" onClick={p.alCompletarCorreos}>completar</button></>}</div>
                  <div className="f3-nota" data-prueba="envio-desde">
                    {!envio!.ajuste.encendido
                      ? <>El envío a clientes está apagado en esta empresa: se enciende en <Link to={rutaAjustes('ejercicio')}>Ajustes › Ejercicio</Link>.</>
                      : sal?.falta ? <>{sal.falta} Se hace en <Link to={rutaAjustes('ejercicio')}>Ajustes › Ejercicio</Link>.</>
                      : <>Se envían desde {sal?.texto}. Antes de enviar, te digo a quién.</>}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      {em.confirmar && (
        <>
          <div className="f3-velo" aria-hidden="true" />
          <div className="f3d-modal" role="alertdialog" aria-modal="true" aria-label="Confirmar la emisión" data-prueba="confirmar-emitir">
            <h3>¿Emitir {n(nuevas, 'factura', 'facturas')}?</h3>
            <p data-prueba="frase-confirmar">{em.confirmar.frase.replace(/ ¿Emitir\?$/, '')} Una factura emitida no se borra: se corrige con otra. Se emiten en segundo plano: puedes cerrar esta pantalla.</p>
            <div className="f3d-modal-bot">
              <button type="button" className="f3d-cambiar" onClick={() => em.setConfirmar(null)}>Cancelar</button>
              <button type="button" className="f3-principal" style={{ width: 'auto', padding: '0 20px' }} data-prueba="si-emitir" disabled={em.ocupado} onClick={() => void em.emitirTodo()}>Sí, emitir</button>
            </div>
          </div>
        </>
      )}
      {preguntaEnvio && sal && (
        <>
          <div className="f3-velo" aria-hidden="true" />
          <div className="f3d-modal" role="alertdialog" aria-modal="true" aria-label="Confirmar el envío" data-prueba="confirmar-envio">
            <h3>¿Enviar {n(preguntaEnvio.length, 'factura', 'facturas')} a los clientes?</h3>
            <p data-prueba="frase-envio">{fraseEnviar(preguntaEnvio, sal.texto).replace(/ ¿Enviar\?$/, '')} Cada cliente recibe un correo con su factura en PDF, la misma que se emitió. {env && env.sinCorreo ? `${n(env.sinCorreo, 'factura se queda', 'facturas se quedan')} sin enviar porque su ficha no tiene correo.` : ''}</p>
            <div className="f3d-modal-bot">
              <button type="button" className="f3d-cambiar" onClick={() => setPreguntaEnvio(null)}>Cancelar</button>
              <button type="button" className="f3-principal" style={{ width: 'auto', padding: '0 20px' }} data-prueba="si-enviar" onClick={() => void enviar(preguntaEnvio)}>Sí, enviar</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
