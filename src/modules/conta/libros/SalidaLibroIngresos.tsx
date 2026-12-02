// src/modules/conta/libros/SalidaLibroIngresos.tsx
//
// X39 · «Salida a ERP10» de una empresa que ERP10 lleva con el LIBRO DE INGRESOS (autónomo): sin subcuentas ni asientos.
// Los mismos tres pasos y la misma cara que la del plan general (SalidaErp10.tsx), con lo que toca:
//
//   Paso 1 · «Mira lo que sale»: las facturas emitidas del mes, serie a serie (cuántas, de cuál a cuál, base, IVA,
//   retención y total) y las que no pueden ir en el Excel, con su porqué (regla 7). El mes va entero o no va.
//   Paso 2 · «Impórtalo en ERP10»: UN fichero, libro-de-ingresos.xlsx, con el botón de ERP10 donde se importa, y los
//   PDF aparte (esta importación no tiene campo para el PDF, lo midió Julio el 02/12): un ZIP con un PDF por factura,
//   nombrado por su número (2026_1_574.pdf). «La primera vez», ConfiguracionLibroIngresos.XML (la que exportó Julio) y
//   la tabla «campo → columna». Sin subcuentas.xlsx ni asientos.
//   Paso 3 · «Comprueba con el libro de ingresos de ERP10»: lo que tiene que salir en ERP10, serie a serie (cuántas
//   facturas, la primera y la última, y el total). Sin sumas y saldos: esta empresa no tiene cuentas en ERP10.
//
// Al descargar confirma con lo que lleva (regla 8). No queda apuntado en Sumied: lo que sale por aquí no pasa por los
// lotes de la salida (son de asientos); lo dice la pantalla.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAjustes } from '@/config/navegacion'
import { useLeer, useLibros } from '@/modules/conta/libros/contexto'
import { Hueso } from '@/modules/conta/ui/piezas'
import { comprimirPdfs, mesEnPalabras } from '@/modules/conta/erp10/salida'
import { libroErp10 } from '@/modules/conta/erp10/ficheros'
import {
  CAMPO_A_COLUMNA, FICHERO_CONFIGURACION_LIBRO, FICHERO_LIBRO, FICHERO_PDFS, XML_LIBRO_INGRESOS, filaLibro, fraseSerie, grupoDeLaSerie, importeTxt, libroDelMes, nombrePdfLibro, porQueNoSale,
  type ModoSalida,
} from '@/modules/conta/erp10/libroIngresos'
import { leerFacturasLibro } from '@/modules/conta/services/libroIngresosService'
import { bajarPdf } from '@/modules/conta/services/erp10Service'

function bajar(bytes: ArrayBuffer | Uint8Array, nombre: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }))
  const a = document.createElement('a')
  a.href = url; a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const XLSX_TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const facturasTxt = (n: number) => `${n} ${n === 1 ? 'factura' : 'facturas'}`

