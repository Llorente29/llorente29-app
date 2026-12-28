// src/modules/conta/nucleo/listado/salidas.tsx
//
// E4 (06/12, Julio 10:14: «es importante que todo lo que sea de listados se pueda imprimir por varios medios; en ERP10
// siempre están como mínimo estos») · Las cinco salidas de ERP10 arriba a la izquierda de TODA ventana de la cinta
// Listados: Pantalla, Imprimir, PDF, XLS y Correo (los iconos de ERP10, con su nombre al pasar el ratón).
//
//   · El listado del núcleo (ListadoNucleo) pone las suyas (useSalidasPropias): su hoja, con la configuración del
//     informe. Pantalla es «Ver como se imprime».
//   · Las pantallas de Libros que aún no son del molde (Balance y P. y G. oficiales, ECPN, Formato AEAT, Facturación,
//     Facturas recibidas; E4c: Acumulados, Retenciones y Suplidos ya lo son) salen de lo que se ve: las tablas de la ventana, tal cual
//     (tablaDeLaPantalla), en la misma hoja que los listados (hoja.ts). Pantalla abre esa hoja en otra pestaña.
//   · Correo: con el «Compartir» del equipo si deja mandar ficheros; si no, baja el PDF y abre el correo para adjuntarlo
//     (Sumied aún no manda correos por sí mismo desde aquí: se dice).

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { paginar } from './arbol'
import { CtxSalidas, leerTablas, mandarPorCorreo, tablaDeLaPantalla, type Salidas } from './salidasNucleo'
import { excelDeLaHoja, nombreDeFichero, pdfDeLaHoja, type Hoja } from './hoja'

// ── La barra ─────────────────────────────────────────────────────────────

const ICONOS: Record<'pantalla' | 'imprimir' | 'pdf' | 'xls' | 'correo', ReactNode> = {
  pantalla: <><rect x="3" y="5" width="22" height="15" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2.6" /><path d="M1 23h26" stroke="currentColor" strokeWidth="2.6" /></>,
  imprimir: <><rect x="8" y="3" width="12" height="6" fill="currentColor" /><rect x="3" y="10" width="22" height="10" rx="2" fill="currentColor" /><rect x="8" y="16" width="12" height="9" fill="#fff" stroke="currentColor" strokeWidth="2" /></>,
  pdf: <><path d="M6 2h11l6 6v18H6z" fill="currentColor" /><text x="14.5" y="23" fontSize="7.5" fontWeight="700" textAnchor="middle" fill="#fff" fontFamily="Arial, sans-serif">PDF</text></>,
  xls: <><path d="M6 2h11l6 6v18H6z" fill="currentColor" /><text x="14.5" y="23" fontSize="7.5" fontWeight="700" textAnchor="middle" fill="#fff" fontFamily="Arial, sans-serif">XLS</text></>,
  correo: <><rect x="2" y="6" width="24" height="16" rx="2" fill="currentColor" /><path d="M3 8l11 8 11-8" fill="none" stroke="#fff" strokeWidth="2.2" /></>,
}
const NOMBRES = { pantalla: 'Pantalla', imprimir: 'Imprimir', pdf: 'PDF', xls: 'XLS', correo: 'Correo' } as const

/** E4c · El icono de ERP10 de «Descarga de documentos» (la carpeta con la flecha hacia abajo del libro de requerimientos). */
const ICONO_DOCUMENTOS: ReactNode = <><path d="M5 4h7l2 3h9v17H5z" fill="currentColor" /><path d="M14 10v9m-4-4 4 4 4-4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></>

/** Las que se ponen: la pantalla que ya tiene su botón de PDF o de Excel no los lleva dos veces. */
export type CualesSalidas = 'todas' | 'sinExcel' | 'sinPdfNiExcel'
const SOBRAN: Record<CualesSalidas, readonly (keyof typeof NOMBRES)[]> = { todas: [], sinExcel: ['xls'], sinPdfNiExcel: ['pdf', 'xls'] }

