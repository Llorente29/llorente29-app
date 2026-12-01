// src/modules/conta/gestoria/r23n/ResumenDelMes.tsx
//
// R23n (Julio, 30/11) · «Lo que se factura en <mes>», arriba en «Revisar las facturas»: los cuatro apartados (facturas
// normales por serie, simplificadas de la serie S, suplidos recibidos sin factura y pagos de facturas que ya existían), cada uno
// con su título, una frase que dice qué es, su lista y su total; y el cuadre (cobrado = 1 + 2 + 3 + 4 + pendientes). Se baja
// en PDF y en Excel para QBO. Los datos, de la base (la relación del mes, las simplificadas y Contasimple); las cuentas, de
// resumen.ts; el PDF, de resumenPdf.ts.
// R23p (Julio, 30/11: «un listado muy grande en un proceso de paso a paso no parece lo mejor») · En el paso 3 de «Facturar el
// mes» (`compacto`) es una tarjeta: el cuadre en una línea, una fila por apartado (cuántas, el total y «Ver las N», que abre
// su lista en un panel aparte), los cobros por añadir y los pendientes, y el PDF y el Excel. Sin tablas dentro del paso. En
// «Revisar las facturas», entero, como antes. El Excel y el PDF llevan siempre todo el detalle.
// R23v (Julio, 01/12: en «Revisar las facturas» la lista entera salía abierta arriba y había que bajar sin fin hasta la factura)
// · Entero sale PLEGADO: una línea con el cuadre y «Ver el detalle»; la factura a revisar queda a la vista.
// R23v (Julio, 01/12: «el Excel es muy malo»; QBO quiere ver los conceptos) · El Excel es el de excelQbo.ts: varias hojas, una
// línea por concepto. Y tres botones claros: «Facturas (PDF)» (el PDF de todas las facturas, el mismo de «Revisar las
// facturas»), «Resumen (PDF)» y «Excel».
// R23w (Julio, 01/12: QBO ha visto errores) · En la tarjeta, lo cobrado en dos bloques: «Cobrado por GoCardless» y «Cobrado por
// banco y tarjeta» (con lo de cada uno), cada uno con sus cobros, su importe, en qué facturas va y en qué apartado acaba; debajo,
// el total y la diferencia, y las facturas que llevan cobros de las dos vías (cuentan una vez). Entero y en el PDF, la tabla
// «Cobrado por» con sus subtotales; en el Excel, la tabla en «Resumen» y la hoja «Cobros». Las cifras, de resumen.ts.

import { useEffect, useMemo, useRef, useState } from 'react'
import { jsPDF } from 'jspdf'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { leerNombresFacturasCegid, leerRelacion } from '@/modules/conta/services/relacionService'
import { leerContasimple, leerSimplificadas } from '@/modules/conta/services/emitirQboService'
import { bajarBytes } from '../r22/pdf'
import type { Relacion } from '../r23/relacion'
import { excelQbo, ficheroExcelQbo, type DatosExcelQbo } from './excelQbo'
import { APARTADOS, apartadosDeVia, cobrosEnPalabras, facturasEnPalabras, filasTarjeta, lineasCuadre, mezclaEnPalabras, resumenDelMes, tablasResumen, type PorAnadir, type ResumenMes,
  type TablaApartado, type ViaResumen } from './resumen'
import { resumenPdf } from './resumenPdf'

export interface PropsResumenDelMes {
  empresa: { id: string; nombre: string }
  mes: string
  /** R23p · Los cobros ya resueltos que aún no están en una factura (los de «Añadir N cobros»): su fila en el cuadre. */
  porAnadir?: PorAnadir | null
  /** R23p · En el paso 3 de «Facturar el mes»: la tarjeta, sin listas; cada lista se abre en un panel aparte. */
  compacto?: boolean
  /**
   * R23v · Lo de QBO: las facturas de la serie 1 con sus líneas (para el Excel; null si aún no se han podido leer) y el PDF con
   * todas las facturas (el de «Revisar las facturas»). Sin esto, el Excel sale sin las líneas y no hay «Facturas (PDF)».
   */
  paraQbo?: {
    facturas: () => Promise<Pick<DatosExcelQbo, 'facturas' | 'revisiones' | 'fechas' | 'emitidas'> | null>
    alBajarPdfFacturas: () => Promise<string>
  } | null
}

