// src/modules/conta/nucleo/emitida/ListaExpedidas.tsx
//
// D2 · La lista de facturas expedidas con la piel nueva (las listas de la v0; la de recibidas de la maqueta del marco,
// aprobada por Julio el 06/12, es su referencia). Solo sale en una pestaña del núcleo con el aspecto nuevo
// (EnPielNueva); si no, la lista de hoy (ventas/FacturasPage), tal cual.
//
// Misma lógica y mismos servicios que la de hoy: las mismas facturas (leerFacturasVenta), las mismas pestañas con su
// número (pestanasFacturas), los mismos filtros en la dirección (filtrosFacturas: ?ver, ?mes, ?origen, ?serie, ?local,
// ?q), los mismos avisos y lo mismo al abrir una. Lo que añade es lo que ya tenía la ficha: el documento y la fecha de
// introducción de la serie 1 (conta_serie_documentos) y la cola de por revisar (colaEmitidas).
//
//   Doc. · F. introd. · F. factura · Nº factura · Cliente (y su NIF) · Operación · Base · IVA (sus tipos) · Retención ·
//   Total · Cobro (con su barra) · Estado · Asiento; y el pie con los totales y lo que queda por cobrar.

import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { FilePlus2, ShieldCheck } from 'lucide-react'
import { rutaAsiento, rutaDiaTpv, rutaFacturaVenta, rutaFacturasCuotas, rutaLiquidacionesVentas, rutaNuevaFacturaVenta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useAnalitica, useGestoria } from '@/modules/conta/marco/nuevo/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { limites, meses, ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import { leerFacturasVenta } from '@/modules/conta/services/ventasService'
import { estadosHacienda, modoVerifactu } from '@/modules/conta/services/verifactuService'
import { etiquetaHacienda, porQueRechazo } from '@/modules/conta/lib/verifactu/estado'
import { BandaPruebas } from '@/modules/conta/verifactu/BandaPruebas'
import { DialogoComprobarHacienda } from '@/modules/conta/verifactu/ComprobarConHacienda'
import { PdfsQueFaltan } from '@/modules/conta/ventas/PdfsQueFaltan'
import { localesDeLaCuenta } from '@/modules/conta/services/diarioService'
import { MAX_FILAS } from '@/modules/conta/facturacion/emitidas'
import { conCambio, useNombreDePestana } from '@/modules/conta/diseno/plantillas'
import {
  NOMBRE_ORIGEN, cifrasFacturas, filasFacturas, filtrarSinPestana, filtrosFacturas, origenesQueHay, pestanasFacturas, seriesQueHay, textoTraspaso,
  type FacturaVenta,
} from '@/modules/conta/lib/facturasVenta'
import { BarraTeclas, Boton, CabeceraLista, Estado, FilaFiltros, Filtro, Pastilla, Rejilla, Segmentos, type Columna } from '@/modules/conta/piel/piezas'
import { documentosDeLaSerie } from '../serie/servicio'
import { cifra } from '../ficha/textos'
import { colaEmitidas } from './servicio'
import { SERIE_EXPEDIDAS } from './expedida17d'
import { aniosDeLaVentana, cobroDe, detalleDelLibro, documentoYAsiento, estadoContable, totalesDe, type OperacionLista } from './columnasExpedidas'
import './expedidasPiel.css'