export function BarraSalidas({ s, extra, cuales = 'todas' }: { s: Salidas | null; extra?: ReactNode; cuales?: CualesSalidas }) {
  return (
    <div className="kl-salidas" role="toolbar" aria-label="Salidas del listado">
      {(Object.keys(NOMBRES) as (keyof typeof NOMBRES)[]).filter((k) => !SOBRAN[cuales].includes(k)).map((k) => (
        <button key={k} type="button" className="kl-salida" title={NOMBRES[k]} aria-label={NOMBRES[k]} disabled={!s?.listo}
          aria-pressed={k === 'pantalla' && s?.enPantalla !== undefined ? s.enPantalla : undefined} onClick={() => void s?.[k]()}>
          <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">{ICONOS[k]}</svg>
        </button>
      ))}
      {s?.documentos && (
        <button type="button" className="kl-salida kl-salida-documentos" title="Descarga de documentos (un ZIP con los PDF de las facturas del listado)" aria-label="Descarga de documentos"
          disabled={!s.listo} onClick={() => void s.documentos?.()}>
          <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">{ICONO_DOCUMENTOS}</svg>
        </button>
      )}
      {extra}
    </div>
  )
}

/**
 * La barra de una ventana de la cinta Listados: la del listado si la pone (useSalidasPropias); si no, la de lo que se
 * ve en la ventana. `titulo`, el nombre de la ventana (el del botón).
 */
export function SalidasDeLaVentana({ titulo, cuales, children }: { titulo: string; cuales?: CualesSalidas; children: ReactNode }) {
  const [propias, setPropias] = useState<Salidas | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const barra = useRef<HTMLDivElement | null>(null)
  const { activa } = useEmpresas()
  useEffect(() => { if (!aviso) return; const t = window.setTimeout(() => setAviso(null), 8000); return () => window.clearTimeout(t) }, [aviso])
  const hoja = (): Hoja | null => {
    // En el núcleo, lo de su ventana; con el menú nuevo, lo que va debajo de la barra (CuerpoCinta).
    const zona = barra.current?.closest('.k-ventana')?.querySelector('.k-zona') ?? barra.current?.parentElement
    if (!zona) return null
    const { columnas, lineas } = tablaDeLaPantalla(leerTablas(zona))
    if (!lineas.length) { setAviso('No hay ninguna tabla a la vista que sacar.'); return null }
    const n = columnas.length
    const apaisada = n > 5
    const util = (apaisada ? 297 : 210) - 28
    const primera = Math.min(110, util * (n > 2 ? 0.4 : 0.6))
    const anchos = [primera, ...Array(Math.max(0, n - 1)).fill((util - primera) / Math.max(1, n - 1))]
    const hoy = hoyEnMadrid()
    return {
      que: 'balance', columnas, paginas: paginar(lineas, apaisada ? 26 : 40, []), titulo,
      cabecera: { empresa: activa?.razonSocial || activa?.nombre || '', nif: activa?.nif ?? null, subtitulo: `Como se ve en pantalla el ${hoy.split('-').reverse().join('/')}`, hoy },
      anchos, apaisada, letra: 8, primera: 1, repetirCabecera: true,
    }
  }
  const nombre = (h: Hoja) => nombreDeFichero(h.titulo, h.cabecera.hoy, h.cabecera.hoy).replace(/ a \d\d-\d\d-\d{4}$/, '')
  const deLaPantalla: Salidas = {
    listo: true,
    pantalla: () => { const h = hoja(); if (h) window.open(String(pdfDeLaHoja(h).output('bloburl')), '_blank') },
    imprimir: () => { const h = hoja(); if (!h) return; const d = pdfDeLaHoja(h); d.autoPrint(); if (!window.open(String(d.output('bloburl')), '_blank')) setAviso('El navegador no ha dejado abrir la impresión: baja el PDF e imprímelo desde ahí.') },
    pdf: () => { const h = hoja(); if (h) { pdfDeLaHoja(h).save(`${nombre(h)}.pdf`); setAviso(`Bajado: ${nombre(h)}.pdf.`) } },
    xls: () => { const h = hoja(); if (h) setAviso(excelDeLaHoja(h, nombre(h)) ? `Bajado: ${nombre(h)}.xlsx.` : 'No había nada que bajar.') },
    correo: async () => { const h = hoja(); if (h) setAviso(await mandarPorCorreo(pdfDeLaHoja(h).output('blob'), `${nombre(h)}.pdf`, h.titulo, h.cabecera.empresa, '')) },
  }
  return (
    <CtxSalidas.Provider value={setPropias}>
      <div ref={barra} className="kl-salidas-ventana">
        <BarraSalidas s={propias ?? deLaPantalla} cuales={cuales} />
        {aviso && <span className="kl-salidas-aviso" role="status">{aviso}</span>}
      </div>
      {children}
    </CtxSalidas.Provider>
  )
}
