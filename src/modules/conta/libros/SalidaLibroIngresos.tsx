// src/modules/conta/libros/SalidaLibroIngresos.tsx
//
// X39 · «Salida a ERP10» de una empresa que ERP10 lleva con el LIBRO DE INGRESOS (autónomo): sin subcuentas ni asientos.
// Los mismos tres pasos y la misma cara que la del plan general (SalidaErp10.tsx), con lo que toca:
//
//   Paso 1 · «Mira lo que sale»: las facturas emitidas del mes, serie a serie (cuántas, de cuál a cuál, base, IVA,
//   retención y total) y las que no pueden ir a ERP10 (o solo no en el Excel: RECT1), con su porqué (regla 7). El mes va entero o no va.
//   Paso 2 · «Impórtalo en ERP10»: UN fichero, libro-de-ingresos.xlsx, con el botón de ERP10 donde se importa, y los
//   PDF aparte (esta importación no tiene campo para el PDF, lo midió Julio el 02/12): un ZIP con un PDF por factura,
//   nombrado por su número (2026_1_574.pdf). «La primera vez», ConfiguracionLibroIngresos.XML (la que exportó Julio) y
//   la tabla «campo → columna». Sin subcuentas.xlsx ni asientos.
//   Paso 3 · «Comprueba con el libro de ingresos de ERP10»: lo que tiene que salir en ERP10, serie a serie (cuántas
//   facturas, la primera y la última, y el total). Sin sumas y saldos: esta empresa no tiene cuentas en ERP10.
//
// Al descargar confirma con lo que lleva (regla 8).
//
// SAL1 (16/12) · Lo que sale queda apuntado (conta_erp10_libro_apuntar), factura a factura, con la huella de su fila. El mes
// se reparte en tres: lo que ERP10 ya tiene (lo casó la última lectura de ERP10), lo que ya salió por aquí y lo que falta.
// El Excel lleva solo lo que falta, así que bajarlo dos veces ya no es importarlo dos veces. Cada salida del mes se ve con
// quién y cuándo; si no se llegó a importar, se deshace con su motivo (conta_erp10_libro_retirar) y vuelve a faltar; sus
// PDF se pueden volver a bajar. Si una factura cambia después de salir, la pantalla lo dice (ERP10 tiene la de antes).

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAjustes } from '@/config/navegacion'
import { useLeer, useLibros } from '@/modules/conta/libros/contexto'
import { Hueso } from '@/modules/conta/ui/piezas'
import { comprimirPdfs, mesEnPalabras } from '@/modules/conta/erp10/salida'
import { libroErp10 } from '@/modules/conta/erp10/ficheros'
import {
  CAMPO_A_COLUMNA, FICHERO_CONFIGURACION_LIBRO, FICHERO_LIBRO, FICHERO_PDFS, XML_LIBRO_INGRESOS, cambiadasTrasSalir, cuandoTxt, filaLibro, fraseSalida, fraseSerie,
  grupoDeLaSerie, huellaLibro, importeTxt, libroDelMes, nombrePdfLibro, porQueNoSale, repartoDelMes, type LeidaLibro, type LibroDelMes, type ModoSalida,
} from '@/modules/conta/erp10/libroIngresos'
import { apuntarSalidaLibro, fraseEnvioApi, leerFacturasLibro, mandarEmitidasPorApi, reintentarPdfsPorApi, leerSalidasLibro, retirarSalidaLibro, type EnvioApi, type ReintentoPdfs } from '@/modules/conta/services/libroIngresosService'
import { bajarPdf } from '@/modules/conta/services/erp10Service'
import { RecibidasPorSalir } from '@/modules/conta/libros/RecibidasPorSalir'
import { OtrosBienesPorSalir } from '@/modules/conta/libros/OtrosBienesPorSalir'
import { SincronizacionErp10 } from '@/modules/conta/libros/SincronizacionErp10'

function bajar(bytes: ArrayBuffer | Uint8Array, nombre: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }))
  const a = document.createElement('a')
  a.href = url; a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const XLSX_TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const facturasTxt = (n: number) => `${n} ${n === 1 ? 'factura' : 'facturas'}`
const huellaBytes = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((v) => v.toString(16).padStart(2, '0')).join('')

/** Las facturas del mes y lo que ya salió de ellas (SAL1), en una sola lectura. */
async function leerMes(accountId: string, companyId: string, mes: string) {
  const facturas = await leerFacturasLibro(accountId, companyId, mes)
  const registro = await leerSalidasLibro(accountId, companyId, mes, facturas.map((f) => f.id))
  return { facturas, ...registro }
}

