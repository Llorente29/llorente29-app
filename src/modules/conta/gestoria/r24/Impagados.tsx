// src/modules/conta/gestoria/r24/Impagados.tsx
//
// R24 · paso 3 · «Impagados»: el seguimiento de los recibos devueltos y su recobro, fiel a la maqueta aprobada
// («Seguimiento de impagados» y «Reclamar»), con los tres cambios de Julio (26/11 y 30/11):
//   · sin «Volver a pasar el cargo» (no hay reintentos de GoCardless: tienen coste);
//   · «Si no paga, recordar a los 7 días» pasa a «cada 3 días, 3 avisos» (lo que diga Ajustes › Cobros);
//   · sin «Queda apuntado… en Bitrix24» (en Bitrix24 no se escribe nada ahora).
// Y WhatsApp no existe en Sumied: el aviso va por correo.
//
// Para un administrativo, en palabras sencillas:
//   · arriba, la lista del día: «Hoy tocan N avisos», cada uno con su cliente, qué aviso es, el importe con el recargo y
//     «Así le llega»; un botón grande «Enviar los N avisos» que antes pregunta cuántos, a quién y por cuánto;
//   · si «Reclamar solo» está apagado, falta el TPV o falta el Gmail de la empresa (el de las facturas), lo dice en una
//     línea y no deja enviar; si está todo, dice desde qué dirección salen;
//   · la deuda real: lo ya pagado por otra vía (transferencia, traspaso o tarjeta) no se reclama ni cuenta en «Te deben»;
//   · debajo, las cinco columnas; en cada tarjeta, «Reclamar» (para uno, también con su confirmación), «Dice que ha
//     pagado», «Pausar» o «Seguir» y, cuando ya no hay más avisos, «Dar por incobrable».
// La base lo comprueba todo otra vez al enviar: la pantalla solo ordena, enseña y pregunta. Nada pasa a pagado sin ver el
// dinero en el banco.

import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { rutaAjustes, rutaFichaTercero } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { correoRecobro, eurosCent, mesEnPalabras } from '../../../../../supabase/functions/_shared/cobros/recobroCorreo'
import { textoConfirmar } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { darIncobrable, enviarAviso, leerRecobro, pararRecobro, type DatosRecobro, type ReciboImpagado } from '@/modules/conta/services/recobroService'
import { bloqueoDe, COLUMNAS, columnaDe, debeCent, enRecobro, enlaceCent, enviados, lineasDe, listaDeHoy, pagadoOtraVia, paradaDe, preguntaLista, puedeReclamar, siNoPaga, totalDebe, type ListaDeHoy } from './impagados'

const PAUSA_MS = 600 // Gmail admite pocos envíos por segundo
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const ddmm = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')

