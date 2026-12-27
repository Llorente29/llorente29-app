// src/modules/conta/menu/MenuLaboral.tsx
//
// ASP1 (27/12) · El menú de Laboral: una línea de apartados y, debajo, los grupos en columnas de tres filas, sin iconos.
// Cambiar de apartado no cambia de pantalla: enseña otras funciones. La banda se pliega y lo recuerda; en una ventana
// estrecha se desplaza; en el móvil nace plegada y sale en una columna. Aquí solo se dibuja: qué hay está en menuLaboral.ts.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, Star } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { TEXTOS, type Pantalla } from './datosMenu'
import { apartadoDe, MENU_LABORAL, pantallaMirada, rutaDeFuncion, type FuncionLaboral, type GrupoLaboral } from './menuLaboral'
import { cifraCorta, cuentaDe, type Cuentas } from './modeloMenu'
import './menuLaboral.css'

const CLAVE_PLEGADA = 'sumied:laboral:banda'
const FAVORITAS = 'favoritas'
const APARTADOS = [...MENU_LABORAL.map((a) => ({ id: a.id, nombre: a.nombre })), { id: FAVORITAS, nombre: TEXTOS.favoritas }]
const leerPlegada = (): boolean => { try { return localStorage.getItem(CLAVE_PLEGADA) === 'plegada' } catch { return false } }

export function MenuLaboral({ visibles, camino, actual, clave, movil, cuentas, favoritas, marcar }: {
  /** Las pantallas de Laboral que salen en esta empresa. */
  visibles: readonly Pantalla[]
  /** La dirección que se mira, relativa a contabilidad. */
  camino: string
  /** La pantalla del menú que se mira, y la dirección de la navegación (para volver a su apartado). */
  actual: Pantalla | null
  clave: string
  movil: boolean
  cuentas: Cuentas
  favoritas: readonly string[]
  marcar: (p: Pantalla) => void
}) {
  const sinHacer = camino.startsWith(`${CONTA.rutas.laboral}/llega/`)
  const mirada = pantallaMirada(camino, actual)
  // El apartado elegido vale mientras no se vaya a otra pantalla: entonces, el de lo que se mira.
  const [elegido, setElegido] = useState<{ id: string; en: string } | null>(null)
  const apartado = elegido?.en === clave ? elegido.id : apartadoDe(camino, mirada) ?? MENU_LABORAL[0].id
  const [plegada, setPlegada] = useState(leerPlegada)
  const [abiertaEn, setAbiertaEn] = useState<string | null>(null)
  // Plegada, pulsar un apartado la abre solo hasta ir a otra pantalla: lo que se recuerda lo decide el botón de plegar.
  const abierta = abiertaEn === clave || (!movil && !plegada)
  const poner = (ver: boolean) => {
    setAbiertaEn(ver ? clave : null)
    if (movil) return
    setPlegada(!ver)
    try { localStorage.setItem(CLAVE_PLEGADA, ver ? 'abierta' : 'plegada') } catch { /* sin almacén: solo en memoria */ }
  }
  const elegir = (id: string) => {
    if (movil && abierta && id === apartado) { poner(false); return }
    setElegido({ id, en: clave })
    if (!abierta) setAbiertaEn(clave)
  }
  const conFlechas = (e: KeyboardEvent<HTMLDivElement>) => {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!paso || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const i = (APARTADOS.findIndex((a) => a.id === apartado) + paso + APARTADOS.length) % APARTADOS.length
    setElegido({ id: APARTADOS[i].id, en: clave })
    if (!abierta) setAbiertaEn(clave)
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i]?.focus()
  }

  // En una ventana estrecha, el apartado elegido se trae a la vista.
  const linea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    linea.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [apartado])

  const salen = new Set(visibles.map((p) => p.id))
  const suyas = favoritas.flatMap((id) => visibles.filter((p) => p.id === id))
  const grupos: readonly GrupoLaboral[] = apartado === FAVORITAS
    ? suyas.length ? [{ titulo: TEXTOS.apoyoFavoritas, funciones: suyas.map((p) => ({ nombre: p.nombre, pantalla: p })) }] : []
    : (MENU_LABORAL.find((a) => a.id === apartado)?.grupos ?? [])
      .map((g) => ({ ...g, funciones: g.funciones.filter((f) => !f.pantalla || salen.has(f.pantalla.id)) }))
      .filter((g) => g.funciones.length > 0)

  const funcion = (f: FuncionLaboral) => {
    const marcada = f.pantalla ? f.pantalla.id === mirada : camino === rutaDeFuncion(f)
    const n = f.pantalla ? cuentaDe(f.pantalla, cuentas) : 0
    return (
      <li key={f.pantalla?.id ?? f.llega}>
        <Link to={rutaConta(rutaDeFuncion(f))} state={f.pantalla ? { pantalla: f.pantalla.id } : undefined} aria-current={marcada ? 'page' : undefined}
          data-falta={f.pantalla ? undefined : true} title={f.pantalla ? undefined : TEXTOS.todaviaNo} data-prueba={`lab-ir-${f.pantalla?.id ?? f.llega}`}
          onClick={() => setAbiertaEn(null)}>
          {f.nombre}
          {!f.pantalla && <span className="m-oculto">, {TEXTOS.todaviaNo}</span>}
          {n > 0 && <b className="lm-cuantas" data-prueba="menu-cuantas"><span aria-hidden="true">{cifraCorta(n)}</span><span className="m-oculto">, {n.toLocaleString('es-ES')} {TEXTOS.pendientes}</span></b>}
        </Link>
      </li>
    )
  }

  const esFavorita = actual ? favoritas.includes(actual.id) : false
  return (
    <nav className="lm" data-movil={movil || undefined} aria-label="Laboral" data-prueba="menu-laboral">
      <div className="lm-linea">
        <div className="lm-apartados" ref={linea} role="tablist" aria-label="Apartados de Laboral" onKeyDown={conFlechas}>
          {APARTADOS.map((a) => (
            <button key={a.id} type="button" role="tab" id={`lm-${a.id}`} aria-selected={a.id === apartado} aria-controls={abierta ? 'lm-banda' : undefined}
              tabIndex={a.id === apartado ? 0 : -1} data-favoritas={a.id === FAVORITAS || undefined} onClick={() => elegir(a.id)}>{a.nombre}</button>
          ))}
        </div>
        {actual && !sinHacer && camino === actual.ruta.split('?')[0] && (
          <button type="button" className="lm-boton" aria-pressed={esFavorita} aria-label={esFavorita ? TEXTOS.quitar : TEXTOS.anadir} title={esFavorita ? TEXTOS.quitar : TEXTOS.anadir} onClick={() => marcar(actual)}>
            <Star size={16} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="lm-boton" aria-expanded={abierta} aria-label={abierta ? TEXTOS.plegar : TEXTOS.desplegar} title={abierta ? TEXTOS.plegar : TEXTOS.desplegar} onClick={() => poner(!abierta)}>
          {abierta ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
      </div>
      {abierta && (
        <div className="lm-banda" id="lm-banda" role="tabpanel" aria-labelledby={`lm-${apartado}`}>
          {grupos.map((g) => (
            <section key={g.titulo}>
              <h3>{g.titulo}</h3>
              <ul>{g.funciones.map(funcion)}</ul>
            </section>
          ))}
          {grupos.length === 0 && <p>{TEXTOS.sinFavoritas}</p>}
        </div>
      )}
    </nav>
  )
}
