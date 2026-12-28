// src/modules/conta/piel/piezas.tsx
//
// D1 · Las piezas comunes de la piel nueva (maqueta del marco completo aprobada por Julio el 06/12, y las listas de la
// v0). Las usará cada pantalla al pasarla a la piel (fase 2); hasta entonces no las pinta nadie más que las capturas.
// Todas con clase propia (.pl-*), así que no cambian nada de lo de hoy.
//
// La forma de trabajar no cambia: el orden de los campos, las lupas (F4), las flechas, las teclas y el asiento siempre
// a la vista son los de ERP10. Cambia el aspecto: la letra (Geist; los números en Geist Mono, alineados), los colores de
// Sumied, las casillas de 26 px, los recuadros con su nombre a la izquierda y las listas al estilo de la v0.
//
//   BarraHerramientas · BotonBarra · SeparadorBarra   la barra de iconos de la ventana (40 px)
//   Boton                                              el primario (azul, con su tecla) y el secundario (blanco)
//   Campo · Casilla · Desplegable                      el rótulo encima y la casilla (26 px), con su lupa y su unidad
//   Recuadro                                           un bloque de la ficha, con su nombre a la izquierda
//   Pastilla · Estado                                  la etiqueta redonda (ISP, Interior…) y el estado con su punto
//   Rejilla                                            la lista como la v0: cabecera fija, números a la derecha, totales
//   CabeceraLista · Segmentos · Filtro                 lo de encima de una lista: título, «Todas 7 · Por revisar 3…», filtros
//   Caja                                               un panel con su título y su pie (el asiento que se genera)
//   BarraTeclas                                        la línea de abajo de la ventana con sus teclas (Tab, F4, F5…)
//   ConPdf                                             la ficha y su PDF, con el separador que se arrastra (se recuerda)

import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type CSSProperties, type SelectHTMLAttributes } from 'react'
import { Search } from 'lucide-react'
import { ConDocumento } from '@/modules/conta/nucleo/piezas/Documento'
import { parteDelPdfAlAbrir } from './anchoPdf'

const clases = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ')

// ── La barra de herramientas ─────────────────────────────────────────────────────────────────────────────────────────
export function BarraHerramientas({ children, derecha, etiqueta = 'Barra de herramientas' }: { children: ReactNode; derecha?: ReactNode; etiqueta?: string }) {
  return (
    <div className="pl-barra" role="toolbar" aria-label={etiqueta}>
      {children}
      {derecha && <div className="pl-barra-der">{derecha}</div>}
    </div>
  )
}

export function BotonBarra({ icono, etiqueta, texto, tecla, destacado, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icono: ReactNode; etiqueta: string; texto?: string; tecla?: string; destacado?: boolean
}) {
  return (
    <button type="button" className="pl-bbarra" data-destacado={destacado ? 'si' : undefined} aria-label={texto ? undefined : etiqueta}
      title={tecla ? `${etiqueta} (${tecla})` : etiqueta} {...resto}>
      {icono}{texto && <span>{texto}</span>}
    </button>
  )
}

export const SeparadorBarra = () => <span className="pl-barra-sep" aria-hidden="true" />

// ── Los botones ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function Boton({ tipo = 'secundario', tecla, icono, children, className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tipo?: 'primario' | 'secundario'; tecla?: string; icono?: ReactNode
}) {
  return (
    <button type="button" className={clases('pl-boton', className)} data-tipo={tipo} {...resto}>
      {icono}{children}{tecla && <kbd className="pl-tecla">{tecla}</kbd>}
    </button>
  )
}

// ── El campo: el rótulo encima y la casilla ──────────────────────────────────────────────────────────────────────────
/** Cómo viene el dato: leído del PDF (verde), propuesto por Sumied (azul, a trazos), falta (rojo) o lo pone el programa (gris). */
export type ComoViene = 'leido' | 'propuesto' | 'falta' | 'gris'

export function Campo({ rotulo, pista, children, ancho, className }: { rotulo: string; pista?: ReactNode; children: ReactNode; ancho?: number | string; className?: string }) {
  return (
    <label className={clases('pl-campo', className)} style={ancho !== undefined ? { width: ancho } : undefined}>
      <span className="pl-rotulo">{rotulo}{pista}</span>
      {children}
    </label>
  )
}