/** Una tabla de un apartado, como en el Excel y el PDF. */
function Tabla({ t }: { t: TablaApartado }) {
  return (
    <div className="r23n-apartado" data-prueba="apartado">
      <h2 className="r21-subtitulo">{t.titulo}</h2>
      <p className="r21-nota">{t.frase}</p>
      {t.filas.length ? (
        <table className="r21-tabla" aria-label={t.titulo}>
          <thead><tr>{t.columnas.map((c) => <th key={c.titulo} className={c.cifra ? 'r21-num' : undefined}>{c.titulo}</th>)}</tr></thead>
          <tbody>{t.filas.map((f, i) => (
            <tr key={i}>{f.map((v, j) => <td key={j} className={t.columnas[j]?.cifra ? 'r21-num' : undefined}>{typeof v === 'number' ? euros(Math.round(v * 100)) : v}</td>)}</tr>))}</tbody>
        </table>
      ) : <p className="r21-nota">Ninguna este mes.</p>}
      {t.total && <p className="r23n-total"><strong>Total: {t.total}</strong></p>}
    </div>
  )
}

/**
 * R23w · Un bloque de «Cobrado por»: el título, cuántos cobros y cuánto, en qué facturas va y en qué apartado acaba cada euro.
 * Con `desglose`, las vías que junta (banco y tarjeta), cada una con lo suyo.
 */
