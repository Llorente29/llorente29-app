// src/modules/conta/crm/embudos/clientes/ClientesNuevos.tsx
//
// EMB2 · La pestaña «Clientes nuevos» de Embudos (maqueta aprobada por Julio el 23/12): tablero, lista, actividades y
// calendario de los mismos, con buscador y filtros de un clic. El marco, las pestañas y los avisos son los de EmbudosPage.
// Con más de un embudo (el de Sumied y los copiados de Bitrix24) se elige cuál; los de Bitrix24 no se mueven desde aquí.
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react'
import { CalendarDays, Columns3, ExternalLink, List, ListTodo, Search, Users } from 'lucide-react'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import { diaCorto, venceElDia } from '@/modules/conta/crm/tareas/modelo'
import { cambiarTarea, crearTarea } from '@/modules/conta/crm/tareas/api'
import { aplicarPlantilla } from '@/modules/conta/crm/api'
import { comparar, type PasoEmbudo } from '../modelo'
import type { AbrirPersona } from '../piezas'
import type { Hacer } from '../PanelEmbudo'
import { BotonColumnas, BotonExcel } from '@/modules/conta/crm/listas/BotonesLista'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { useColumnas } from '@/modules/conta/crm/listas/useColumnas'
import { CLAVE_COLUMNAS_CLIENTES, COLUMNAS_CLIENTES, excelDeClientes } from './columnasClientes'
import { crear, DIAS_CERRADOS, quitar } from './api'
import CalendarioClientes from './CalendarioClientes'
import ListaClientes from './ListaClientes'
import { TableroPorPaso, TableroPorPlazo, type Eleccion } from './TableroClientes'
import VariasClientes from './VariasClientes'
import { APARTES, esDe, esPropio, eur, filtrarClientes, porLoSiguiente, todosClientes, type Aparte, type TarjetaCliente } from './modelo'
import type { AbrirCliente } from './piezas'
import { aTodas } from './varias'
import type { useClientes } from './useClientes'

type Vista = 'tablero' | 'lista' | 'actividades' | 'calendario'
const VISTAS = [['tablero', 'Tablero', Columns3], ['lista', 'Lista', List], ['actividades', 'Actividades', ListTodo], ['calendario', 'Calendario', CalendarDays]] as const
const CLAVE_VISTA = 'sumied.embudos.clientes.vista'
const vistaGuardada = (): Vista => { try { const v = window.localStorage.getItem(CLAVE_VISTA); return VISTAS.find(([k]) => k === v)?.[0] ?? 'tablero' } catch { return 'tablero' } }