export const Casilla = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & {
  viene?: ComoViene; numero?: boolean; codigo?: boolean; unidad?: string; alBuscar?: () => void; etiquetaLupa?: string
}>(function Casilla({ viene, numero, codigo, unidad, alBuscar, etiquetaLupa = 'Buscar (F4)', className, ...resto }, ref) {
  return (
    <span className={clases('pl-caja', className)} data-viene={viene} data-solo-lectura={resto.readOnly ? 'si' : undefined}>
      <input ref={ref} className={clases(numero && 'pl-num', codigo && 'pl-codigo')} {...resto}
        onKeyDown={(e) => { if (e.key === 'F4' && alBuscar) { e.preventDefault(); alBuscar() } resto.onKeyDown?.(e) }} />
      {unidad && <span className="pl-unidad">{unidad}</span>}
      {alBuscar && (
        <button type="button" className="pl-lupa" aria-label={etiquetaLupa} title={etiquetaLupa} tabIndex={-1} onClick={alBuscar}>
          <Search size={13} aria-hidden="true" />
        </button>
      )}
    </span>
  )
})

export function Desplegable({ children, viene, className, ...resto }: SelectHTMLAttributes<HTMLSelectElement> & { viene?: ComoViene }) {
  return (
    <span className={clases('pl-caja', 'pl-caja-desplegable', className)} data-viene={viene}>
      <select {...resto}>{children}</select>
    </span>
  )
}

// ── El recuadro de la ficha: su nombre a la izquierda ────────────────────────────────────────────────────────────────
export function Recuadro({ nombre, debajo, children }: { nombre: string; debajo?: ReactNode; children: ReactNode }) {
  return (
    <section className="pl-recuadro" aria-label={nombre}>
      <div className="pl-recuadro-nombre"><h2>{nombre}</h2>{debajo}</div>
      <div className="pl-recuadro-filas">{children}</div>
    </section>
  )
}

/** Una fila de campos de un recuadro: las columnas, en px o fr («120px 1fr 80px»). */
/** `estrechas`: las columnas cuando la ficha mide menos de 880 px (un portátil, con el menú a la izquierda y el documento a la derecha). */
export function Fila({ columnas, estrechas, children }: { columnas: string; estrechas?: string; children: ReactNode }) {
  return <div className="pl-fila" style={{ '--pl-col': columnas, '--pl-col-estrecha': estrechas ?? columnas } as CSSProperties}>{children}</div>
}

// ── Pastillas y estados ──────────────────────────────────────────────────────────────────────────────────────────────
export function Pastilla({ children, tono = 'neutro' }: { children: ReactNode; tono?: 'neutro' | 'azul' | 'turquesa' | 'ambar' | 'rojo' }) {
  return <span className="pl-pastilla" data-tono={tono}>{children}</span>
}

export function Estado({ children, tono }: { children: ReactNode; tono: 'revisar' | 'hecho' | 'aviso' | 'gris' }) {
  return <span className="pl-estado" data-tono={tono}>{children}</span>
}

// ── La rejilla (las listas como la v0) ───────────────────────────────────────────────────────────────────────────────
export interface Columna<T> {
  id: string
  titulo: string
  /** Números (y fechas, códigos): en Geist Mono, con las cifras alineadas; `numero` además a la derecha. */
  numero?: boolean
  mono?: boolean
  ancho?: number | string
  /** Lo más ancho que se deja la celda (px): lo que no cabe, con «…» (el nombre entero, al pasar el ratón). */
  maximo?: number
  celda: (fila: T) => ReactNode
  /** Lo que va en el pie (los totales). */
  total?: ReactNode
  /** D2 · Se ordena pulsando su título (la lista dice cómo: `orden` y `alOrdenar` de la rejilla). */
  ordenable?: boolean
}

/** D2 · Las filas marcadas de una rejilla (validar en bloque): cuáles, y qué pasa al marcar una o todas. */
export interface MarcasRejilla {
  marcadas: ReadonlySet<string>
  alMarcar: (clave: string, si: boolean) => void
  alMarcarTodas: (si: boolean) => void
}