export function ImpagadosPage() {
  const { accountId, cargando, userName } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  // Al volver a leer (tras enviar) se queda a la vista lo que había: no se pierde lo que ha pasado.
  const d = useLeerConservando(!cargando && accountId && empresa ? () => leerRecobro(empresa.id) : null, `${empresa?.id}:r24-impagados`, String(empresa?.id))
  if (!empresa) return <p style={{ padding: 24 }} role="status">Eligiendo la empresa…</p>
  return (
    <section className="r24" aria-label="Impagados" data-prueba="impagados">
      <h1 className="r24-titulo">Impagados</h1>
      {empresas.length > 1 && (
        <p className="r24-sub">
          <label>Empresa{' '}
            <select value={empresa.id} onChange={(e) => setParams({ empresa: e.target.value })} data-prueba="impagados-empresa">
              {empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
        </p>
      )}
      {d.error && <p className="r24-aviso" data-tono="mal" role="alert">No se han podido leer los impagados: {d.error} <button type="button" className="r24-enlace" onClick={d.recargar}>Reintentar</button></p>}
      {!d.error && !d.datos && <p role="status">Leyendo los impagados…</p>}
      {d.datos && <Impagados d={d.datos} quien={userName ?? null} alCambiar={d.recargar} />}
    </section>
  )
}

export interface PropsImpagados { d: DatosRecobro; quien: string | null; alCambiar: () => void }

export function Impagados({ d, quien, alCambiar }: PropsImpagados) {
  const hoy = useMemo(() => listaDeHoy(d), [d])
  const [preguntando, setPreguntando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [avance, setAvance] = useState<string | null>(null)
  const [hecho, setHecho] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [fallos, setFallos] = useState<string[]>([])
  const [viendo, setViendo] = useState<string | null>(null)
  const [reclamando, setReclamando] = useState<ReciboImpagado | null>(null)

  const bloqueo = bloqueoDe(d)
  const pagadosOtraVia = d.recibos.filter(pagadoOtraVia)
  const debe = totalDebe(d)
  const enCurso = d.recibos.filter(enRecobro).length

  async function enviarLista(lista: ListaDeHoy['avisos']) {
    setPreguntando(false); setOcupado(true); setHecho(null); setFallos([])
    const mal: string[] = []
    let bien = 0
    try {
      for (let i = 0; i < lista.length; i++) {
        const a = lista[i]
        setAvance(lista.length === 1 ? `Enviando el aviso a ${a.cliente}…` : `Enviando ${i + 1} de ${lista.length}…`)
        const r = await enviarAviso(a.reciboId, false, quien)
        if (r.enviado) bien++; else mal.push(`${a.cliente}: ${r.texto}`)
        // Gmail ha puesto un límite o hay que volver a conectar: se para aquí; los que faltan, se envían después.
        if (!r.enviado && (r.limite || r.reconectar)) { if (i < lista.length - 1) mal.push(`Faltan ${lista.length - i - 1} por enviar: se para aquí.`); break }
        if (i < lista.length - 1) await new Promise((x) => setTimeout(x, PAUSA_MS))
      }
      setHecho({ tono: mal.length ? 'mal' : 'bien', texto: `Enviados ${bien} de ${lista.length} ${lista.length === 1 ? 'aviso' : 'avisos'}.${mal.length ? ` No ${mal.length === 1 ? 'salió 1' : `salieron ${mal.length}`}: abajo, el porqué.` : ''}` })
      setFallos(mal)
    } finally { setOcupado(false); setAvance(null); alCambiar() }
  }

  const accion = async (p: Promise<{ frase: string }>) => {
    setOcupado(true); setHecho(null)
    try { const r = await p; setHecho({ tono: 'bien', texto: r.frase }) } catch (e) { setHecho({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false); alCambiar() }
  }

  const q = preguntaLista(hoy.avisos)
  return (
    <>
      <p className="r24-sub" data-prueba="impagados-total">Te deben <strong>{eurosCent(debe)}</strong> · {enCurso} {enCurso === 1 ? 'recibo devuelto' : 'recibos devueltos'} de {d.empresa}, de los tres últimos meses.</p>
      <p className="r24-nota">Cada devolución de GoCardless entra sola aquí. Pasa a «Pagado» cuando el dinero llega al banco, por cualquier vía.
        {pagadosOtraVia.length > 0 && <> {pagadosOtraVia.length === 1 ? '1 ya está pagado' : `${pagadosOtraVia.length} ya están pagados`} por transferencia o tarjeta ({eurosCent(pagadosOtraVia.reduce((x, r) => x + r.devueltoCent, 0))}): no cuentan como deuda.</>}
      </p>
      {!bloqueo && d.gmailDesde && <p className="r24-nota" data-prueba="impagados-desde">Los avisos salen desde <strong>{d.gmailDesde}</strong>, el correo de la empresa con el que se envían las facturas.</p>}

      {bloqueo && (
        <p className="r24-aviso" data-tono="duda" role="note" data-prueba="impagados-bloqueo">
          {bloqueo} <Link to={rutaAjustes(d.ajustes.reclamarSolo && !d.faltaTpv && d.faltaGmail ? 'ejercicio' : 'cobros')}>{d.ajustes.reclamarSolo && !d.faltaTpv && d.faltaGmail ? 'Ir a Ajustes › Ejercicio' : 'Ir a Ajustes › Cobros'}</Link>
        </p>
      )}

      <div className="r24-hoy" data-prueba="lista-de-hoy">
        <h2>{hoy.frase}</h2>
        <p className="r24-nota">Si no paga: {siNoPaga(d)}. Cada aviso lleva un enlace para pagar con tarjeta lo devuelto más {eurosCent(200)} de gastos de devolución.</p>
        {(hoy.avisos.length > 0 || hoy.sinPoder.length > 0) && (
          <ul className="r24-hoy-lista">
            {hoy.avisos.map((a) => (
              <li key={a.reciboId} data-prueba={`hoy-${a.reciboId}`}>
                <span><strong>{a.cliente}</strong> · aviso {a.n} de {a.de} · {eurosCent(a.enlaceCent)}<br /><span className="r24-suave">{a.correo}</span></span>
                <button type="button" className="r24-enlace" onClick={() => setViendo(viendo === a.reciboId ? null : a.reciboId)} aria-expanded={viendo === a.reciboId}>Así le llega</button>
              </li>
            ))}
            {hoy.sinPoder.map((x) => {
              const r = d.recibos.find((y) => y.id === x.reciboId)
              return (
                <li key={x.reciboId} data-tono="duda">
                  <span><strong>{x.cliente}</strong> · {x.porque}</span>
                  {r && <Link to={rutaFichaTercero(r.partyId)}>Ponerlo en la ficha</Link>}
                </li>
              )
            })}
          </ul>
        )}
        {viendo && (() => {
          const a = hoy.avisos.find((x) => x.reciboId === viendo)
          return a ? <div className="r24-asi" data-prueba="vista-previa" style={{ marginTop: 12 }}><strong>Así le llega · {a.asunto}</strong><pre>{a.texto}</pre></div> : null
        })()}
        {!preguntando && (
          <div className="r24-botones">
            <button type="button" className="r24-boton" data-prueba="enviar-avisos" disabled={ocupado || !!bloqueo || hoy.avisos.length === 0} onClick={() => setPreguntando(true)}>
              {hoy.avisos.length === 0 ? 'Hoy no hay avisos que enviar' : hoy.avisos.length === 1 ? 'Enviar el aviso' : `Enviar los ${hoy.avisos.length} avisos`}
            </button>
          </div>
        )}
        {preguntando && (
          <div className="r24-confirmar" role="alertdialog" aria-label="Confirmar los avisos" data-prueba="confirmar-avisos">
            <p>{q.pregunta}</p>
            <ul>{q.quienes.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className="r24-botones">
              <button type="button" className="r24-boton" onClick={() => void enviarLista(hoy.avisos)}>Sí, enviar</button>
              <button type="button" className="r24-sec" onClick={() => setPreguntando(false)}>Cancelar</button>
            </div>
          </div>
        )}
        {avance && <p role="status" className="r24-nota">{avance}</p>}
        {hecho && <p role="status" className="r24-aviso" data-tono={hecho.tono} data-prueba="impagados-hecho">{hecho.texto}</p>}
        {fallos.length > 0 && <ul className="r24-aviso" data-tono="mal" role="alert" data-prueba="impagados-fallos" style={{ paddingLeft: 32 }}>{fallos.map((x) => <li key={x}>{x}</li>)}</ul>}
      </div>

      <div className="r24-tablero" data-prueba="impagados-tablero">
        {COLUMNAS.map((c) => {
          const lista = d.recibos.filter((r) => columnaDe(r) === c.id)
          return (
            <section key={c.id} className="r24-col" aria-label={c.titulo} data-prueba={`columna-${c.id}`}>
              <h3><span>{c.titulo}</span><span>{lista.length}</span></h3>
              <p className="r24-col-ayuda">{c.ayuda}</p>
              {lista.length === 0 && <p className="r24-vacia">Ninguno.</p>}
              {lista.map((r) => <Tarjeta key={r.id} r={r} d={d} ocupado={ocupado} alReclamar={() => setReclamando(r)}
                alParar={(p) => void accion(pararRecobro(r.id, p, quien))} alIncobrable={() => void accion(darIncobrable(r.id, quien))} />)}
            </section>
          )
        })}
      </div>

      {reclamando && <Reclamar r={reclamando} d={d} quien={quien} alCerrar={() => setReclamando(null)} alEnviado={(t) => { setReclamando(null); setHecho(t); alCambiar() }} />}
    </>
  )
}

function Tarjeta({ r, d, ocupado, alReclamar, alParar, alIncobrable }: {
  r: ReciboImpagado; d: DatosRecobro; ocupado: boolean; alReclamar: () => void; alParar: (p: 'dice_que_ha_pagado' | 'pausado' | null) => void; alIncobrable: () => void
}) {
  const l = lineasDe(r, d)
  const vivo = enRecobro(r)
  const parada = paradaDe(r)
  const agotados = enviados(r).length >= d.ajustes.avisos
  return (
    <article className="r24-tarjeta" data-prueba={`recibo-${r.id}`}>
      <strong>{r.cliente}</strong>
      <span>{l.importe}{r.mes ? ` · ${mesEnPalabras(r.mes)}` : ''}</span>
      <span data-tono={l.tono}>{l.detalle}</span>
      {vivo && (
        <div className="r24-tarjeta-acciones">
          {!parada && !agotados && <button type="button" className="r24-enlace" disabled={ocupado} onClick={alReclamar}>Reclamar</button>}
          {!parada && <button type="button" className="r24-enlace" disabled={ocupado} onClick={() => alParar('dice_que_ha_pagado')}>Dice que ha pagado</button>}
          {!parada && <button type="button" className="r24-enlace" disabled={ocupado} onClick={() => alParar('pausado')}>Pausar</button>}
          {r.parada && <button type="button" className="r24-enlace" disabled={ocupado} onClick={() => alParar(null)}>Seguir con los avisos</button>}
          {(agotados || r.parada === 'pausado') && <button type="button" className="r24-enlace" disabled={ocupado} onClick={alIncobrable}>Dar por incobrable</button>}
        </div>
      )}
    </article>
  )
}

/** «Reclamar» para uno: el panel de la maqueta, con su confirmación antes de mandar. */
function Reclamar({ r, d, quien, alCerrar, alEnviado }: {
  r: ReciboImpagado; d: DatosRecobro; quien: string | null; alCerrar: () => void; alEnviado: (t: { tono: 'bien' | 'mal'; texto: string }) => void
}) {
  const [preguntando, setPreguntando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const puede = puedeReclamar(r, d)
  const n = enviados(r).length + 1
  const debe = debeCent(r)
  const c = correoRecobro({ asunto: d.ajustes.asunto, cuerpo: d.ajustes.cuerpo }, { cliente: r.cliente, mes: r.mes, devueltoCent: debe, empresa: d.empresa, enlace: '[enlace de pago]', n, de: d.ajustes.avisos })
  const total = enlaceCent(debe)
  const mandar = async () => {
    setOcupado(true); setFallo(null)
    try {
      const x = await enviarAviso(r.id, true, quien)
      if (x.enviado) alEnviado({ tono: 'bien', texto: x.texto }); else { setFallo(x.texto); setPreguntando(false) }
    } finally { setOcupado(false) }
  }
  return (
    <div className="r24-velo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="r24-panel" role="dialog" aria-modal="true" aria-label={`Reclamar a ${r.cliente}`} data-prueba="reclamar">
        <div className="r24-panel-cabeza">
          <div>
            <span className="r24-suave">{r.cliente} · te debe {eurosCent(debe)} desde el {ddmm(r.devueltoEl)}</span>
            <h2>Reclamar</h2>
          </div>
          <button type="button" className="r24-cerrar" aria-label="Cerrar" onClick={alCerrar}>×</button>
        </div>
        <div className="r24-panel-cuerpo">
          <fieldset className="r24-grupo">
            <legend>Cómo se le cobra</legend>
            <div className="r24-opcion" data-elegida="si">
              <label><input type="radio" name="como" checked readOnly /> Enlace de pago con tarjeta</label>
              <p>Redsys, como los que ya mandáis. Paga {eurosCent(total)}: lo devuelto más {eurosCent(200)} de gastos de devolución. Cuando el dinero llega al banco, Sumied lo da por pagado.</p>
            </div>
            <div className="r24-opcion" aria-disabled="true">
              <label><input type="radio" name="como" disabled /> Transferencia</label>
              <p>Aún no: falta decidir con QBO la cuenta y el texto.</p>
            </div>
          </fieldset>
          <div className="r24-dos">
            <div className="r24-dato">Por<span>Correo · {r.correoVale ? r.correo : 'falta en su ficha'}{d.gmailDesde ? ` · desde ${d.gmailDesde}` : ''}</span></div>
            <div className="r24-dato">Si no paga, recordar<span>{siNoPaga(d)}</span></div>
          </div>
          <div className="r24-asi" data-prueba="reclamar-previa">
            <span className="r24-suave">Así le llega · aviso {Math.min(n, d.ajustes.avisos)} de {d.ajustes.avisos} · {c.asunto}</span>
            <pre>{c.texto}</pre>
          </div>
          {!puede.si && <p className="r24-aviso" data-tono="duda" role="note" data-prueba="reclamar-no">{puede.porque}{!r.correoVale && <> · <Link to={rutaFichaTercero(r.partyId)}>Ponerlo en la ficha</Link></>}</p>}
          {preguntando && (
            <div className="r24-confirmar" role="alertdialog" aria-label="Confirmar el aviso" data-prueba="reclamar-confirmar">
              <p>{textoConfirmar([{ reciboId: r.id, cliente: r.cliente, n, de: d.ajustes.avisos, devueltoCent: debe, enlaceCent: total, vistaPrevia: c.texto }])}</p>
              <p className="r24-suave" style={{ fontWeight: 400 }}>Va a {r.correo}, desde {d.gmailDesde ?? 'el Gmail de la empresa'}.</p>
              <div className="r24-botones">
                <button type="button" className="r24-boton" disabled={ocupado} onClick={() => void mandar()}>{ocupado ? 'Enviando…' : 'Sí, enviar'}</button>
                <button type="button" className="r24-sec" disabled={ocupado} onClick={() => setPreguntando(false)}>No, todavía no</button>
              </div>
            </div>
          )}
          {fallo && <p className="r24-aviso" data-tono="mal" role="alert">{fallo}</p>}
        </div>
        <div className="r24-panel-pie">
          <button type="button" className="r24-sec" onClick={alCerrar}>Cancelar</button>
          <button type="button" className="r24-boton" disabled={!puede.si || preguntando || ocupado} onClick={() => setPreguntando(true)} data-prueba="reclamar-mandar">Mandar</button>
        </div>
      </div>
    </div>
  )
}
