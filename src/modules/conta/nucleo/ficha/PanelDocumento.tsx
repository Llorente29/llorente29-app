// src/modules/conta/nucleo/ficha/PanelDocumento.tsx
//
// K04 · El panel de la derecha de una ficha del núcleo (maquetas nucleo_1 y
// nucleo_2): gris, con sus dos pestañas («El documento» y la otra que diga la
// ficha: «El mayor del proveedor» en la recibida), la lupa (− 100 % +) y
// «Pantalla completa».
//
//   · El documento, a su ancho: el PDF lo pinta PapelPdf (el de la ficha de
//     hoy, nítido a cualquier ancho); una foto, como imagen. La lupa cambia el
//     ancho de la hoja y PapelPdf la vuelve a pintar.
//   · Sin documento, la zona de soltar: «Arrastra aquí el PDF o una foto», que
//     también se pulsa (y se llega con el teclado) para elegirlo.
//   · El resaltado de lo leído no entra (decisión 14); con la piel nueva, sí: «de dónde lo he leído» (D3, marcasPdf).
//   · E05 · Bancos: «Qué es» va primero y se abre en ella (otraPrimero), y sin
//     justificante la zona de soltar dice «Falta el justificante» (tituloSoltar).
//   · K06 · La raya entre el formulario y el documento (Julio, 19/11), en la
//     recibida, la emitida y el asiento (raya): se arrastra (o se mueve con las
//     flechas) y Sumied recuerda el reparto de cada usuario. Desde 1600 px de
//     ancho, la mitad para el documento si no se ha movido nunca; por debajo,
//     el de la maqueta. El formulario tiene un ancho mínimo (--kf-min-form, el
//     que tiene a 1366 sin cortar nada) y la raya no pasa de ahí. Al abrir otro
//     documento, la lupa vuelve al 100 %: ajustado al ancho de su hueco.
//   · Lo que dice sin documento, el de cada pantalla (sinDocumentoTexto): en el
//     asiento, «Este asiento no tiene justificante».
//   · K07 · «Cambiar el documento» cuando ya hay uno (alCambiar): un enlace
//     pequeño junto a «Pantalla completa», y soltar un fichero encima del que
//     hay. Qué hace con él lo decide la ficha (al guardar, o ya, confirmando).
//   · K13r · La barra de ERP10 (barraErp10, maqueta 17d, la recibida): sus iconos, en su orden y tamaño: escanear (subir
//     el documento), adjuntar (cambiarlo), añadir otro documento, imprimir, alejar, acercar y el PDF entero. Sin pestañas
//     ni «100 %»: lo otro (el mayor del proveedor) lo abre la ficha (verOtra) desde la lupa del saldo, como ERP10.

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { PapelPdf, type MarcasPdf } from '@/modules/conta/documentos/PapelPdf'
import { BarraDocumento, EnLaBarra, type PestanaDocumento } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { useDocumentoEnLaBarra, useHayBarraPartida } from '@/modules/conta/piel/barraPartida/contexto'
import { anchoDelDocumento, guardarReparto, leerReparto, repartoDeSalida } from './reparto'

const ZOOM = [50, 75, 100, 125, 150, 200] as const

export interface SinDocumento { marcado: boolean; motivo: string; poner: (marcado: boolean, motivo: string) => void }

