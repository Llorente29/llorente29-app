// src/modules/conta/gestoria/r22/RevisarFacturas.tsx
//
// R22 · «Revisar las N facturas» (paso 4 de «Facturar el mes»). Pinta, no lee nada: así se prueba y se captura con
// datos inventados. Los datos los pone r21/pagina.tsx (borradores.ts, revision.ts y datos.ts) y las descargas, pdf.ts.
//   · Arriba: el total y el número de facturas (los del paso 4), «Para mirar (N)», que abre la lista de avisos (cada
//     aviso lleva a su factura), y el avance: «Revisadas X de N · M con error».
//   · Cada factura, con el modelo de factura de Sumied (facturaSumiedPdf.ts) en HTML, punto por punto: así lo que hay
//     que mirar sale resaltado en ámbar dentro de la factura (en un PDF no se puede). El PDF de verdad, en «Descargar
//     para QBO». El logo, el de la empresa (Ajustes); sin él, sus iniciales.
//   · R22b · En cada factura, «Está bien» (B) y «Hay un error» (E, pide una frase). Lo marcado como error sale en
//     Pendientes. Con todas revisadas y ninguna con error, «Todo correcto: QBO da el visto bueno», que escribe el visto
//     bueno del paso 4.
//   · Anterior/Siguiente (y las flechas del teclado), el buscador por cliente y «Solo lo que hay que mirar».

import { useEffect, useMemo, useRef, useState } from 'react'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { iniciales, type DatosFacturaSumied } from '../../../../../supabase/functions/_shared/facturaSumiedPdf'
import { filtrarBorradores, TITULO_AVISO, type Aviso, type Borrador, type Revision, type TipoAviso } from './borradores'
import { MARCA_BORRADOR } from './pdf'
import { avance, estadoDe, fraseAvance, type EstadoRevision, type RevisionGuardada } from './revision'

export interface PropsRevisarFacturas {
  empresa: string
  mes: string
  emisor: { nombre: string; nif: string; lineas: string[]; logo?: DatosFacturaSumied['emisor']['logo'] }
  revision: Revision
  /** Lo del paso 4: lo que Cegid tiene que dar. */
  paso4: { totalCent: number; facturas: number }
  alVolver: () => void
  /** Devuelven la frase de lo que ha pasado (regla 8). */
  alBajarPdf: () => Promise<string>
  alBajarExcel: () => string
  /** R22b · Lo revisado de cada factura (por cliente de Cegid). */
  revisiones: ReadonlyMap<number, RevisionGuardada>
  /** R22b · «Está bien» / «Hay un error». Devuelve la frase de la base; si falla, lanza. */
  alRevisar: (f: Borrador, estado: EstadoRevision, frase: string | null) => Promise<string>
  /** R22b · «Todo correcto: QBO da el visto bueno». Devuelve la frase de la base; si falla, lanza. */
  alTodoCorrecto: () => Promise<string>
  /** R22b · El visto bueno vivo del mes, si ya está dado. */
  vistoBueno?: { quien: string | null; at: string } | null
  /** R22b · La factura con la que se abre (la clave de un error de Pendientes). */
  inicial?: string | null
}

const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
const TIPOS: TipoAviso[] = ['texto_largo', 'iva', 'importe', 'sin_anteriores']
const pct = (x: number) => `${x.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`
const cuando = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
type FraseVista = { tono: 'bien' | 'mal' | 'trabajando'; texto: string }

