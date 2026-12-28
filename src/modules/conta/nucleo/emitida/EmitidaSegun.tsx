// src/modules/conta/nucleo/emitida/EmitidaSegun.tsx
//
// K05 · Qué ficha de la factura emitida sale: dentro de una pestaña del núcleo
// (el interruptor conta_nucleo encendido y en ordenador: lo decide el marco),
// la nueva; fuera, la de hoy, sin un cambio. Y Asientos › «Emitidas»
// (PorRevisar): en el núcleo, la primera de la cola o una a mano; fuera, la
// lista de hoy. Y la de un asiento, fuera del núcleo, lleva a su asiento.

import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaEmitidaAMano, rutaEmitidaAsiento, rutaFacturaVenta, rutaFacturasVenta } from '@/config/navegacion'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useIsMobile } from '@/shell/useIsMobile'
import { cualMarco, useNucleoEncendido } from '@/modules/conta/nucleo/interruptor'
import FichaEmitida from './FichaEmitida'
import { FichaFacturaEmitida } from './ModificarEmitida'
import { cabeceraDe, SE_NUEVA, sePuedeModificar } from './modificar'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useVentanas } from '@/modules/conta/nucleo/ventanas/api'
import { colaEmitidas } from './servicio'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

export default function EmitidaSegun({ de, hoy }: { de: 'nueva' | 'factura' | 'asiento'; hoy: ReactNode }) {
  // E8d · Una factura de Facturación (emitida, anulada, borrador o rectificativa), en el núcleo, SIEMPRE en la ficha del E8.
  const enPestana = usePestana()
  const enCinta = useNucleoEnCinta()
  const ficha = de === 'factura' ? <FacturaEnLaFicha /> : <FichaEmitida de={de} hoy={hoy} />
  if (enPestana) return ficha
  // 21/12 · Con la cinta, la del núcleo dentro de NucleoEnCinta, como la recibida (#1463, #1476).
  return enCinta ? <NucleoEnCinta>{ficha}</NucleoEnCinta> : <>{hoy}</>
}

/**
 * E8d · La factura de `ventas/facturas/:facturaId` en la ficha del E8: emitida o anulada, en consulta (y «Modificar» si se
 * puede); un borrador (factura o rectificativa sin emitir), en modo nueva con lo guardado, para seguir y emitirlo.
 */
function FacturaEnLaFicha() {
  const { facturaId = '' } = useParams()
  const { accountId, userName } = useCuentaConta()
  const { state } = useLocation()
  const navegar = useNavigate()
  const ventanas = useVentanas()
  const pestana = usePestana()
  const [vuelta, setVuelta] = useState(0)
  const [modificando, setModificando] = useState(false)
  const [verHist, setVerHist] = useState(false)
  const avisoDeAntes = (state as { aviso?: string } | null)?.aviso ?? null
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'falta' | 'mal'; texto: string } | null>(avisoDeAntes ? { tono: 'ok', texto: avisoDeAntes } : null)
  const cab = useLeer(accountId && facturaId ? () => cabeceraDe(accountId, facturaId) : null, `${accountId}:${facturaId}:e8-cabecera:${vuelta}`)
  const borrador = cab.datos?.estado === 'borrador'
  const se = useLeer(accountId && facturaId && cab.datos && !borrador ? () => sePuedeModificar(facturaId) : null, `${facturaId}:${cab.datos?.estado}:e8-se-puede:${vuelta}`)
  if (cab.error || se.error) return <div className="kf-ficha"><p className="kf-aviso" data-tono="mal" role="alert">No he podido abrir la factura: {cab.error ?? se.error}</p></div>
  if (!accountId || !cab.datos || (!borrador && !se.datos)) return <Abriendo />
  const abrir = (r: string) => (ventanas ? ventanas.abrirVentana({ ruta: r }) : navegar(r))
  const cerrar = () => (pestana?.cerrar ? pestana.cerrar() : navegar(rutaFacturasVenta()))
  return (
    <FichaFacturaEmitida key={`${facturaId}:${borrador ? 'b' : 'e'}`} accountId={accountId} facturaId={facturaId} quien={userName ?? null} se={borrador ? SE_NUEVA : se.datos!}
      modo={borrador ? 'nueva' : modificando && se.datos?.puede ? 'mod' : 'ver'} vuelta={vuelta} nueva={borrador ? { companyId: cab.datos.companyId, copiaDe: null, borradorId: facturaId } : undefined}
      aviso={aviso} verHistorial={verHist} alVerHistorial={setVerHist} alModificar={() => { setAviso(null); setModificando(true) }} alCerrar={cerrar}
      alRectificar={() => undefined} rectificando={false} alAviso={setAviso} alAbrir={abrir} alIr={(r) => navegar(r)}
      alEmitida={(_, texto) => { setAviso({ tono: 'ok', texto }); setVuelta((x) => x + 1) }}
      alSalir={(r) => { setModificando(false); if (r.texto) setAviso({ tono: r.tono ?? 'ok', texto: r.texto }); if (r.guardada) { if (r.texto) setVerHist(true); setVuelta((x) => x + 1) } }} />
  )
}