export function PanelDocumento({ documento, otra, alElegir, acepta, textoSoltar, tituloSoltar, sinDocumento, otraPrimero = false, accion, sinDocumentoTexto, raya, alCambiar, cambiando = false, barraErp10 = false, verOtra = false, alVolverDeOtra, unaFila = false, deSalida, marcasPdf }: {
  /** El documento: su dirección y si es una foto; null = sin documento; undefined = cargando. */
  documento: { url: string; foto: boolean; titulo: string } | null | undefined
  /** La segunda pestaña: su nombre y lo que enseña. */
  otra: { nombre: string; corto?: string; contenido: ReactNode }
  /** Sin documento: lo que se hace con el fichero elegido o soltado. Sin esto, no hay zona de soltar. */
  alElegir?: (f: File) => void
  acepta?: string
  textoSoltar?: string
  /** El título de la zona de soltar (por defecto, «Arrastra aquí el PDF o una foto»). */
  tituloSoltar?: string
  /** La otra pestaña va primero y se abre en ella (Bancos: «Qué es»). */
  otraPrimero?: boolean
  /** «Sin documento», con su motivo: sin él, una factura sin PDF no se valida (paraValidar.faltaDocumento). */
  sinDocumento?: SinDocumento
  /** Q06 · Lo que va arriba a la derecha, al lado de las pestañas (el listado: «Abrir el asiento»). */
  accion?: ReactNode
  /** Q06 · Lo que dice sin documento y sin zona de soltar (por defecto, «Esta factura no tiene documento.»). */
  sinDocumentoTexto?: string
  /** K06 · La raya que se arrastra, y de quién es el reparto que se recuerda (su id de usuario; null: no se recuerda). */
  raya?: { usuario: string | null }
  /** K07 · «Cambiar el documento» cuando ya hay uno: el enlace junto a «Pantalla completa» y soltar un fichero encima. Sin esto, no se cambia. */
  alCambiar?: (f: File) => void
  /** K07 · Mientras se sube el nuevo (el enlace lo dice y no se puede pulsar otra vez). */
  cambiando?: boolean
  /** K13r · La barra de iconos de ERP10 (17d) en vez de las pestañas y la lupa; lo otro lo abre la ficha (verOtra). */
  barraErp10?: boolean
  verOtra?: boolean
  /** 26/12 · Lo de encima del documento, en una fila (el listado, que no tiene barra de ventana). En una Ventana, siempre. */
  unaFila?: boolean
  alVolverDeOtra?: () => void
  /** D2 · La parte del documento al abrir si esta persona nunca ha movido la raya (la piel nueva: ~420 px a 1366 y la ficha a
   *  su ancho por encima, piel/aspecto.ts); sin esto, la de siempre (la mitad desde 1600 px; por debajo, la de la maqueta). */
  deSalida?: (anchoNavegador: number) => number
  /** D3 · «De dónde lo he leído» (la recibida con la piel nueva): las casillas que se buscan en el PDF y la señalada. Sin esto, nada. */
  marcasPdf?: MarcasPdf
}) {
  const [verPestana, setVer] = useState<'documento' | 'otra'>(otraPrimero ? 'otra' : 'documento')
  const enBarra = useHayBarraPartida()
  const nueva = enBarra || unaFila
  const ver = nueva ? (verOtra ? 'otra' : verPestana) : barraErp10 ? (verOtra ? 'otra' : 'documento') : verPestana
  const [zoom, setZoom] = useState<(typeof ZOOM)[number]>(100)
  // Otro documento se abre ajustado al ancho de su hueco: la lupa, al 100 %.
  const url = documento?.url ?? ''
  const [deUrl, setDeUrl] = useState(url)
  if (deUrl !== url) { setDeUrl(url); setZoom(100) }
  const [encima, setEncima] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const elegir = useRef<HTMLInputElement>(null)
  const cambiar = useRef<HTMLInputElement>(null)
  useDocumentoEnLaBarra(caja)
  const i = ZOOM.indexOf(zoom)
  const cambiarPor = alCambiar ?? alElegir
  const verLa = (id: string) => { setVer(id === 'otra' ? 'otra' : 'documento'); if (id !== 'otra') alVolverDeOtra?.() }
  const elDocumento: PestanaDocumento = { id: 'documento', nombre: 'El documento', corto: 'Documento' }
  const laOtra: PestanaDocumento = { id: 'otra', nombre: otra.nombre, corto: otra.corto }
  const enDocumento = ver === 'documento' && !!documento
  const completa = () => {
    if (documento) { window.open(documento.url, '_blank', 'noopener'); return }
    void caja.current?.requestFullscreen?.()
  }
  return (
    <aside className="kf-panel" aria-label="El documento" ref={caja}>
      {raya && <Raya usuario={raya.usuario} deSalida={deSalida} />}
      {nueva ? (<>
        <BarraDocumento ver={ver} alVer={verLa} accion={accion}
          pestanas={otraPrimero ? [laOtra, elDocumento] : [elDocumento, laOtra]}
          zoom={enDocumento ? { valor: zoom, menos: i > 0 ? () => setZoom(ZOOM[i - 1]) : null, mas: i < ZOOM.length - 1 ? () => setZoom(ZOOM[i + 1]) : null } : null}
          completa={enDocumento ? completa : null}
          menu={cambiarPor && enDocumento ? [{ texto: cambiando ? 'Cambiando el documento…' : 'Cambiar el documento', hacer: () => cambiar.current?.click(), puede: !cambiando }] : []} />
        {cambiarPor && <input ref={cambiar} type="file" accept={acepta} hidden aria-label="El documento nuevo" data-prueba="cambiar-documento"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) cambiarPor(f); e.target.value = '' }} />}
      </>) : barraErp10 ? (
        <div className="kf-panel-erp10" role="toolbar" aria-label="La barra del documento">
          <button type="button" title="Escanear o subir el documento" aria-label="Escanear (subir el documento)" disabled={!alElegir && !alCambiar}
            onClick={() => (alElegir ? elegir.current?.click() : cambiar.current?.click())}>{ICONO_DOC.escanear}</button>
          <button type="button" title={cambiando ? 'Cambiando el documento…' : 'Adjuntar otro documento en su lugar'} aria-label="Cambiar el documento" disabled={!alCambiar || !documento || cambiando}
            onClick={() => cambiar.current?.click()}>{ICONO_DOC.adjuntar}</button>
          <button type="button" title="Añadir otro documento a la factura: llega más adelante (K13r-b)" aria-label="Añadir otro documento" disabled>{ICONO_DOC.anadir}</button>
          <button type="button" title="Imprimir (abre el documento para imprimirlo)" aria-label="Imprimir" disabled={!documento} onClick={() => documento && window.open(documento.url, '_blank', 'noopener')}>{ICONO_DOC.imprimir}</button>
          <span className="kf-panel-erp10-hueco" />
          <button type="button" title={`Alejar (${zoom} %)`} aria-label="Reducir" disabled={i <= 0 || ver !== 'documento'} onClick={() => setZoom(ZOOM[i - 1])}>{ICONO_DOC.menos}</button>
          <button type="button" title={`Acercar (${zoom} %)`} aria-label="Ampliar" disabled={i >= ZOOM.length - 1 || ver !== 'documento'} onClick={() => setZoom(ZOOM[i + 1])}>{ICONO_DOC.mas}</button>
          <span className="kf-panel-erp10-hueco" />
          <button type="button" title="El PDF entero, en otra pestaña" aria-label="Pantalla completa" onClick={completa}>{ICONO_DOC.pdf}</button>
          {alCambiar && <input ref={cambiar} type="file" accept={acepta} hidden aria-label="El documento nuevo" data-prueba="cambiar-documento"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) alCambiar(f); e.target.value = '' }} />}
        </div>
      ) : (<>
      <div className="kf-panel-arriba">
        <div className="kf-segmentos" role="tablist" aria-label="Qué se ve">
          {otraPrimero && <button type="button" role="tab" aria-selected={ver === 'otra'} onClick={() => setVer('otra')}>{otra.nombre}</button>}
          <button type="button" role="tab" aria-selected={ver === 'documento'} onClick={() => setVer('documento')}>El documento</button>
          {!otraPrimero && <button type="button" role="tab" aria-selected={ver === 'otra'} onClick={() => setVer('otra')}>{otra.nombre}</button>}
        </div>
        {accion && <span className="kf-panel-accion">{accion}</span>}
      </div>
      <div className="kf-panel-lupa">
        <button type="button" aria-label="Reducir" disabled={i <= 0 || ver !== 'documento'} onClick={() => setZoom(ZOOM[i - 1])}>−</button>
        <span aria-live="polite">{zoom} %</span>
        <button type="button" aria-label="Ampliar" disabled={i >= ZOOM.length - 1 || ver !== 'documento'} onClick={() => setZoom(ZOOM[i + 1])}>+</button>
        {alCambiar && documento && (
          <button type="button" className="kf-enlace kf-cambiar-doc" disabled={cambiando} onClick={() => cambiar.current?.click()}>
            {cambiando ? 'Cambiando el documento…' : 'Cambiar el documento'}
          </button>
        )}
        {alCambiar && <input ref={cambiar} type="file" accept={acepta} hidden aria-label="El documento nuevo" data-prueba="cambiar-documento"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) alCambiar(f); e.target.value = '' }} />}
        <button type="button" className="kf-boton-hueco" onClick={completa}>Pantalla completa</button>
      </div>
      </>)}
      {!nueva && barraErp10 && verOtra && (
        <p className="kf-panel-volver"><button type="button" className="kf-enlace" onClick={alVolverDeOtra}>‹ Volver al documento</button> · {otra.nombre}</p>
      )}
      <div className="kf-panel-cuerpo" data-ver={ver}>
        {ver === 'otra' ? otra.contenido
          : documento === undefined ? <p className="kf-panel-nota" aria-busy="true">Cargando el documento…</p>
          : documento ? (
            <div className="kf-hoja" style={{ width: `${zoom}%` }} data-encima={alCambiar && encima ? 'si' : undefined}
              onDragOver={alCambiar && !cambiando ? (e) => { e.preventDefault(); setEncima(true) } : undefined} onDragLeave={alCambiar ? () => setEncima(false) : undefined}
              onDrop={alCambiar && !cambiando ? (e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files[0]; if (f) alCambiar(f) } : undefined}>
              {documento.foto ? <img src={documento.url} alt={documento.titulo} /> : <PapelPdf url={documento.url} titulo={documento.titulo} marcas={marcasPdf} />}
            </div>
          ) : alElegir ? (
            <button type="button" className="kf-soltar" data-encima={encima ? 'si' : undefined}
              onClick={() => elegir.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)}
              onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files[0]; if (f) alElegir(f) }}>
              <span className="kf-soltar-flecha" aria-hidden="true">⤒</span>
              <strong>{tituloSoltar ?? 'Arrastra aquí el PDF o una foto'}</strong>
              <span>{textoSoltar ?? 'Sumied lo lee y rellena la ficha. También puedes guardar la factura sin documento.'}</span>
              <input ref={elegir} type="file" accept={acepta} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) alElegir(f); e.target.value = '' }} />
            </button>
          ) : <p className="kf-panel-nota">{sinDocumentoTexto ?? 'Esta factura no tiene documento.'}</p>}
        {ver === 'documento' && documento === null && sinDocumento && (
          <div className="kf-sin-documento">
            <label><input type="checkbox" checked={sinDocumento.marcado} onChange={(e) => sinDocumento.poner(e.target.checked, sinDocumento.motivo)} /> Guardarla sin documento</label>
            {sinDocumento.marcado && (
              <textarea rows={2} aria-label="Por qué no tiene documento" placeholder="Por qué (por ejemplo: «el proveedor no la manda»)" value={sinDocumento.motivo}
                onChange={(e) => sinDocumento.poner(true, e.target.value)} />
            )}
          </div>
        )}
      </div>
    </aside>
  )
}

