// src/modules/conta/gestoria/r22/RevisarFacturas.tsx
//
// R22 · «Revisar las N facturas» (paso 4 de «Facturar el mes»). Pinta, no lee nada: así se prueba y se captura con
// datos inventados. Los datos los pone r21/pagina.tsx (borradores.ts, revision.ts y datos.ts) y las descargas, pdf.ts.
//   · Arriba: el total y el número de facturas (los del paso 4), «Para mirar (N)», que abre la lista de avisos (cada
//     aviso lleva a su factura), y el avance: «Revisadas X de N · M con error».
//   · R22c · Cada factura, la de la maqueta aprobada de QBO (FacturaQbo.tsx, gemela del PDF _shared/facturaQboPdf.ts):
//     solo lo que ve el cliente. Lo del revisor (el concepto de Cegid, la serie, el texto de GoCardless de cada línea,
//     lo que hay que mirar y lo de los meses de antes) va FUERA, en el panel de al lado. El PDF de verdad, en
//     «Descargar para QBO». El logo, el de la empresa (Ajustes).
//   · R22b · En cada factura, «Está bien» (B) y «Hay un error» (E, pide una frase). Lo marcado como error sale en
//     Pendientes. Con todas revisadas y ninguna con error, «Todo correcto: QBO da el visto bueno», que escribe el visto
//     bueno del paso 4.
//   · Anterior/Siguiente (y las flechas del teclado), el buscador por cliente y «Solo lo que hay que mirar».
//   · R22e · En el panel, en cada línea (menos la gestión laboral), «Es suplido (sin IVA)»: una caja pequeña pide cuánto
//     es suplido (por defecto, lo cobrado en la línea) y qué es, y enseña cómo quedará la factura antes de guardar. Una
//     línea con suplido dice cuánto y qué es, con «Cambiar» y «Quitar el suplido».

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as TeclaReact } from 'react'
import { createPortal } from 'react-dom'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { filtrarBorradores, TITULO_AVISO, type Aviso, type Borrador, type Revision, type TipoAviso } from './borradores'
import { FacturaQbo } from './FacturaQbo'
import { datosBorrador, MARCA_BORRADOR } from './pdf'
import { avance, estadoDe, fraseAvance, type EstadoRevision, type RevisionGuardada } from './revision'
import { centDeTexto, MAX_FRASE_SUPLIDO, repartirConSuplidos, type SuplidoDeLinea } from './suplidos'

export interface PropsRevisarFacturas {
  empresa: string
  mes: string
  emisor: DatosFacturaQbo['emisor']
  /** R22c · La dirección de cada cliente (por su código de Cegid), de su ficha en Sumied, si la tiene. */
  direcciones?: ReadonlyMap<number, string[]>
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
  /** R22e · «Es suplido (sin IVA)» en una línea: cuánto y qué es. Devuelve la frase de la base; si falla, lanza. */
  alSuplido?: (f: Borrador, clave: string, cent: number, frase: string) => Promise<string>
  /** R22e · «Quitar el suplido» de una línea. Devuelve la frase de la base; si falla, lanza. */
  alQuitarSuplido?: (f: Borrador, clave: string) => Promise<string>
}

