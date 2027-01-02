// src/modules/conta/ventas/FacturasPage.tsx
//
// V01 · Entrega 1 · Ventas › Facturas (tablero 10), con la plantilla LISTA.
// Es la de antes (Facturación › Facturas emitidas, S02 · PR 2) crecida: ahora
// las facturas de venta son un documento propio, con su borrador, su cobro y
// su envío a Diez, y siguen saliendo las que ya estaban en el libro.
//
//   · Encabezado: «Facturas», su frase y UN principal, «Nueva factura».
//   · Cuatro cifras: Por cobrar, Vencido, Cobrado en el mes y Borradores; cada
//     una lleva a su pestaña. Y una quinta, «Falta su liquidación», cuando hay
//     facturas de plataforma pasadas de plazo sin ninguna liquidación (PC01:
//     ámbar, aparte, no suma en Vencido), con su aviso y el enlace a Ventas ›
//     Liquidaciones para subirla.
//   · Pestañas que suman «Todas» (regla 7): Borradores, Por cobrar, Vencidas,
//     Cobradas, Anuladas; y, solo si las hay, Falta su liquidación,
//     Rectificativas (en negativo) y
//     Del libro (las del cierre del día y las traídas de Diez, que no se cobran
//     aquí).
//   · Filtros: buscar (cliente, NIF, número o importe), fecha (un mes o los
//     últimos 12), origen, serie y local; solo salen los que tienen algo que
//     elegir.
//   · La tabla, con la regla de anchos (N5): Número · Fecha · Cliente · Origen
//     · Base · Total · Vence · Estado · Diez. Una de Sumied abre su ficha; una
//     del libro, su asiento.
//   · V03 E2 (tablero 26), con Verifactu encendido: la banda morada si está en
//     pruebas, cuatro cifras con Hacienda (emitidas en el mes, las que tiene,
//     las que hay que mirar y las que se están enviando, con por qué tardan), el
//     aviso de la rechazada con «Arreglarla» y la columna «Hacienda».
// Lo que se decide sin React, en lib/facturasVenta.ts; lo que se lee, en
// services/ventasService.ts (con account_id y company_id, regla 9).