export function RevisarFacturas(p: PropsRevisarFacturas) {
  const r = p.revision
  const [busqueda, setBusqueda] = useState('')
  const [soloMirar, setSoloMirar] = useState(false)
  const [verMirar, setVerMirar] = useState(false)
  const [actual, setActual] = useState<string | null>((p.inicial && r.facturas.some((x) => x.clave === p.inicial) ? p.inicial : null) ?? r.facturas[0]?.clave ?? null)
  const [frase, setFrase] = useState<FraseVista | null>(null)
  // R22b · «Hay un error»: la frase que se está escribiendo (null: cerrado), lo que contestó la base y si está guardando.
  const [escribiendo, setEscribiendo] = useState<string | null>(null)
  const [fraseRevision, setFraseRevision] = useState<FraseVista | null>(null)
  const [fraseVisto, setFraseVisto] = useState<FraseVista | null>(null)
  const ocupado = fraseRevision?.tono === 'trabajando' || fraseVisto?.tono === 'trabajando'
  const cajaError = useRef<HTMLTextAreaElement | null>(null)
  const vistas = useMemo(() => filtrarBorradores(r.facturas, busqueda, soloMirar), [r.facturas, busqueda, soloMirar])
  const i = Math.max(0, vistas.findIndex((f) => f.clave === actual))
  const f: Borrador | null = vistas[i] ?? null
  const av = avance(r.facturas, p.revisiones)
  const estado = f ? estadoDe(f, p.revisiones) : null
  const ir = (k: number) => {
    const x = vistas[Math.min(vistas.length - 1, Math.max(0, k))]
    if (x && x.clave !== actual) { setActual(x.clave); setEscribiendo(null); setFraseRevision(null) }
  }
  // Después de «Está bien», a la siguiente sin revisar (o, si no queda ninguna detrás, a la siguiente).
  const irSiguienteSinRevisar = (desde: number) => {
    const k = vistas.findIndex((x, j) => j > desde && !['bien', 'error'].includes(estadoDe(x, p.revisiones).que))
    ir(k >= 0 ? k : desde + 1)
  }

  const revisar = async (que: EstadoRevision) => {
    if (!f || ocupado) return
    const texto = que === 'error' ? (escribiendo ?? '').trim() : null
    if (que === 'error' && !texto) { setFraseRevision({ tono: 'mal', texto: 'Escribe en una frase qué está mal.' }); cajaError.current?.focus(); return }
    setFraseRevision({ tono: 'trabajando', texto: 'Apuntando…' })
    try {
      const dicho = await p.alRevisar(f, que, texto)
      setEscribiendo(null)
      if (que === 'bien') irSiguienteSinRevisar(i)
      setFraseRevision({ tono: 'bien', texto: `${f.cliente.nombre}: ${dicho.replace(/^Apuntado: /, '')}` })
    } catch (e) { setFraseRevision({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }
  const abrirError = () => {
    if (!f || ocupado) return
    setEscribiendo(estado?.que === 'error' ? estado.frase : '')
    setFraseRevision(null)
    setTimeout(() => cajaError.current?.focus(), 0)
  }
  const darVistoBueno = async () => {
    if (!puedeVisto || ocupado) return
    setFraseVisto({ tono: 'trabajando', texto: 'Apuntando el visto bueno de QBO…' })
    try { setFraseVisto({ tono: 'bien', texto: await p.alTodoCorrecto() }) }
    catch (e) { setFraseVisto({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight') { e.preventDefault(); ir(i + 1) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); ir(i - 1) }
      if (e.key === 'b' || e.key === 'B') { e.preventDefault(); void revisar('bien') }
      if (e.key === 'e' || e.key === 'E') { e.preventDefault(); abrirError() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const cuadra = r.totalCent === p.paso4.totalCent && r.numero === p.paso4.facturas
  // «Todo correcto» solo con todas revisadas y bien, y lo revisado igual a lo del paso 4 (sin ninguna que no cuadre).
  const puedeVisto = av.todasBien && cuadra && !r.noCuadran.length
  const porTipo = (t: TipoAviso) => r.avisos.filter((a) => a.tipo === t)
  const facturasConAviso = r.facturas.filter((x) => x.avisos.length).length
  const nombreDe = (clave: string) => r.facturas.find((x) => x.clave === clave)?.cliente
  const abrir = (a: Aviso) => { setSoloMirar(false); setBusqueda(''); setActual(a.factura); setVerMirar(false); setEscribiendo(null); setFraseRevision(null) }
  const bajar = async (que: 'pdf' | 'excel') => {
    setFrase({ tono: 'trabajando', texto: que === 'pdf' ? `Preparando el PDF de las ${r.facturas.length} facturas…` : 'Preparando el Excel…' })
    try { setFrase({ tono: 'bien', texto: que === 'pdf' ? await p.alBajarPdf() : p.alBajarExcel() }) }
    catch (e) { setFrase({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }

  return (
    <div className="r22" data-pantalla="revisar-facturas">
      <div className="r21-arriba">
        <span>Clientes › Facturar el mes · {p.empresa}</span>
        <button type="button" className="r22-volver" data-prueba="volver" onClick={p.alVolver}>← Volver al paso 4</button>
      </div>
      <h1 className="r21-titulo r22-titulo">Revisar las facturas de {mesLargo(p.mes).toLowerCase()}</h1>
      <p className="r21-intro">Así quedarán las facturas cuando Cegid las genere. Mira lo marcado en ámbar antes de dar el visto bueno.</p>

      <div className="r22-barra" data-prueba="barra">
        <div className="r22-cifras">
          <div><span>Total</span><strong data-prueba="total">{euros(p.paso4.totalCent)}</strong></div>
          <div><span>Facturas</span><strong data-prueba="numero">{p.paso4.facturas.toLocaleString('es-ES')}</strong></div>
          <button type="button" className="r22-mirar" data-prueba="para-mirar" aria-expanded={verMirar} data-hay={r.avisos.length ? 'si' : undefined} onClick={() => setVerMirar((x) => !x)}>
            Para mirar ({r.avisos.length})</button>
        </div>
        <div className="r22-descargas">
          <button type="button" className="r21-boton" data-prueba="bajar-pdf" disabled={frase?.tono === 'trabajando' || !r.facturas.length} onClick={() => void bajar('pdf')}>Descargar para QBO (PDF)</button>
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-excel" disabled={frase?.tono === 'trabajando' || !r.facturas.length} onClick={() => void bajar('excel')}>Excel</button>
        </div>
        <div className="r22-avance" data-prueba="avance" data-estado={av.todasBien ? 'bien' : av.conError ? 'error' : undefined}>
          <div className="r22-avance-fila">
            <strong data-prueba="avance-texto">{fraseAvance(av)}</strong>
            <div className="r22-avance-barra" role="progressbar" aria-label="Facturas revisadas" aria-valuemin={0} aria-valuemax={av.total} aria-valuenow={av.revisadas}>
              <span style={{ width: `${av.total ? (100 * av.revisadas) / av.total : 0}%` }} />
            </div>
          </div>
          {av.conError > 0 && <p className="r22-avance-nota" data-prueba="hay-errores">{av.conError === 1 ? 'La factura con error sale' : `Las ${av.conError} facturas con error salen`} en Pendientes. Hasta que se corrijan, QBO no puede dar el visto bueno.</p>}
          {puedeVisto && (
            <div className="r22-todo-correcto" data-prueba="todo-correcto">
              <span>Las {n(av.total, 'factura está bien', 'facturas están bien')}.{p.vistoBueno ? ` El visto bueno ya está dado: ${p.vistoBueno.quien ? `${p.vistoBueno.quien}, ` : ''}el ${cuando(p.vistoBueno.at)}.` : ''}</span>
              <button type="button" className="r21-boton" data-tipo="bien" data-prueba="dar-visto-bueno" disabled={ocupado} onClick={() => void darVistoBueno()}>
                Todo correcto: QBO da el visto bueno</button>
            </div>
          )}
          {fraseVisto && <p className="r21-frase" role="status" data-prueba="frase-visto-bueno" data-tono={fraseVisto.tono === 'trabajando' ? undefined : fraseVisto.tono}>{fraseVisto.texto}</p>}
        </div>
        {!cuadra && <p className="r21-frase" data-tono="mal" data-prueba="no-cuadra-paso4">Lo que se revisa aquí ({euros(r.totalCent)} en {n(r.numero, 'factura', 'facturas')}) no es lo del paso 4: vuelve a abrir la pantalla.</p>}
        {r.noCuadran.length > 0 && (
          <div className="r22-no-cuadran" data-prueba="no-cuadran" role="alert">
            <strong>{n(r.noCuadran.length, 'factura no se enseña', 'facturas no se enseñan')} porque no cuadra{r.noCuadran.length === 1 ? '' : 'n'} al céntimo con lo mandado a Cegid:</strong>
            <ul>{r.noCuadran.map((x) => <li key={x.clave}>{x.nombre ?? `Cliente ${x.cliente}`} ({x.cliente}), {euros(x.mandadoCent)}: {x.porque}</li>)}</ul>
          </div>
        )}
        {frase && <p className="r21-frase" role="status" data-prueba="frase-bajar" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p>}
      </div>

      {verMirar && (
        <div className="r22-lista" data-prueba="lista-mirar">
          {r.avisos.length === 0 ? <p className="r21-nota">No hay nada que mirar: las {r.facturas.length} facturas son como las de los meses anteriores.</p> : (
            <>
              <p className="r22-lista-nota">{n(r.avisos.length, 'aviso', 'avisos')} en {n(facturasConAviso, 'factura', 'facturas')}. Pulsa uno para ir a su factura.</p>
              {TIPOS.filter((t) => porTipo(t).length).map((t) => (
                <details key={t} className="r22-grupo" data-tipo={t} open>
                  <summary><span>{TITULO_AVISO[t]}</span><span className="r22-cuenta">{porTipo(t).length}</span></summary>
                  <ul>{porTipo(t).map((a, k) => {
                    const c = nombreDe(a.factura)
                    return <li key={`${a.factura}-${k}`}><button type="button" className="r22-aviso" data-prueba="aviso" data-tipo={t} onClick={() => abrir(a)}>
                      <strong>{c?.nombre} ({c?.codigo})</strong> {a.texto}</button></li>
                  })}</ul>
                </details>
              ))}
            </>
          )}
        </div>
      )}

      <div className="r22-navegar" data-prueba="navegar">
        <button type="button" className="r21-accion" data-prueba="anterior" disabled={i <= 0 || !f} onClick={() => ir(i - 1)} aria-label="Factura anterior">← Anterior</button>
        <span className="r22-cual" data-prueba="cual">{f ? `Factura ${i + 1} de ${vistas.length}` : 'Ninguna factura'}</span>
        <button type="button" className="r21-accion" data-prueba="siguiente" disabled={i >= vistas.length - 1 || !f} onClick={() => ir(i + 1)} aria-label="Factura siguiente">Siguiente →</button>
        <input className="r22-buscar" type="search" aria-label="Buscar cliente" placeholder="Buscar cliente: nombre, código o NIF" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        <label className="r22-solo"><input type="checkbox" checked={soloMirar} onChange={(e) => setSoloMirar(e.target.checked)} /> Solo lo que hay que mirar</label>
      </div>
      <p className="r22-teclas">Con el teclado: ← y → para cambiar de factura, <kbd>B</kbd> si está bien y <kbd>E</kbd> si hay un error.</p>

      {f && estado && (
        <div className="r22-revisar" data-prueba="revisar-factura" data-estado={estado.que}>
          <div className="r22-revisar-estado" data-prueba="estado-factura">
            {estado.que === 'sin_revisar' && <span>Sin revisar.</span>}
            {estado.que === 'bien' && <span><strong>Está bien.</strong> Lo dijo {estado.quien ?? 'alguien'} el {cuando(estado.at)}.</span>}
            {estado.que === 'error' && <span><strong>Hay un error:</strong> «{estado.frase}». Lo dijo {estado.quien ?? 'alguien'} el {cuando(estado.at)}. Está en Pendientes.</span>}
            {estado.que === 'cambiada' && <span><strong>Ha cambiado:</strong> se revisó con {euros(estado.antesCent)} y ahora es {euros(f.totalCent)}. Vuelve a mirarla.</span>}
          </div>
          {escribiendo === null ? (
            <div className="r22-revisar-botones">
              <button type="button" className="r21-boton" data-tipo="bien" data-prueba="esta-bien" disabled={ocupado} onClick={() => void revisar('bien')}>Está bien <kbd>B</kbd></button>
              <button type="button" className="r21-boton" data-tipo="error" data-prueba="hay-un-error" disabled={ocupado} onClick={abrirError}>Hay un error <kbd>E</kbd></button>
            </div>
          ) : (
            <div className="r22-revisar-error">
              <label htmlFor="r22-que-esta-mal">¿Qué está mal? Escríbelo en una frase: lo verá QBO en Pendientes.</label>
              <textarea id="r22-que-esta-mal" ref={cajaError} data-prueba="que-esta-mal" rows={2} maxLength={500} value={escribiendo}
                placeholder="Por ejemplo: el texto dice octubre y es noviembre."
                onChange={(e) => setEscribiendo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { e.preventDefault(); setEscribiendo(null); setFraseRevision(null) }
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void revisar('error') }
                }} />
              <div className="r22-revisar-botones">
                <button type="button" className="r21-boton" data-tipo="error" data-prueba="guardar-error" disabled={ocupado} onClick={() => void revisar('error')}>Guardar el error</button>
                <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-error" disabled={ocupado} onClick={() => { setEscribiendo(null); setFraseRevision(null) }}>Cancelar</button>
              </div>
            </div>
          )}
          {fraseRevision && <p className="r21-frase" role="status" data-prueba="frase-revision" data-tono={fraseRevision.tono === 'trabajando' ? undefined : fraseRevision.tono}>{fraseRevision.texto}</p>}
        </div>
      )}

      {f ? <Factura f={f} mes={p.mes} emisor={p.emisor} />
        : <p className="r21-frase" data-prueba="sin-resultados">{busqueda ? `Ningún cliente con «${busqueda}»${soloMirar ? ' entre lo que hay que mirar' : ''}.` : 'No hay nada que mirar.'}</p>}
    </div>
  )
}

/** Una factura con el modelo de Sumied, en HTML (las medidas de la maqueta: 720 px de hoja). */
function Factura({ f, mes, emisor }: { f: Borrador; mes: string; emisor: PropsRevisarFacturas['emisor'] }) {
  const marcada = (t: TipoAviso, linea: number | null = null) => f.avisos.some((a) => a.tipo === t && (linea == null || a.linea === linea))
  const deLinea = (i: number) => f.avisos.filter((a) => a.linea === i)
  const periodo = mesLargo(mes).toLowerCase()
  return (
    <>
      {f.avisos.length > 0 && (
        <div className="r22-avisos" data-prueba="avisos-factura">
          <strong>Para mirar en esta factura:</strong>
          <ul>{f.avisos.map((a, k) => <li key={k}><span className="r22-chip">{TITULO_AVISO[a.tipo]}</span> {a.texto}</li>)}</ul>
        </div>
      )}
      <article className="r22-hoja" data-prueba="factura" data-clave={f.clave} aria-label={`Factura borrador de ${f.cliente.nombre}`}>
        <div className="r22-marca" data-prueba="marca-borrador">{MARCA_BORRADOR}</div>
        <header className="r22-cabeza">
          <div className="r22-emisor">
            <div className="r22-logo-fila">
              {emisor.logo
                ? <img className="r22-logo-imagen" data-prueba="logo" src={`data:image/${emisor.logo.formato === 'PNG' ? 'png' : 'jpeg'};base64,${emisor.logo.base64}`} alt={`Logo de ${emisor.nombre}`} />
                : <span className="r22-logo" aria-hidden="true">{iniciales(emisor.nombre)}</span>}
              <span className="r22-emisor-nombre">{emisor.nombre}</span>
            </div>
            <div className="r22-apoyo">NIF {emisor.nif}</div>
            {emisor.lineas.map((l) => <div key={l} className="r22-apoyo">{l}</div>)}
          </div>
        </header>
        <div className="r22-titulo-factura">
          <div>
            <div className="r22-factura">Factura</div>
            <div className="r22-periodo">Servicios de {periodo}</div>
          </div>
          <dl className="r22-datos">
            <dt>Número</dt><dd>{MARCA_BORRADOR}</dd>
            <dt>Fecha</dt><dd>La pone Cegid</dd>
          </dl>
        </div>
        <div className="r22-tarjetas">
          <div className="r22-tarjeta" data-marca={marcada('sin_anteriores') ? 'si' : undefined}>
            <div className="r22-tarjeta-titulo">CLIENTE</div>
            <div className="r22-tarjeta-nombre" data-prueba="cliente">{f.cliente.nombre}</div>
            <div className="r22-texto2">NIF {f.cliente.nif ?? 'sin NIF en Cegid'} · Código cliente {f.cliente.codigo}</div>
            {marcada('sin_anteriores') && <div className="r22-nota-ambar">Sin facturas en Cegid en los tres meses anteriores.</div>}
          </div>
          <div className="r22-tarjeta">
            <div className="r22-tarjeta-titulo">FORMA DE PAGO</div>
            <div className="r22-tarjeta-nombre">{f.forma}</div>
            <div className="r22-texto2">Cobrado en {periodo}</div>
          </div>
        </div>
        <table className="r22-lineas">
          <thead><tr><th>Concepto</th><th className="r22-num">Cant.</th><th className="r22-num">Precio</th><th className="r22-num">Importe</th></tr></thead>
          <tbody>
            {f.lineas.map((l, k) => (
              <tr key={l.gcCobroId} data-prueba="linea" data-marca={deLinea(k).length ? 'si' : undefined}>
                <td>
                  <div className="r22-linea-texto" data-prueba="texto">{l.texto}</div>
                  <div className="r22-linea-concepto" data-prueba="concepto">Concepto de Cegid {l.concepto.codigo}{l.concepto.nombre ? ` · ${l.concepto.nombre}` : ''}{l.ivaPct !== 21 ? ` · IVA ${pct(l.ivaPct)}` : ''}</div>
                  {l.corte && (
                    <div className="r22-corte" data-prueba="corte">Cegid corta el título a 45 letras: <span className="r22-queda">{l.corte.titulo}</span><s className="r22-cortado">{l.corte.resto}</s></div>
                  )}
                  {deLinea(k).filter((a) => a.tipo === 'iva').map((a, j) => <div key={j} className="r22-nota-ambar">{a.texto}</div>)}
                </td>
                <td className="r22-num">1</td>
                <td className="r22-num">{euros(l.baseCent)}</td>
                <td className="r22-num r22-importe">{euros(l.baseCent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="r22-totales">
          <div><span>Base imponible</span><span data-prueba="base">{euros(f.baseCent)}</span></div>
          {f.porTipo.map((t) => <div key={t.tipo} data-marca={t.tipo !== 21 ? 'si' : undefined}><span>IVA {pct(t.tipo)}</span><span data-prueba="iva">{euros(t.ivaCent)}</span></div>)}
          <div className="r22-total" data-marca={marcada('importe') ? 'si' : undefined}><span>Total</span><strong data-prueba="total-factura">{euros(f.totalCent)}</strong></div>
          {marcada('importe') && <div className="r22-nota-ambar" data-prueba="antes">Antes: {f.anteriores.map((a) => `${mesLargo(a.mes).split(' de ')[0].toLowerCase()} ${euros(a.totalCent)}`).join(' · ')}</div>}
        </div>
        <footer className="r22-pie"><span>{emisor.nombre}</span><span>Hoja 1 de 1</span></footer>
      </article>
    </>
  )
}
