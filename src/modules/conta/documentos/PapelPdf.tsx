// src/modules/conta/documentos/PapelPdf.tsx
//
// D01 · N23: el PDF de la factura, pintado con pdfjs (el mismo que ya carga el
// módulo, plan/leerFicheros.ts). Un PDF dentro de un iframe no se ve en el
// Safari del móvil ni en el Chromium de las pruebas. Si no se puede pintar, lo
// dice y deja «Abrir».
//
// D04 · Nítido (Julio, con la COHELDI en producción: «se ve borroso, y al
// ampliarlo sigue borroso»). Antes se pintaba UNA vez la primera página, al
// ancho que tuviera la caja al abrir, y el navegador la estiraba. Ahora:
//   · cada página se pinta a la resolución real del panel (su ancho en píxeles
//     CSS × devicePixelRatio, escalaPdf.ts);
//   · se vuelve a pintar cada vez que cambia ese ancho: al ampliar o reducir
//     (el zoom del panel cambia el ancho de la hoja), al mover el separador o
//     al cambiar la ventana (ResizeObserver);
//   · al abrir, ocupa todo el ancho del panel;
//   · todas las páginas, una debajo de otra: se recorren con el scroll.
//
// D3 · Con `marcas` (solo la ficha de recibidas con la piel nueva): «de dónde lo he leído». Se lee la capa de texto de
// cada página (getTextContent, con su posición), se busca en ella el valor de cada casilla (piel/recibidas/dondeEnElPdf)
// y se pone encima un recuadro invisible en cada sitio: se enciende al pasar por la casilla, y al pasar por él se enciende
// la casilla. Un PDF escaneado no tiene texto: ninguna marca. Sin `marcas`, el PDF se pinta como siempre (ni un cambio).

import { useEffect, useMemo, useRef, useState } from 'react'
import { pdfjs } from '@/modules/conta/plan/leerFicheros'
import { escalaParaPintar } from '@/modules/conta/documentos/escalaPdf'
import { dondeEnElPdf, type CampoLeido, type PaginaTexto } from '@/modules/conta/piel/recibidas/dondeEnElPdf'

/** D3 · Las casillas que se buscan en el PDF, la que está señalada y qué hacer al pasar por una marca. */
export interface MarcasPdf { campos: readonly CampoLeido[]; senalado: string | null; alSenalar: (clave: string | null) => void }

/** Lo que se usa de pdfjs para pintar (el tipo compartido solo describe la lectura de celdas). */
interface PdfParaPintar {
  getDocument: (src: { data: Uint8Array; isEvalSupported?: boolean }) => {
    promise: Promise<DocPdf>
    destroy: () => Promise<void>
  }
}
interface DocPdf { numPages: number; getPage: (n: number) => Promise<Pagina> }
interface Pagina {
  getViewport: (o: { scale: number }) => { width: number; height: number; convertToViewportPoint?: (x: number, y: number) => number[] }
  getTextContent?: () => Promise<{ items: readonly { str?: string; transform?: number[]; width?: number; height?: number }[] }>
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void>; cancel?: () => void }
}