const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
const TIPOS: TipoAviso[] = ['suplido_no_cuadra', 'suplidos', 'sin_servicio', 'sin_trabajador', 'dos_trabajadores', 'iguales', 'iva', 'importe', 'sin_anteriores']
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
      <p className="r21-intro">Así quedarán las facturas cuando Sumied las emita. Lo que hay que mirar va en ámbar, en el panel de al lado de cada factura: no sale en la factura del cliente.</p>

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

      {f ? (
        <div className="r22-trabajo">
          <FacturaQbo d={datosBorrador(f, p.emisor, { direccion: p.direcciones?.get(f.cliente.codigo) ?? [] })} etiqueta={`Factura borrador de ${f.cliente.nombre}`} />
          <aside className="r22-panel" data-prueba="panel-revisor" aria-label="Para el revisor">
          {estado && (
            <div className="r22-revisar" data-prueba="revisar-factura" data-estado={estado.que}>
              <div className="r22-revisar-estado" data-prueba="estado-factura">
                {estado.que === 'sin_revisar' && <span>Sin revisar.</span>}
                {estado.que === 'bien' && <span><strong>Está bien.</strong> Lo dijo {estado.quien ?? 'alguien'} el {cuando(estado.at)}.</span>}
                {estado.que === 'error' && <span><strong>Hay un error:</strong> «{estado.frase}». Lo dijo {estado.quien ?? 'alguien'} el {cuando(estado.at)}. Está en Pendientes.</span>}
                {estado.que === 'cambiada' && (estado.porSuplido
                  ? <span><strong>Ha cambiado:</strong> después de revisarla se marcó o se quitó un suplido. Vuelve a mirarla.</span>
                  : <span><strong>Ha cambiado:</strong> se revisó con {euros(estado.antesCent)} y ahora es {euros(f.totalCent)}. Vuelve a mirarla.</span>)}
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
            <Revisor key={f.clave} f={f} alSuplido={p.alSuplido} alQuitarSuplido={p.alQuitarSuplido} />
          </aside>
        </div>
      ) : <p className="r21-frase" data-prueba="sin-resultados">{busqueda ? `Ningún cliente con «${busqueda}»${soloMirar ? ' entre lo que hay que mirar' : ''}.` : 'No hay nada que mirar.'}</p>}
    </div>
  )
}

const ORIGEN = (o: string | null) => (o == null ? 'GoCardless' : o.startsWith('tpv:') ? 'Con tarjeta' : 'Por el banco')

/**
 * R22c · Lo que mira el revisor de QBO y NO sale en la factura: lo que hay que mirar y, de cada línea, cómo sale en la
 * factura, su concepto de Cegid, la serie y el texto original de GoCardless (o del banco).
 */