export function Rejilla<T>({ columnas, filas, clave, elegida, alAbrir, alElegir, pie, vacia = 'No hay nada con estos filtros.', etiqueta, conMarcas, marcas, orden, alOrdenar }: {
  columnas: Columna<T>[]; filas: T[]; clave: (f: T) => string; elegida?: string | null; alAbrir?: (f: T) => void
  /** D2 · Un clic elige la fila (doble clic o Intro la abren, como ERP10). */
  alElegir?: (f: T) => void
  pie?: ReactNode; vacia?: ReactNode; etiqueta: string; conMarcas?: boolean
  /** D2 · Las casillas de marcar, de verdad (sin esto, `conMarcas` las pinta solo de muestra). */
  marcas?: MarcasRejilla
  orden?: { columna: string; sentido: 'asc' | 'desc' }; alOrdenar?: (columna: string) => void
}) {
  const conCasillas = conMarcas || !!marcas
  const todasMarcadas = !!marcas && filas.length > 0 && filas.every((f) => marcas.marcadas.has(clave(f)))
  const conTotales = columnas.some((c) => c.total !== undefined)
  const primerTotal = columnas.findIndex((c) => c.total !== undefined)
  const desdeTotales = primerTotal < 0 ? columnas.length : primerTotal
  const titulo = (c: Columna<T>) => {
    if (!c.ordenable || !alOrdenar) return c.titulo
    const aqui = orden?.columna === c.id
    return (
      <button type="button" className="pl-orden" onClick={() => alOrdenar(c.id)} data-orden={aqui ? orden?.sentido : undefined}
        title={`Ordenar por ${c.titulo.toLowerCase()}`}>{c.titulo}{aqui && <span aria-hidden="true">{orden?.sentido === 'asc' ? ' ↑' : ' ↓'}</span>}</button>
    )
  }
  return (
    <div className="pl-rejilla-caja">
      <table className="pl-rejilla" aria-label={etiqueta}>
        <colgroup>{conCasillas && <col style={{ width: 34 }} />}{columnas.map((c) => <col key={c.id} style={c.ancho !== undefined ? { width: c.ancho } : undefined} />)}</colgroup>
        <thead>
          <tr>
            {conCasillas && <th scope="col"><input type="checkbox" aria-label="Marcar todas" checked={marcas ? todasMarcadas : undefined} onChange={marcas ? (e) => marcas.alMarcarTodas(e.target.checked) : undefined} /></th>}
            {columnas.map((c) => (
              <th key={c.id} scope="col" data-numero={c.numero ? 'si' : undefined}
                aria-sort={orden?.columna === c.id ? (orden.sentido === 'asc' ? 'ascending' : 'descending') : undefined}>{titulo(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.length === 0 && <tr><td className="pl-rejilla-vacia" colSpan={columnas.length + (conCasillas ? 1 : 0)}>{vacia}</td></tr>}
          {filas.map((f) => {
            const k = clave(f)
            return (
              <tr key={k} aria-selected={elegida === k || undefined} tabIndex={alAbrir ? 0 : undefined} data-fila={k}
                onClick={alElegir ? (e) => { if (!(e.target as HTMLElement).closest('input, button, a')) alElegir(f) } : undefined}
                onDoubleClick={alAbrir ? (e) => { if (!(e.target as HTMLElement).closest('input, button, a')) alAbrir(f) } : undefined}
                onKeyDown={alAbrir ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) alAbrir(f) } : undefined}>
                {conCasillas && (
                  <td>{marcas
                    ? <input type="checkbox" aria-label="Marcar" checked={marcas.marcadas.has(k)} onChange={(e) => marcas.alMarcar(k, e.target.checked)} />
                    : <input type="checkbox" aria-label="Marcar" />}</td>
                )}
                {columnas.map((c) => (
                  <td key={c.id} data-numero={c.numero ? 'si' : undefined} data-mono={c.mono || c.numero ? 'si' : undefined}>
                    {c.maximo ? <div className="pl-corta" style={{ maxWidth: c.maximo }}>{c.celda(f)}</div> : c.celda(f)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
        {(conTotales || pie) && filas.length > 0 && (
          <tfoot>
            <tr>
              {conCasillas && <td />}
              {/* El pie («7 facturas · pendiente de pago…») ocupa las columnas de antes del primer total, sin ensanchar ninguna. */}
              {pie && <td colSpan={Math.max(1, desdeTotales)}>{pie}</td>}
              {columnas.slice(pie ? Math.max(1, desdeTotales) : 0).map((c) => (
                <td key={c.id} data-numero={c.numero ? 'si' : undefined} data-mono={c.numero ? 'si' : undefined}>{c.total ?? null}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

// ── Lo de encima de una lista ────────────────────────────────────────────────────────────────────────────────────────
export function CabeceraLista({ titulo, debajo, acciones }: { titulo: string; debajo?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="pl-lista-cabeza">
      <div><h2>{titulo}</h2>{debajo && <p>{debajo}</p>}</div>
      {acciones && <div className="pl-lista-acciones">{acciones}</div>}
    </header>
  )
}

/** «Todas 7 · Por revisar 3 · Contabilizadas 4»: uno elegido, cada uno con su número. */
export function Segmentos<K extends string>({ opciones, elegido, elegir, etiqueta }: {
  opciones: readonly { clave: K; texto: string; n?: number }[]; elegido: K; elegir: (k: K) => void; etiqueta: string
}) {
  return (
    <div className="pl-segmentos" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.clave} type="button" className="pl-segmento" aria-pressed={o.clave === elegido} onClick={() => elegir(o.clave)}>
          {o.texto}{o.n !== undefined && <b>{o.n}</b>}
        </button>
      ))}
    </div>
  )
}

/** Un filtro de la lista: su nombre en gris y lo elegido (un desplegable, una búsqueda). */
export function Filtro({ nombre, children, crece }: { nombre?: string; children: ReactNode; crece?: boolean }) {
  return <label className="pl-filtro" data-crece={crece ? 'si' : undefined}>{nombre && <span>{nombre}</span>}{children}</label>
}

export function FilaFiltros({ children }: { children: ReactNode }) {
  return <div className="pl-filtros">{children}</div>
}

// ── Un panel con su título y su pie ──────────────────────────────────────────────────────────────────────────────────
export function Caja({ titulo, nota, acciones, pie, children, etiqueta }: {
  titulo: string; nota?: ReactNode; acciones?: ReactNode; pie?: ReactNode; children: ReactNode; etiqueta?: string
}) {
  return (
    <section className="pl-caja-panel" aria-label={etiqueta ?? titulo}>
      <header><h3>{titulo}</h3>{nota && <span className="pl-caja-nota">{nota}</span>}{acciones && <div className="pl-caja-acciones">{acciones}</div>}</header>
      <div className="pl-caja-cuerpo">{children}</div>
      {pie && <footer>{pie}</footer>}
    </section>
  )
}

// ── La línea de las teclas, abajo de la ventana ──────────────────────────────────────────────────────────────────────
export function BarraTeclas({ teclas, derecha }: { teclas: readonly [string, string][]; derecha?: ReactNode }) {
  return (
    <div className="pl-teclas">
      {teclas.map(([t, que]) => <span key={t}><kbd className="pl-tecla">{t}</kbd> {que}</span>)}
      {derecha && <span className="pl-teclas-der">{derecha}</span>}
    </div>
  )
}

// ── La ficha y su PDF ────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * La ficha a la izquierda y el PDF a la derecha, con el separador de siempre (se arrastra, ← →, «‹» pliega; el ancho se
 * recuerda por persona en la base). Al abrir sin nada recordado, el PDF de la piel: ~420 px a 1366 y lo que deje la
 * ficha (1116 px) por encima (ajuste de Julio, 06/12).
 */
export function ConPdf({ ficha, pdf, persona, minimo = 760 }: {
  ficha: ReactNode; pdf: ReactNode; persona: { cuenta: string; usuario: string } | null; minimo?: number
}) {
  return (
    <div className="pl-con-pdf">
      <ConDocumento izquierda={ficha} derecha={pdf} persona={persona} minimo={minimo} deSalida={parteDelPdfAlAbrir} />
    </div>
  )
}