export function PapelPdf({ url, titulo, marcas }: { url: string; titulo: string; marcas?: MarcasPdf }) {
  const caja = useRef<HTMLDivElement>(null)
  const lienzos = useRef<(HTMLCanvasElement | null)[]>([])
  const [doc, setDoc] = useState<{ url: string; doc: DocPdf | null; fallo: string | null }>({ url: '', doc: null, fallo: null })
  // El ancho del panel en píxeles CSS y la densidad de la pantalla: lo que decide la resolución.
  const [medida, setMedida] = useState<{ ancho: number; dpr: number }>({ ancho: 0, dpr: 1 })

  // 1 · Leer el PDF (una vez por dirección).
  useEffect(() => {
    let vivo = true
    let soltar: (() => Promise<void>) | null = null
    ;(async () => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
      const pdf = (await pdfjs()) as unknown as PdfParaPintar
      const tarea = pdf.getDocument({ data: bytes, isEvalSupported: false })
      // Con su `this`: suelto (`soltar = tarea.destroy`), al salir de la página
      // antes de pintar reventaba con «Cannot set properties of undefined
      // (setting 'destroyed')» (S01, e2e de «No es una factura»).
      soltar = () => tarea.destroy()
      const d = await tarea.promise
      if (vivo) setDoc({ url, doc: d, fallo: null })
    })().catch((e: unknown) => { if (vivo) setDoc({ url, doc: null, fallo: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false; soltar?.().catch(() => {}) }
  }, [url])

  // 2 · Medir el panel, y volver a medir cuando cambie (zoom, separador, ventana).
  useEffect(() => {
    const c = caja.current
    if (!c) return
    const medir = () => {
      const ancho = Math.round(c.clientWidth)
      const dpr = window.devicePixelRatio || 1
      setMedida((m) => (m.ancho === ancho && m.dpr === dpr ? m : { ancho, dpr }))
    }
    medir()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
    ro?.observe(c)
    window.addEventListener('resize', medir)
    return () => { ro?.disconnect(); window.removeEventListener('resize', medir) }
  }, [])

  // 3 · Pintar cada página a esa resolución; si cambia antes de acabar, se cancela y se vuelve a pintar.
  const d = doc.url === url ? doc.doc : null
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    if (!d || medida.ancho <= 0) return
    let vivo = true
    const tareas: { cancel?: () => void }[] = []
    ;(async () => {
      for (let n = 1; n <= d.numPages && vivo; n++) {
        const pagina = await d.getPage(n)
        const c = lienzos.current[n - 1]
        if (!vivo || !c) return
        const e = escalaParaPintar(medida.ancho, pagina.getViewport({ scale: 1 }), medida.dpr)
        const vista = pagina.getViewport({ scale: e.escala })
        // Se pinta en uno aparte y se copia: el lienzo visible no se queda en blanco mientras.
        const tmp = document.createElement('canvas')
        tmp.width = e.ancho; tmp.height = e.alto
        const ctx = tmp.getContext('2d')
        if (!ctx) throw new Error('el navegador no deja pintar')
        const t = pagina.render({ canvasContext: ctx, viewport: vista })
        tareas.push(t)
        await t.promise
        if (!vivo) return
        c.width = e.ancho; c.height = e.alto
        c.getContext('2d')?.drawImage(tmp, 0, 0)
        c.dataset.anchoCss = String(medida.ancho)
        c.dataset.dpr = String(medida.dpr)
      }
      if (vivo) setFallo(null)
    })().catch((e: unknown) => {
      // Cancelado porque cambió el ancho: no es un fallo.
      if (vivo && !(e instanceof Error && /cancel/i.test(e.name + e.message))) setFallo(e instanceof Error ? e.message : String(e))
    })
    return () => { vivo = false; for (const t of tareas) t.cancel?.() }
  }, [d, medida])

  // D3 · La capa de texto de cada página (una vez por documento), solo si se piden marcas. Si falla, sin marcas.
  const conMarcas = !!marcas
  const [texto, setTexto] = useState<{ de: DocPdf | null; paginas: PaginaTexto[] }>({ de: null, paginas: [] })
  useEffect(() => {
    if (!conMarcas || !d) return
    let vivo = true
    ;(async () => {
      const r: PaginaTexto[] = []
      for (let n = 1; n <= d.numPages && vivo; n++) {
        const p = await d.getPage(n)
        const c = await p.getTextContent?.().catch(() => null)
        r.push(textoDeLaPagina(p, c?.items))
      }
      if (vivo) setTexto({ de: d, paginas: r })
    })().catch(() => { if (vivo) setTexto({ de: d, paginas: [] }) })
    return () => { vivo = false }
  }, [conMarcas, d])
  const camposClave = marcas ? JSON.stringify(marcas.campos) : ''
  const paginasTexto = texto.de === d ? texto.paginas : null
  // eslint-disable-next-line react-hooks/exhaustive-deps -- los campos cambian de objeto en cada pintada; su contenido, en camposClave
  const sitios = useMemo(() => (marcas && paginasTexto ? dondeEnElPdf(paginasTexto, marcas.campos) : []), [paginasTexto, camposClave])
  const senalado = marcas?.senalado ?? null
  const cajaMarcas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!senalado) return
    cajaMarcas.current?.querySelector<HTMLElement>(`[data-campo-pdf="${CSS.escape(senalado)}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [senalado])

  const paginas = d?.numPages ?? 1
  const noSePinta = (doc.url === url ? doc.fallo : null) ?? fallo
  if (marcas) {
    const alSenalar = marcas.alSenalar
    return (
      <div ref={caja} className="s-papel-pdf" data-prueba="papel-pdf" data-paginas={d?.numPages ?? undefined}>
        {sitios.length > 0 && <p className="pl-pdf-pista">Verde = leído del PDF. Pasa el ratón por un campo: te enseño de dónde.</p>}
        <div ref={cajaMarcas} className="pl-pdf-paginas">
          {Array.from({ length: paginas }, (_, i) => (
            <div key={i} className="pl-pdf-pagina">
              <canvas ref={(el) => { lienzos.current[i] = el }} className="cxr-papel-lienzo" role="img" aria-label={i === 0 ? titulo : `Página ${i + 1} de ${paginas}`} />
              {sitios.filter((m) => m.pagina === i).map((m, k) => (
                <span key={k} className="pl-pdf-marca" data-campo-pdf={m.clave} data-encendida={senalado === m.clave ? 'si' : undefined} aria-hidden="true"
                  style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.ancho * 100}%`, height: `${m.alto * 100}%` }}
                  onMouseEnter={() => alSenalar(m.clave)} onMouseLeave={() => alSenalar(null)} />
              ))}
            </div>
          ))}
        </div>
        {noSePinta && <p className="cx-ayuda">No he podido pintar el PDF ({noSePinta}). Ábrelo con «Abrir».</p>}
      </div>
    )
  }
  return (
    <div ref={caja} className="s-papel-pdf" data-prueba="papel-pdf" data-paginas={d?.numPages ?? undefined}>
      {Array.from({ length: paginas }, (_, i) => (
        <canvas key={i} ref={(el) => { lienzos.current[i] = el }} className="cxr-papel-lienzo" role="img"
          aria-label={i === 0 ? titulo : `Página ${i + 1} de ${paginas}`} />
      ))}
      {noSePinta && <p className="cx-ayuda">No he podido pintar el PDF ({noSePinta}). Ábrelo con «Abrir».</p>}
    </div>
  )
}

/**
 * D3 · La capa de texto de una página en las unidades de la página a escala 1 (origen arriba a la izquierda): cada trozo
 * con su punto de partida (la línea base, que pdf.js da en `transform`), su ancho y su alto (el cuerpo de la letra).
 */
function textoDeLaPagina(p: Pagina, items?: readonly { str?: string; transform?: number[]; width?: number; height?: number }[]): PaginaTexto {
  const v = p.getViewport({ scale: 1 })
  if (!items) return { ancho: v.width, alto: v.height, trozos: [] }
  const trozos = items.flatMap((it) => {
    const t = it.transform
    if (!it.str || !t || t.length < 6) return []
    const [x, base] = v.convertToViewportPoint ? v.convertToViewportPoint(t[4], t[5]) : [t[4], v.height - t[5]]
    const alto = Math.hypot(t[2], t[3]) || it.height || 10
    return [{ str: it.str, x, y: base - alto * 0.86, ancho: it.width ?? 0, alto: alto * 1.12 }]
  })
  return { ancho: v.width, alto: v.height, trozos }
}