export function SalidaLibroIngresos({ modo, meses }: { modo: ModoSalida; meses: string[] }) {
  const L = useLibros()
  const [mesElegido, setMes] = useState<string | null>(null)
  const mes = mesElegido ?? meses[0] ?? null
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const facturas = useLeer(mes ? () => leerFacturasLibro(L.accountId, L.companyId, mes) : null, `${L.companyId}:libro:${mes}:${L.vuelta}`)
  const libro = useMemo(() => (facturas.datos ? libroDelMes(facturas.datos, modo) : null), [facturas.datos, modo])
  const noSale = libro ? porQueNoSale(libro, modo) : null
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [primeraVez, setPrimeraVez] = useState(true)
  const [vistas, setVistas] = useState<Set<string>>(new Set())
  const mesTxt = mes ? mesEnPalabras(mes) : ''
  const total = libro ? libro.series.reduce((t, s) => t + s.total, 0) : 0
  const n = libro ? libro.leidas.length : 0

  async function descargar() {
    if (!libro || !mes || noSale) return
    setFallo(null); setHecho(null)
    try {
      setHaciendo('Preparando el Excel…')
      const filas = libro.leidas.map((x) => filaLibro(x, { actividad: modo.actividad }))
      bajar(await libroErp10(filas), FICHERO_LIBRO, XLSX_TIPO)
      setHecho(`Descargado: ${facturasTxt(n)} de ${mesTxt} (${importeTxt(total)} €) en ${FICHERO_LIBRO}: ${libro.series.map((s) => `serie ${s.serie}, ${s.n}`).join('; ')}. Ahora baja los PDF.`)
      setPaso(2)
    } catch (e) {
      setFallo(`No se ha descargado nada: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setHaciendo(null)
    }
  }

  /** Los PDF de las facturas, en un ZIP, cada uno con el número de su factura (2026_1_574.pdf). */
  async function bajarPdfs() {
    if (!libro || noSale) return
    setFallo(null); setHecho(null)
    try {
      const pdfs: { nombre: string; bytes: Uint8Array }[] = []
      for (const [i, x] of libro.leidas.entries()) {
        setHaciendo(`Preparando los PDF: ${i + 1} de ${libro.leidas.length}`)
        pdfs.push({ nombre: nombrePdfLibro(x.numero), bytes: await bajarPdf(x.pdf!) })
      }
      const zips = comprimirPdfs(pdfs)
      zips.forEach((z, i) => bajar(z.bytes, zips.length === 1 ? FICHERO_PDFS : FICHERO_PDFS.replace(/\.zip$/, `-${i + 1}.zip`), 'application/zip'))
      setHecho(`Descargados ${pdfs.length} PDF (${nombrePdfLibro(libro.leidas[0].numero)}…) en ${zips.length === 1 ? 'un fichero comprimido' : `${zips.length} ficheros comprimidos`}.`)
    } catch (e) {
      setFallo(`No se han descargado los PDF: ${e instanceof Error ? e.message : 'no ha contestado'}`)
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
        <ol className="cxe-pasos" aria-label="Pasos">
          {pasoBoton(1, 'Mira lo que sale', true)}
          {pasoBoton(2, 'Impórtalo en ERP10', true)}
          {pasoBoton(3, 'Comprueba con el libro de ingresos', true)}
        </ol>
        <div className="cxe-botones">
          {paso === 1 && (
            <button type="button" className="cxe-grande" disabled={!libro || !!noSale || !!haciendo} title={noSale ?? undefined} onClick={() => { void descargar() }}>
              Descargar el libro de ingresos (Excel)
            </button>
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

      {facturas.error && <div className="cxe-estado cxe-mal" role="alert">No se han podido leer las facturas de {mesTxt}: {facturas.error}</div>}
      {!libro && !facturas.error && <div style={{ padding: 16 }} aria-busy="true" aria-label="Cargando las facturas del mes"><Hueso alto={120} /></div>}

      {libro && paso === 1 && (
        <div className="cxe-cuerpo">
          <div className="cxe-izq">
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
                <table className="cxe-tabla" aria-label="Las que no pueden ir en el Excel">
                  <thead><tr><th>Factura</th><th>Por qué no puede ir</th></tr></thead>
                  <tbody>{libro.noSalen.map((x) => <tr key={x.id}><td><strong>{x.numero || 'Sin número'}</strong></td><td>{x.porque}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
          <aside className="cxe-der" aria-labelledby="cxe-que-sale">
            <h2 className="cxe-der-titulo" id="cxe-que-sale">Qué lleva cada factura</h2>
            <div className="cxe-der-cuerpo">
              <div className="cxe-nota"><p>La fecha, el número, la actividad, el NIF y el nombre del cliente, el grupo de ingresos, el IVA, la retención de profesionales si la lleva, el total y sus líneas como descripción.</p></div>
              <div className="cxe-nota"><p><strong>Los PDF van aparte.</strong> ERP10 no los lee del Excel: en el paso 2 se bajan en un ZIP, uno por factura, con su número (2026_1_574.pdf).</p></div>
              <div className="cxe-nota"><p><strong>No sale nada de cuentas.</strong> Ni subcuentas, ni asientos, ni cobros: el libro de ingresos no los lleva.</p></div>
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
                    <td>{facturasTxt(n)} de {mesTxt}, todas las series: {libro.series.map((s) => `serie ${s.serie}, ${s.n}`).join('; ')}</td>
                  </tr>
                  <tr>
                    <td><button type="button" className="cxe-enlace" disabled={!!noSale || !!haciendo} onClick={() => { void bajarPdfs() }}><strong>Bajar los PDF ({FICHERO_PDFS})</strong></button></td>
                    <td>Se adjuntan en ERP10, cada uno a su factura</td>
                    <td>{n} PDF, uno por factura, con su número: {libro.leidas[0] ? nombrePdfLibro(libro.leidas[0].numero) : '2026_1_574.pdf'}…</td>
                  </tr>
                </tbody>
              </table>
              <div className="cxe-pie"><strong>Un Excel y sus PDF.</strong><span className="cxe-pie-gris">Sin subcuentas ni asientos. {hecho ? '' : 'Si todavía no has bajado el Excel, vuelve al paso 1.'}</span></div>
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
              <div className="cxe-nota"><p><strong>No queda apuntado en Sumied.</strong> Si lo bajas dos veces, impórtalo una sola.</p></div>
            </div>
          </aside>
        </div>
      )}

      {libro && paso === 3 && (
        <div className="cxe-cuerpo cxe-cuerpo-uno">
          <div className="cxe-izq">
            <p style={{ margin: 0 }}>Abre en ERP10 el <strong>libro de ingresos de {mesTxt}</strong> y mira que, en cada serie, salen estas facturas y este total:</p>
            <div className="cxe-marco" style={{ flex: 'none' }}>
              <table className="cxe-tabla" aria-label="Comprobar con el libro de ingresos de ERP10">
                <thead><tr><th>Visto</th><th>En ERP10 tiene que salir</th></tr></thead>
                <tbody>
                  {libro.series.map((s) => (
                    <tr key={s.serie}>
                      <td><input type="checkbox" aria-label={`Visto: serie ${s.serie}`} checked={vistas.has(s.serie)}
                        onChange={() => setVistas((v) => { const x = new Set(v); if (x.has(s.serie)) x.delete(s.serie); else x.add(s.serie); return x })} /></td>
                      <td>{fraseSerie(s)}.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="cxe-pie"><strong>{facturasTxt(n)} · {importeTxt(total)} €</strong><span className="cxe-pie-gris">Abre una con retención y mira su tipo («Profesionales»), su base, su % y su cuota.</span></div>
            </div>
            {libro.series.length > 0 && vistas.size === libro.series.length && <p className="cxe-aviso-linea cxe-linea-bien" role="status">Visto: {mesTxt} cuadra con el libro de ingresos de ERP10, serie a serie.</p>}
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
