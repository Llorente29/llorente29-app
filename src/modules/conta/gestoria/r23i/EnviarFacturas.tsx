// src/modules/conta/gestoria/r23i/EnviarFacturas.tsx
//
// R23i · «Enviar las facturas» de «Facturar el mes», después de emitir. Para un administrativo, en palabras sencillas:
//   · arriba, en una línea, si se puede enviar o no («El envío de facturas a clientes está apagado…», con su enlace a
//     Ajustes) y desde qué remitente sale;
//   · un solo botón grande, «Enviar N facturas», que antes pregunta en claro: «Vas a enviar N facturas a N clientes desde
//     <remitente>. ¿Enviar?». Mientras envía, «Enviando 3 de 12…»; al acabar, cuántas salieron y cuáles no, con su porqué;
//   · la lista de las emitidas del mes: número, cliente, el correo de su ficha (si falta, el aviso y «Ponerlo en la ficha»),
//     el estado (sin enviar / enviada el … / no se envió: motivo / rebotada) y, en cada una, «Ver el correo», «Enviar» o
//     «Reenviar»;
//   · «Ver el correo»: cómo le llega (de, para, asunto y texto) y el PDF adjunto, el guardado al emitir.
// La base lo comprueba todo otra vez al enviar (el interruptor, el PDF, el correo de la ficha): la pantalla solo ordena y dice.
// Cada botón confirma o falla en pantalla, con su contenido (regla 8).

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAjustes, rutaFichaTercero } from '@/config/navegacion'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { correoFacturaQbo, mesEnPalabras, nombreAdjunto } from '../../../../../supabase/functions/_shared/facturaQboCorreo'
import { BUZON_FACTURAS } from '../../../../../supabase/functions/_shared/facturaVentaCorreo'
import { enviarFactura, leerEnvioDelMes, urlPdfGuardado, type EnvioDelMes, type FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'
import { estadoEnPalabras, fraseConfirmar, porEnviar, salida, situacion } from './enviar'

export interface PropsEnviarFacturas {
  empresa: { id: string; nombre: string }
  mes: string
  quien: string | null
  alVolver: () => void
}

const PAUSA_MS = 600 // el proveedor admite pocos envíos por segundo: uno cada poco más de medio segundo

export function EnviarFacturas(p: PropsEnviarFacturas) {
  const [d, setD] = useState<EnvioDelMes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [preguntando, setPreguntando] = useState<readonly FacturaParaEnviar[] | null>(null)
  const [avance, setAvance] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallos, setFallos] = useState<string[]>([])
  const [viendo, setViendo] = useState<FacturaParaEnviar | null>(null)

  useEffect(() => {
    let vivo = true
    leerEnvioDelMes(p.empresa.id, p.mes).then((x) => { if (vivo) { setD(x); setError(null) } }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [p.empresa.id, p.mes, vuelta])

  const listas = useMemo(() => (d ? porEnviar(d.facturas) : []), [d])

  if (error) return <section className="r23i" data-prueba="enviar-facturas">
    <p className="r23i-aviso" data-tono="mal" role="alert">No se puede leer lo emitido del mes: {error}</p>
    <button type="button" className="r23i-sec" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button></section>
  if (!d) return <p style={{ padding: 24 }} role="status">Leyendo las facturas emitidas…</p>

  // R23s · Por dónde salen (el Gmail de la empresa o el servicio de correo de Sumied) y si se puede enviar ya.
  const sal = salida(d.ajuste, p.empresa.nombre)
  const remitente = sal.remitente
  const responder = d.ajuste.via === 'gmail' ? (d.ajuste.responderA ?? d.ajuste.gmail.desde) : (d.ajuste.responderA ?? d.ajuste.empresaCorreo)
  const encendido = d.ajuste.encendido && sal.lista
  const cuenta = (t: ReturnType<typeof situacion>['tipo']) => d.facturas.filter((f) => situacion(f).tipo === t).length
  const sinCorreo = cuenta('sin_correo') + cuenta('correo_malo')
  const enviadas = cuenta('enviada')
  const conProblema = cuenta('rebotada') + d.facturas.filter((f) => f.ultimo?.estado === 'fallo').length

  async function enviar(lista: readonly FacturaParaEnviar[], reenvio: boolean) {
    setPreguntando(null); setOcupado(true); setHecho(null); setFallos([])
    const mal: string[] = []
    let bien = 0
    // R23s · Si Gmail pone un límite o Google retira el permiso, se para: lo que queda se envía después.
    let parada: string | null = null
    try {
      for (let i = 0; i < lista.length; i++) {
        const f = lista[i]
        setAvance(lista.length === 1 ? `Enviando la ${f.numero}…` : `Enviando ${i + 1} de ${lista.length}…`)
        const r = await enviarFactura(f.invoiceId, reenvio, p.quien)
        if (r.enviado) bien++; else mal.push(`${f.numero} (${f.cliente}): ${r.texto}`)
        if (r.limite || r.reconectar) {
          const quedan = lista.length - i - 1
          parada = r.limite
            ? `Gmail ha puesto un límite de envíos por ahora: se ha parado${quedan ? ` y quedan ${quedan} por enviar` : ''}. Vuelve a pulsar «Enviar» dentro de un rato; las ya enviadas no se repiten.`
            : `Google ya no deja a Sumied enviar desde el Gmail de la empresa: se ha parado${quedan ? ` y quedan ${quedan} por enviar` : ''}. Vuelve a conectar en Ajustes › Ejercicio.`
          break
        }
        if (i < lista.length - 1) await new Promise((x) => setTimeout(x, PAUSA_MS))
      }
      setHecho(lista.length === 1
        ? (bien ? `Enviada la ${lista[0].numero} a ${lista[0].correo}.` : null)
        : `Enviadas ${bien} de ${lista.length} ${lista.length === 1 ? 'factura' : 'facturas'}.${mal.length ? ` No se ${mal.length === 1 ? 'envió 1' : `enviaron ${mal.length}`}: abajo, el porqué.` : ''}`)
      setFallos(parada ? [parada, ...mal] : mal)
    } finally { setOcupado(false); setAvance(null); setVuelta((v) => v + 1) }
  }

  return (
    <section className="r23i" aria-label="Enviar las facturas" data-prueba="enviar-facturas">
      <button type="button" className="r23i-sec" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button>
      <h1 className="r23i-titulo">Enviar las facturas de {mesEnPalabras(p.mes).replace(/ de \d{4}$/, '')}</h1>
      <p className="r23i-sub">{p.empresa.nombre} · cada cliente recibe su factura en PDF, la misma que se emitió, en el correo de su ficha.</p>
      <p className="r23i-sale" data-prueba="envio-sale-desde">Sale desde <strong>{sal.texto}</strong></p>
      {d.ajuste.encendido && sal.falta && (
        <p className="r23i-aviso" data-tono="duda" role="note" data-prueba="envio-falta-gmail">
          {sal.falta} No se puede enviar nada hasta entonces: se hace en <Link to={rutaAjustes('ejercicio')}>Ajustes › Ejercicio › «Envío de facturas a clientes»</Link>.
        </p>
      )}

      {!encendido && (
        <p className="r23i-aviso" data-tono="duda" role="note" data-prueba="envio-apagado">
          El envío de facturas a clientes está apagado en esta empresa: no se puede enviar nada.
          Se enciende en <Link to={rutaAjustes('ejercicio')}>Ajustes › Ejercicio › «Envío de facturas a clientes»</Link>.
        </p>
      )}

      <div className="r23i-tarjeta">
        <div className="r23i-cifras" data-prueba="envio-resumen">
          <div><span className="r23i-cifra">{listas.length}</span><span>por enviar</span></div>
          <div><span className="r23i-cifra">{enviadas}</span><span>ya enviadas</span></div>
          <div data-tono={sinCorreo ? 'duda' : undefined}><span className="r23i-cifra">{sinCorreo}</span><span>sin correo en la ficha</span></div>
          <div data-tono={conProblema ? 'mal' : undefined}><span className="r23i-cifra">{conProblema}</span><span>con algún problema</span></div>
        </div>
        <p className="r23i-desde" data-prueba="envio-remitente">{remitente ? <>Salen desde <strong>{remitente}</strong></> : 'Aún no se sabe desde qué dirección salen'}{responder ? <>; las respuestas van a <strong>{responder}</strong></> : null}.</p>
        {!preguntando && (
          <button type="button" className="r23i-boton" disabled={ocupado || !encendido || listas.length === 0} onClick={() => setPreguntando(listas)} data-prueba="enviar-todas">
            {listas.length === 0 ? 'No queda ninguna por enviar' : `Enviar ${listas.length} ${listas.length === 1 ? 'factura' : 'facturas'}`}
          </button>
        )}
        {preguntando && (
          <div className="r23i-confirmar" role="alertdialog" aria-label="Confirmar el envío" data-prueba="confirmar-envio">
            <p>{fraseConfirmar(preguntando, remitente)}</p>
            <div className="r23i-botones">
              <button type="button" className="r23i-boton" onClick={() => { void enviar(preguntando, preguntando.length === 1 && preguntando[0].yaEnviada) }}>Sí, enviar</button>
              <button type="button" className="r23i-sec" onClick={() => setPreguntando(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {avance && <p role="status" className="r23i-frase">{avance}</p>}
        {hecho && <p role="status" className="r23i-aviso" data-tono="bien" data-prueba="envio-hecho">{hecho}</p>}
        {fallos.length > 0 && (
          <ul className="r23i-aviso r23i-fallos" data-tono="mal" role="alert" data-prueba="envio-fallos">{fallos.map((x) => <li key={x}>{x}</li>)}</ul>
        )}
      </div>

      {d.facturas.length === 0
        ? <p className="r23i-frase" data-prueba="nada-que-enviar">Aún no hay ninguna factura emitida de {mesEnPalabras(p.mes)}. Primero, «Emitir las facturas».</p>
        : (
          <table className="r23i-tabla" aria-label="Facturas emitidas del mes">
            <thead><tr><th>Factura</th><th>Cliente</th><th>Correo de envío</th><th>Cómo está</th><th aria-label="Qué hacer"></th></tr></thead>
            <tbody>{d.facturas.map((f) => {
              const s = situacion(f)
              const e = estadoEnPalabras(f)
              return (
                <tr key={f.invoiceId} data-prueba={`envio-${f.numero}`}>
                  <td><strong>{f.numero}</strong>{f.prueba ? ' (prueba)' : ''}<br /><span className="r23i-suave">{euros(f.totalCent)}</span></td>
                  <td>{f.cliente}</td>
                  <td>
                    {s.tipo === 'sin_correo' || s.tipo === 'correo_malo'
                      ? <span className="r23i-falta">{s.tipo === 'sin_correo' ? 'Falta el correo' : `El correo «${s.correo}» no vale`}
                          {f.partyId && <> · <Link to={rutaFichaTercero(f.partyId)}>Ponerlo en la ficha</Link></>}</span>
                      : f.correo}
                  </td>
                  <td data-tono={e.tono}>{s.tipo === 'sin_pdf' ? 'Aún no tiene su PDF: hazlo en «Emitir las facturas»' : e.texto}</td>
                  <td className="r23i-acciones">
                    <button type="button" className="r23i-enlace" onClick={() => setViendo(f)} disabled={!f.conPdf}>Ver el correo</button>
                    {(s.tipo === 'lista') && <button type="button" className="r23i-enlace" disabled={ocupado || !encendido} onClick={() => setPreguntando([f])}>Enviar</button>}
                    {(s.tipo === 'enviada' || s.tipo === 'rebotada') && f.correoVale && f.conPdf &&
                      <button type="button" className="r23i-enlace" disabled={ocupado || !encendido} onClick={() => setPreguntando([{ ...f, yaEnviada: true }])}>Reenviar</button>}
                  </td>
                </tr>
              )
            })}</tbody>
          </table>
        )}

      {viendo && <VistaPrevia f={viendo} d={d} empresa={p.empresa.nombre} remitente={remitente || sal.texto} responder={responder} mes={p.mes}
        alCerrar={() => setViendo(null)} />}
      <p className="r23i-suave" style={{ marginTop: 16 }}>{d.ajuste.via === 'gmail'
        ? 'Las facturas enviadas quedan también en «Enviados» del Gmail de la empresa. El texto y la dirección se cambian en Ajustes › Ejercicio.'
        : `Sin remitente propio, los correos salen de ${BUZON_FACTURAS} con el nombre de la empresa. El texto se cambia en Ajustes › Ejercicio.`}</p>
    </section>
  )
}

/** Cómo le llega el correo al cliente, y el PDF adjunto (el guardado al emitir). */
function VistaPrevia(p: { f: FacturaParaEnviar; d: EnvioDelMes; empresa: string; remitente: string; responder: string | null; mes: string; alCerrar: () => void }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let vivo = true
    const leer = p.f.pdfPath ? urlPdfGuardado(p.f.pdfPath) : Promise.resolve(null)
    leer.then((u) => { if (vivo) setUrl(u) }, () => { if (vivo) setUrl(null) })
    return () => { vivo = false }
  }, [p.f.pdfPath])
  const c = correoFacturaQbo({ asunto: p.d.ajuste.asunto, cuerpo: p.d.ajuste.cuerpo }, { cliente: p.f.cliente || 'cliente', numero: p.f.numero, mes: p.mes, empresa: p.empresa })
  return (
    <div className="r23i-previa" role="dialog" aria-label={`Vista previa del correo de la ${p.f.numero}`} data-prueba="vista-previa">
      <div className="r23i-previa-cabeza">
        <h2>Así le llega a {p.f.cliente}</h2>
        <button type="button" className="r23i-sec" onClick={p.alCerrar}>Cerrar</button>
      </div>
      <dl className="r23i-sobre">
        <dt>De</dt><dd>{p.remitente}</dd>
        <dt>Para</dt><dd>{p.f.correo ?? <span className="r23i-falta">falta el correo en la ficha</span>}</dd>
        {p.responder && <><dt>Responder a</dt><dd>{p.responder}</dd></>}
        <dt>Asunto</dt><dd data-prueba="previa-asunto">{c.asunto}</dd>
        <dt>Adjunto</dt><dd>{nombreAdjunto(p.f.numero)}{url && <> · <a href={url} target="_blank" rel="noopener noreferrer">Abrir el PDF</a></>}</dd>
      </dl>
      <pre className="r23i-cuerpo" data-prueba="previa-cuerpo">{c.texto}</pre>
      {url === undefined && <p role="status">Abriendo el PDF guardado…</p>}
      {url === null && <p className="r23i-aviso" data-tono="duda">No se ha podido abrir el PDF guardado de la {p.f.numero}.</p>}
      {url && <iframe className="r23i-pdf" src={url} title={`PDF de la ${p.f.numero}`} />}
    </div>
  )
}