export default function ClientesNuevos({ cuenta, yo, esAdmin, C, nombre, nombreDe, ocupado, hacer, abrir, alMover, moverVarias, personaVarias, escribirVarias, abrirPersona, elegirFuente, alNuevo, todos, verTodos, buscar }: {
  cuenta: string; yo: string | null; esAdmin: boolean; C: ReturnType<typeof useClientes>; nombre: string; nombreDe: (u: string | null) => string; ocupado: boolean; hacer: Hacer
  /** Abren su menú junto a lo que se pulsa; al acabar, avisan para soltar los elegidos. */
  moverVarias: (ts: TarjetaCliente[], ancla: HTMLElement, alAcabar: () => void) => void; escribirVarias: ((ts: TarjetaCliente[]) => void) | null; personaVarias: (ts: TarjetaCliente[], ancla: HTMLElement, alAcabar: () => void) => void
  abrir: AbrirCliente; alMover: (t: TarjetaCliente, a: PasoEmbudo) => void; abrirPersona: AbrirPersona; elegirFuente: (id: string) => void; alNuevo: () => void
  todos: boolean; verTodos: () => void; buscar: RefObject<HTMLInputElement | null>
}) {
  const [vista, setVista] = useState<Vista>(vistaGuardada)
  const [texto, setTexto] = useState('')
  const [aparte, setAparte] = useState<Aparte | null>(null)
  const { fuente, cols } = C
  const deBitrix = !!fuente?.deBitrix
  const vistos = useMemo(() => filtrarClientes(cols, { texto, aparte }, yo).map((c) => ({ ...c, tarjetas: [...c.tarjetas].sort(comparar('urgente')) as TarjetaCliente[] })), [cols, texto, aparte, yo])
  const lista = useMemo(() => todosClientes(vistos).sort(comparar('urgente')), [vistos])
  const todosEllos = useMemo(() => todosClientes(cols), [cols])
  const vivos = lista.filter((t) => !t.paso.cierre)
  const filtrado = !!texto.trim() || !!aparte
  const elegir = (v: Vista) => { setVista(v); try { window.localStorage.setItem(CLAVE_VISTA, v) } catch { /* sin almacén: solo se pierde el recuerdo */ } }

  /** A otro día: cambia la fecha de su próxima tarea; si no tiene ninguna, le crea una. */
  const alDia = (t: TarjetaCliente, dia: string | null) => {
    if (ocupado) return
    void hacer(async () => {
      const cuando = dia ? diaCorto(venceElDia(null, dia)) : null
      if (t.tarea?.id) {
        const { id, vence, titulo } = t.tarea
        await cambiarTarea(id, { vence_at: dia ? venceElDia(vence, dia) : null })
        return { texto: `${t.nombre}: «${titulo}», ${cuando ?? 'sin fecha'}.`, deshacer: async () => { await cambiarTarea(id, { vence_at: vence }); return `«${titulo}» vuelve a su fecha.` } }
      }
      const titulo = `Contactar con ${t.nombre}`
      const id = await crearTarea(cuenta, { titulo, registro_id: t.id, responsable_id: t.responsableId ?? yo ?? undefined, ...(dia && { vence_at: venceElDia(null, dia) }) })
      return { texto: `Tarea creada: «${titulo}», ${cuando ?? 'sin fecha'}.`, deshacer: async () => { await cambiarTarea(id, { estado: 'cancelada' }); return `«${titulo}» se ha cancelado.` } }
    })
  }
  // EMB3 · Varias a la vez. Solo cuentan las que se ven: nada se cambia fuera de la vista.
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set())
  const soltar = useCallback(() => setElegidos(new Set()), [])
  const elegidas = useMemo(() => lista.filter((t) => elegidos.has(t.id)), [lista, elegidos])
  // CRML1 · Las columnas de la lista y el Excel: lo elegido o, si no hay nada elegido, lo que se ve.
  const columnas = useColumnas(CLAVE_COLUMNAS_CLIENTES, COLUMNAS_CLIENTES)
  const aExcel = elegidas.length ? elegidas : lista
  const eleccion: Eleccion | null = deBitrix ? null : { elegidos, alElegir: (ids, poner) => setElegidos((s) => { const n = new Set(s); for (const id of ids) { if (poner) n.add(id); else n.delete(id) } return n }) }
  useEffect(() => {
    if (!elegidos.size) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"], .tl-menu')) soltar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [elegidos.size, soltar])
  const tareaVarias = async (titulo: string, dia: string | null) => {
    const ok = await hacer(async () => {
      const r = await aTodas(elegidas, (t) => crearTarea(cuenta, { titulo, registro_id: t.id, responsable_id: t.responsableId ?? yo ?? undefined, ...(dia && { vence_at: venceElDia(null, dia) }) }))
      return `${r.bien.length === 1 ? `Tarea creada: «${titulo}».` : `Creadas ${r.bien.length} tareas: «${titulo}».`}${r.resto}`
    })
    if (ok) soltar()
    return ok
  }
  const quitarVarias = () => void hacer(async () => {
    const r = await aTodas(elegidas, (t) => quitar(t.id))
    return `${r.bien.length === 1 ? `${r.bien[0].nombre} se ha quitado del tablero.` : `${r.bien.length} se han quitado del tablero.`}${r.resto}`
  }).then((ok) => { if (ok) soltar() })
  const altaRapida = (nombre: string) => hacer(async () => { await crear(cuenta, { titulo: nombre, responsable_id: yo }, fuente!.clave); return `${nombre} está en «${C.pasos[0]?.nombre}». Falta decir qué toca hacer con él.` })

  if (C.cargando && !C.error) return <p className="tar-gris">Cargando el embudo…</p>
  if (!fuente) {
    return C.error ? null : (
      <Vacio icono={Users} titulo="El tablero de clientes nuevos aún no está puesto">
        {esAdmin ? 'Crea sus pasos, de «Nuevos» a «Pagado». No cambia nada de lo que ya hay en el CRM.' : 'Lo pone un administrador del despacho.'}
        {esAdmin && <PonerTablero cuenta={cuenta} ocupado={ocupado} hacer={hacer} />}
      </Vacio>
    )
  }
  const hermanas = C.fuentes.filter((f) => !esPropio(f))
  const comun = { eleccion, titulo: nombre, yo, nombreDe, abrir, abrirPersona: deBitrix ? null : abrirPersona }
  return (
    <>
      <div className="tar-herramientas cln-herramientas">
        <div className="tar-formas" role="group" aria-label="Cómo verlo">
          {VISTAS.map(([k, n, I]) => <button key={k} type="button" aria-pressed={vista === k} onClick={() => elegir(k)}><I size={15} aria-hidden />{n}</button>)}
        </div>
        <label className="tar-buscar"><Search size={14} aria-hidden />
          <input ref={buscar} type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, teléfono o correo" aria-label={`Buscar en ${nombre}`} /></label>
        {APARTES.map((a) => {
          const n = todosEllos.filter((t) => esDe(a.clave, t, yo)).length
          return <button key={a.clave} type="button" className="tl-filtro" aria-pressed={aparte === a.clave} onClick={() => setAparte(aparte === a.clave ? null : a.clave)}>{a.nombre}<span className="tar-num" data-tono={n && a.clave === 'vencidas' ? 'falta' : undefined}>{n}</span></button>
        })}
        {!esPropio(fuente) && hermanas.length > 1 && (
          <select className="tar-select" aria-label="Qué embudo de clientes" value={fuente.id} onChange={(e) => { setTexto(''); setAparte(null); elegirFuente(e.target.value) }}>
            {hermanas.map((f) => <option key={f.id} value={f.id}>{f.deBitrix ? `${f.nombre} (Bitrix24)` : `${f.nombre} (Sumied)`}</option>)}
          </select>
        )}
        {vista === 'lista' && <BotonColumnas columnas={columnas} />}
        {(vista === 'lista' || vista === 'tablero') && <BotonExcel cuantas={aExcel.length} elegidas={elegidas.length > 0}
          alBajar={() => void hacer(() => sacarAExcel(excelDeClientes(nombre, aExcel, columnas.visibles, nombreDe), 'fila', 'filas'))} />}
        <span className="cln-resumen"><b>{vivos.length.toLocaleString('es-ES')}</b> {vivos.length === 1 ? 'abierto' : 'abiertos'}, <b>{eur(vivos.reduce((s, t) => s + t.importeCent, 0))}</b></span>
      </div>

      {deBitrix && (
        <div className="tar-aviso cln-bitrix" data-tono="accion"><span><ExternalLink size={14} aria-hidden /> Esto es una copia de Bitrix24, al día cada pocos minutos: el paso y los datos se cambian allí. Desde aquí puedes escribirles, apuntar notas y crear tareas.</span>
          {C.sinTablero && esAdmin && <PonerTablero cuenta={cuenta} ocupado={ocupado} hacer={hacer} />}</div>
      )}

      {!todosEllos.length && !deBitrix && <div className="tar-vacio"><p>{esPropio(fuente) ? `Aún no hay nadie en ${nombre}. Los creas tú, o los pasas desde otro embudo.` : 'Aún no hay nadie. Entran solos al escribirte por primera vez, o los creas tú.'}</p><button type="button" className="tar-boton" onClick={alNuevo}>Crear el primero</button></div>}
      {filtrado && !lista.length ? (
        <div className="tar-vacio"><p>Nadie en {nombre} con lo que has elegido.</p><button type="button" className="tar-boton" onClick={() => { setTexto(''); setAparte(null) }}>Quitar los filtros</button></div>
      ) : vista === 'tablero' ? <TableroPorPaso {...comun} cols={vistos} alMover={deBitrix ? null : alMover} alCrear={deBitrix || filtrado ? null : altaRapida} abrirCerrados={filtrado} />
        : vista === 'actividades' ? <TableroPorPlazo {...comun} cols={porLoSiguiente(vistos, new Date())} pasos={cols.map((c) => c.paso)} alDia={alDia} alMover={deBitrix ? null : alMover} />
          : vista === 'calendario' ? <CalendarioClientes cols={vistos} abrir={abrir} alDia={alDia} />
            : <ListaClientes {...comun} columnas={columnas.visibles} filas={lista} cols={cols} />}

      {(vista === 'tablero' || vista === 'lista') && <p className="emb-resumen"><span>{todos ? 'Se ven todos los cerrados.' : `De los cerrados se ven los últimos ${DIAS_CERRADOS} días.`}</span>{!todos && <button type="button" className="tar-enlace" onClick={verTodos}>Ver todos</button>}</p>}
      {elegidas.length > 0 && vista !== 'calendario' && <VariasClientes elegidas={elegidas} ocupado={ocupado} alMover={(x) => moverVarias(elegidas, x, soltar)} alPersona={(x) => personaVarias(elegidas, x, soltar)} alTarea={tareaVarias} alEscribir={escribirVarias && (() => escribirVarias(elegidas))} alQuitar={quitarVarias} alNada={soltar} />}
      {(vista === 'actividades' || vista === 'calendario') && <p className="emb-resumen"><span>Aquí salen los abiertos. Los que ya cerraron están en Tablero y en Lista.</span></p>}
    </>
  )
}

function PonerTablero({ cuenta, ocupado, hacer }: { cuenta: string; ocupado: boolean; hacer: Hacer }) {
  return <button type="button" className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { await aplicarPlantilla(cuenta, 'asesoria'); return 'Tablero puesto, de «Nuevos» a «Pagado». Ya puedes crear el primero.' })}>{ocupado ? 'Poniendo…' : 'Poner el tablero de Sumied'}</button>
}
