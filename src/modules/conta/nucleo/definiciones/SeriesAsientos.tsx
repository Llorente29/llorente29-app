// src/modules/conta/nucleo/definiciones/SeriesAsientos.tsx
//
// E5a · Definiciones › Series: «Series de asientos» de ERP10 (captura de Julio del 07/12) en la piel de Sumied (maqueta
// E5, estado 4). Lo de ERP10: la barra con guardar, borrar, nueva y listado; la rejilla Código + Descripción; abajo, la
// línea de edición Código / Descripción. Lo que añade Sumied: la columna gris «Asientos <año>» (una serie con asientos no
// se borra; solo se le cambia el nombre) y lo que acaba de pasar, en palabras, a la derecha de la barra (regla 8).
//
// Hoy se cambia el nombre de las cinco (1, 2, 3, 4 y 9). «Nueva» va apagada con su porqué: Sumied aún no apunta en otra
// serie (el CHECK de journal_entry.series). «Listado», apagado: aún no está en Sumied. Lo decide la base
// (conta_serie_asiento_guardar / _borrar, migración 20261214T0400).

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FilePlus2, Printer, Save, X } from 'lucide-react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { BarraHerramientas, BarraTeclas, BotonBarra, Campo, Casilla, Rejilla, SeparadorBarra, type Columna } from '@/modules/conta/piel/piezas'
import { AVISO_NUEVA, porQueNoSeBorra, sePuedeGuardar, type FilaSerie } from '@/modules/conta/lib/seriesAsiento'
import { borrarSerieAsiento, guardarSerieAsiento, leerSeriesAsiento } from '@/modules/conta/services/seriesAsientoService'
import './seriesAsientos.css'

/** La ventana de la maqueta: 760 de ancho y todo el alto de la zona de trabajo. */
const TAMANO_SERIES = { w: 760, h: 2000 } as const
const AUN_NO_LISTADO = 'El listado de series aún no está en Sumied.'
// Con su punto de miles también en 4 cifras (1.284), como la maqueta: toLocaleString('es-ES') no lo pone.
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

type Aviso = { tono: 'bien' | 'mal'; texto: string }

export default function SeriesAsientos() {
  const { activa } = useEmpresas()
  const empresa = activa?.id ?? null
  const [params] = useSearchParams()
  const ejercicioPedido = params.get('ejercicio')
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  useLayoutEffect(() => tamano?.(TAMANO_SERIES), [tamano])

  const [lista, setLista] = useState<{ clave: string; ejercicio: string | null; series: FilaSerie[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elegida, setElegida] = useState<number | null>(null)
  // Lo escrito en Descripción, de la fila (y del nombre) para el que se escribió: al elegir otra fila, o al leer la lista
  // con el nombre ya guardado, vuelve a salir el de la fila.
  const [borrador, setBorrador] = useState<{ para: string; texto: string } | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [vuelta, setVuelta] = useState(0)
  const descripcion = useRef<HTMLInputElement>(null)

  const clave = `${empresa ?? ''}:${ejercicioPedido ?? ''}`
  useEffect(() => {
    if (!empresa) return
    let vivo = true
    leerSeriesAsiento(empresa, ejercicioPedido)
      .then((r) => { if (vivo) { setLista({ clave, ...r }); setError(null) } })
      .catch((e: unknown) => { if (vivo) { setLista({ clave, ejercicio: null, series: [] }); setError(e instanceof Error ? e.message : String(e)) } })
    return () => { vivo = false }
  }, [clave, empresa, ejercicioPedido, vuelta])

  const series = lista?.clave === clave ? lista.series : null
  const fila = series?.find((s) => s.codigo === elegida) ?? series?.[0] ?? null
  const paraFila = fila ? `${fila.codigo}:${fila.descripcion}` : ''
  const escrito = borrador && borrador.para === paraFila ? borrador.texto : (fila?.descripcion ?? '')
  const setEscrito = (texto: string) => setBorrador({ para: paraFila, texto })

  const elegir = useCallback((f: FilaSerie) => { setElegida(f.codigo); setAviso(null) }, [])
  const editar = useCallback((f: FilaSerie) => { setElegida(f.codigo); setTimeout(() => { descripcion.current?.focus(); descripcion.current?.select() }, 0) }, [])

  const puedeGuardar = !!fila && !!empresa && !trabajando && sePuedeGuardar(escrito, fila.descripcion)
  const noSeBorra = fila ? porQueNoSeBorra(fila) : 'Elige una serie.'

  async function guardar() {
    if (!fila || !empresa || !puedeGuardar) return
    setTrabajando(true)
    try {
      setAviso({ tono: 'bien', texto: await guardarSerieAsiento(empresa, fila.codigo, escrito.trim()) })
      setVuelta((n) => n + 1)
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar.' })
    } finally { setTrabajando(false) }
  }

  async function borrar() {
    if (!fila || !empresa || noSeBorra || trabajando) return
    if (!window.confirm(`¿Borrar la serie ${fila.codigo} «${fila.descripcion}»?`)) return
    setTrabajando(true)
    try {
      setAviso({ tono: 'bien', texto: await borrarSerieAsiento(empresa, fila.codigo) })
      setElegida(null); setVuelta((n) => n + 1)
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido borrar.' })
    } finally { setTrabajando(false) }
  }

  const nueva = () => setAviso({ tono: 'mal', texto: AVISO_NUEVA })

  // Las teclas de la ventana: F2 guarda, Ctrl+N «nueva» (dice por qué no), ↑ ↓ cambian de fila fuera de la casilla.
  function teclas(e: KeyboardEvent<HTMLDivElement>, raiz: HTMLDivElement | null) {
    if (e.key === 'F2') { e.preventDefault(); void guardar(); return }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); nueva(); return }
    if (!series?.length || (e.target as HTMLElement).tagName === 'INPUT') return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const i = Math.max(0, series.findIndex((s) => s.codigo === fila?.codigo))
      const j = e.key === 'ArrowDown' ? Math.min(i + 1, series.length - 1) : Math.max(i - 1, 0)
      elegir(series[j])
      raiz?.querySelector<HTMLElement>(`tr[data-fila="${series[j].codigo}"]`)?.focus()
    }
  }

  const ejercicio = lista?.clave === clave ? lista.ejercicio : null
  return (
    <VistaSeries series={series} ejercicio={ejercicio} fila={fila} escrito={escrito} aviso={aviso} error={error}
      puedeGuardar={puedeGuardar} noSeBorra={noSeBorra} trabajando={trabajando} refDescripcion={descripcion}
      alEscribir={setEscrito} alElegir={elegir} alEditar={editar} alGuardar={() => { void guardar() }} alBorrar={() => { void borrar() }}
      alNueva={nueva} alTecla={teclas} />
  )
}

