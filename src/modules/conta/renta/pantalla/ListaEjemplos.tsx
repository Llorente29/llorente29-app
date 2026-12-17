// src/modules/conta/renta/pantalla/ListaEjemplos.tsx
//
// Renta · R3 · La lista de Renta: cuatro tarjetas de cifra, pestañas por estado y las filas (tarjetas en móvil). Hoy solo
// tiene los «Ejemplos inventados», que no tienen estado ni fechas: lo que depende de ellos (tendencia, «Último cálculo»,
// «Ritmo de la campaña», estados) NO se pinta ni se inventa; sale cuando haya declaraciones reales (diseno_premium.md §5.1).
// Ninguna fila escondida salvo por el filtro que elige quien pulsa (regla 7). Teclado: flechas por las filas, Intro abre.
import { Suspense, lazy, useMemo, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, CircleDashed, ClockAlert, FlaskConical } from 'lucide-react'
import { EJERCICIO_EJEMPLOS } from './ejemplos'
import { filasDeEjemplos } from './filasEjemplos'
import { ETIQUETA_SENTIDO, euros, sentido } from './formato'
import { contarPorEstado, filtrar, hayFechasReales, leerFiltro, ordenarPorTrabajo, ritmo, tarjetas, textoUltimoCalculo, type FilaLista, type FiltroEstado } from './lista'
import { Importe } from './piezas/Importe'
import { Avatar } from './piezas/Avatar'
import { ChipEstado } from './piezas/ChipEstado'
import { TarjetaCifra } from './piezas/TarjetaCifra'
import { PestanasEstado } from './piezas/PestanasEstado'

// `recharts` solo se baja cuando hay declaraciones reales con fecha.
const GraficoRitmo = lazy(() => import('./piezas/GraficoRitmo'))

const nombres = (f: FilaLista) => (f.quien.length ? f.quien.join(' y ') : 'Sin declarante')
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