const fecha = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('/') : '')
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`
const TONO_OPERACION: Record<OperacionLista, 'neutro' | 'azul' | 'ambar'> = {
  Interior: 'neutro', 'Intracom.': 'azul', Exportación: 'azul', ISP: 'azul', Exenta: 'ambar', 'No sujeta': 'ambar',
}

export default function ListaExpedidas() {
  const { accountId, cargando, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const { local: ejeLocal } = useAnalitica()
  const gestoria = useGestoria()
  const navegar = useNavigate()
  const { search } = useLocation()
  const [query, setQuery] = useSearchParams()
  const [comprobar, setComprobar] = useState(false)
  useNombreDePestana('Facturas expedidas')
  const hoy = hoyEnMadrid()
  const f = filtrosFacturas(query)
  const { desde, hasta } = f.mes ? limites(f.mes) : ventanaParaRevisar(hoy)
  const empresa = activa?.id ?? null
  const datos = useLeer(accountId && empresa ? () => leerFacturasVenta(accountId, empresa, desde, hasta) : null, `${accountId}:${empresa}:${desde}:${hasta}:ventas`)
  const locales = useLeer(accountId && ejeLocal ? () => localesDeLaCuenta(accountId) : null, `${accountId}:${ejeLocal ? 'con' : 'sin'}-local:locales`)
  const hacienda = useLeer(accountId && empresa ? async () => {
    const [modo, estados] = await Promise.all([modoVerifactu(accountId, empresa), estadosHacienda(accountId, empresa)])
    return { modo, estados }
  } : null, `${accountId}:${empresa}:hacienda`)
  // La serie 1 (el documento y la fecha de introducción, como la ficha) y la cola de por revisar.
  const anios = aniosDeLaVentana(desde, hasta)
  const serie = useLeer(empresa ? async () => (await Promise.all(anios.map((a) => documentosDeLaSerie(empresa, SERIE_EXPEDIDAS, a)))).flat() : null, `${empresa}:serie1:${anios.join(',')}`)
  const cola = useLeer(accountId && empresa ? () => colaEmitidas(accountId, empresa) : null, `${accountId}:${empresa}:cola-emitidas`)
  const cambiar = (c: Record<string, string | null>) => setQuery(new URLSearchParams(conCambio(search, c)), { replace: true })

  const nueva = <Boton tipo="primario" icono={<FilePlus2 aria-hidden="true" />} onClick={() => navegar(rutaNuevaFacturaVenta())}>Nueva factura</Boton>
  const conVerifactu = !!hacienda.datos && hacienda.datos.modo !== 'apagado'
  const acciones = <>{conVerifactu && <Boton icono={<ShieldCheck aria-hidden="true" />} onClick={() => setComprobar(true)}>Comprobar con Hacienda</Boton>}{nueva}</>
  if (!accountId && !cargando) return <div className="pl-exp-lista"><CabeceraLista titulo="Facturas expedidas" debajo="No hay cuenta activa: elige una cuenta para ver sus facturas." /></div>
  if (!activa) return <div className="pl-exp-lista"><CabeceraLista titulo="Facturas expedidas" debajo="Aún no hay ninguna empresa: da de alta tu empresa y aquí salen sus facturas." acciones={nueva} /></div>

  const d = datos.datos
  const todas = d?.facturas ?? []
  const pestanas = pestanasFacturas(filtrarSinPestana(todas, f), hoy)
  const filas = filasFacturas(todas, f, hoy)
  const mesesSelector = meses(hoy)
  const nombreMes = (m: string) => mesesSelector.find((x) => x.valor === m)?.nombre ?? m
  const origenes = origenesQueHay(todas)
  const series = seriesQueHay(todas)
  const nombreLocal = new Map((locales.datos ?? []).map((l) => [l.id, l.nombre]))
  const detalle = detalleDelLibro(d?.anotaciones ?? [])
  const de = (x: FacturaVenta) => (x.entryId ? detalle.get(x.entryId) : undefined)
  const enSerie = new Map((serie.datos ?? []).map((s) => [s.id, s]))
  const porRevisar = new Set(cola.datos ?? [])
  const nPorRevisar = todas.filter((x) => x.entryId && porRevisar.has(x.entryId)).length
  const cif = d ? cifrasFacturas(todas, d.cobros, hoy) : null
  const tot = totalesDe(filas, de, hoy)
  const estadosH = hacienda.datos?.estados ?? new Map()
  const rechazadas = conVerifactu || [...estadosH.values()].some((e) => e.estado !== 'no_se_envia') ? todas.filter((x) => x.fuente === 'sumied' && estadosH.get(x.id)?.estado === 'incorrecto') : []
  const periodo = f.mes ? nombreMes(f.mes) : 'Últimos 12 meses'
  const hayFiltro = !!f.q || f.pestana !== 'todas' || !!f.origen || !!f.serie || !!f.local
  const abrir = (x: FacturaVenta) => navegar(x.tpv ? rutaDiaTpv(x.tpv.diaId) : x.fuente === 'sumied' ? rutaFacturaVenta(x.id) : rutaAsiento(x.entryId ?? ''))
  const cliente = (x: FacturaVenta) => x.cliente ?? (x.fuente === 'libro' ? 'Ventas a consumidor final' : 'Sin cliente')
  const raya = <span className="pl-raya">—</span>

  const columnas: Columna<FacturaVenta>[] = [
    { id: 'doc', titulo: 'Doc.', mono: true, ancho: 52, celda: (x) => documentoYAsiento(x, enSerie).doc || raya },
    { id: 'fi', titulo: 'F. introd.', mono: true, ancho: 82, celda: (x) => fecha(documentoYAsiento(x, enSerie).fechaIntro) || raya },
    { id: 'ff', titulo: 'F. factura', mono: true, ancho: 82, celda: (x) => fecha(x.fecha) },
    {
      id: 'num', titulo: 'Nº factura', mono: true, maximo: 128,
      celda: (x) => <span title={[x.numero ?? 'Borrador', x.rectificativa ? 'rectificativa' : null, x.repetidaEnErp10 ? 'repetida en ERP10' : null].filter(Boolean).join(' · ')}>{x.numero ?? <i className="pl-exp-gris">Borrador</i>}{x.rectificativa && !x.tpv && <span className="pl-sub">rectificativa</span>}{x.tpv && <span className="pl-sub">{x.tpv.clase === 'dia' ? `Tickets TPV${x.tpv.serie ? ` · ${x.tpv.serie}` : ''}` : x.tpv.clase === 'r5' ? 'Devolución TPV' : 'Del día del TPV'}</span>}</span>,
    },
    {
      id: 'cli', titulo: 'Cliente', maximo: 196,
      celda: (x) => {
        const sub = [x.nif, x.localId ? nombreLocal.get(x.localId) : null].filter(Boolean).join(' · ')
        return <><b className="pl-exp-nombre" title={cliente(x)}>{cliente(x)}</b>{sub ? <span className="pl-sub" title={sub}>{sub}</span> : <span className="pl-sub pl-exp-gris">sin NIF</span>}</>
      },
    },
    { id: 'op', titulo: 'Operación', ancho: 92, celda: (x) => { const o = de(x)?.operacion; return o ? <Pastilla tono={TONO_OPERACION[o]}>{o}</Pastilla> : raya } },
    { id: 'base', titulo: 'Base', numero: true, celda: (x) => cifra(x.base), total: cifra(tot.base) },
    {
      id: 'iva', titulo: 'IVA', numero: true,
      celda: (x) => { const t = de(x); return <>{cifra(x.iva)}{t && (t.tipos.length > 0 || t.recargo) && <span className="pl-exp-tipos">{t.tipos.map((p) => <i key={p}>{p.toLocaleString('es-ES')}%</i>)}{t.recargo && <i title="Con recargo de equivalencia">R.E.</i>}</span>}</> },
      total: cifra(tot.iva),
    },
    {
      id: 'ret', titulo: 'Retención', numero: true,
      celda: (x) => { const t = de(x); return t?.retencion ? <>{cifra(t.retencion)}{t.retencionTipo ? <span className="pl-sub">{t.retencionTipo.toLocaleString('es-ES')}%</span> : null}</> : raya },
      total: cifra(tot.retencion),
    },
    { id: 'total', titulo: 'Total', numero: true, celda: (x) => <b>{cifra(x.total)}</b>, total: cifra(tot.total) },
    {
      id: 'cobro', titulo: 'Cobro', numero: true, ancho: 122,
      celda: (x) => {
        const c = cobroDe(x, hoy, cifra)
        if (!c.texto) return <span className="pl-exp-cobro" title={c.titulo}>{raya}</span>
        const pre = c.tono === 'parte' ? 'Parcial · ' : c.tono === 'pendiente' ? 'Pend. ' : c.tono === 'vencida' ? 'Vencida ' : ''
        return (
          <span className="pl-exp-cobro" data-tono={c.tono} title={c.titulo}>
            <span className="pl-exp-cobro-texto">{pre && <em>{pre}</em>}{c.texto}</span>
            <span className="pl-exp-barra" aria-hidden="true"><span style={{ width: `${Math.round(c.parte * 100)}%` }} /></span>
          </span>
        )
      },
    },
    {
      id: 'est', titulo: 'Estado', ancho: 112,
      celda: (x) => {
        const e = estadoContable(x, porRevisar, enSerie)
        const h = x.fuente === 'sumied' && x.guardado !== 'borrador' && estadosH.get(x.id) ? etiquetaHacienda(estadosH.get(x.id) ?? null) : null
        return <span title={h ? `Hacienda: ${h.texto}` : undefined}><Estado tono={e.tono}>{e.texto}</Estado>{h && h.tono === 'falta' && <span className="pl-sub pl-exp-rojo">Hacienda: {h.texto}</span>}</span>
      },
    },
    {
      id: 'as', titulo: 'Asiento', numero: true, ancho: 62,
      celda: (x) => {
        const a = documentoYAsiento(x, enSerie).asiento
        const diez = x.diez && x.diez !== 'sin_envio' ? (x.diez === 'traspaso' ? textoTraspaso(x.fecha) : x.diez === 'enviada' ? '✓ Diez' : x.diez === 'en_cola' ? 'En cola' : 'No llegó') : null
        return <>{a || raya}{diez && <span className="pl-sub" data-tono={x.diez === 'error' ? 'rojo' : undefined}>{diez}</span>}</>
      },
    },
  ]

  const vacia = todas.length === 0
    ? <><strong>Aún no hay facturas en {periodo.toLowerCase()}.</strong> Las que escribas, y las que lleguen de tus ventas, salen en esta lista.</>
    : hayFiltro
      ? <>Ninguna factura con estos filtros. <button type="button" className="pl-exp-enlace" onClick={() => cambiar({ q: null, ver: null, origen: null, serie: null, local: null })}>Quitar los filtros</button></>
      : <>Ninguna factura en {periodo.toLowerCase()}.</>

  return (
    <div className="pl-exp-lista" data-prueba="lista-expedidas-piel">
      <BandaPruebas />
      {comprobar && <DialogoComprobarHacienda empresas={[{ id: activa.id, nombre: activa.nombre }]} desdeAccount={null} quien={userName ?? null} alCerrar={() => setComprobar(false)} />}
      <CabeceraLista titulo="Facturas expedidas"
        debajo={<>{periodo} · Serie {SERIE_EXPEDIDAS} Facturas expedidas{cola.datos ? ` · ${plural(nPorRevisar, 'por revisar', 'por revisar')}` : ''}{cif && cif.vencido.n ? ` · vencido ${cifra(cif.vencido.total)} € (${plural(cif.vencido.n, 'factura', 'facturas')})` : ''}</>}
        acciones={acciones} />
      <div className="pl-exp-avisos">
        {gestoria && <p className="pl-exp-aviso" data-prueba="facturas-cuotas">Las cuotas que ya cobró GoCardless llevan su factura: <button type="button" className="pl-exp-enlace" onClick={() => navegar(rutaFacturasCuotas(activa.id))}>las facturas de las cuotas del mes</button></p>}
        {datos.error && <p className="pl-exp-aviso" data-tono="mal" role="alert">No se han podido leer las facturas: {datos.error} <button type="button" className="pl-exp-enlace" onClick={datos.recargar}>Reintentar</button></p>}
        {d && d.alTope.length > 0 && (
          <p className="pl-exp-aviso" role="status">
            {d.alTope.length === 1 ? 'En' : 'En los meses de'} {d.alTope.map((m) => nombreMes(m).toLowerCase()).join(', ')} hay {MAX_FILAS.toLocaleString('es-ES')} anotaciones o más en tu libro y solo he podido leer {MAX_FILAS.toLocaleString('es-ES')} por mes: puede que falten facturas del libro. Libros › Facturas expedidas las tiene todas.
          </p>
        )}
        {rechazadas.length > 0 && (
          <p className="pl-exp-aviso" data-tono="mal" role="alert" data-prueba="aviso-rechazada">
            <strong>Hacienda ha rechazado {rechazadas.length === 1 ? `la factura ${rechazadas[0].numero}` : `${rechazadas.length} facturas`}.</strong>{' '}
            {rechazadas.length === 1 ? porQueRechazo(estadosH.get(rechazadas[0].id)?.codigo ?? null, estadosH.get(rechazadas[0].id)?.descripcion ?? null).texto : 'Cada una dice qué le falta.'}{' '}
            <button type="button" className="pl-exp-enlace" onClick={() => navegar(rutaFacturaVenta(rechazadas[0].id))}>Arreglarla</button>
          </p>
        )}
        {cif && cif.faltaLiquidacion.n > 0 && (
          <p className="pl-exp-aviso" role="status" data-prueba="falta-liquidacion">
            {plural(cif.faltaLiquidacion.n, 'factura de plataforma', 'facturas de plataforma')} ({cifra(cif.faltaLiquidacion.total)} €) sin su liquidación pasado su día de pago: no se dan por vencidas.{' '}
            <button type="button" className="pl-exp-enlace" onClick={() => navegar(rutaLiquidacionesVentas('plataformas'))}>Subir la liquidación</button>
          </p>
        )}
        {accountId && <PdfsQueFaltan accountId={accountId} companyId={activa.id} />}
      </div>
      <FilaFiltros>
        <Segmentos etiqueta="Estado de las facturas" elegido={f.pestana} elegir={(id) => cambiar({ ver: id === 'todas' ? null : id })}
          opciones={pestanas.map((p) => ({ clave: p.id as typeof f.pestana, texto: p.etiqueta, n: p.n }))} />
        <Filtro nombre="Periodo">
          <select aria-label="Periodo" value={f.mes} onChange={(e) => cambiar({ mes: e.target.value || null })}>
            <option value="">Últimos 12 meses</option>
            {mesesSelector.map((m) => <option key={m.valor} value={m.valor}>{m.nombre}</option>)}
          </select>
        </Filtro>
        {origenes.length > 1 && (
          <Filtro nombre="Origen">
            <select aria-label="Origen" value={f.origen} onChange={(e) => cambiar({ origen: e.target.value || null })}>
              <option value="">Todos</option>
              {origenes.map((o) => <option key={o} value={o}>{NOMBRE_ORIGEN[o]}</option>)}
            </select>
          </Filtro>
        )}
        {series.length > 1 && (
          <Filtro nombre="Serie">
            <select aria-label="Serie" value={f.serie} onChange={(e) => cambiar({ serie: e.target.value || null })}>
              <option value="">Todas</option>
              {series.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Filtro>
        )}
        {ejeLocal && (locales.datos ?? []).length > 1 && (
          <Filtro nombre={ejeLocal.nombre}>
            <select aria-label={ejeLocal.nombre} value={f.local} onChange={(e) => cambiar({ local: e.target.value || null })}>
              <option value="">Todos</option>
              {(locales.datos ?? []).map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
            </select>
          </Filtro>
        )}
        <Filtro crece><input aria-label="Buscar factura" placeholder="Cliente, NIF, nº factura o importe…" value={f.q} onChange={(e) => cambiar({ q: e.target.value || null })} /></Filtro>
      </FilaFiltros>
      {!d && !datos.error
        ? <div className="pl-rejilla-caja" aria-busy="true"><p className="pl-exp-cargando">Leyendo las facturas…</p></div>
        : (
          <Rejilla etiqueta="Facturas expedidas" columnas={columnas} filas={filas} clave={(x) => x.id} alAbrir={abrir} vacia={vacia}
            pie={<>{plural(filas.length, 'factura', 'facturas')}{tot.anuladas ? ` (${plural(tot.anuladas, 'anulada, que no suma', 'anuladas, que no suman')})` : ''}{tot.pendiente ? <> · queda por cobrar <span className="pl-exp-mono">{cifra(tot.pendiente)} €</span></> : ''}</>} />
        )}
      <BarraTeclas teclas={[['Intro', 'abre la factura'], ['Doble clic', 'abre la factura'], ['Tab', 'siguiente fila']]}
        derecha={`Serie ${SERIE_EXPEDIDAS} Facturas expedidas · ${plural(filas.length, 'factura', 'facturas')}`} />
    </div>
  )
}