/**
 * ¿Se sabe ya que esta pantalla va fuera del núcleo? null mientras el
 * interruptor no se ha leído: entonces el marco pinta el de hoy un momento, y
 * llevar a otra ruta (con replace) sería irse para siempre de la ficha cuando
 * el interruptor llegue encendido (lo que pasaba con la base lenta).
 */
function useFueraDelNucleo(): boolean | null {
  const encendido = useNucleoEncendido()
  const movil = useIsMobile()
  if (encendido === null) return null
  return cualMarco({ encendido, movil }) === 'hoy'
}

const Abriendo = () => <div className="kf-ficha"><p className="kf-aviso" data-tono="ok" aria-busy>Abriendo…</p></div>

/** Fuera del núcleo, la emitida de un asiento es su asiento. */
export function LlevarAlAsiento() {
  const { entryId = '' } = useParams()
  const fuera = useFueraDelNucleo()
  if (fuera !== true) return <Abriendo />
  return <Navigate to={rutaAsiento(entryId)} replace />
}

/** Asientos › «Emitidas»: la primera por revisar o, si no hay, una a mano. Fuera del núcleo, la lista de hoy. */
export function EmitidasPorRevisar() {
  const enPestana = usePestana() !== null
  const enCinta = useNucleoEnCinta()
  // 21/12 · Con la cinta, como en una pestaña del núcleo: la primera por revisar o una a mano.
  const pestana = enPestana || enCinta
  const fuera = useFueraDelNucleo()
  const navegar = useNavigate()
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    if (!pestana || !accountId || !activa) return
    let vivo = true
    colaEmitidas(accountId, activa.id).then(
      (ids) => { if (vivo) navegar(ids.length ? rutaEmitidaAsiento(ids[0]) : rutaEmitidaAMano(), { replace: true, state: ids.length ? undefined : { aviso: 'No hay emitidas por revisar: escribe una.' } }) },
      (e: unknown) => { if (vivo) setFallo(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [pestana, accountId, activa, navegar])
  if (!pestana) return fuera === true ? <Navigate to={rutaFacturasVenta()} replace /> : <Abriendo />
  const buscando = <div className="kf-ficha"><p className="kf-aviso" data-tono={fallo ? 'mal' : 'ok'} aria-busy={!fallo || undefined}>{fallo ? `No se han podido leer las emitidas por revisar: ${fallo}` : 'Buscando las emitidas por revisar…'}</p></div>
  return enPestana ? buscando : <NucleoEnCinta>{buscando}</NucleoEnCinta>
}

/**
 * E8c · «Nueva factura» (Facturación, la barra de la emitida, «Copiar»): en el núcleo, LA MISMA ficha de la emitida en modo
 * nueva (en blanco o, con ?copia=<id>, copiada de otra: todo igual salvo el número y con fecha de hoy). Se emite con
 * conta_venta_emitir al pulsar «Emitir», y entonces la ficha pasa a ser su consulta. Fuera del núcleo, la de hoy.
 */
export function NuevaSegun({ hoy }: { hoy: ReactNode }) {
  const enPestana = usePestana()
  const enCinta = useNucleoEnCinta()
  if (enPestana) return <NuevaEnLaFicha />
  // 21/12 · Con la cinta, la del núcleo dentro de NucleoEnCinta.
  return enCinta ? <NucleoEnCinta><NuevaEnLaFicha /></NucleoEnCinta> : <>{hoy}</>
}

function NuevaEnLaFicha() {
  const { accountId, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const [params] = useSearchParams()
  const copiaDe = params.get('copia')
  // Desde la ficha de un cliente («Hacer la factura»): la nueva, con él puesto.
  const clienteId = params.get('cliente')
  const navegar = useNavigate()
  const ventanas = useVentanas()
  const pestana = usePestana()
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  if (!accountId || !activa) return <Abriendo />
  return (
    <FichaFacturaEmitida key={`${activa.id}:${copiaDe ?? clienteId ?? ''}`} accountId={accountId} facturaId="" quien={userName ?? null} se={SE_NUEVA} modo="nueva" vuelta={0}
      nueva={{ companyId: activa.id, copiaDe, clienteId }} aviso={aviso} verHistorial={false} alVerHistorial={() => undefined}
      alModificar={() => undefined} alSalir={() => undefined} alRectificar={() => undefined} rectificando={false} alAviso={setAviso}
      alCerrar={() => (pestana?.cerrar ? pestana.cerrar() : navegar(rutaFacturasVenta()))}
      alAbrir={(r) => (ventanas ? ventanas.abrirVentana({ ruta: r }) : navegar(r))} alIr={(r) => navegar(r)}
      alEmitida={(id, texto) => navegar(rutaFacturaVenta(id), { replace: true, state: { aviso: texto } })} />
  )
}