export function ListaEjemplos({ alAbrir }: { alAbrir: (id: string) => void }) {
  const [params, setParams] = useSearchParams()
  const filtro = leerFiltro(params.get('estado'))
  const elegir = (f: FiltroEstado) => setParams((p) => {
    const n = new URLSearchParams([...p].filter(([k]) => k !== 'estado'))
    if (f !== 'todas') n.set('estado', f)
    return n
  }, { replace: true })

  const todas = useMemo(() => filasDeEjemplos(), [])
  const ahora = useMemo(() => new Date(), [])
  const t = useMemo(() => tarjetas(todas, ahora), [todas, ahora])
  const porEstado = useMemo(() => contarPorEstado(todas), [todas])
  const puntos = useMemo(() => ritmo(todas, ahora), [todas, ahora])
  const conFechas = hayFechasReales(todas)
  const hayEstados = t.porRevisar !== null
  const filas = useMemo(() => ordenarPorTrabajo(filtrar(todas, filtro)), [todas, filtro])

  const teclas = (ev: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (ev.key === 'Enter') { ev.preventDefault(); alAbrir(id); return }
    const salto = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0
    if (!salto) return
    ev.preventDefault()
    const sig = (salto > 0 ? ev.currentTarget.nextElementSibling : ev.currentTarget.previousElementSibling) as HTMLElement | null
    sig?.focus()
  }
  const insignia = (n: number | null) => (n && n > 0 ? `+${n} esta semana` : null)

  return (
    <div className="renta-lista">
      <header className="renta-cab">
        <div className="renta-sobre">Renta · campaña de {EJERCICIO_EJEMPLOS + 1}</div>
        <h1>Declaraciones del ejercicio {EJERCICIO_EJEMPLOS}</h1>
        <p>Pestaña «Ejemplos inventados»: seis declaraciones que se calculan aquí, con el motor, para ver cómo trabaja.</p>
      </header>

      <section className="renta-kpis" aria-label="Cifras de la campaña">
        <TarjetaCifra descripcion="A devolver" insignia={insignia(t.devolver.nuevas7d)} tono="devolver"
          cifra={<Importe cents={-t.devolver.totalCents} talla="tarjeta" />}
          pie={{ principal: <><ArrowDownToLine size={14} aria-hidden />{t.devolver.n ? `En ${plural(t.devolver.n, 'declaración', 'declaraciones')}` : 'Ninguna a devolver'}</>,
            apoyo: t.devolver.mayorCents !== null ? `La mayor, ${euros(t.devolver.mayorCents)}` : undefined }} />
        <TarjetaCifra descripcion="A ingresar" insignia={insignia(t.ingresar.nuevas7d)} tono="ingresar"
          cifra={<Importe cents={t.ingresar.totalCents} talla="tarjeta" />}
          pie={{ principal: <><ArrowUpFromLine size={14} aria-hidden />{t.ingresar.n ? `En ${plural(t.ingresar.n, 'declaración', 'declaraciones')}` : 'Ninguna a ingresar'}</>,
            apoyo: t.ingresar.mayorCents !== null ? `La mayor, ${euros(t.ingresar.mayorCents)}` : undefined }} />
        <TarjetaCifra descripcion="Por revisar"
          cifra={t.porRevisar ? <span className="renta-kpi-n">{t.porRevisar.n}</span> : <span className="renta-kpi-n renta-kpi-sin">—</span>}
          pie={t.porRevisar
            ? { principal: <><ClockAlert size={14} aria-hidden />{t.porRevisar.masParadaDias !== null ? `La más parada, hace ${plural(t.porRevisar.masParadaDias, 'día', 'días')}` : 'Calculadas, a la espera de revisión'}</>,
              apoyo: `Faltan datos en ${t.porRevisar.faltanDatos} · por calcular ${t.porRevisar.porCalcular}` }
            : { principal: <><CircleDashed size={14} aria-hidden />Los ejemplos no tienen estado</>, apoyo: 'Sale con las declaraciones reales' }} />
        <TarjetaCifra descripcion="Presentadas"
          cifra={t.presentadas ? <span className="renta-kpi-n">{t.presentadas.n}<small> de {t.presentadas.de}</small></span> : <span className="renta-kpi-n renta-kpi-sin">—</span>}
          avance={t.presentadas ? t.presentadas.pct : null}
          pie={t.presentadas
            ? { apoyo: t.presentadas.rectificadas ? `Incluye ${plural(t.presentadas.rectificadas, 'rectificada', 'rectificadas')}` : undefined }
            : { principal: <><CircleDashed size={14} aria-hidden />Los ejemplos no se presentan</>, apoyo: 'Sale con las declaraciones reales' }} />
      </section>

      {conFechas && puntos.length > 0 ? <Suspense fallback={null}><GraficoRitmo puntos={puntos} /></Suspense> : null}

      <div className="renta-herr">
        <PestanasEstado total={todas.length} porEstado={porEstado} activa={filtro} alElegir={elegir} />
      </div>

      <section className="renta-tarjeta-tabla">
        <table className="renta-tabla">
          <caption className="renta-solo-lector">Declaraciones de la renta {EJERCICIO_EJEMPLOS}: ejemplos inventados</caption>
          <thead>
            <tr>
              <th scope="col">Quién</th><th scope="col">Estado</th><th scope="col">Tributación</th>
              {conFechas ? <th scope="col">Último cálculo</th> : null}
              <th scope="col" className="renta-der">Resultado</th><th scope="col" className="renta-ir-col"><span className="renta-solo-lector">Abrir</span></th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 ? (
              <tr><td colSpan={conFechas ? 6 : 5} className="renta-vacio">
                {hayEstados ? 'Ninguna declaración en este estado.' : 'Los ejemplos inventados no tienen estado: aquí aparecerán las declaraciones reales según su estado.'}
              </td></tr>
            ) : filas.map((f) => {
              const s = f.resultadoCents === null ? null : sentido(f.resultadoCents)
              const calc = textoUltimoCalculo(f.calculadoAt)
              return (
                <tr key={f.id} tabIndex={0} className="renta-fila" onClick={() => alAbrir(f.id)} onKeyDown={(ev) => teclas(ev, f.id)}
                  aria-label={s && f.resultadoCents !== null ? `${nombres(f)}: ${ETIQUETA_SENTIDO[s]} ${euros(Math.abs(f.resultadoCents))}` : `${nombres(f)}: sin calcular`}>
                  <td data-et="Quién" className="renta-c-quien">
                    <div className="renta-quien-con"><span className="renta-ava-hueco"><Avatar nombres={f.quien} /></span>
                      <div className="renta-quien">
                        <button type="button" className="renta-enlace" onClick={(ev) => { ev.stopPropagation(); alAbrir(f.id) }}>{nombres(f)}</button>
                        <span className="renta-titulo">{f.subtitulo}</span>
                        {f.detalle ? <span className="renta-detalle">{f.detalle}</span> : null}
                      </div>
                    </div>
                  </td>
                  <td data-et="Estado" className="renta-c-estado">
                    {f.estado ? <ChipEstado estado={f.estado} /> : <span className="renta-etiqueta-ej"><FlaskConical size={12} aria-hidden />Ejemplo inventado</span>}
                  </td>
                  <td data-et="Tributación" className="renta-c-trib">{f.tributacion}</td>
                  {conFechas ? <td data-et="Último cálculo" className="renta-c-calc">{calc ?? '—'}</td> : null}
                  <td data-et="Resultado" className="renta-der renta-c-res">
                    {f.resultadoCents === null || s === null ? <span className="renta-sin-calcular">Sin calcular</span> : (
                      <><Importe cents={f.resultadoCents} talla="fila" /><span className="renta-que">{ETIQUETA_SENTIDO[s]}</span></>
                    )}
                  </td>
                  <td className="renta-ir-col renta-c-ir" aria-hidden><ChevronRight size={16} className="renta-ir" /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="renta-pie">
          <span>{plural(filas.length, 'declaración', 'declaraciones')}{filtro !== 'todas' ? ` de ${todas.length}` : ''} · lo que pide trabajo, primero</span>
          <span className="renta-atajos"><kbd>↑</kbd><kbd>↓</kbd> moverse · <kbd>Intro</kbd> abrir</span>
        </div>
      </section>
    </div>
  )
}
