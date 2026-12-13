// src/modules/conta/estimacion/PdfDeLaFactura.tsx
//
// AUT1b · El PDF de la factura a la derecha de «Introducción de facturas» (maqueta aprobada de autónomos): la barra con el
// nombre del fichero, el zoom (− +), «Ver grande», escanear, adjuntar e imprimir; y la hoja sobre gris. Para que se LEA a
// 1366 (no una miniatura de un A4): por defecto «Ajustado al ancho», que es la hoja sin sus márgenes blancos (las facturas de
// Sumied llevan 18 mm a cada lado de 210: la hoja se pinta al 119 % del panel y se centra); «Página entera» la enseña toda;
// 150 % y 200 % para leer de cerca; «Ver grande» la abre a pantalla completa (Esc la cierra).

import { useEffect, useRef, useState } from 'react'
import { FileText, Maximize2, Minus, Paperclip, Plus, Printer, ScanLine, X } from 'lucide-react'
import { PapelPdf } from '@/modules/conta/documentos/PapelPdf'

/** Los pasos del zoom, en % del ancho del panel. 119 = «Ajustado al ancho» (la hoja sin los 18 mm de margen de cada lado). */
const ZOOM_PDF = [{ pct: 100, texto: 'Página entera' }, { pct: 119, texto: 'Ajustado al ancho' }, { pct: 150, texto: '150 %' }, { pct: 200, texto: '200 %' }] as const
const DE_SALIDA = 1

export function PdfDeLaFactura({ nombre, documento, cargando, sinPdf, adjuntarTitulo }: {
  nombre: string
  documento: { url: string; foto: boolean } | null
  cargando: boolean
  sinPdf: string
  adjuntarTitulo: string
}) {
  const [paso, setPaso] = useState<number>(DE_SALIDA)
  const [grande, setGrande] = useState(false)
  const cuerpo = useRef<HTMLDivElement>(null)
  const z = ZOOM_PDF[paso]
  // Al cambiar el zoom o el documento, la hoja centrada (lo que sobra a cada lado es el margen blanco).
  useEffect(() => {
    const c = cuerpo.current
    if (!c) return
    const centrar = () => { c.scrollLeft = Math.max(0, (c.scrollWidth - c.clientWidth) / 2) }
    centrar()
    const t = window.setTimeout(centrar, 400)
    return () => window.clearTimeout(t)
  }, [paso, documento?.url])
  useEffect(() => {
    if (!grande) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setGrande(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [grande])

  const hoja = (ancho: string) => documento && (
    <div className="au-pdf-hoja" style={{ width: ancho }}>
      {documento.foto ? <img src={documento.url} alt={nombre} /> : <PapelPdf url={documento.url} titulo={nombre} />}
    </div>
  )
  return (
    <aside className="au-pdf" aria-label="El PDF de la factura">
      <div className="au-pdf-barra">
        <FileText aria-hidden /><span className="au-pdf-nombre" title={nombre}>{documento || cargando ? nombre : 'Sin PDF'}</span>
        <span className="au-esp" />
        <button type="button" className="au-ib" aria-label="Reducir" title="Reducir" disabled={!documento || paso === 0} onClick={() => setPaso((p) => Math.max(0, p - 1))}><Minus aria-hidden /></button>
        <span className="au-pdf-zoom" aria-live="polite" data-prueba="pdf-zoom">{z.texto}</span>
        <button type="button" className="au-ib" aria-label="Ampliar" title="Ampliar" disabled={!documento || paso === ZOOM_PDF.length - 1} onClick={() => setPaso((p) => Math.min(ZOOM_PDF.length - 1, p + 1))}><Plus aria-hidden /></button>
        <button type="button" className="au-ib" aria-label="Ver grande" title="Ver grande (pantalla completa)" disabled={!documento} onClick={() => setGrande(true)}><Maximize2 aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-ib" disabled title="Escanear: aún no está en Sumied" aria-label="Escanear"><ScanLine aria-hidden /></button>
        <button type="button" className="au-ib" disabled title={adjuntarTitulo} aria-label="Adjuntar"><Paperclip aria-hidden /></button>
        <button type="button" className="au-ib" disabled={!documento} title="Imprimir (lo abre para imprimirlo)" aria-label="Imprimir" onClick={() => { if (documento) window.open(documento.url, '_blank', 'noopener') }}><Printer aria-hidden /></button>
      </div>
      <div className="au-pdf-cuerpo" ref={cuerpo} data-prueba="pdf-factura">
        {cargando && !documento && <p className="au-pdf-vacio" aria-busy="true">Cargando el PDF…</p>}
        {hoja(`${z.pct}%`)}
        {!cargando && !documento && (
          <div className="au-pdf-vacio"><FileText aria-hidden /><b>Sin PDF</b><span>{sinPdf}</span></div>
        )}
      </div>
      {grande && documento && (
        <div className="au-pdf-grande" role="dialog" aria-modal="true" aria-label={`${nombre}, en grande`} onClick={() => setGrande(false)}>
          <div className="au-pdf-grande-caja" onClick={(e) => e.stopPropagation()}>
            <div className="au-pdf-barra">
              <FileText aria-hidden /><span className="au-pdf-nombre">{nombre}</span><span className="au-esp" />
              <button type="button" className="au-hb" onClick={() => setGrande(false)}><X aria-hidden /> Cerrar</button>
            </div>
            <div className="au-pdf-cuerpo">{hoja('100%')}</div>
          </div>
        </div>
      )}
    </aside>
  )
}