/** Lo que se ve (sin leer ni guardar nada): la barra, la rejilla, la línea de edición y la de las teclas. */
export function VistaSeries({ series, ejercicio, fila, escrito, aviso, error, puedeGuardar, noSeBorra, trabajando, refDescripcion,
  alEscribir, alElegir, alEditar, alGuardar, alBorrar, alNueva, alTecla }: {
  series: FilaSerie[] | null; ejercicio: string | null; fila: FilaSerie | null; escrito: string; aviso: Aviso | null; error: string | null
  puedeGuardar: boolean; noSeBorra: string | null; trabajando: boolean; refDescripcion?: Ref<HTMLInputElement>
  alEscribir: (texto: string) => void; alElegir: (f: FilaSerie) => void; alEditar: (f: FilaSerie) => void
  alGuardar: () => void; alBorrar: () => void; alNueva: () => void; alTecla?: (e: KeyboardEvent<HTMLDivElement>, raiz: HTMLDivElement | null) => void
}) {
  const raiz = useRef<HTMLDivElement>(null)
  const columnas: Columna<FilaSerie>[] = [
    { id: 'codigo', titulo: 'Código', mono: true, ancho: 80, celda: (f) => f.codigo },
    { id: 'descripcion', titulo: 'Descripción', celda: (f) => f.descripcion },
    {
      id: 'asientos', titulo: ejercicio ? `Asientos ${ejercicio}` : 'Asientos', numero: true, ancho: 150,
      celda: (f) => <span className="e5s-gris" title="Lo añade Sumied: una serie con asientos no se puede borrar">{miles(f.asientos)}</span>,
    },
  ]
  return (
    <div className="e5s" data-pantalla="series-asientos" ref={raiz} onKeyDown={(e) => alTecla?.(e, raiz.current)}>
      <BarraHerramientas etiqueta="Series de asientos" derecha={aviso && (
        <span className="e5s-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</span>
      )}>
        <BotonBarra icono={<Save />} etiqueta="Guardar" tecla="F2" destacado={puedeGuardar} disabled={!puedeGuardar} data-boton="guardar" onClick={alGuardar} />
        <BotonBarra icono={<X />} etiqueta={noSeBorra ? `Borrar la serie: ${noSeBorra}` : 'Borrar la serie'} disabled={!!noSeBorra || trabajando}
          data-boton="borrar" onClick={alBorrar} />
        <BotonBarra icono={<FilePlus2 />} etiqueta={`Nueva serie: ${AVISO_NUEVA}`} tecla="Ctrl+N" aria-disabled="true" data-apagado="si" data-boton="nueva" onClick={alNueva} />
        <SeparadorBarra />
        <BotonBarra icono={<Printer />} etiqueta={AUN_NO_LISTADO} disabled data-boton="listado" />
      </BarraHerramientas>

      {error && <p className="e5s-error" role="alert">{error}</p>}
      <Rejilla etiqueta="Series de asientos" columnas={columnas} filas={series ?? []} clave={(f) => String(f.codigo)}
        elegida={fila ? String(fila.codigo) : null} alElegir={alElegir} alAbrir={alEditar}
        vacia={series === null && !error ? 'Leyendo las series…' : 'No hay series.'} />

      <div className="e5s-linea" role="group" aria-label="La serie elegida">
        <div className="e5s-campos">
          <Campo rotulo="Código"><Casilla codigo readOnly value={fila?.codigo ?? ''} aria-label="Código" tabIndex={-1} /></Campo>
          <Campo rotulo="Descripción">
            <Casilla ref={refDescripcion} value={escrito} maxLength={60} disabled={!fila} aria-label="Descripción"
              onChange={(e) => alEscribir(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); alGuardar() }
                if (e.key === 'Escape' && fila) { e.preventDefault(); alEscribir(fila.descripcion) }
              }} />
          </Campo>
        </div>
        <p className="e5s-nota">Una serie con asientos no se puede borrar; solo cambiarle el nombre.</p>
      </div>
      <BarraTeclas teclas={[['Intro', 'edita la fila'], ['Ctrl N', 'nueva']]}
        derecha={`Definiciones › Series de asientos · ${series?.length ?? 0} series`} />
    </div>
  )
}