function BloqueVia({ id, titulo, v, desglose }: { id: string; titulo: string; v: ViaResumen; desglose?: readonly ViaResumen[] }) {
  const apartados = apartadosDeVia(v)
  return (
    <div className="r23w-bloque" data-prueba={`cobrado-${id}`}>
      <div className="r23w-bloque-cabeza">
        <h4>{titulo}</h4>
        <span className="r23w-importe">{euros(v.cent)}</span>
      </div>
      <p className="r23w-bloque-linea">{cobrosEnPalabras(v)} · {facturasEnPalabras(v)}</p>
      {desglose && desglose.length > 0 && (
        <p className="r23w-desglose" data-prueba={`cobrado-${id}-vias`}>{desglose.map((x) => `${x.titulo}: ${cobrosEnPalabras(x)}`).join(' · ')}</p>)}
      {(apartados.length > 1 || apartados[0]?.[1] !== v.cent) && (
        <table className="r23w-apartados" aria-label={`${titulo}: en qué acaba`}>
          <tbody>{apartados.map(([t, c]) => (
            <tr key={t} data-tono={(t.startsWith('Pendientes') || t.startsWith('Sin repartir')) && c ? 'aviso' : undefined}><th scope="row">{t}</th><td className="r21-num">{euros(c)}</td></tr>))}</tbody>
        </table>
      )}
    </div>
  )
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function ResumenDelMes(p: PropsResumenDelMes) {
  const [r, setR] = useState<ResumenMes | null>(null)
  // R23v · La relación y los cobros de Contasimple, para la hoja de pendientes del Excel.
  const [rel, setRel] = useState<{ relacion: Relacion; contasimple: string[] } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [frase, setFrase] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [viendo, setViendo] = useState<string | null>(null)
  const cerrar = useRef<HTMLButtonElement>(null)
  // Las claves por añadir, como texto: así no se vuelve a leer la base si solo cambia el objeto.
  const anadir = p.porAnadir ? `${p.porAnadir.cobros}|${p.porAnadir.claves.join(',')}` : ''
  useEffect(() => {
    let sigue = true
    const porAnadir = anadir ? { cobros: Number(anadir.split('|')[0]), claves: anadir.slice(anadir.indexOf('|') + 1).split(',').filter(Boolean) } : null
    Promise.all([leerRelacion(p.empresa.id, p.mes), leerSimplificadas(p.empresa.id, p.mes), leerContasimple(p.empresa.id, p.mes)])
      .then(async ([rel, s, cs]) => {
        // R23p · De quién es cada factura que ya existía: su ficha de Sumied o, sin ficha, su nombre fiscal de Cegid.
        const numeros = rel.cobros.flatMap((c) => c.partes.filter((x) => x.que === 'existente' && x.factura).map((x) => x.factura as string))
        const facturasCegid = await leerNombresFacturasCegid(p.empresa.id, numeros)
        if (sigue) { setR(resumenDelMes(rel, s, cs, { facturasCegid, porAnadir })); setRel({ relacion: rel, contasimple: (cs?.facturas ?? []).flatMap((f) => [...f.cobros]) }); setError(null) }
      }).catch((e: unknown) => { if (sigue) setError(msg(e)) })
    return () => { sigue = false }
  }, [p.empresa.id, p.mes, anadir])
  useEffect(() => { if (viendo) cerrar.current?.focus() }, [viendo])
  useEffect(() => {
    if (!viendo) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setViendo(null) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [viendo])
  const tablas = useMemo(() => (r ? tablasResumen(r) : []), [r])
  const mes = mesLargo(p.mes).toLowerCase()
  const cabecera = { titulo: `Lo que se factura en ${mes}`, subtitulo: `${p.empresa.nombre} · para QBO · hecho el ${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }).format(new Date())}` }
  const fichero = `Lo que se factura ${p.mes} ${p.empresa.nombre}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 -]+/g, ' ').replace(/\s+/g, '-').replace(/^-|-$/g, '')

  if (error) return <p className="r21-frase" data-tono="mal" role="alert" data-prueba="resumen-error">No se ha podido leer lo que se factura en {mes}: {error}</p>
  if (!r) return <p className="r21-frase" role="status">Leyendo lo que se factura en {mes}…</p>

  const bajar = async (que: 'facturas' | 'pdf' | 'xlsx') => {
    if (ocupado) return
    setOcupado(true)
    setFrase({ tono: 'bien', texto: 'Preparando…' })
    try {
      if (que === 'facturas') setFrase({ tono: 'bien', texto: await p.paraQbo!.alBajarPdfFacturas() })
      else if (que === 'pdf') { bajarBytes(resumenPdf(jsPDF, r, cabecera), `${fichero}.pdf`); setFrase({ tono: 'bien', texto: `Bajado: ${fichero}.pdf.` }) }
      else {
        const f = (await p.paraQbo?.facturas()) ?? null
        const nombre = ficheroExcelQbo(p.empresa.nombre, p.mes)
        bajarBytes(await excelQbo({ empresa: p.empresa.nombre, mes: p.mes, hecho: new Date(), resumen: r, relacion: rel?.relacion ?? null,
          noPendientes: { contasimple: rel?.contasimple ?? [], porAnadir: p.porAnadir?.claves ?? [] }, facturas: f?.facturas ?? null, revisiones: f?.revisiones ?? null,
          fechas: f?.fechas ?? null, emitidas: f?.emitidas ?? null }), nombre, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        const lineas = f?.facturas?.reduce((t, x) => t + x.lineas.length, 0) ?? 0
        setFrase({ tono: 'bien', texto: f?.facturas ? `Bajado: ${nombre}, con ${f.facturas.length.toLocaleString('es-ES')} facturas y ${lineas.toLocaleString('es-ES')} líneas.`
          : `Bajado: ${nombre}, sin las líneas de cada factura (aún se están leyendo): vuelve a bajarlo en unos segundos.` })
      }
    } catch (e) { setFrase({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false) }
  }

  const botones = (
    <>
      <div className="r21-botones">
        {p.paraQbo && <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-facturas-pdf" disabled={ocupado} onClick={() => void bajar('facturas')}>Facturas (PDF)</button>}
        <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-resumen-pdf" disabled={ocupado} onClick={() => void bajar('pdf')}>Resumen (PDF)</button>
        <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-resumen-excel" disabled={ocupado} onClick={() => void bajar('xlsx')}>Excel</button>
      </div>
      <p className="r21-nota" data-prueba="para-qbo">Para QBO: las facturas en PDF y el Excel con todos los conceptos.</p>
    </>
  )

  // R23p · La tarjeta del paso 3: sin listas. El cuadre de la tarjeta es el único del paso.
  if (p.compacto) {
    const filas = filasTarjeta(r)
    const abierta = filas.find((f) => f.id === viendo) ?? null
    return (
      <section className="r23p-tarjeta" aria-label={`Lo que se factura en ${mes}`} data-prueba="resumen-tarjeta" data-cuadra={r.cuadre.cuadra ? 'si' : 'no'}>
        <h3 className="r23p-titulo">{cabecera.titulo}</h3>
        <p className="r23p-linea" data-prueba="resumen-linea" data-tono={r.cuadre.cuadra ? 'bien' : 'mal'}>
          <span aria-hidden="true">{r.cuadre.cuadra ? '✓' : '!'}</span> Cobrado {euros(r.cuadre.cobradoCent)} · diferencia {euros(r.cuadre.diferenciaCent)}
          {!r.cuadre.cuadra && <> · no cuadra: hasta que sea 0,00 €, no se emite</>}</p>
        <div className="r23w-vias" data-prueba="cobrado-por" data-cuadra={r.porVia.cuadra ? 'si' : 'no'}>
          <BloqueVia id="gocardless" titulo="Cobrado por GoCardless" v={r.porVia.gocardless} />
          <BloqueVia id="banco-tarjeta" titulo="Cobrado por banco y tarjeta" v={r.porVia.bancoYTarjeta} desglose={r.porVia.vias.filter((x) => x.via !== 'GoCardless')} />
        </div>
        <p className="r23w-total" data-prueba="cobrado-total" data-tono={r.porVia.cuadra ? 'bien' : 'mal'}>
          Total cobrado {euros(r.porVia.cobradoCent)} = GoCardless {euros(r.porVia.gocardless.cent)} + banco y tarjeta {euros(r.porVia.bancoYTarjeta.cent)} · diferencia {euros(r.porVia.diferenciaCent)}</p>
        {r.porVia.mixtas.length > 0 && (
          <details className="r23w-mixtas" data-prueba="cobrado-mixtas">
            <summary>{r.porVia.mixtas.length.toLocaleString('es-ES')} {r.porVia.mixtas.length === 1 ? 'factura lleva' : 'facturas llevan'} cobros de GoCardless y de banco o tarjeta (cuentan una vez)</summary>
            <ul>{r.porVia.mixtas.map((m) => <li key={m.factura}><strong>{m.factura}</strong>: {mezclaEnPalabras(m)} = {euros(m.cent)}</li>)}</ul>
          </details>
        )}
        <h4 className="r23w-subtitulo">Por apartados</h4>
        <table className="r23p-filas" aria-label={`El cuadre de ${mes}`}>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} data-prueba={`resumen-fila-${f.id}`} data-tono={f.tono ?? undefined}>
                <th scope="row">{f.titulo}</th>
                <td className="r23p-cuantas">{f.cuantas}</td>
                <td className="r21-num">{euros(f.cent)}</td>
                <td className="r23p-ver">{f.tablas.length > 0 && f.n > 0 && (
                  <button type="button" className="r23p-enlace" data-prueba={`ver-${f.id}`} onClick={() => setViendo(f.id)}>{f.ver}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {botones}
        {frase && <p className="r21-frase" role="status" data-tono={frase.tono}>{frase.texto}</p>}
        {abierta && (
          <div className="r23p-fondo" onClick={(e) => { if (e.target === e.currentTarget) setViendo(null) }}>
            <div className="r23p-panel" role="dialog" aria-modal="true" aria-label={abierta.titulo} data-prueba="resumen-panel">
              <div className="r23p-panel-cabeza">
                <h2>{abierta.titulo} · {abierta.cuantas} · {euros(abierta.cent)}</h2>
                <button type="button" ref={cerrar} className="r21-boton" data-tipo="otro" data-prueba="cerrar-panel" onClick={() => setViendo(null)}>Cerrar</button>
              </div>
              <div className="r23p-panel-cuerpo">{abierta.tablas.map((t) => <Tabla key={t.titulo} t={t} />)}</div>
            </div>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="r23n-resumen" aria-label={`Lo que se factura en ${mes}`} data-prueba="resumen-mes" data-cuadra={r.cuadre.cuadra ? 'si' : 'no'}>
      <div className="r23n-resumen-cabeza">
        <button type="button" className="r23n-resumen-abrir" data-prueba="resumen-abrir" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
          <strong>{cabecera.titulo}</strong> · cobrado {euros(r.cuadre.cobradoCent)} · diferencia {euros(r.cuadre.diferenciaCent)}
          <span className="r23v-ver-detalle">{abierto ? 'Ocultar el detalle ▴' : 'Ver el detalle ▾'}</span></button>
        {botones}
      </div>
      {abierto && (
        <>
          {tablas.map((t) => <Tabla key={t.titulo} t={t} />)}
          <div className="r23n-apartado" data-prueba="resumen-cuadre">
            <h2 className="r21-subtitulo">{APARTADOS.cuadre.titulo}</h2>
            <p className="r21-nota">{APARTADOS.cuadre.frase}</p>
            <div className="r21-cuadre">
              {lineasCuadre(r).map(([t, c], i, xs) => (
                <div key={t} className={i === xs.length - 1 ? 'r21-diferencia' : undefined} data-cuadra={i === xs.length - 1 ? (c === 0 ? 'si' : 'no') : undefined}>
                  <span>{t}</span><span>{euros(c)}</span></div>))}
            </div>
          </div>
        </>
      )}
      {frase && <p className="r21-frase" role="status" data-tono={frase.tono}>{frase.texto}</p>}
    </section>
  )
}