export function SalidaLibroIngresos({ modo, meses }: { modo: ModoSalida; meses: string[] }) {
  const L = useLibros()
  const [mesElegido, setMes] = useState<string | null>(null)
  const mes = mesElegido ?? meses[0] ?? null
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const datos = useLeer(mes ? () => leerMes(L.accountId, L.companyId, mes) : null, `${L.companyId}:libro:${mes}:${L.vuelta}`)
  const d = datos.datos
  // SAL1 · El mes, repartido: lo que ERP10 ya tiene, lo que ya salió por aquí y lo que falta (lo único que lleva el Excel).
  const reparto = useMemo(() => (d ? repartoDelMes(d.facturas, d.salidas, d.vivas, d.enErp10) : null), [d])
  // RECT1 · «Mandar a ERP10» (la API) lleva también rectificativas, varios tipos de IVA y recargo; el Excel, solo lo que caben en sus columnas.
  const libro = useMemo(() => (reparto ? libroDelMes(reparto.porSalir, modo, 'api') : null), [reparto, modo])
  const libroExcel = useMemo(() => (reparto ? libroDelMes(reparto.porSalir, modo, 'excel') : null), [reparto, modo])
  const yaFuera = reparto ? reparto.enErp10.length + reparto.salidas.length : 0
  const nadaQueSalir = (l: LibroDelMes) => !l.leidas.length && !l.noSalen.length && yaFuera ? `No queda nada por salir de ${mes ? mesEnPalabras(mes) : 'este mes'}: ${facturasTxt(yaFuera)} ya ${yaFuera === 1 ? 'está' : 'están'} en ERP10 o ya ${yaFuera === 1 ? 'salió' : 'salieron'} por aquí.` : null
  const noSale = libro ? (nadaQueSalir(libro) ?? porQueNoSale(libro, modo)) : null
  const noSaleExcel = libroExcel ? (nadaQueSalir(libroExcel) ?? porQueNoSale(libroExcel, modo)) : null
  // Lo que se comprueba en ERP10 (paso 3): todo lo del mes que ya está allí o ya salió por aquí.
  const enviado = useMemo(() => (reparto ? libroDelMes([...reparto.enErp10, ...reparto.salidas.map((x) => x.factura)], modo, 'api') : null), [reparto, modo])
  // Las que han cambiado desde que salieron (la huella se calcula aparte: es asíncrona). Valen solo para la lectura `d`.
  const [cambio, setCambio] = useState<{ de: typeof d; lista: { numero: string; porque: string }[] }>({ de: null, lista: [] })
  useEffect(() => {
    if (!d) return
    let vivo = true
    cambiadasTrasSalir(d.facturas, d.vivas, modo).then((lista) => { if (vivo) setCambio({ de: d, lista }) }, () => { if (vivo) setCambio({ de: d, lista: [] }) })
    return () => { vivo = false }
  }, [d, modo])
  const cambiadas = d && cambio.de === d ? cambio.lista : []
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [primeraVez, setPrimeraVez] = useState(true)
  const [vistas, setVistas] = useState<Set<string>>(new Set())
  const [confirmarApi, setConfirmarApi] = useState(false)
  const [deshacer, setDeshacer] = useState<{ id: string; motivo: string } | null>(null)
  const mesTxt = mes ? mesEnPalabras(mes) : ''
  const total = libro ? libro.series.reduce((t, s) => t + s.total, 0) : 0
  const n = libro ? libro.leidas.length : 0
  // Lo último que salió desde esta pantalla: sus PDF se bajan en el paso 2.
  const [ultima, setUltima] = useState<{ salida: string; leidas: LeidaLibro[] } | null>(null)

  /**
   * «Mandar a ERP10» (API1d): lo hace todo de seguido. 1 · escribe en ERP10 las que faltan; 2 · mira en ERP10 cuáles de las que
   * salieron por la API no tienen su PDF y se lo sube (hasta 3 vueltas, porque ERP10 falla a ratos); 3 · lo dice con contenido:
   * «57 mandadas, 57 con su PDF» o cuáles faltan y por qué. Sin facturas por salir, solo repasa los PDF.
   */
  async function mandarTodo() {
    if (!mes || (!n && !d?.salidas.some((x) => !x.retiradaEn))) return
    setFallo(null); setHecho(null); setConfirmarApi(false)
    try {
      let envio: EnvioApi | null = null
      if (n && libro) {
        setHaciendo('Mandando las facturas a ERP10…')
        envio = await mandarEmitidasPorApi(L.companyId, { mes, ids: libro.leidas.map((x) => x.id), quien: L.quien, avance: (h) => setHaciendo(`Mandando las facturas a ERP10… ${h} de ${n}`) })
        datos.recargar()
        if (envio.resultados.some((r) => r.estado === 'no_pudo' || r.estado === 'no_cuadra') || envio.sinApuntar) { setFallo(`Se ha parado: ${fraseEnvioApi(envio)}`); return }
        if (envio.primeraSola && envio.quedan) { setHecho(`${fraseEnvioApi(envio)} Compruébala en ERP10 y vuelve a pulsar «Mandar a ERP10» para las demás.`); return }
      }
      let pdfs: ReintentoPdfs | null = null
      let sin: ReintentoPdfs['resultados'] = []
      for (let vuelta = 1; vuelta <= 3; vuelta++) {
        setHaciendo(vuelta === 1 ? 'Comprobando los PDF en ERP10…' : `Subiendo los PDF que faltan (intento ${vuelta})…`)
        pdfs = await reintentarPdfsPorApi(L.companyId, { mes, avance: (v, t) => setHaciendo(`${vuelta === 1 ? 'Comprobando' : 'Subiendo'} los PDF en ERP10… ${v} de ${t}`) })
        sin = pdfs.resultados.filter((r) => r.pdf === 'fallo' || r.pdf === 'no_esta')
        if (!sin.length) break
      }
      const mandadas = envio ? envio.resultados.filter((r) => r.estado === 'escrita' || r.estado === 'ya_estaba').length : 0
      const total = pdfs?.total ?? 0
      const conPdf = total - sin.length
      const cabeza = envio ? `${facturasTxt(mandadas)} en ERP10${envio.quedan ? `, quedan ${envio.quedan} por mandar` : ''}. ` : ''
      if (sin.length) setFallo(`${cabeza}${conPdf} de ${total} con su PDF; sin PDF: ${sin.slice(0, 5).map((r) => `${r.numero}${r.motivo ? ` (${r.motivo})` : ''}`).join(', ')}${sin.length > 5 ? '…' : ''}. Vuelve a pulsar «Mandar a ERP10» para reintentarlo.`)
      else setHecho(`Hecho. ${cabeza}${total ? `Las ${total} tienen su PDF en ERP10.` : ''}${envio?.quedan ? ' Pulsa otra vez para las que quedan.' : ''}`)
    } catch (err) {
      setFallo(`Se ha parado: ${err instanceof Error ? err.message : 'ERP10 no ha contestado'}. Lo que ya entró no se repite: vuelve a pulsar «Mandar a ERP10».`)
      datos.recargar()
    } finally {
      setHaciendo(null)
    }
  }

  /** Apunta lo que sale y, solo si queda apuntado, baja el Excel (sin apuntar no se baja nada). */
  async function descargar() {
    const libro = libroExcel
    if (!libro || !mes || noSaleExcel) return
    const n = libro.leidas.length
    const total = libro.series.reduce((t, s) => t + s.total, 0)
    setFallo(null); setHecho(null)
    try {
      setHaciendo('Preparando el Excel…')
      const filas = libro.leidas.map((x) => filaLibro(x, { actividad: modo.actividad }))
      const bytes = await libroErp10(filas)
      const facturas = await Promise.all(libro.leidas.map(async (x) => ({ invoice_id: x.id, huella: await huellaLibro(x, modo) })))
      setHaciendo('Apuntando lo que sale…')
      const r = await apuntarSalidaLibro(L.companyId, { mes, fichero: { nombre: FICHERO_LIBRO, huella: await huellaBytes(bytes) }, facturas, quien: L.quien })
      bajar(bytes, FICHERO_LIBRO, XLSX_TIPO)
      setUltima({ salida: r.salida, leidas: libro.leidas })
      setHecho(`${r.texto} Descargado: ${facturasTxt(n)} de ${mesTxt} (${importeTxt(total)} €): ${libro.series.map((s) => `serie ${s.serie}, ${s.n}`).join('; ')}. Ahora baja los PDF.`)
      setPaso(2)
      datos.recargar()
    } catch (e) {
      setFallo(`No se ha descargado nada: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setHaciendo(null)
    }
  }

  /** Los PDF de unas facturas, en un ZIP, cada uno con el número de su factura (2026_1_574.pdf). */
  async function bajarPdfs(leidas: readonly LeidaLibro[]) {
    if (!leidas.length) return
    setFallo(null); setHecho(null)
    try {
      const pdfs: { nombre: string; bytes: Uint8Array }[] = []
      for (const [i, x] of leidas.entries()) {
        setHaciendo(`Preparando los PDF: ${i + 1} de ${leidas.length}`)
        pdfs.push({ nombre: nombrePdfLibro(x.numero), bytes: await bajarPdf(x.pdf!) })
      }
      const zips = comprimirPdfs(pdfs)
      zips.forEach((z, i) => bajar(z.bytes, zips.length === 1 ? FICHERO_PDFS : FICHERO_PDFS.replace(/\.zip$/, `-${i + 1}.zip`), 'application/zip'))
      setHecho(`Descargados ${pdfs.length} PDF (${nombrePdfLibro(leidas[0].numero)}…) en ${zips.length === 1 ? 'un fichero comprimido' : `${zips.length} ficheros comprimidos`}.`)
    } catch (e) {
      setFallo(`No se han descargado los PDF: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setHaciendo(null)
    }
  }

  /** Las facturas leídas de una salida viva (para volver a bajar sus PDF). */
  function leidasDe(salida: string): LeidaLibro[] {
    if (!reparto) return []
    const l = libroDelMes([...reparto.salidas.filter((x) => x.salida.id === salida).map((x) => x.factura),
      ...reparto.enErp10.filter((f) => d?.vivas.some((v) => v.invoiceId === f.id && v.salidaId === salida))], modo, 'api')
    return l.leidas.filter((x) => x.pdf)
  }

  /** Deshace una salida que no se importó: sus facturas vuelven a estar por salir. */
  async function deshacerSalida() {
    if (!deshacer) return
    setFallo(null); setHecho(null)
    try {
      setHaciendo('Deshaciendo la salida…')
      const t = await retirarSalidaLibro(deshacer.id, deshacer.motivo.trim(), L.quien)
      setHecho(t)
      setDeshacer(null)
      if (ultima?.salida === deshacer.id) setUltima(null)
      datos.recargar()
    } catch (e) {
      setFallo(`No se ha deshecho: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setHaciendo(null)
    }
  }

  const pasoBoton = (k: 1 | 2 | 3, etq: string, puede: boolean) => (
    <li className={`cxe-paso${paso > k ? ' cxe-paso-hecho' : ''}`} aria-current={paso === k ? 'step' : undefined}>
      {puede && paso !== k
        ? <button type="button" className="cxe-paso-boton" aria-label={etq} title={etq} onClick={() => setPaso(k)}><span className="cxe-paso-num">{k}</span><span className="cxe-paso-etq">{etq}</span></button>
        : <><span className="cxe-paso-num">{k}</span><span className="cxe-paso-etq">{etq}</span></>}
    </li>
  )

  return (
    <section className="cxe cxe-libro" aria-labelledby="cxe-titulo" data-prueba="salida-libro-ingresos">
      <div className={`cxe-cabeza${paso === 1 ? ' cxe-cabeza-dos' : ''}`}>
        <h1 className="cxe-titulo" id="cxe-titulo">Salida a ERP10</h1>
        <select className="cxe-mes" aria-label="Mes" value={mes ?? ''} disabled={!!haciendo} onChange={(e) => { setMes(e.target.value); setPaso(1); setHecho(null); setFallo(null) }}>
          {meses.map((m) => <option key={m} value={m}>{mesEnPalabras(m).replace(/^./, (x) => x.toUpperCase())}</option>)}
        </select>
        {paso > 1 && <ol className="cxe-pasos" aria-label="Pasos">
          {pasoBoton(1, 'Mira lo que sale', true)}
          {pasoBoton(2, 'Impórtalo en ERP10', true)}
          {pasoBoton(3, 'Comprueba con el libro de ingresos', true)}
        </ol>}
        <div className="cxe-botones">
          {paso === 1 && (
            <>
            <button type="button" className="cxe-grande" disabled={!libro || !!haciendo || (!n && !d?.salidas.some((x) => !x.retiradaEn))} title={n ? 'Manda las facturas que faltan a ERP10 con su PDF' : 'Comprueba que todas las ya mandadas tienen su PDF en ERP10'} data-prueba="mandar-por-api" onClick={() => { if (n) setConfirmarApi(true); else void mandarTodo() }}>
              {n ? `Mandar a ERP10 (${n})` : 'Mandar a ERP10'}
            </button>
            </>
          )}
          {paso === 2 && <>
            <button type="button" className="cxe-sec" onClick={() => setPaso(1)}>Volver</button>
            <button type="button" className="cxe-grande" onClick={() => setPaso(3)}>Ya lo he importado</button>
          </>}
          {paso === 3 && <button type="button" className="cxe-sec" onClick={() => setPaso(1)}>Volver al principio</button>}
        </div>
      </div>

      <div className="cxe-aviso-linea cxe-linea-bien" role="note" data-prueba="modo-libro">
        Esta empresa la lleva ERP10 con el libro de ingresos (autónomo): sale un solo Excel con sus facturas emitidas, sin cuentas ni asientos.
        Actividad {modo.actividad ?? '—'} · grupo de ingresos {modo.grupos['*'] ?? '—'}
        {Object.entries(modo.grupos).filter(([k]) => k !== '*').map(([k, v]) => ` · serie ${k}, grupo ${v}`).join('')}. {' '}
        <Link className="cx-enlace" to={rutaAjustes('ejercicio')}>Cambiarlo</Link>
      </div>

      {libro && paso === 1 && (
        <details className="cxe-otra" data-prueba="otra-forma-excel" style={{ margin: '4px 16px 0', fontSize: '.88rem' }}>
          <summary style={{ cursor: 'pointer' }}>Otra forma: bajar el Excel y los PDF para importarlos a mano en ERP10</summary>
          <p style={{ margin: '6px 0' }}>Solo si la API no funciona. Salen las que faltan por mandar, en un Excel; los PDF se bajan aparte, en un ZIP.</p>
          <ol className="cxe-pasos" aria-label="Pasos" style={{ margin: '0 0 8px' }}>
            {pasoBoton(1, 'Mira lo que sale', true)}
            {pasoBoton(2, 'Impórtalo en ERP10', true)}
            {pasoBoton(3, 'Comprueba con el libro de ingresos', true)}
          </ol>
          <button type="button" className="cxe-sec" disabled={!libroExcel || !!noSaleExcel || !!haciendo} title={noSaleExcel ?? undefined} onClick={() => { void descargar() }}>
            {libroExcel?.leidas.length && yaFuera ? `Descargar las ${libroExcel.leidas.length} que faltan (Excel)` : 'Descargar el libro de ingresos (Excel)'}
          </button>
          {noSaleExcel && noSaleExcel !== noSale && <p className="cxe-aviso-linea" role="status" data-prueba="no-sale-excel">Por el Excel no: {noSaleExcel}</p>}
        </details>
      )}

      {datos.error && <div className="cxe-estado cxe-mal" role="alert">No se han podido leer las facturas de {mesTxt}: {datos.error}</div>}
      {!libro && !datos.error && <div style={{ padding: 16 }} aria-busy="true" aria-label="Cargando las facturas del mes"><Hueso alto={120} /></div>}

      {libro && paso === 1 && (
        <div className="cxe-cuerpo">
          <div className="cxe-izq">
            {reparto && (
              <p className={`cxe-nuevo${reparto.porSalir.length ? '' : ' cxe-nuevo-bien'}`} role="status" data-prueba="reparto-del-mes" style={{ margin: 0 }}>
                <span className="cxe-nuevo-texto">
                  <strong>{mesTxt.replace(/^./, (x) => x.toUpperCase())}: {facturasTxt(d?.facturas.length ?? 0)} emitidas.</strong>{' '}
                  <span className="cxe-etq cxe-etq-listo">{reparto.enErp10.length} ya en ERP10</span>
                  <span className={`cxe-etq ${reparto.salidas.length ? 'cxe-etq-mira' : 'cxe-etq-gris'}`}>{reparto.salidas.length} ya salieron por aquí</span>
                  <span className={`cxe-etq ${reparto.porSalir.length ? 'cxe-etq-mira' : 'cxe-etq-gris'}`}>{reparto.porSalir.length} por salir</span>
                  {reparto.salidas.length > 0 && <> Las que ya salieron pasan a «ya en ERP10» cuando las trae la próxima lectura de ERP10.</>}
                </span>
              </p>
            )}
            {/* SYN2b · Las recibidas del mes que faltan en ERP10, con su botón. */}
            {mes && <RecibidasPorSalir companyId={L.companyId} mes={mes} ocupado={!!haciendo} />}
            {/* API3 · Los otros ingresos y gastos del mes y los bienes de inversión, con su botón; SYN5 · el interruptor de la salida sola. */}
            {mes && <OtrosBienesPorSalir que="otros" companyId={L.companyId} mes={mes} ocupado={!!haciendo} />}
            {mes && <OtrosBienesPorSalir que="bienes" companyId={L.companyId} mes={mes} ocupado={!!haciendo} />}
            <SincronizacionErp10 accountId={L.accountId} companyId={L.companyId} />
            {cambiadas.length > 0 && (
              <div className="cxe-aviso" role="alert" data-prueba="cambiadas-tras-salir">
                <p><strong>{cambiadas.length === 1 ? 'Una factura ha cambiado' : `${cambiadas.length} facturas han cambiado`} después de salir a ERP10.</strong> ERP10 tiene la de antes: corrígela allí a mano.</p>
                <ul style={{ margin: 0, paddingLeft: 18 }}>{cambiadas.map((x) => <li key={x.numero}><strong>{x.numero}</strong>: {x.porque}</li>)}</ul>
              </div>
            )}
            {confirmarApi && libro && (
              <div className="cxe-nuevo cxe-nuevo-mal" role="group" aria-label="Confirmar el envío a ERP10" data-prueba="confirmar-api" style={{ margin: 0 }}>
                <p className="cxe-nuevo-texto">
                  <strong>Se van a mandar {facturasTxt(n)} ({importeTxt(total)} €) de {mesTxt} a ERP10, cada una con su PDF.</strong>{' '}
                  Lo que entra en ERP10 no se puede borrar desde Sumied. Si una ya está allí, no se repite.
                </p>
                <button type="button" className="cxe-sec" onClick={() => setConfirmarApi(false)}>Cancelar</button>
                <button type="button" className="cxe-grande" disabled={!!haciendo} onClick={() => { void mandarTodo() }}>Mandar a ERP10</button>
              </div>
            )}
            {noSale && <p className="cxe-aviso-linea" role="status" data-prueba="no-sale">{noSale}</p>}
            <div className="cxe-marco">
              <div className="cxe-rueda">
                <table className="cxe-tabla" aria-label="Qué sale, serie a serie">
                  <thead><tr><th>Serie</th><th>Facturas</th><th>De la… a la…</th><th>Grupo de ingresos</th><th className="cxe-num">Base</th><th className="cxe-num">IVA</th><th className="cxe-num">Retención</th><th className="cxe-num">Total</th></tr></thead>
                  <tbody>
                    {libro.series.map((s) => (
                      <tr key={s.serie}>
                        <td><strong>Serie {s.serie}</strong></td>
                        <td>{s.n}</td>
                        <td>{s.n === 1 ? s.primero : `${s.primero} … ${s.ultimo}`}</td>
                        <td>{grupoDeLaSerie(modo, s.serie) ?? <span className="cxe-etq-mira">Falta</span>}</td>
                        <td className="cxe-num">{importeTxt(s.base)} €</td><td className="cxe-num">{importeTxt(s.iva)} €</td>
                        <td className="cxe-num">{s.retencion ? `${importeTxt(s.retencion)} €` : '—'}</td><td className="cxe-num"><strong>{importeTxt(s.total)} €</strong></td>
                      </tr>
                    ))}
                    {!libro.series.length && <tr><td colSpan={8}>Ninguna factura emitida en {mesTxt} que pueda salir.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="cxe-pie"><strong>{facturasTxt(n)} · {importeTxt(total)} €</strong><span className="cxe-pie-gris">Una fila por factura, en un solo Excel. La serie va dentro del número («2026/1/574»).</span></div>
            </div>
            {libro.noSalen.length > 0 && (
              <div className="cxe-marco" style={{ flex: 'none' }} data-prueba="no-pueden-salir">
                <table className="cxe-tabla" aria-label="Las que no pueden ir a ERP10">
                  <thead><tr><th>Factura</th><th>Por qué no puede ir</th></tr></thead>
                  <tbody>{libro.noSalen.map((x) => <tr key={x.id}><td><strong>{x.numero || 'Sin número'}</strong></td><td>{x.porque}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {d && d.salidas.length > 0 && (
              <div className="cxe-marco" style={{ flex: 'none' }} data-prueba="salidas-del-mes">
                <table className="cxe-tabla" aria-label={`Lo que ya salió de ${mesTxt}`}>
                  <thead><tr><th>Salió</th><th>Cómo está</th><th aria-label="Qué hacer" /></tr></thead>
                  <tbody>
                    {d.salidas.map((s) => {
                      const suyas = d.vivas.filter((v) => v.salidaId === s.id)
                      const vistasErp10 = suyas.filter((v) => d.enErp10.has(v.invoiceId)).length
                      return (
                        <tr key={s.id}>
                          <td>{fraseSalida(s)}</td>
                          <td>
                            {s.retiradaEn
                              ? <><span className="cxe-etq cxe-etq-gris">Deshecha</span>{cuandoTxt(s.retiradaEn)}{s.retiradaPor ? `, ${s.retiradaPor}` : ''}: {s.retiradaMotivo}</>
                              : vistasErp10 === suyas.length
                                ? <><span className="cxe-etq cxe-etq-listo">En ERP10</span>La lectura de ERP10 tiene las {suyas.length}.</>
                                : <><span className="cxe-etq cxe-etq-mira">Salida</span>{vistasErp10 ? `La lectura de ERP10 tiene ${vistasErp10} de ${suyas.length}.` : 'Aún no vista en una lectura de ERP10.'}</>}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {!s.retiradaEn && <button type="button" className="cxe-enlace" disabled={!!haciendo} onClick={() => { void bajarPdfs(leidasDe(s.id)) }}>Bajar sus PDF</button>}
                            {!s.retiradaEn && vistasErp10 === 0 && <>{' · '}<button type="button" className="cxe-enlace" disabled={!!haciendo} onClick={() => setDeshacer({ id: s.id, motivo: '' })}>No la importé: deshacer</button></>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {deshacer && (
                  <div className="cxe-nuevo cxe-nuevo-mal" role="group" aria-label="Deshacer la salida" data-prueba="deshacer-salida" style={{ margin: 10 }}>
                    <p className="cxe-nuevo-texto">
                      Deshacer es decir que <strong>esas facturas no están en ERP10</strong>: vuelven a estar por salir y el próximo Excel las lleva. Si ya las importaste, no lo deshagas: se importarían dos veces.
                    </p>
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>Por qué
                      <input type="text" className="cx-campo" value={deshacer.motivo} maxLength={200} placeholder="No se llegó a importar" aria-label="Por qué se deshace"
                        onChange={(e) => setDeshacer({ ...deshacer, motivo: e.target.value })} />
                    </label>
                    <button type="button" className="cxe-sec" onClick={() => setDeshacer(null)}>Cancelar</button>
                    <button type="button" className="cxe-grande" disabled={deshacer.motivo.trim().length < 3 || !!haciendo} onClick={() => { void deshacerSalida() }}>Deshacer la salida</button>
                  </div>
                )}
              </div>
            )}
          </div>
          <aside className="cxe-der" aria-labelledby="cxe-que-sale">
            <h2 className="cxe-der-titulo" id="cxe-que-sale">Qué lleva cada factura</h2>
            <div className="cxe-der-cuerpo">
              <div className="cxe-nota"><p>La fecha, el número, la actividad, el NIF y el nombre del cliente, el grupo de ingresos, el IVA, la retención de profesionales si la lleva, el total y sus líneas como descripción.</p></div>
              <div className="cxe-nota"><p><strong>Los PDF van aparte.</strong> ERP10 no los lee del Excel: en el paso 2 se bajan en un ZIP, uno por factura, con su número (2026_1_574.pdf).</p></div>
              <div className="cxe-nota"><p><strong>No sale nada de cuentas.</strong> Ni subcuentas, ni asientos, ni cobros: el libro de ingresos no los lleva.</p></div>
              <div className="cxe-nota"><p><strong>Cada factura sale una vez.</strong> Al bajar el Excel, sus facturas quedan apuntadas como salidas, con quién y cuándo. El siguiente Excel del mes lleva solo las que falten, nunca una que ya salió o que ERP10 ya tiene.</p></div>
            </div>
          </aside>
        </div>
      )}

      {libro && paso === 2 && (
        <div className="cxe-cuerpo">
          <div className="cxe-izq">
            <div className="cxe-marco">
              <table className="cxe-tabla" aria-label="El fichero que se importa">
                <thead><tr><th>Fichero</th><th>Botón de ERP10</th><th>Qué lleva</th></tr></thead>
                <tbody>
                  <tr>
                    <td><strong>{FICHERO_LIBRO}</strong></td>
                    <td>Facturas, eligiendo «Facturas emitidas»</td>
                    <td>{ultima ? `${facturasTxt(ultima.leidas.length)} de ${mesTxt}, todas las series` : 'Primero bájalo en el paso 1.'}</td>
                  </tr>
                  <tr>
                    <td><button type="button" className="cxe-enlace" disabled={!ultima || !!haciendo} onClick={() => { if (ultima) void bajarPdfs(ultima.leidas) }}><strong>Bajar los PDF ({FICHERO_PDFS})</strong></button></td>
                    <td>Se adjuntan en ERP10, cada uno a su factura</td>
                    <td>{ultima ? `${ultima.leidas.length} PDF, uno por factura, con su número: ${nombrePdfLibro(ultima.leidas[0].numero)}…` : 'Los de una salida anterior, en el paso 1 («Bajar sus PDF»).'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="cxe-pie"><strong>Un Excel y sus PDF.</strong><span className="cxe-pie-gris">Sin subcuentas ni asientos. {ultima ? '' : 'Si todavía no has bajado el Excel, vuelve al paso 1.'}</span></div>
            </div>
          </div>
          <aside className="cxe-der" aria-labelledby="cxe-donde">
            <h2 className="cxe-der-titulo" id="cxe-donde">Dónde está en ERP10</h2>
            <div className="cxe-der-cuerpo">
              <div className="cxe-nota">
                <p>En la empresa, pestaña <strong>Importaciones</strong> › Importación desde fichero ›</p>
                <div className="cxe-chips"><span className="cxe-chip cxe-chip-si">Facturas</span><span className="cxe-chip">Asientos</span><span className="cxe-chip">Subcuentas</span></div>
              </div>
              <div className="cxe-nota">
                <button type="button" className="cxe-enlace" aria-expanded={primeraVez} onClick={() => setPrimeraVez((v) => !v)}><strong>La primera vez</strong></button>
                {primeraVez && (
                  <div style={{ marginTop: 8 }} data-prueba="primera-vez-libro">
                    <p>En Facturas › Configurar Excel, con «Facturas emitidas», carga <button type="button" className="cxe-enlace" onClick={() => bajar(new TextEncoder().encode(XML_LIBRO_INGRESOS.replace(/\n/g, '\r\n')), FICHERO_CONFIGURACION_LIBRO, 'application/xml')}>{FICHERO_CONFIGURACION_LIBRO}</button>. Pone cada campo en su columna:</p>
                    <table className="cxe-tabla" aria-label="Cada campo, en su columna" style={{ marginTop: 6 }}>
                      <thead><tr><th>Campo de ERP10</th><th>Columna</th></tr></thead>
                      <tbody>{CAMPO_A_COLUMNA.map((c) => <tr key={c.letra}><td>{c.campo}</td><td><strong>{c.letra}</strong></td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="cxe-nota"><p><strong>Queda apuntado en Sumied.</strong> Esas facturas ya no vuelven a salir. Si al final no lo importas, deshaz la salida en el paso 1 («No la importé: deshacer») y vuelven a estar por salir.</p></div>
            </div>
          </aside>
        </div>
      )}

      {enviado && paso === 3 && (
        <div className="cxe-cuerpo cxe-cuerpo-uno">
          <div className="cxe-izq">
            <p style={{ margin: 0 }}>Abre en ERP10 el <strong>libro de ingresos de {mesTxt}</strong> y mira que, en cada serie, salen estas facturas y este total (todas las del mes que ya están en ERP10 o ya salieron por aquí):</p>
            {!enviado.series.length && <p className="cxe-aviso-linea" role="status">Todavía no ha salido nada de {mesTxt}.</p>}
            <div className="cxe-marco" style={{ flex: 'none' }}>
              <table className="cxe-tabla" aria-label="Comprobar con el libro de ingresos de ERP10">
                <thead><tr><th>Visto</th><th>En ERP10 tiene que salir</th></tr></thead>
                <tbody>
                  {enviado.series.map((s) => (
                    <tr key={s.serie}>
                      <td><input type="checkbox" aria-label={`Visto: serie ${s.serie}`} checked={vistas.has(s.serie)}
                        onChange={() => setVistas((v) => { const x = new Set(v); if (x.has(s.serie)) x.delete(s.serie); else x.add(s.serie); return x })} /></td>
                      <td>{fraseSerie(s)}.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="cxe-pie"><strong>{facturasTxt(enviado.leidas.length)} · {importeTxt(enviado.series.reduce((t, s) => t + s.total, 0))} €</strong><span className="cxe-pie-gris">Abre una con retención y mira su tipo («Profesionales»), su base, su % y su cuota.</span></div>
            </div>
            {enviado.series.length > 0 && vistas.size === enviado.series.length && <p className="cxe-aviso-linea cxe-linea-bien" role="status">Visto: {mesTxt} cuadra con el libro de ingresos de ERP10, serie a serie.</p>}
          </div>
        </div>
      )}

      <div className="cxe-estado" role="status" aria-live="polite">
        {haciendo && <span>{haciendo}</span>}
        {hecho && !haciendo && <span className="cxe-hecho">{hecho}</span>}
      </div>
      {fallo && <div className="cxe-estado cxe-mal" role="alert">{fallo}</div>}
    </section>
  )
}