function Revisor({ f, alSuplido, alQuitarSuplido }: { f: Borrador; alSuplido?: PropsRevisarFacturas['alSuplido']; alQuitarSuplido?: PropsRevisarFacturas['alQuitarSuplido'] }) {
  // R22e · La línea cuyo suplido se está escribiendo (null: ninguna) y lo que contestó la base.
  const [suplidoDe, setSuplidoDe] = useState<string | null>(null)
  const [fraseSuplido, setFraseSuplido] = useState<{ clave: string } & FraseVista | null>(null)
  const comoSale = new Map<string, string>()
  for (const x of f.filas) {
    const t = `${x.fila.nombre}${x.fila.mes ? ` · ${x.fila.mes}` : ''}`
    if (x.fila.tipo === 'linea') comoSale.set(x.claves[0], t)
    else {
      // R22d · Una línea partida en N trabajadores: los N nombres, en el orden de la factura.
      const ts = x.fila.trabajadores
      const nombres = new Map<string, string[]>()
      x.claves.forEach((k, j) => nombres.set(k, [...(nombres.get(k) ?? []), ts[j]?.nombre ?? '']))
      for (const [k, ns] of nombres) comoSale.set(k, `${t} › ${ns.join(' · ')}`)
    }
  }
  const partidas = Object.assign({}, ...f.filas.map((x) => x.partidas ?? {})) as Record<string, number>
  const deLinea = (i: number) => f.avisos.filter((a) => a.linea === i)
  // En el orden de la factura.
  const orden = [...new Set(f.filas.flatMap((x) => x.claves))]
  const lineas = f.lineas.map((l, i) => ({ l, i })).sort((a, b) => orden.indexOf(a.l.gcCobroId) - orden.indexOf(b.l.gcCobroId))
  return (
    <>
      {f.avisos.length > 0 && (
        <div className="r22-panel-caja r22-avisos" data-prueba="avisos-factura">
          <h2>Para mirar en esta factura</h2>
          <ul>{f.avisos.map((a, k) => <li key={k}><span className="r22-chip">{TITULO_AVISO[a.tipo]}</span> {a.texto}</li>)}</ul>
          {f.avisos.some((a) => a.tipo === 'importe') && <p className="r22-panel-nota" data-prueba="antes">Antes: {f.anteriores.map((a) => `${mesLargo(a.mes).split(' de ')[0].toLowerCase()} ${euros(a.totalCent)}`).join(' · ')}</p>}
        </div>
      )}
      <div className="r22-panel-caja" data-prueba="revisor">
        <h2>Para el revisor</h2>
        <p className="r22-panel-nota">{MARCA_BORRADOR}. Esto no sale en la factura del cliente.</p>
        <ul className="r22-origen">
          {lineas.map(({ l, i }) => (
            <li key={l.gcCobroId} data-prueba="origen-linea" data-marca={deLinea(i).length ? 'si' : undefined}>
              <div className="r22-origen-nombre">{comoSale.get(l.gcCobroId) ?? l.texto}</div>
              <div className="r22-origen-dato" data-prueba="concepto">Concepto de Cegid {l.concepto.codigo}{l.concepto.nombre ? ` · ${l.concepto.nombre}` : ''} · serie {f.serie}{l.ivaPct !== 21 ? ` · IVA ${pct(l.ivaPct)}` : ''}</div>
              <div className="r22-origen-dato">{ORIGEN(l.origen)}: <span className="r22-origen-texto" data-prueba="texto">{l.texto}</span></div>
              {partidas[l.gcCobroId] > 1 && <div className="r22-partida" data-prueba="partida">Partida en {partidas[l.gcCobroId]} trabajadores</div>}
              {alSuplido && alQuitarSuplido && !l.laboral && (
                <Suplido f={f} l={l} abierto={suplidoDe === l.gcCobroId} ocupado={fraseSuplido?.tono === 'trabajando'}
                  abrir={() => { setSuplidoDe(l.gcCobroId); setFraseSuplido(null) }} cerrar={() => setSuplidoDe(null)}
                  frase={fraseSuplido?.clave === l.gcCobroId ? fraseSuplido : null}
                  guardar={async (cent, texto) => {
                    setFraseSuplido({ clave: l.gcCobroId, tono: 'trabajando', texto: 'Apuntando el suplido…' })
                    try { const dicho = await alSuplido(f, l.gcCobroId, cent, texto); setSuplidoDe(null); setFraseSuplido({ clave: l.gcCobroId, tono: 'bien', texto: dicho }) }
                    catch (e) { setFraseSuplido({ clave: l.gcCobroId, tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
                  }}
                  quitar={async () => {
                    setFraseSuplido({ clave: l.gcCobroId, tono: 'trabajando', texto: 'Quitando el suplido…' })
                    try { const dicho = await alQuitarSuplido(f, l.gcCobroId); setSuplidoDe(null); setFraseSuplido({ clave: l.gcCobroId, tono: 'bien', texto: dicho }) }
                    catch (e) { setFraseSuplido({ clave: l.gcCobroId, tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
                  }} />
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

// Con el punto de los miles también en 1.000 (es-ES no lo pone con 4 cifras).
const textoDeCent = (c: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c / 100)

/**
 * R22e · El suplido de una línea, en el panel del revisor: el botón «Es suplido (sin IVA)» o, si ya tiene, cuánto y
 * qué es con «Cambiar» y «Quitar el suplido». La caja pide cuánto (por defecto, lo cobrado en la línea) y qué es, y
 * enseña cómo quedará la factura (base, IVA, suplidos y total, que sigue siendo lo cobrado) antes de guardar.
 */
function Suplido({ f, l, abierto, ocupado, frase, abrir, cerrar, guardar, quitar }: {
  f: Borrador; l: Borrador['lineas'][number]; abierto: boolean; ocupado: boolean; frase: FraseVista | null
  abrir: () => void; cerrar: () => void; guardar: (cent: number, frase: string) => Promise<void>; quitar: () => Promise<void>
}) {
  return (
    <div className="r22-suplido" data-prueba="suplido-linea">
      {l.suplido && !abierto && (
        <div className="r22-suplido-hay" data-prueba="suplido-marcado">
          <span><strong>Suplido:</strong> {euros(l.suplido.cent)} · {l.suplido.frase}{l.suplido.cent < l.totalCent ? ` (el resto, ${euros(l.totalCent - l.suplido.cent)}, con IVA)` : ''}</span>
          <span className="r22-suplido-botones">
            <button type="button" className="r21-accion" data-prueba="cambiar-suplido" disabled={ocupado} onClick={abrir}>Cambiar</button>
            <button type="button" className="r21-accion" data-prueba="quitar-suplido" disabled={ocupado} onClick={() => void quitar()}>Quitar el suplido</button>
          </span>
        </div>
      )}
      {!l.suplido && !abierto && (
        <button type="button" className="r21-accion r22-es-suplido" data-prueba="es-suplido" disabled={ocupado} onClick={abrir}>Es suplido (sin IVA)</button>
      )}
      {abierto && <CajaSuplido f={f} l={l} ocupado={ocupado} cerrar={cerrar} guardar={guardar} />}
      {frase && <p className="r21-frase" role="status" data-prueba="frase-suplido-guardado" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p>}
    </div>
  )
}

/**
 * R22e · «Es suplido (sin IVA)», como la pantalla 4 de la maqueta aprobada (28/11): un panel a la derecha con «Todo» o
 * «Una parte» (con su importe y, debajo, cuánto queda de honorarios: «El resto, 242,00 €, son honorarios: 200,00 € +
 * IVA»), «Qué es (sale en la factura)», «Cancelar» y «Guardar la corrección». Se abre con lo que ya tenga la línea.
 * El justificante (subir el PDF de la notaría) y «Que Sumied lo recuerde» no son de este PR.
 */
function CajaSuplido({ f, l, ocupado, cerrar, guardar }: {
  f: Borrador; l: Borrador['lineas'][number]; ocupado: boolean; cerrar: () => void; guardar: (cent: number, frase: string) => Promise<void>
}) {
  const [modo, setModo] = useState<'todo' | 'parte'>(() => (l.suplido && l.suplido.cent < l.totalCent ? 'parte' : 'todo'))
  const [importe, setImporte] = useState(() => textoDeCent(l.suplido?.cent ?? l.totalCent))
  const [que, setQue] = useState(l.suplido?.frase ?? '')
  const [falta, setFalta] = useState<string | null>(null)
  const cajaImporte = useRef<HTMLInputElement | null>(null)
  const cajaQue = useRef<HTMLInputElement | null>(null)
  useEffect(() => { cajaQue.current?.focus() }, [])
  const cent = modo === 'todo' ? l.totalCent : centDeTexto(importe)
  // Cómo queda la factura: con los suplidos que ya tiene y éste, sobre las bases mandadas.
  const vista = useMemo(() => {
    if (cent == null || cent <= 0 || cent > l.totalCent) return null
    const m = new Map<string, SuplidoDeLinea>(f.lineas.filter((x) => x.suplido && x.gcCobroId !== l.gcCobroId).map((x) => [x.gcCobroId, x.suplido!]))
    m.set(l.gcCobroId, { cent, frase: que })
    return repartirConSuplidos(f.lineas.map((x) => ({ clave: x.gcCobroId, baseCent: x.baseMandadaCent ?? x.baseCent, totalCent: x.totalCent, ivaPct: x.ivaPct })), m)
  }, [cent, que, f.lineas, l.gcCobroId, l.totalCent])
  const enviar = () => {
    if (ocupado) return
    if (cent == null || cent <= 0) { setFalta('Escribe cuánto es suplido, en euros (por ejemplo 758,00).'); cajaImporte.current?.focus(); return }
    if (cent > l.totalCent) { setFalta(`No puede ser más que lo cobrado en esta línea (${euros(l.totalCent)}).`); return }
    if (!que.trim()) { setFalta('Escribe qué es: sale en la factura (por ejemplo: Notaría y registro).'); cajaQue.current?.focus(); return }
    if (vista && !vista.ok) { setFalta(vista.porque); return }
    setFalta(null)
    void guardar(cent, que.trim())
  }
  const teclas = (e: TeclaReact) => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar() }
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); enviar() }
  }
  const resto = cent != null && cent > 0 && cent <= l.totalCent ? l.totalCent - cent : null
  const baseResto = vista?.ok ? vista.bases.get(l.gcCobroId) ?? 0 : null
  const aviso = falta ?? (vista && !vista.ok ? vista.porque : null)
  // En el body: dentro del panel (sticky) el fondo quedaba debajo de otras capas de la pantalla.
  return createPortal(
    <div className="cx-colores r22-suplido-fondo" onKeyDown={teclas}>
      <div className="r22-suplido-caja" role="dialog" aria-modal="true" aria-labelledby="r22-suplido-titulo" data-prueba="caja-suplido">
        <div className="r22-suplido-cabeza">
          <div>
            <div className="r22-suplido-que">{l.concepto.nombre ? fraseCorta(l.concepto.nombre) : 'Línea'} · {euros(l.totalCent)} cobrados</div>
            <h2 id="r22-suplido-titulo">Es suplido (sin IVA)</h2>
          </div>
          <button type="button" className="r22-suplido-cerrar" aria-label="Cerrar" data-prueba="cerrar-suplido" onClick={cerrar}>×</button>
        </div>
        <div className="r22-suplido-cuerpo">
          <p className="r22-suplido-ayuda">Un suplido es dinero que pagas por el cliente a otro (notaría, registro, tasas). Va sin IVA y aparte.</p>
          <fieldset className="r22-suplido-cuanto">
            <legend>¿Cuánto es suplido?</legend>
            <label className="r22-suplido-opcion" data-elegida={modo === 'todo' ? 'si' : undefined}>
              <input type="radio" name="r22-suplido-modo" data-prueba="suplido-todo" checked={modo === 'todo'} onChange={() => { setModo('todo'); setFalta(null) }} />
              Todo: {euros(l.totalCent)}
            </label>
            <div className="r22-suplido-opcion" data-elegida={modo === 'parte' ? 'si' : undefined}>
              <label className="r22-suplido-radio">
                <input type="radio" name="r22-suplido-modo" data-prueba="suplido-parte" checked={modo === 'parte'} onChange={() => { setModo('parte'); setFalta(null); setTimeout(() => cajaImporte.current?.select(), 0) }} />
                <strong>Una parte</strong>
              </label>
              {modo === 'parte' && (
                <span className="r22-suplido-importe">
                  <input ref={cajaImporte} data-prueba="importe-suplido" aria-label="Importe del suplido" inputMode="decimal" value={importe} onChange={(e) => { setImporte(e.target.value); setFalta(null) }} />
                  <span data-prueba="resto-suplido">{resto == null ? `Hasta ${euros(l.totalCent)}.`
                    : resto === 0 ? 'Todo es suplido: no quedan honorarios.'
                    : baseResto != null ? `El resto, ${euros(resto)}, son honorarios: ${euros(baseResto)} + IVA` : `El resto, ${euros(resto)}, son honorarios con IVA.`}</span>
                </span>
              )}
            </div>
          </fieldset>
          <label className="r22-suplido-campo">Qué es (sale en la factura)
            <input ref={cajaQue} data-prueba="frase-suplido" maxLength={MAX_FRASE_SUPLIDO} value={que} placeholder="Notaría y registro" onChange={(e) => { setQue(e.target.value); setFalta(null) }} />
          </label>
          {aviso && <p className="r21-frase" data-tono="mal" data-prueba="falta-suplido">{aviso}</p>}
        </div>
        <div className="r22-suplido-pie">
          <button type="button" className="r21-boton" data-tipo="otro" data-prueba="cancelar-suplido" disabled={ocupado} onClick={cerrar}>Cancelar</button>
          <button type="button" className="r21-boton" data-prueba="guardar-suplido" disabled={ocupado} onClick={enviar}>Guardar la corrección</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
/** «OTROS TRAMITES Y GESTIONES» → «Otros trámites y gestiones», para la cabecera del panel. */
const fraseCorta = (t: string) => { const x = t.trim().toLowerCase().replace(/\btramites\b/g, 'trámites').replace(/\bgestion\b/g, 'gestión'); return x.charAt(0).toUpperCase() + x.slice(1) }
