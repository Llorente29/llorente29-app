// src/modules/conta/gestoria/g05/Cobro.tsx
//
// G05 · Tarea 4 · «REVISAR EL COBRO», fiel a la maqueta aprobada por Julio
// (Cobro.dc.html, nº 29): los cuatro pasos, la cabecera con los recibos y el
// total frente al mes anterior, «Con cambios» uno a uno (con «Lo he mirado,
// aprobar» si cambia más de un 30 %), «Igual que …» de una vez, «No entran en
// este cobro», la barra de «Enviar el cobro» con lo que falta y el aviso antes
// de enviar; y, ya enviado, «Cómo va cada recibo» con sus cuatro cifras.
// EP1 (24/12) · Se envía por partes: con el primer cargo no se cierra. Lo enviado y
// lo que falta se ven a la vez hasta que no queda ninguno por enviar.
// Solo pinta: recibe el modelo (modeloCobro.ts) y lo que hacer al pulsar.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { nombreDelMes, mesAnterior } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { avisoDeEnvio, botonDeAprobar, type ReciboEnRevision } from '../../../../../supabase/functions/_shared/cobro/revision'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import type { ModeloCobro } from './modeloCobro'
import type { Comprobacion, Confirmacion } from './datos'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'
import { bandaCobro } from './bandaCobro'
import { BandaCobro, DejarFuera } from './BandaCobro'
import { BarraFiltroCobro } from './BarraFiltroCobro'
import { filasDelCobro, sePuedeMarcar } from './filtroCobro'
import { emisionDeLoMarcado, notasMarcadas, totalTecleadoCuadra } from './seleccionCobro'
import type { Repetido } from './repetidosCobro'
import type { Frente } from './frenteAGocardless'

export interface PropsCobro {
  modelo: ModeloCobro
  empresa: string
  rutaVolver: string
  rutaFicha: (clienteId: string) => string
  /** «Ponerle la cuota»: a la ficha, con «+ Añadir» abierto. */
  rutaPonerCuota: (clienteId: string) => string
  /** Cada acción devuelve su frase (regla 8: confirma con contenido o falla en pantalla). */
  alPreparar: () => Promise<string>
  alDecidir: (reciboId: string, decision: 'pendiente' | 'aprobado' | 'este_mes_no') => Promise<string>
  alAprobarIguales: () => Promise<string>
  /** nº 46 · «Volver a cobrar» un recibo que paró su cliente desde el portal. */
  alReanudar?: (reciboId: string) => Promise<string>
  /** CAN1 · «Volver a cobrar» una nota cuyo cargo se canceló en GoCardless: queda por enviar (no crea ningún cargo). */
  alVolverACobrar?: (reciboId: string) => Promise<string>
  /** C3 · Con lo confirmado (cuántos cargos y por cuánto): el servidor no crea nada si ya no es lo mismo. SEL2 · `ids`: solo las notas marcadas. */
  alEnviar: (confirmar?: Confirmacion, ids?: string[]) => Promise<string>
  /** C3 · Comprobar en GoCardless, en vivo, qué pasará con cada nota (no crea nada). SEL2 · `ids`: solo las notas marcadas. */
  alComprobar?: (ids?: string[]) => Promise<Comprobacion>
  /** C1 · «Emitir las notas»: número fijo a las aprobadas (conta_notas_emitir). SEL2 · Con la lista exacta y su total: recuenta y no numera nada si no coincide. */
  alEmitir?: (seleccion?: { ids: string[]; totalCent: number }) => Promise<string>
  /** C1 · Anular una nota emitida que aún no se ha cargado, con su motivo. */
  alAnular?: (notaId: string, motivo: string) => Promise<string>
  /** C2 · El aviso de cargo por correo: una prueba a quien pulsa, o a cada cliente (con confirmación). */
  alAvisar?: (prueba: boolean, ids?: string[]) => Promise<string>
  /** CB2 · La comprobación del cobro de cada ficha (conta_cobro_comprobar): sale la banda con las que frenan. Sin ella, no hay banda. */
  comprobacion?: FichaCobro[]
  comprobacionError?: string | null
  /** CB2 · «Dejar fuera este mes» con su motivo (conta_cobro_dejar_fuera). */
  alDejarFuera?: (reciboId: string, motivo: string) => Promise<string>
  /** CB3 · La empresa de la pantalla y qué hacer tras un arreglo de un clic de la banda (volver a leer lo que haga falta). */
  empresaId?: string
  alArreglado?: () => void
  /** Q08 · Frente a GoCardless (FrenteAGocardless): lo que cobraría Sumied al lado de lo que cobrará GoCardless, arriba. */
  frente?: ReactNode
  /** SEL1 · Los datos de GoCardless por ficha (el mismo cálculo del frente) para el importe que manda en la barra de filtro. */
  frenteDatos?: Frente | null
  /** EP1 · Los clientes cuya cuota repite un cargo suelto de GoCardless: no se pueden marcar. 'leyendo' mientras no se sabe: no se numera nada. */
  repetidos?: Repetido[] | 'leyendo'
  /** EP1 · «Volver a leer GoCardless»: tras cancelar allí el que sobraba, para que el cliente deje de estar parado. */
  alLeerGc?: () => Promise<string>
}