import { useState } from 'react'
import { urlDocumento } from '@/modules/conta/services/conDiezService'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaDiaTpv, rutaFacturaVenta, rutaFacturasCuotas, rutaLiquidacionesVentas, rutaNuevaFacturaVenta, rutaConta, CONTA } from '@/config/navegacion'
import { useGestoria } from '@/modules/conta/marco/nuevo/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useIsMobile } from '@/shell/useIsMobile'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useAnalitica } from '@/modules/conta/marco/nuevo/contexto'
import { diaMes, eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { limites, meses, ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import { leerFacturasVenta } from '@/modules/conta/services/ventasService'
import { estadosHacienda, modoVerifactu } from '@/modules/conta/services/verifactuService'
import { VERIFACTU_OBLIGA, cifrasHacienda, etiquetaHacienda, porQueEnviando, porQueRechazo } from '@/modules/conta/lib/verifactu/estado'
import { BandaPruebas } from '@/modules/conta/verifactu/BandaPruebas'
import { DialogoComprobarHacienda } from '@/modules/conta/verifactu/ComprobarConHacienda'
import { PdfsQueFaltan } from './PdfsQueFaltan'
import { localesDeLaCuenta } from '@/modules/conta/services/diarioService'
import { MAX_FILAS } from '@/modules/conta/facturacion/emitidas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { BotonEnlace, Chip } from '@/modules/conta/diseno'
import { CifrasBandeja, FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, conCambio, escribirOrden, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import {
  NOMBRE_ESTADO, NOMBRE_ORIGEN, TONO_ORIGEN, cifrasFacturas, estadoDe, filasFacturas, filtrarSinPestana, filtrosFacturas, origenesQueHay, pestanasFacturas, quedaPorCobrar,
  seriesQueHay, textoTraspaso, totalDelFiltro, type DiezFactura, type FacturaVenta,
} from '@/modules/conta/lib/facturasVenta'

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

const DIEZ: Record<Exclude<DiezFactura, null>, { texto: string; tono: 'seguro' | 'neutro' | 'falta' | 'duda' }> = {
  enviada: { texto: '✓ Diez', tono: 'seguro' },
  en_cola: { texto: 'En cola', tono: 'duda' },
  error: { texto: 'No llegó', tono: 'falta' },
  sin_envio: { texto: 'Apagado', tono: 'neutro' },
  // V01c: la empresa traspasa una vez al mes; el texto lleva el mes de su fecha (textoTraspaso).
  traspaso: { texto: 'En el traspaso', tono: 'neutro' },
}

export default function FacturasPage() {
  const { accountId, cargando, userName } = useCuentaConta()
  // V03 E3 · «Comprobar con Hacienda», en «Más» cuando Verifactu está encendido.
  const [comprobar, setComprobar] = useState(false)
  const [errorPdf, setErrorPdf] = useState<string | null>(null)
  const { activa } = useEmpresas()
  const { local: ejeLocal } = useAnalitica()
  const movil = useIsMobile()
  const navegar = useNavigate()
  const { search } = useLocation()
  const [query, setQuery] = useSearchParams()
  const hoy = hoyEnMadrid()
  const f = filtrosFacturas(query)
  const { desde, hasta } = f.mes ? limites(f.mes) : ventanaParaRevisar(hoy)
  const datos = useLeer(accountId && activa ? () => leerFacturasVenta(accountId, activa.id, desde, hasta) : null, `${accountId}:${activa?.id}:${desde}:${hasta}:ventas`)
  const locales = useLeer(accountId && ejeLocal ? () => localesDeLaCuenta(accountId, activa?.id ?? null) : null, `${accountId}:${activa?.id}:${ejeLocal ? 'con' : 'sin'}-local:locales`)
  // V03 E2: el modo de Verifactu y el estado de cada emitida con Hacienda.
  const hacienda = useLeer(accountId && activa ? async () => {
    const [modo, estados] = await Promise.all([modoVerifactu(accountId, activa.id), estadosHacienda(accountId, activa.id)])
    return { modo, estados }
  } : null, `${accountId}:${activa?.id}:hacienda`)
  const cambiar = (c: Record<string, string | null>) => setQuery(new URLSearchParams(conCambio(search, c)), { replace: true })

  const nueva = <BotonEnlace a={rutaNuevaFacturaVenta()} variante="principal" icono="nuevo">Nueva factura</BotonEnlace>
  // Q10 · En una gestoría, las facturas de las cuotas que ya cobró GoCardless (en borrador hasta emitirlas).
  const gestoria = useGestoria()
  const encabezado = (
    <EncabezadoPagina titulo="Facturas"
      frase={hacienda.datos && hacienda.datos.modo !== 'apagado'
        ? 'Las que emites. Cada una llega a Hacienda en el momento.'
        : 'Las facturas que haces a tus clientes: las que escribes aquí, sus cobros y su envío a Diez, y las que ya estaban en tu libro.'}
      principal={nueva}
      masAcciones={hacienda.datos && hacienda.datos.modo !== 'apagado' ? [{
        titulo: 'Hacienda',
        acciones: [{ id: 'comprobar-hacienda', etiqueta: 'Comprobar con Hacienda', dato: 'Si tiene lo mismo que Sumied', alPulsar: () => setComprobar(true), grupo: '' }],
      }] : []} />
  )
  const dialogoComprobar = comprobar && activa && (
    <DialogoComprobarHacienda empresas={[{ id: activa.id, nombre: activa.nombre }]} desdeAccount={null} quien={userName ?? null} alCerrar={() => setComprobar(false)} />
  )
  if (!accountId && !cargando) return <div className="s-pagina">{encabezado}<p className="s-apoyo">No hay cuenta activa: elige una cuenta para ver sus facturas.</p></div>
  if (!activa) return <div className="s-pagina">{encabezado}<p className="s-apoyo">Aún no hay ninguna empresa: da de alta tu empresa y aquí salen sus facturas.</p></div>

  const d = datos.datos
  const todas = d?.facturas ?? []
  const pestanas = pestanasFacturas(filtrarSinPestana(todas, f), hoy)
  const filas = filasFacturas(todas, f, hoy)
  const nombrePestana = pestanas.find((p) => p.id === f.pestana)?.etiqueta ?? 'Todas'
  const mesesSelector = meses(hoy)
  const nombreMes = (m: string) => mesesSelector.find((x) => x.valor === m)?.nombre ?? m
  const hayFiltro = !!f.q || f.pestana !== 'todas' || !!f.origen || !!f.serie || !!f.local
  const origenes = origenesQueHay(todas)
  const series = seriesQueHay(todas)
  const nombreLocal = new Map((locales.datos ?? []).map((l) => [l.id, l.nombre]))

  const lista = rutaConta(CONTA.rutas.facturasVenta)
  const cif = d ? cifrasFacturas(todas, d.cobros, hoy) : null
  const cifras = cif ? [
    {
      etiqueta: 'Por cobrar', valor: eurosExactos(cif.porCobrar.total),
      apoyo: `${plural(cif.porCobrar.n, 'factura', 'facturas')}${cif.porCobrar.esperando ? ` · ${cif.porCobrar.esperando} esperando liquidación` : ''}`,
      a: `${lista}?ver=por-cobrar`,
    },
    {
      etiqueta: 'Vencido', valor: eurosExactos(cif.vencido.total),
      apoyo: cif.vencido.masAntigua ? `${plural(cif.vencido.n, 'factura', 'facturas')} · la más antigua, ${cif.vencido.masAntigua.dias} días` : 'Ninguna vencida',
      a: `${lista}?ver=vencidas`,
    },
    ...(cif.faltaLiquidacion.n ? [{
      etiqueta: 'Falta su liquidación', valor: eurosExactos(cif.faltaLiquidacion.total),
      apoyo: `${plural(cif.faltaLiquidacion.n, 'factura de plataforma', 'facturas de plataforma')} · no suma en Vencido`,
      a: `${lista}?ver=falta-liquidacion`,
    }] : []),
    { etiqueta: 'Cobrado en el mes', valor: eurosExactos(cif.cobradoMes.total), apoyo: plural(cif.cobradoMes.n, 'cobro', 'cobros'), a: `${lista}?ver=cobradas` },
    { etiqueta: 'Borradores', valor: eurosExactos(cif.borradores.total), apoyo: cif.borradores.n ? `${plural(cif.borradores.n, 'sin emitir', 'sin emitir')}` : 'Ninguno', a: `${lista}?ver=borradores` },
  ] : []

  // V03 E2 · Con Hacienda (tablero 26): solo si Verifactu está o ha estado encendido.
  const ahora = new Date()
  const estadosH = hacienda.datos?.estados ?? new Map()
  const conHacienda = !!hacienda.datos && (hacienda.datos.modo !== 'apagado' || [...estadosH.values()].some((e) => e.estado !== 'no_se_envia'))
  const mes = hoy.slice(0, 7)
  const delMes = todas.filter((x) => x.fuente === 'sumied' && x.guardado !== 'borrador' && x.fecha.startsWith(mes))
  const ch = conHacienda ? cifrasHacienda(delMes, estadosH, ahora) : null
  const rechazadasDelMes = delMes.filter((x) => estadosH.get(x.id)?.estado === 'incorrecto')
  const nombreMesActual = (nombreMes(mes) || '').toLowerCase().replace(/\s+\d{4}$/, '')
  const cifrasH = ch ? [
    { etiqueta: `Emitidas en ${nombreMesActual}`, valor: ch.emitidas.n.toLocaleString('es-ES'), apoyo: eurosExactos(ch.emitidas.total), a: `${lista}?mes=${mes}` },
    { etiqueta: 'Hacienda las tiene', valor: ch.laTiene.toLocaleString('es-ES'), apoyo: ch.mirar || ch.enviando.n ? `de ${ch.emitidas.n.toLocaleString('es-ES')} emitidas` : 'todo en orden', a: `${lista}?mes=${mes}` },
    { etiqueta: 'Necesita que la mires', valor: ch.mirar.toLocaleString('es-ES'), apoyo: ch.mirar ? plural(ch.mirar, 'rechazada por Hacienda', 'rechazadas por Hacienda') : 'ninguna', a: rechazadasDelMes[0] ? rutaFacturaVenta(rechazadasDelMes[0].id) : `${lista}?mes=${mes}` },
    { etiqueta: 'Enviándose ahora', valor: ch.enviando.n.toLocaleString('es-ES'), apoyo: ch.enviando.apoyo, a: `${lista}?mes=${mes}` },
  ] : []
  const rechazadas = conHacienda ? todas.filter((x) => x.fuente === 'sumied' && estadosH.get(x.id)?.estado === 'incorrecto') : []
  const hacia = (x: FacturaVenta) => {
    if (x.fuente === 'libro') return <span className="cxvf-hacienda-no">No se envía</span>
    if (x.guardado === 'borrador') return <span className="s-tarjeta-apoyo">—</span>
    const e = estadosH.get(x.id) ?? null
    const et = etiquetaHacienda(e)
    const titulo = e?.estado === 'pendiente' || e?.estado === 'enviando' ? porQueEnviando(e, ahora)
      : e?.estado === 'incorrecto' ? porQueRechazo(e.codigo, e.descripcion).titulo
        : e?.urlQr ? `Su QR lleva a: ${e.urlQr}` : undefined
    if (!et.chip) return <span className={et.tono === 'seguro' ? 'cxvf-hacienda-ok' : 'cxvf-hacienda-no'} title={titulo}>{et.texto}</span>
    return <Chip tono={et.tono} titulo={titulo}>{et.texto}</Chip>
  }

  // R15 · Un día del TPV: sus tickets y su PDF; una factura con NIF de un día, en qué día va (y no suma otra vez).
  // R15b · Un día del TPV como va en el libro de IVA: cada serie (sus tickets y su PDF), cada factura con NIF y cada
  // devolución (R5, en rojo, con su número). Lo del R15 (antes del libro por serie): la factura con NIF, dentro del día.
  const apoyoTpv = (t: NonNullable<FacturaVenta['tpv']>) => t.clase === 'dia'
    ? <span className="s-tarjeta-apoyo" data-prueba="emitida-dia-tpv">Tickets del TPV{t.serie ? ` · ${t.serie}` : ''}{t.pdf && <> · <button type="button" className="s-boton s-boton-enlace"
        onClick={(e) => { e.stopPropagation(); void urlDocumento(t.pdf!).then((u) => window.open(u, '_blank', 'noopener')).catch((er: unknown) => setErrorPdf(er instanceof Error ? er.message : String(er))) }}>PDF</button></>}</span>
    : t.clase === 'r5'
      ? <span className="s-tarjeta-apoyo" data-tono="falta" data-prueba="emitida-r5-tpv">Devolución del día del TPV del {diaMes(t.dia)}</span>
      : <span className="s-tarjeta-apoyo" data-prueba="emitida-nif-tpv">{t.dentro ? 'Dentro del día' : 'Del día'} del TPV del {diaMes(t.dia)}</span>
  const cliente = (x: FacturaVenta) => x.cliente ?? (x.fuente === 'libro' ? 'Ventas a consumidor final' : 'Sin cliente')
  const estado = (x: FacturaVenta) => {
    const e = NOMBRE_ESTADO[estadoDe(x, hoy)]
    return <Chip tono={e.tono}>{e.texto}</Chip>
  }
  const vence = (x: FacturaVenta) => {
    if (!x.vence || x.fuente === 'libro') return <span className="s-tarjeta-apoyo">—</span>
    const atrasada = estadoDe(x, hoy) === 'vencida'
    return <span className="s-cifra" data-tono={atrasada ? 'falta' : undefined}>{diaMes(x.vence)}</span>
  }
  const diez = (x: FacturaVenta) => (x.diez ? <Chip tono={DIEZ[x.diez].tono}>{x.diez === 'traspaso' ? textoTraspaso(x.fecha) : DIEZ[x.diez].texto}</Chip> : <span className="s-tarjeta-apoyo">—</span>)
  const columnas: ColumnaLista<FacturaVenta>[] = [
    {
      id: 'numero', titulo: 'Número', ordenable: true, prioridad: 1, minimo: 120,
      celda: (x) => <span className="s-lista-texto-doble"><span className="s-cifra">{x.numero ?? 'Borrador'}</span>{x.rectificativa && !x.tpv && <span className="s-tarjeta-apoyo">Rectificativa</span>}{x.repetidaEnErp10 && <span className="s-tarjeta-apoyo" title="El libro de facturas expedidas de ERP10 la trae más de una vez con este número. Es historia de ERP10: Sumied la guarda igual.">Repetida en ERP10</span>}{x.tpv && apoyoTpv(x.tpv)}</span>,
    },
    { id: 'fecha', titulo: 'Fecha', ordenable: true, ancho: '80px', prioridad: 2, minimo: 80, celda: (x) => <span className="s-cifra">{diaMes(x.fecha)}</span> },
    {
      id: 'cliente', titulo: 'Cliente', ordenable: true, prioridad: 1, minimo: 200,
      celda: (x) => <span className="s-lista-texto-doble"><span className="s-lista-principal">{cliente(x)}</span>{(x.nif || (x.localId && nombreLocal.get(x.localId))) && <span className="s-tarjeta-apoyo">{[x.nif, x.localId ? nombreLocal.get(x.localId) : null].filter(Boolean).join(' · ')}</span>}</span>,
    },
    { id: 'origen', titulo: 'Origen', prioridad: 5, minimo: 130, celda: (x) => <Chip tono={TONO_ORIGEN[x.origen]}>{NOMBRE_ORIGEN[x.origen]}</Chip> },
    { id: 'base', titulo: 'Base', cifra: true, prioridad: 4, minimo: 100, celda: (x) => eurosExactos(x.base) },
    { id: 'total', titulo: 'Total', cifra: true, ordenable: true, prioridad: 1, minimo: 110, celda: (x) => <strong>{eurosExactos(x.total)}</strong> },
    { id: 'vence', titulo: 'Vence', ordenable: true, prioridad: 3, minimo: 80, celda: vence },
    { id: 'estado', titulo: 'Estado', prioridad: 2, minimo: 140, celda: estado },
    { id: 'diez', titulo: 'Diez', prioridad: 4, minimo: 90, celda: diez },
    ...(conHacienda ? [{ id: 'hacienda', titulo: 'Hacienda', prioridad: 2, minimo: 150, celda: hacia }] : []),
  ]
  const tarjeta = (x: FacturaVenta) => {
    const queda = x.fuente === 'sumied' && x.guardado === 'emitida' && x.total > 0 ? quedaPorCobrar(x) : 0
    return (
      <>
        <span className="s-tarjeta-cabeza"><span className="s-lista-principal">{cliente(x)}</span><strong className="s-cifra">{eurosExactos(x.total)}</strong></span>
        <span className="s-tarjeta-apoyo">{[x.numero ?? 'Borrador', diaMes(x.fecha), NOMBRE_ORIGEN[x.origen], x.vence && x.fuente === 'sumied' ? `vence ${diaMes(x.vence)}` : null].filter(Boolean).join(' · ')}</span>
        <span className="s-tarjeta-pie">{estado(x)}{queda > 0 && queda !== x.total && <span className="s-tarjeta-apoyo">Quedan {eurosExactos(queda)}</span>}{x.diez && diez(x)}{conHacienda && hacia(x)}</span>
      </>
    )
  }
  const anuladas = filas.filter((x) => x.guardado === 'anulada').length
  const pie = (
    <>
      <span>{plural(filas.length, 'factura', 'facturas')}{anuladas ? ` · ${plural(anuladas, 'anulada, que no suma', 'anuladas, que no suman')}` : ''}</span>
      <span className="s-lista-pie-totales"><span>Total <strong className="s-cifra">{eurosExactos(totalDelFiltro(filas))}</strong></span></span>
    </>
  )
  const periodo = f.mes ? `en ${nombreMes(f.mes).toLowerCase()}` : 'en los últimos 12 meses'

  return (
    <div className="s-pagina">
      <BandaPruebas />
      {encabezado}
      {dialogoComprobar}
      {gestoria && activa && (
        <p className="s-aviso-lista" data-tono="duda" data-prueba="facturas-cuotas">
          Las cuotas que ya cobró GoCardless llevan su factura: <BotonEnlace a={rutaFacturasCuotas(activa.id)} variante="enlace">Las facturas de las cuotas del mes</BotonEnlace>
        </p>
      )}
      {errorPdf && <p className="s-aviso-lista" data-tono="falta" role="alert">No se ha podido abrir el PDF del día: {errorPdf}</p>}
      {datos.error && (
        <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer las facturas: {datos.error} <button type="button" className="s-boton s-boton-enlace" onClick={datos.recargar}>Reintentar</button></p>
      )}
      {d && d.alTope.length > 0 && (
        <p className="s-aviso-lista" data-tono="duda" role="status">
          {d.alTope.length === 1 ? 'En' : 'En los meses de'} {d.alTope.map((m) => nombreMes(m).toLowerCase()).join(', ')} hay {MAX_FILAS.toLocaleString('es-ES')} anotaciones o más en tu libro y solo he podido leer {MAX_FILAS.toLocaleString('es-ES')} por mes: puede que falten facturas del libro de {d.alTope.length === 1 ? 'ese mes' : 'esos meses'}. Libros › Facturas expedidas las tiene todas.
        </p>
      )}
      {ch && <div data-prueba="cifras-hacienda"><CifrasBandeja cifras={cifrasH} /></div>}
      {rechazadas.length > 0 && (
        <div className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="aviso-rechazada">
          <p>
            <strong>Hacienda ha rechazado {rechazadas.length === 1 ? `la factura ${rechazadas[0].numero}` : `${rechazadas.length} facturas`}.</strong>{' '}
            {rechazadas.length === 1 ? porQueRechazo(estadosH.get(rechazadas[0].id)?.codigo ?? null, estadosH.get(rechazadas[0].id)?.descripcion ?? null).texto : 'Cada una dice qué le falta.'}{' '}
            La factura que tiene tu cliente es válida: se arregla el registro.
          </p>
          <BotonEnlace a={rutaFacturaVenta(rechazadas[0].id)} variante="principal">Arreglarla</BotonEnlace>
        </div>
      )}
      {cif && (cif.faltaLiquidacion.n ? <div className="cxv-cifras-cinco"><CifrasBandeja cifras={cifras} /></div> : <CifrasBandeja cifras={cifras} />)}
      {cif && cif.faltaLiquidacion.n > 0 && (
        <p className="s-aviso-lista" data-tono="duda" role="status" data-prueba="falta-liquidacion">
          {cif.faltaLiquidacion.n === 1
            ? <>A 1 factura de plataforma ({eurosExactos(cif.faltaLiquidacion.total)}) se le ha pasado su día de pago y no ha llegado su liquidación. No la doy por vencida: sube la liquidación en </>
            : <>A {plural(cif.faltaLiquidacion.n, 'factura', 'facturas')} de plataforma ({eurosExactos(cif.faltaLiquidacion.total)}) se les ha pasado su día de pago y no ha llegado su liquidación. No las doy por vencidas: sube sus liquidaciones en </>}
          <BotonEnlace a={rutaLiquidacionesVentas('plataformas')} variante="enlace">Ventas › Liquidaciones</BotonEnlace> y quedan cobradas por sus pedidos.
        </p>
      )}
      {/* V01 · El histórico: las emitidas sin su PDF (los traídos de Diez), para hacerlos aquí. */}
      {accountId && <PdfsQueFaltan accountId={accountId} companyId={activa.id} />}

      <PestanasEstado etiqueta="Estado de las facturas" pestanas={pestanas} actual={f.pestana} alCambiar={(id) => cambiar({ ver: id === 'todas' ? null : id })} />
      <FiltrosLista etiqueta="Filtros de las facturas">
        <FiltroBuscar valor={f.q} alCambiar={(q) => cambiar({ q })} placeholder="Cliente, número o importe" etiqueta="Buscar factura" />
        <FiltroSelector etiqueta="Fecha" valor={f.mes} alCambiar={(mes) => cambiar({ mes })}
          opciones={[{ valor: '', texto: 'Últimos 12 meses' }, ...mesesSelector.map((m) => ({ valor: m.valor, texto: m.nombre }))]} />
        {origenes.length > 1 && (
          <FiltroSelector etiqueta="Origen" valor={f.origen} alCambiar={(origen) => cambiar({ origen })}
            opciones={[{ valor: '', texto: 'Todos los orígenes' }, ...origenes.map((o) => ({ valor: o, texto: NOMBRE_ORIGEN[o] }))]} />
        )}
        {series.length > 1 && (
          <FiltroSelector etiqueta="Serie" valor={f.serie} alCambiar={(serie) => cambiar({ serie })}
            opciones={[{ valor: '', texto: 'Todas las series' }, ...series.map((x) => ({ valor: x, texto: `Serie ${x}` }))]} />
        )}
        {ejeLocal && (locales.datos ?? []).length > 1 && (
          <FiltroSelector etiqueta={ejeLocal.nombre} valor={f.local} alCambiar={(local) => cambiar({ local })}
            opciones={[{ valor: '', texto: `Todos los ${ejeLocal.plural.toLowerCase()}` }, ...(locales.datos ?? []).map((l) => ({ valor: l.id, texto: l.nombre }))]} />
        )}
      </FiltrosLista>

      {!d && !datos.error && <div className="s-lista" aria-busy="true" aria-label="Cargando las facturas"><div className="s-lista-cargando" /></div>}
      {d && (
        <TablaLista<FacturaVenta>
          etiqueta={`Facturas · ${nombrePestana}`}
          columnas={columnas} filas={filas} clave={(x) => x.id} nombre={(x) => `${cliente(x)}${x.numero ? ` ${x.numero}` : ' borrador'}`}
          alAbrir={(x) => navegar(x.tpv ? rutaDiaTpv(x.tpv.diaId) : x.fuente === 'sumied' ? rutaFacturaVenta(x.id) : rutaAsiento(x.entryId ?? ''))} movil={movil} tarjeta={tarjeta}
          orden={f.orden} alOrdenar={(col) => cambiar({ orden: escribirOrden({ columna: col, sentido: f.orden.columna === col && f.orden.sentido === 'desc' ? 'asc' : 'desc' }) })}
          vacio={todas.length === 0
            ? <><strong>Aún no hay facturas {periodo}.</strong> Las que escribas aquí, y las que lleguen de tus ventas, salen en esta lista. <BotonEnlace a={rutaNuevaFacturaVenta()} variante="enlace">Nueva factura</BotonEnlace></>
            : hayFiltro
              ? <>Ninguna factura con estos filtros {periodo}. <button type="button" className="s-boton s-boton-enlace" onClick={() => cambiar({ q: null, ver: null, origen: null, serie: null, local: null })}>Quitar los filtros</button></>
              : <>Ninguna factura {periodo}.</>}
          pie={pie}
        />
      )}
      {conHacienda && (
        <p className="s-apoyo" data-prueba="pie-hacienda">Las facturas traídas de otro programa no se envían. Verifactu es obligatorio antes del {VERIFACTU_OBLIGA.texto}. Pasa el ratón por «Hacienda» para ver por qué tarda una, por qué se rechazó o adónde lleva su QR.</p>
      )}

      <BotonPulgar>{nueva}</BotonPulgar>
    </div>
  )
}