/** La rejilla de la ficha (.kf-cuerpo): el padre del panel en el que va la raya. */
const cuerpoDe = (raya: HTMLElement | null) => raya?.parentElement?.parentElement ?? null

/** Pone la parte del documento en la rejilla (null: la de la maqueta) y la dice en la raya (aria-valuenow). */
function aplicar(raya: HTMLElement | null, x: number | null) {
  const c = cuerpoDe(raya)
  if (!c || !raya) return
  if (x === null) { c.style.removeProperty('--kf-doc'); delete c.dataset.raya; raya.removeAttribute('aria-valuenow'); return }
  c.style.setProperty('--kf-doc', `${Math.round(x * 10000) / 100}%`)
  c.dataset.raya = 'si'
  raya.setAttribute('aria-valuenow', String(Math.round(x * 100)))
}

/**
 * K06 · La raya entre el formulario y el documento. Pone en la rejilla de la ficha (.kf-cuerpo, el padre del panel)
 * la parte del documento (--kf-doc) y el CSS la sujeta: el formulario nunca por debajo de su mínimo (--kf-min-form).
 * La parte vive en la rejilla y en un ref: arrastrar no vuelve a pintar la ficha.
 */
function Raya({ usuario, deSalida }: { usuario: string | null; deSalida?: (anchoNavegador: number) => number }) {
  const yo = useRef<HTMLDivElement>(null)
  const parte = useRef<number | null>(null)
  const poner = (x: number | null) => { parte.current = x; aplicar(yo.current, x) }
  // Al abrir: lo que recuerda de este usuario; si nunca la ha movido, la mitad desde 1600 px y, por debajo, la maqueta.
  useLayoutEffect(() => {
    const raya = yo.current
    const recordada = leerReparto(usuario)
    const x = recordada === null && deSalida ? deSalida(window.innerWidth) : repartoDeSalida(recordada, window.innerWidth)
    parte.current = x
    aplicar(raya, x)
    return () => aplicar(raya, null)
  }, [usuario, deSalida])
  /** La parte del documento que cabe, para un ancho del documento en píxeles (la sujeta el mínimo del formulario). */
  const sujetar = (doc: number) => {
    const c = cuerpoDe(yo.current)
    if (!c) return null
    const ancho = c.getBoundingClientRect().width
    const min = parseFloat(getComputedStyle(c).getPropertyValue('--kf-min-form')) || 680
    return anchoDelDocumento(doc, ancho, min) / ancho
  }
  const arrastrando = useRef(false)
  const alBajar = (e: PointerEvent<HTMLDivElement>) => { e.preventDefault(); arrastrando.current = true; e.currentTarget.setPointerCapture(e.pointerId) }
  const alMover = (e: PointerEvent<HTMLDivElement>) => {
    if (!arrastrando.current) return
    const c = cuerpoDe(yo.current)
    if (!c) return
    const x = sujetar(c.getBoundingClientRect().right - e.clientX)
    if (x !== null) poner(x)
  }
  const alSoltar = (e: PointerEvent<HTMLDivElement>) => {
    if (!arrastrando.current) return
    arrastrando.current = false
    e.currentTarget.releasePointerCapture(e.pointerId)
    if (parte.current !== null) guardarReparto(usuario, parte.current)
  }
  const alPulsar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault(); e.stopPropagation()
    const c = cuerpoDe(yo.current)
    if (!c) return
    const ahora = c.querySelector(':scope > .kf-panel')?.getBoundingClientRect().width ?? c.getBoundingClientRect().width / 2
    const x = sujetar(ahora + (e.key === 'ArrowLeft' ? 24 : -24))
    if (x !== null) { poner(x); guardarReparto(usuario, x) }
  }
  return (<>
    <EnLaBarra hueco="raya" soloEnBarra>
      <div className="pl-bp-asa" title="Arrástrala para dar más sitio al documento o al formulario"
        onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar} />
    </EnLaBarra>
    <div ref={yo} className="kf-raya" role="separator" aria-orientation="vertical" aria-label="El reparto entre el formulario y el documento"
      aria-valuemin={0} aria-valuemax={100} tabIndex={0}
      title="Arrástrala para dar más sitio al documento o al formulario" data-prueba="raya-panel"
      onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar} onKeyDown={alPulsar} />
  </>)
}