const PASOS: [string, string][] = [['Revisar', 'Lo que cambia'], ['Enviar el cobro', 'Aviso el día 2'], ['Cobrado', 'Cargo el día 4'], ['Facturado', 'Sale solo']]
const idDe = (x: ReciboEnRevision) => x.recibo.clave
/** nº 46 · El principio de la marca de un recibo que paró su cliente (conta_recibo_parar, 1500). */
export const MARCA_CLIENTE = 'El cliente no está de acuerdo'
const antes = (x: ReciboEnRevision) => (x.recibo.anteriorCent ? euros(x.recibo.anteriorCent) : 'nuevo')
const porque = (x: ReciboEnRevision) => x.recibo.cambios.map((c) => c.texto).join(' ')

export function Cobro(p: PropsCobro) {
  const { modelo: m } = p
  const r = m.revision
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [frase, setFrase] = useState<{ texto: string; mal: boolean } | null>(null)
  const [verIguales, setVerIguales] = useState(false)
  const [avisoAbierto, setAvisoAbierto] = useState(false)
  const [confirmandoAviso, setConfirmandoAviso] = useState(false)
  // C1 · La nota que se está anulando y su motivo (en la propia fila, sin ventanas del navegador).
  const [anulando, setAnulando] = useState<{ id: string; motivo: string } | null>(null)
  // C3 · Lo último comprobado en GoCardless (en vivo): qué cargo sale, cuál se une y cuál se para.
  const [comprobado, setComprobado] = useState<Comprobacion | null>(null)
  const leyendo = p.repetidos === 'leyendo'
  const repetidos = p.repetidos && p.repetidos !== 'leyendo' ? p.repetidos : []
  // SEL2 · Lo marcado manda. Por defecto, todo lo que se puede marcar; se guarda lo que la persona quita (lo no marcado queda pendiente).
  const filasCobro = filasDelCobro([...r.conCambios, ...r.igual, ...m.fueraDeEsteCobro, ...r.noEntran.flatMap((z) => (z.recibo ? [z.recibo] : []))], p.frenteDatos ?? null, p.comprobacion, new Set(repetidos.map((x) => x.clave)))
  const [quitadas, setQuitadas] = useState<Set<string>>(() => new Set())
  const marcadas = new Set(filasCobro.filter((f) => sePuedeMarcar(f) && !quitadas.has(f.clave)).map((f) => f.clave))
  const cambiarMarcadas = (sig: Set<string>) => { setComprobado(null); setQuitadas(new Set(filasCobro.filter((f) => !sig.has(f.clave)).map((f) => f.clave))) }
  const frenan = new Set(filasCobro.filter((f) => f.estados.includes('frena')).map((f) => f.clave))
  const emision = emisionDeLoMarcado(m.notas, marcadas, frenan)
  const conNota = notasMarcadas(m.notas.emitidas, marcadas)
  const idsConNota = conNota.map((n) => n.id)
  // EP1 · Se envía lo marcado que tenga nota; el resto sigue por enviar.
  const nDe = (clave: 'por_enviar' | 'parados') => m.reparto.partes.find((x) => x.clave === clave)?.n ?? 0
  const quedan = nDe('por_enviar') - conNota.length
  const parados = nDe('parados')
  // C3 · Con lo comprobado en vivo, el aviso habla de lo que de verdad sale: sin las que ha parado GoCardless.
  const paradasEnVivo = new Set((comprobado?.notas ?? []).filter((n) => n.veredicto === 'parado').map((n) => n.id))
  const salen = conNota.filter((n) => !paradasEnVivo.has(n.id))
  const avisoEnvio = avisoDeEnvio(salen.length ? salen : conNota, quedan, m.mes, p.empresa, m.cargoEl, parados + conNota.length - salen.length)
  const [confirmandoEmision, setConfirmandoEmision] = useState(false)
  const [tecleado, setTecleado] = useState('')
  const comprobar = async (): Promise<Comprobacion | null> => {
    if (!p.alComprobar) return null
    setOcupado('comprobar'); setFrase(null)
    try { const c = await p.alComprobar(idsConNota); setComprobado(c); setFrase({ texto: c.frase, mal: false }); return c }
    catch (e) { setComprobado(null); setFrase({ texto: e instanceof Error ? e.message : String(e), mal: true }); return null }
    finally { setOcupado(null) }
  }

  const hacer = async (que: string, fn: () => Promise<string>) => {
    setOcupado(que); setFrase(null)
    try { setFrase({ texto: await fn(), mal: false }) } catch (e) { setFrase({ texto: e instanceof Error ? e.message : String(e), mal: true }) } finally { setOcupado(null) }
  }
  const mesPasado = nombreDelMes(mesAnterior(m.mes))
  const igualesAprobados = m.igualesAprobados
  const pasosHechos = m.pasosHechos

  return (
    <div className="g4 g5" data-pantalla="cobro-g05">
      <Link className="g4-enlace" to={p.rutaVolver}>← Clientes y cuotas</Link>
      <header className="g4-cabecera">
        <div className="g4-cabecera-textos">
          <div className="g4-antetitulo">{p.empresa} · se cobra desde su cuenta de GoCardless</div>
          <h1 className="g4-titulo">{m.enviado ? `El cobro de ${nombreDelMes(m.mes)}` : 'Revisar el cobro'}</h1>
        </div>
      </header>

      <ol className="g5-pasos" aria-label="Los pasos del cobro">
        {PASOS.map(([t, d], i) => {
          const hecho = i < pasosHechos; const ahora = i === pasosHechos
          return (
            <li key={t} className="g5-paso" data-estado={hecho ? 'hecho' : ahora ? 'ahora' : 'luego'} aria-current={ahora ? 'step' : undefined}>
              <span className="g5-paso-bola">{hecho ? '✓' : i + 1}</span>
              <span className="g5-paso-textos"><span className="g5-paso-t">{t}</span><span className="g5-paso-d">{d}</span></span>
            </li>
          )
        })}
      </ol>

      {frase && <p role={frase.mal ? 'alert' : 'status'} className="g5-frase" data-tono={frase.mal ? 'mal' : 'bien'}>{frase.texto}</p>}
      {/* Q08 · Con la cuenta real de GoCardless, en paralelo: una sola línea, y no sale «Enviar el cobro». */}
      {m.soloPruebas && <p className="g5-frase" data-tono="aviso" data-prueba="en-paralelo">En paralelo: Sumied no cobra ni envía nada. Compara con GoCardless.</p>}
      {p.frente}
      {p.comprobacionError && <p className="g5-frase" data-tono="mal" role="alert">No se ha podido comprobar el cobro de las fichas: {p.comprobacionError}</p>}
      {p.comprobacion && !m.vacio && (
        <BandaCobro banda={bandaCobro(p.comprobacion.filter((f) => !m.clientesEnviados.has(f.party_id)), [...r.conCambios, ...r.igual, ...m.fueraDeEsteCobro].map((x) => ({ partyId: x.recibo.clienteId, id: m.idDe[idDe(x)] ?? null, numero: m.numeroDe[idDe(x)] ?? null, decision: x.decision })))}
          mesTexto={nombreDelMes(m.mes)} rutaFicha={p.rutaFicha} alDejarFuera={p.alDejarFuera} ocupado={!!ocupado} alHacer={hacer}
          empresaId={p.empresaId} mes={m.mes} alArreglado={(texto) => { setFrase({ texto, mal: false }); p.alArreglado?.() }} />
      )}

      {repetidos.length > 0 && !m.enviado && (
        <div className="g5-frase" data-tono="mal" role="alert" data-prueba="repetidos">
          <b>{repetidos.length === 1 ? 'Parado 1 cliente: su cuota ya está en GoCardless' : `Parados ${repetidos.length} clientes: su cuota ya está en GoCardless`}</b>
          <ul>{repetidos.map((x) => <li key={x.clave}><Link to={p.rutaFicha(x.clienteId)}>{x.cliente}</Link>. {x.porque}</li>)}</ul>
          {p.alLeerGc && (() => {
            const leer = p.alLeerGc
            return <p>Si ya lo has arreglado allí: <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer('leer-gc', leer)}>{ocupado === 'leer-gc' ? 'Leyendo GoCardless…' : 'Volver a leer GoCardless'}</button></p>
          })()}
        </div>
      )}
      {m.algunoEnviado && <RepartoDelMes m={m} />}
      {m.algunoEnviado && <Seguimiento m={m} ocupado={!!ocupado} alVolverACobrar={p.alVolverACobrar ? (id) => hacer(`volver:${id}`, () => p.alVolverACobrar!(id)) : undefined} />}

      {m.vacio ? (
        <section className="g4-bloque" aria-label="Preparar el cobro">
          <h2 className="g4-bloque-titulo">El cobro de {nombreDelMes(m.mes)} aún no está preparado</h2>
          <p className="g5-apoyo">Sumied calcula el recibo de cada cliente con su tarifa y lo compara con {mesPasado}. Nada se cobra hasta que lo revises y pulses «Enviar el cobro».</p>
          <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado} onClick={() => hacer('preparar', p.alPreparar)}>{ocupado === 'preparar' ? 'Preparando…' : 'Preparar el cobro'}</button>
        </section>
      ) : !m.enviado ? (
        <>
          <BarraFiltroCobro rutaFicha={p.rutaFicha} filas={filasCobro} marcadas={marcadas} alCambiarMarcadas={cambiarMarcadas} />

          <section className="g4-banda" aria-labelledby="g5-cabeza">
            <div className="g4-banda-textos">
              <div className="g4-banda-ante">{m.antetitulo}</div>
              <h2 id="g5-cabeza" className="g4-banda-cifra">{m.algunoEnviado ? `Falta por enviar: ${r.titulo.split(' · ')[0]} · ${euros(r.totalCent)}` : r.titulo.split(' · ').slice(0, 2).join(' · ')}</h2>
              {r.frente && !m.algunoEnviado && <div className="g4-banda-linea">{r.frente}</div>}
            </div>
            <div className="g5-grupos">
              <div><span className="g5-grupo-t">Igual que {mesPasado}</span><span className="g5-grupo-n">{r.igual.length}</span></div>
              <div><span className="g5-grupo-t">Con cambios</span><span className="g5-grupo-n">{r.conCambios.length}</span></div>
              <div><span className="g5-grupo-t">No entran</span><span className="g5-grupo-n">{r.noEntran.length}</span></div>
            </div>
            <button type="button" className="g4-banda-boton" disabled={!!ocupado} onClick={() => hacer('preparar', p.alPreparar)}>{ocupado === 'preparar' ? 'Recalculando…' : 'Volver a calcular'}</button>
          </section>

          <section className="g4-bloque" aria-labelledby="g5-cambios">
            <div className="g4-bloque-cabecera">
              <h2 id="g5-cambios" className="g4-bloque-titulo">Con cambios · revísalos uno a uno</h2>
              <span className="g5-estado" data-tono={r.porRevisar.n ? 'aviso' : 'bien'}>
                {r.porRevisar.n ? `${r.porRevisar.n} por revisar${r.porRevisar.fuertes ? ` · ${r.porRevisar.fuertes} cambia más de un 30 %` : ''}` : '✓ Todos revisados'}
              </span>
            </div>
            <p className="g5-apoyo">Cada cambio dice por qué. Si el importe sube o baja más de un 30 %, hay que mirarlo antes de aprobar.</p>
            {r.conCambios.length === 0 && <p className="g4-nada">Ningún recibo cambia este mes.</p>}
            <ul className="g5-lista">
              {[...r.conCambios, ...m.fueraDeEsteCobro].map((x) => {
                const id = m.idDe[idDe(x)]; const pendiente = x.decision === 'pendiente'; const nota = m.numeroDe[idDe(x)]
                return (
                  <li key={idDe(x)} className="g5-cambio" data-fuerte={pendiente && x.recibo.pideClic ? 'si' : undefined}>
                    <div className="g5-cambio-textos">
                      <div className="g5-cambio-cabeza">
                        <Link to={p.rutaFicha(x.recibo.clienteId)} className="g5-cambio-nombre">{x.cliente}</Link>
                        {nota && <span className="g5-etiqueta" data-tono="neutro" data-nota={nota}>{nota}</span>}
                        {x.recibo.pideClic && <span className="g5-etiqueta" data-tono="aviso">{x.recibo.pideClic}</span>}
                      </div>
                      <div className="g5-cambio-porque">{porque(x)}</div>
                    </div>
                    <div className="g5-cambio-importe"><span className="g5-antes">{antes(x)}</span><span aria-hidden="true">→</span><b>{euros(x.recibo.totalCent)}</b></div>
                    <div className="g5-cambio-acciones">
                      {pendiente ? (
                        <>
                          {/* C1 · Una nota emitida no se deja fuera así: se anula con su motivo, en «Notas de cargo». */}
                          {!nota && (p.alDejarFuera
                            ? <DejarFuera reciboId={id} alDejarFuera={p.alDejarFuera} ocupado={!!ocupado} alHacer={hacer} />
                            : <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer(id, () => p.alDecidir(id, 'este_mes_no'))}>Este mes no</button>)}
                          <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado} onClick={() => hacer(id, () => p.alDecidir(id, 'aprobado'))}>{botonDeAprobar(x)}</button>
                        </>
                      ) : (
                        <>
                          <span className="g5-hecho" data-tono={x.decision === 'aprobado' ? 'bien' : 'aviso'}>{x.decision === 'aprobado' ? '✓ Aprobado' : 'Fuera de este cobro'}</span>
                          {!(nota && x.decision === 'este_mes_no') && <button type="button" className="g4-enlace" disabled={!!ocupado} onClick={() => hacer(id, () => p.alDecidir(id, 'pendiente'))}>Deshacer</button>}
                        </>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>

          {r.igual.length > 0 && (
            <section className="g4-bloque" aria-labelledby="g5-iguales">
              <div className="g4-bloque-cabecera">
                <h2 id="g5-iguales" className="g4-bloque-titulo">Igual que {mesPasado} · {r.igual.length} {r.igual.length === 1 ? 'recibo' : 'recibos'} · {euros(r.igual.reduce((s, x) => s + x.recibo.totalCent, 0))}</h2>
                <div className="g4-cabecera-acciones">
                  <button type="button" className="g4-enlace" onClick={() => setVerIguales(!verIguales)} aria-expanded={verIguales}>{verIguales ? 'Ocultar la lista' : 'Ver la lista'}</button>
                  {igualesAprobados
                    ? <span className="g5-hecho" data-tono="bien">✓ Aprobados</span>
                    : <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado} onClick={() => hacer('iguales', p.alAprobarIguales)}>{r.igual.length === 1 ? 'Aprobar el que no cambia' : `Aprobar los ${r.igual.length}`}</button>}
                </div>
              </div>
              <p className="g5-apoyo">Mismo cliente, mismos servicios, mismo importe. Se aprueban de una vez.</p>
              {verIguales && (
                <ul className="g5-iguales">
                  {r.igual.map((x) => <li key={idDe(x)}><Link to={p.rutaFicha(x.recibo.clienteId)}>{x.cliente}</Link><span>{euros(x.recibo.totalCent)}</span></li>)}
                </ul>
              )}
            </section>
          )}

          {r.noEntran.length > 0 && (
            <section className="g4-bloque" aria-labelledby="g5-fuera">
              <h2 id="g5-fuera" className="g4-bloque-titulo">No entran en este cobro · {r.noEntran.length}</h2>
              <p className="g5-apoyo">Sumied los deja fuera solo. No hay que hacer nada para que no se cobren.</p>
              <ul className="g5-lista">
                {r.noEntran.map((z, i) => (
                  <li key={`${z.cliente}-${i}`} className="g5-fuera">
                    <div className="g5-cambio-textos"><span className="g5-cambio-nombre">{z.cliente}</span><span className="g5-cambio-porque">{z.porque}</span></div>
                    {(() => {
                      // nº 46 · Lo paró el cliente desde el portal: la gestoría lo revisa y lo devuelve al cobro.
                      const id = z.recibo ? m.idDe[z.recibo.recibo.clave] : undefined
                      if (p.alReanudar && id && z.recibo?.recibo.parado.some((x) => x.startsWith(MARCA_CLIENTE))) {
                        const alReanudar = p.alReanudar
                        return <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer(id, () => alReanudar(id))}>Volver a cobrar</button>
                      }
                      const cliente = z.recibo?.recibo.clienteId ?? (z as { cliente_id?: string }).cliente_id ?? null
                      if (!z.boton || !cliente) return null
                      return <Link className="g4-boton" to={z.boton === 'Ponerle la cuota' ? p.rutaPonerCuota(cliente) : p.rutaFicha(cliente)}>{z.boton}</Link>
                    })()}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {p.alEmitir && (
            <section className="g4-bloque" aria-labelledby="g5-notas" data-bloque="notas-de-cargo">
              <div className="g4-bloque-cabecera">
                <h2 id="g5-notas" className="g4-bloque-titulo">Notas de cargo</h2>
                {m.notas.porEmitir > 0 && (
                  <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado || leyendo || emision.ids.length === 0 || confirmandoEmision}
                    onClick={() => { setTecleado(''); setConfirmandoEmision(true) }}>
                    {leyendo ? 'Leyendo los cargos de GoCardless…' : emision.ids.length === 0 ? 'Marca recibos para emitir' : `Emitir ${emision.ids.length} ${emision.ids.length === 1 ? 'nota' : 'notas'}${p.alAvisar ? ` y mandar ${emision.ids.length === 1 ? '1 aviso' : `${emision.ids.length} avisos`}` : ''}`}
                  </button>
                )}
              </div>
              {confirmandoEmision && p.alEmitir && (() => {
                const alEmitir = p.alEmitir; const alAvisar = p.alAvisar
                const cuadra = totalTecleadoCuadra(tecleado, emision.totalCent)
                return (
                  <div className="g5-confirmar" role="group" aria-label="Confirmar la emisión" data-bloque="confirmar-emision">
                    <p className="g5-apoyo"><b>{emision.ids.length} {emision.ids.length === 1 ? 'nota' : 'notas'} · {euros(emision.totalCent)}</b>. Se numera cada una{alAvisar ? ' y se avisa a su cliente por correo' : ''}. Lo que no está marcado queda pendiente.</p>
                    <ul className="g5-lista" aria-label="Notas que se emiten">
                      {emision.lista.map((x) => <li key={x.id} className="g5-cambio"><span className="g5-cambio-nombre">{x.cliente}</span><span className="g5-cambio-importe"><b>{euros(x.cent)}</b></span></li>)}
                    </ul>
                    {emision.frenan.length > 0 && <p className="g5-frase" data-tono="aviso">No entran porque su ficha frena: {emision.frenan.map((x) => x.cliente).join(', ')}.</p>}
                    <label className="g4-campo g4-campo-azul">Escribe el total para confirmar ({euros(emision.totalCent)})
                      <input inputMode="decimal" value={tecleado} onChange={(e) => setTecleado(e.target.value)} aria-label="Total a confirmar" />
                    </label>
                    <div className="g4-cabecera-acciones">
                      <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => setConfirmandoEmision(false)}>No</button>
                      <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado || !cuadra}
                        onClick={async () => {
                          await hacer('emitir', async () => {
                            const f1 = await alEmitir({ ids: emision.ids, totalCent: emision.totalCent })
                            if (!alAvisar) return f1
                            // PAU1 · Si los avisos no salen, lo emitido se dice igual: las notas ya tienen número.
                            try { return `${f1} ${await alAvisar(false, emision.ids)}` }
                            catch (e) { throw new Error(`${f1} Pero los avisos, no: ${e instanceof Error ? e.message : String(e)}`, { cause: e }) }
                          })
                          setConfirmandoEmision(false)
                        }}>
                        {ocupado === 'emitir' ? 'Emitiendo…' : `Sí, emitir ${emision.ids.length} ${emision.ids.length === 1 ? 'nota' : 'notas'} por ${euros(emision.totalCent)}`}
                      </button>
                    </div>
                  </div>
                )
              })()}
              <p className="g5-apoyo">{m.notas.texto}. Cada nota recibe un número fijo (NC-año-número) que va en el aviso, en el concepto del cargo y en la factura. Emitida, ya no cambia: si no se ha cargado, se anula con su motivo y se queda con su número.</p>
              {p.alAvisar && conNota.length > 0 && (() => {
                const alAvisar = p.alAvisar
                return (
                  <div className="g5-cambio-acciones" data-bloque="aviso-de-cargo">
                    <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer('prueba-aviso', () => alAvisar(true))}>
                      {ocupado === 'prueba-aviso' ? 'Mandando la prueba…' : 'Mandarme una prueba del aviso'}
                    </button>
                    {confirmandoAviso ? (
                      <>
                        <span className="g5-apoyo">Se manda por correo a {idsConNota.length === 1 ? 'el cliente marcado con nota' : `los ${idsConNota.length} clientes marcados con nota`}, desde el Gmail de la empresa. ¿Seguro?</span>
                        <button type="button" className="g4-boton" onClick={() => setConfirmandoAviso(false)}>No</button>
                        <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado}
                          onClick={async () => { await hacer('avisar', () => alAvisar(false, idsConNota)); setConfirmandoAviso(false) }}>
                          {ocupado === 'avisar' ? 'Mandando los avisos…' : 'Sí, mandar los avisos de cargo'}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado || leyendo} onClick={() => setConfirmandoAviso(true)}>Mandar los avisos de cargo</button>
                    )}
                  </div>
                )
              })()}
              {m.notas.emitidas.length > 0 && (
                <ul className="g5-lista">
                  {m.notas.emitidas.map((n) => (
                    <li key={n.id} className="g5-cambio" data-anulada={n.anulada ? 'si' : undefined}>
                      <div className="g5-cambio-textos">
                        <div className="g5-cambio-cabeza"><span className="g5-etiqueta" data-tono={n.anulada ? 'aviso' : 'neutro'}>{n.numero}</span><span className="g5-cambio-nombre">{n.cliente}</span></div>
                        {n.anulada && <div className="g5-cambio-porque">Anulada: {n.anulada}</div>}
                      </div>
                      <div className="g5-cambio-importe"><b>{n.importe}</b></div>
                      <div className="g5-cambio-acciones">
                        {p.alAnular && n.puedeAnular && !n.anulada && (anulando?.id === n.id ? (() => {
                          const alAnular = p.alAnular
                          return (
                            <>
                              <input className="g4-campo" aria-label={`Por qué se anula la ${n.numero}`} placeholder="Por qué se anula" value={anulando.motivo}
                                onChange={(e) => setAnulando({ id: n.id, motivo: e.target.value })} />
                              <button type="button" className="g4-boton" onClick={() => setAnulando(null)}>No</button>
                              <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado || anulando.motivo.trim().length < 3}
                                onClick={async () => { await hacer(n.id, () => alAnular(n.id, anulando.motivo.trim())); setAnulando(null) }}>Anular la {n.numero}</button>
                            </>
                          )
                        })() : <button type="button" className="g4-enlace" disabled={!!ocupado} onClick={() => setAnulando({ id: n.id, motivo: '' })}>Anular</button>)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {p.alComprobar && m.notas.emitidas.some((n) => !n.anulada) && (
                <div data-bloque="comprobar-cargos">
                  <div className="g5-cambio-acciones">
                    <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => void comprobar()}>
                      {ocupado === 'comprobar' ? 'Comprobando en GoCardless…' : 'Comprobar los cargos en GoCardless'}
                    </button>
                    <span className="g5-apoyo">Lee en vivo las suscripciones y los cargos de cada cliente. No crea nada.</span>
                  </div>
                  {comprobado && (
                    <>
                      {comprobado.falta && <p className="g5-frase" data-tono="aviso" data-prueba="cobro-real-falta">{comprobado.falta}</p>}
                      <div className="g5-tabla-caja">
                        <table className="g5-tabla" aria-label="Cada nota frente a GoCardless">
                          <thead><tr><th scope="col">Nota</th><th scope="col">Cliente</th><th scope="col" className="g5-num">Importe</th><th scope="col">Cargo</th><th scope="col">Qué pasará</th></tr></thead>
                          <tbody>
                            {comprobado.notas.map((n) => (
                              <tr key={n.id} data-veredicto={n.veredicto}>
                                <td>{n.numero}</td>
                                <td>{n.cliente}</td>
                                <td className="g5-num">{euros(n.importeCent)}</td>
                                <td>{n.cargoEl ? `${n.cargoEl.slice(8, 10)}/${n.cargoEl.slice(5, 7)}` : '—'}</td>
                                <td>
                                  <span className="g5-etiqueta" data-tono={n.veredicto === 'parado' ? 'mal' : n.veredicto === 'sale' ? 'bien' : 'aviso'}>
                                    {n.veredicto === 'sale' ? 'Se crea el cargo' : n.veredicto === 'parado' ? 'Parada' : 'Ya está en GoCardless'}
                                  </span>
                                  {n.porque && <span className="g5-detalle"> {n.porque}</span>}
                                  {n.aparte && <span className="g5-detalle"> {n.aparte}</span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>
          )}

          {!m.soloPruebas && <section className="g5-barra" aria-label="Enviar el cobro">
            <div className="g5-barra-textos"><b>{conNota.length === 0 ? 'Nada marcado con nota para enviar' : `Marcados para enviar: ${conNota.length} ${conNota.length === 1 ? 'recibo' : 'recibos'} · ${euros(conNota.reduce((s, n) => s + n.cent, 0))}`}</b><span>{conNota.length === 0 ? `Emite antes sus notas. ${r.falta}` : [quedan > 0 ? `${quedan === 1 ? 'Queda 1' : `Quedan ${quedan}`} sin enviar: se ${quedan === 1 ? 'puede' : 'pueden'} enviar después desde aquí.` : 'Es todo lo que se puede enviar.', parados > 0 ? `${parados} ${parados === 1 ? 'parado' : 'parados'} hasta que se arregle${parados === 1 ? '' : 'n'}.` : ''].filter(Boolean).join(' ')}</span></div>
            <button type="button" className="g5-enviar" disabled={conNota.length === 0 || leyendo || !!ocupado}
              onClick={async () => { if (!p.alComprobar || (await comprobar())) setAvisoAbierto(true) }}>{ocupado === 'comprobar' ? 'Comprobando…' : 'Enviar el cobro'}</button>
          </section>}

          {avisoAbierto && avisoEnvio && !m.soloPruebas && (
            <div className="g5-velo" role="presentation" onClick={() => setAvisoAbierto(false)}>
              <div className="g5-aviso" role="dialog" aria-modal="true" aria-labelledby="g5-aviso-t" onClick={(e) => e.stopPropagation()}>
                <h2 id="g5-aviso-t" className="g4-bloque-titulo">{avisoEnvio.titulo}</h2>
                <dl className="g5-aviso-datos">
                  <div><dt>Se cobra a</dt><dd>{avisoEnvio.seCobraA}</dd></div>
                  <div><dt>En total</dt><dd>{avisoEnvio.enTotal}</dd></div>
                  <div><dt>Desde</dt><dd>{avisoEnvio.desde}</dd></div>
                  <div><dt>Aviso al cliente</dt><dd>{avisoEnvio.avisoAlCliente}</dd></div>
                  <div><dt>Cargo en su cuenta</dt><dd>{avisoEnvio.cargo}</dd></div>
                </dl>
                <p className="g5-apoyo">{avisoEnvio.nota}</p>
                {comprobado && <p className="g5-frase" data-tono={comprobado.parados ? 'aviso' : 'bien'} data-prueba="comprobado">{comprobado.frase}{comprobado.parados ? ' Las paradas no se cargan: están en «Notas de cargo».' : ''}</p>}
                <div className="g4-cabecera-acciones">
                  <button type="button" className="g4-boton" onClick={() => setAvisoAbierto(false)}>Volver a revisar</button>
                  <button type="button" className="g4-boton" data-tipo="primario" disabled={!!ocupado || (!!comprobado && comprobado.salen + comprobado.seUnen === 0)}
                    onClick={async () => { await hacer('enviar', () => p.alEnviar(comprobado ? { salen: comprobado.salen, cargos_cent: comprobado.cargosCent } : undefined, idsConNota)); setAvisoAbierto(false); setComprobado(null) }}>
                    {ocupado === 'enviar' ? 'Creando los cargos…' : comprobado ? `Sí, crear ${comprobado.salen === 1 ? '1 cargo' : `${comprobado.salen} cargos`} por ${euros(comprobado.cargosCent)}` : `Sí, enviar ${avisoEnvio.enTotal}`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (m.fueraDeEsteCobro.length > 0 || r.noEntran.length > 0) && (
        // EP1 · Todo enviado, pero alguien quedó fuera: se puede volver a meter, y entonces se revisa y se envía como los demás.
        <section className="g4-bloque" aria-labelledby="g5-sin-cobrar" data-prueba="sin-cobrar">
          <div className="g4-bloque-cabecera">
            <h2 id="g5-sin-cobrar" className="g4-bloque-titulo">Sin cobrar este mes · {m.fueraDeEsteCobro.length + r.noEntran.length}</h2>
            <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer('preparar', p.alPreparar)}>{ocupado === 'preparar' ? 'Recalculando…' : 'Volver a calcular'}</button>
          </div>
          <ul className="g5-lista">
            {m.fueraDeEsteCobro.map((x) => {
              const id = m.idDe[idDe(x)]
              return (
                <li key={idDe(x)} className="g5-fuera">
                  <div className="g5-cambio-textos"><Link to={p.rutaFicha(x.recibo.clienteId)} className="g5-cambio-nombre">{x.cliente}</Link><span className="g5-cambio-porque">Dejado fuera de este cobro · {euros(x.recibo.totalCent)}</span></div>
                  {!m.numeroDe[idDe(x)] && <button type="button" className="g4-boton" disabled={!!ocupado} onClick={() => hacer(id, () => p.alDecidir(id, 'pendiente'))}>Volver a incluir</button>}
                </li>
              )
            })}
            {r.noEntran.map((z, i) => (
              <li key={`${z.cliente}-${i}`} className="g5-fuera"><div className="g5-cambio-textos"><span className="g5-cambio-nombre">{z.cliente}</span><span className="g5-cambio-porque">{z.porque}</span></div></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Lo ya enviado: cuántos van cobrados y cómo va cada recibo. EP1 · También mientras queda algo por enviar. */
function Seguimiento({ m, ocupado, alVolverACobrar }: { m: ModeloCobro; ocupado: boolean; alVolverACobrar?: (reciboId: string) => void }) {
  return (
    <>
      <section className="g4-banda" aria-labelledby="g5-enviado">
        <div className="g4-banda-textos">
          <div className="g4-banda-ante">{m.enviadoTexto ?? m.antetitulo}</div>
          <h2 id="g5-enviado" className="g4-banda-cifra">{m.cifras[0].valor} cobrados de {m.seguimiento.length}</h2>
          <div className="g4-banda-linea">Cada cobro confirmado sale facturado solo, con Verifactu, y se envía al cliente por correo.</div>
        </div>
        <div className="g5-cifras-oscuras">
          {m.cifras.map((c) => <div key={c.titulo} data-tono={c.tono}><span className="g5-grupo-t">{c.titulo}</span><span className="g5-grupo-n">{c.valor}</span><span className="g5-grupo-d">{c.detalle}</span></div>)}
        </div>
      </section>
      <section className="g4-bloque" aria-labelledby="g5-seguimiento">
        <div className="g4-bloque-cabecera">
          <h2 id="g5-seguimiento" className="g4-bloque-titulo">Cómo va cada recibo</h2>
          <span className="g4-pequeno">Se actualiza solo en cuanto GoCardless avisa</span>
        </div>
        <div className="g5-tabla-caja">
          <table className="g5-tabla">
            <thead><tr><th scope="col">Nota</th><th scope="col">Cliente</th><th scope="col" className="g5-num">Importe</th><th scope="col">Cobro</th><th scope="col">Factura</th></tr></thead>
            <tbody>
              {m.seguimiento.map((s) => (
                <tr key={s.id}>
                  <td>{s.nota}</td>
                  <td>{s.cliente}</td>
                  <td className="g5-num">{s.importe}</td>
                  <td><span className="g5-etiqueta" data-tono={s.tono}>{s.estado}</span> <span className="g5-detalle">{s.detalle}</span>
                    {s.volverACobrar && alVolverACobrar && <> <button type="button" className="g4-boton" disabled={ocupado} aria-label={`Volver a cobrar la nota ${s.nota} de ${s.cliente}`} onClick={() => alVolverACobrar(s.id)}>Volver a cobrar</button></>}</td>
                  <td>{s.factura}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

/** EP1 · «3 cargos · 159,00 € = 1 enviado (53,00 €) + 2 por enviar (106,00 €)»: una cifra y el reparto que la suma (regla 9). */
function RepartoDelMes({ m }: { m: ModeloCobro }) {
  const { n, cent, partes, fuera } = m.reparto
  return (
    <section className="g4-bloque" aria-label="El cobro del mes, por partes" data-prueba="reparto">
      <h2 className="g4-bloque-titulo">{n} {n === 1 ? 'cargo' : 'cargos'} · {euros(cent)}</h2>
      <p className="g5-apoyo">= {partes.map((x) => `${x.n} ${x.texto} (${euros(x.cent)})`).join(' + ')}.{fuera.n > 0 && ` Aparte, ${fuera.n} dejado${fuera.n === 1 ? '' : 's'} fuera este mes (${euros(fuera.cent)}), que no se cobra${fuera.n === 1 ? '' : 'n'}.`}</p>
    </section>
  )
}