/** K13r · Los iconos de la barra del documento de ERP10 (maqueta 17d), en el azul de Sumied. */
const ICONO_DOC = {
  escanear: <svg viewBox="0 0 22 18" width="22" height="18" aria-hidden="true"><path d="M1 4l18-4 .6 2.4L1.6 6.4z" fill="currentColor" /><rect x="1" y="9" width="21" height="8" rx="2" fill="currentColor" /><rect x="4" y="12" width="5" height="2" fill="#fff" /></svg>,
  adjuntar: <svg viewBox="0 0 13 24" width="13" height="24" aria-hidden="true"><path d="M3 7v11a3.5 3.5 0 007 0V5a2.3 2.3 0 00-4.6 0v12" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>,
  anadir: <svg viewBox="0 0 20 24" width="20" height="24" aria-hidden="true"><path d="M1 1h12l6 6v16H1z" fill="currentColor" /><path d="M10 10v9M5.5 14.5h9" stroke="#fff" strokeWidth="2.4" /></svg>,
  imprimir: <svg viewBox="0 0 24 22" width="24" height="22" aria-hidden="true"><rect x="6" y="1" width="12" height="5" fill="currentColor" /><path d="M1 8h22v9h-4v-4H5v4H1z" fill="currentColor" /><rect x="6" y="15" width="12" height="6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>,
  menos: <svg viewBox="0 0 21 21" width="21" height="21" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M5 8h6" stroke="currentColor" strokeWidth="2.2" /><path d="M13 13l6.5 6.5" stroke="currentColor" strokeWidth="2.6" /></svg>,
  mas: <svg viewBox="0 0 21 21" width="21" height="21" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M5 8h6M8 5v6" stroke="currentColor" strokeWidth="2.2" /><path d="M13 13l6.5 6.5" stroke="currentColor" strokeWidth="2.6" /></svg>,
  pdf: <svg viewBox="0 0 23 24" width="23" height="24" aria-hidden="true"><path d="M1 1h11l6 6v6H1z" fill="currentColor" /><text x="5" y="23" fontSize="9" fontWeight="700" fontFamily="Arial" fill="currentColor">PDF</text></svg>,
}
