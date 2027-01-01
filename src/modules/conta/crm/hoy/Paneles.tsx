// src/modules/conta/crm/hoy/Paneles.tsx
//
// HOY4 · Las tablas de al lado de «Hoy»: el equipo, los cobros del mes y los agentes. Cada una lee lo suyo y, si falla, lo dice ella sola.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { leerCaras } from '@/modules/conta/crm/agentes/api'
import { carasDe } from '@/modules/conta/crm/agentes/caras'
import { diaMadrid, fechaDeFila, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { contarDevueltos, contarPropuestas, leerCargos } from '@/modules/conta/crm/hoy/api'
import { mesesDeCobro, trabajoDeAgentes } from '@/modules/conta/crm/hoy/paneles'
import { loQueViene } from '@/modules/conta/crm/hoy/secciones'
import type { Notificacion } from '@/modules/conta/notificaciones/modelo'
import { CLASES, type CargaPersona } from '@/modules/conta/crm/hoy/pendiente'

const RATO = { staleTime: 600_000, refetchOnWindowFocus: false, retry: false } as const
const n = (x: number) => x.toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)
const eur = (cent: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' } as Intl.NumberFormatOptions).format(cent / 100)

function Panel({ titulo, boton, alPulsar, children }: { titulo: string; boton?: string; alPulsar?: () => void; children: ReactNode }) {
  return <section className="hp" aria-label={titulo}><header><h2>{titulo}</h2>{boton && <button type="button" className="hp-ir" onClick={alPulsar}>{boton}</button>}</header>{children}</section>
}
const Nota = ({ children }: { children: ReactNode }) => <p className="hp-nota">{children}</p>

export function Equipo({ cargas, persona, elegida, alElegir }: { cargas: readonly CargaPersona[]; persona: (u: string) => PersonaEquipo | null; elegida: string | null; alElegir: (u: string) => void }) {
  const suma = (k: 'notificacion' | 'mensaje' | 'tarea' | 'total') => cargas.reduce((s, c) => s + c[k], 0)
  return (
    <Panel titulo="Equipo" boton={cargas.some((c) => !c.usuario) ? 'Repartir' : undefined} alPulsar={() => alElegir('nadie')}>
      <table className="hp-tabla">
        <thead><tr><th scope="col">Persona</th>{CLASES.map((c) => <th key={c.clave} scope="col">{c.corto}</th>)}<th scope="col">Para hoy</th></tr></thead>
        <tbody>{cargas.map((c) => {
          const p = c.usuario ? persona(c.usuario) : null, clave = c.usuario ?? 'nadie'
          return (
            <tr key={clave} data-sin={!c.usuario} data-elegida={elegida === clave}>
              <th scope="row"><button type="button" onClick={() => alElegir(clave)}>{c.usuario ? <Cara persona={p} nombre={p?.nombre} tam={22} titulo={false} /> : <span className="hp-hueco" aria-hidden />}<span>{c.usuario ? p?.nombre ?? 'Alguien que ya no está' : 'Sin responsable'}</span></button></th>
              {CLASES.map((k) => <td key={k.clave} data-cero={!c[k.clave]}>{n(c[k.clave])}</td>)}<td><b>{n(c.total)}</b></td>
            </tr>)
        })}</tbody>
        <tfoot><tr><th scope="row">Total</th>{CLASES.map((k) => <td key={k.clave}>{n(suma(k.clave))}</td>)}<td>{n(suma('total'))}</td></tr></tfoot>
      </table>
    </Panel>
  )
}

export function CobrosMes({ cuenta, ahora }: { cuenta: string; ahora: Date }) {
  const ir = useNavigate(), hoy = diaMadrid(ahora)
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-cargos', hoy.slice(0, 7)], queryFn: () => leerCargos(cuenta, hoy) })
  return (
    <Panel titulo="Cobros" boton="Abrir" alPulsar={() => ir(rutaConta(CONTA.rutas.recibosCobros))}>
      {q.isPending && <Nota>Leyendo…</Nota>}{q.isError && <Nota>No se han podido leer los cobros.</Nota>}
      {q.data && <table className="hp-tabla hp-cobros">
        <thead><tr><th scope="col">Mes y cargos</th><th scope="col">Cobrado</th><th scope="col">En camino</th><th scope="col">Devuelto</th><th scope="col">Total</th></tr></thead>
        <tbody>{mesesDeCobro(q.data, hoy).map((m) => <tr key={m.mes}><th scope="row">{m.nombre} <small>{n(m.cargos)}</small></th><td data-cero={!m.cobrado}>{eur(m.cobrado)}</td><td data-cero={!m.en_camino}>{eur(m.en_camino)}</td><td data-cero={!m.devuelto} data-mal={m.devuelto > 0}>{eur(m.devuelto)}</td><td><b>{eur(m.total)}</b></td></tr>)}</tbody>
      </table>}
    </Panel>
  )
}

/** `quien`: null, todo el despacho. `conCobros`: dirección y quien lleva los cobros. */
export function Agentes({ cuenta, quien, conCobros, notificaciones, tareas, ahora }: {
  cuenta: string; quien: string | null; conCobros: boolean; notificaciones: readonly Notificacion[] | undefined; tareas: readonly TareaFila[] | undefined; ahora: Date
}) {
  const ir = useNavigate(), mes = diaMadrid(ahora).slice(0, 7)
  const propuestas = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-propuestas', quien], queryFn: () => contarPropuestas(cuenta, quien) })
  const devueltos = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-devueltos', mes], enabled: conCobros, queryFn: () => contarDevueltos(cuenta, mes) })
  // La misma lectura que la pantalla de los agentes; si falla, salen con la cara de la casa.
  const caras = carasDe(useQuery({ ...RATO, queryKey: ['agentes-caras', cuenta], queryFn: () => leerCaras(cuenta) }).data?.caras)
  const filas = trabajoDeAgentes({ notificaciones, tareas, propuestas: propuestas.data, devueltos: conCobros ? devueltos.data : null, quien })
  const leyendo = propuestas.isPending || (conCobros && devueltos.isPending), mal = propuestas.isError || (conCobros && devueltos.isError)
  const abrir = (f: (typeof filas)[number]) => ir(f.ruta === 'agentes' ? `/conta/crm/agentes?agente=${f.agente}` : f.ruta === 'cobros' ? rutaConta(CONTA.rutas.recibosCobros) : rutaConta('notificaciones'))
  return (
    <Panel titulo="Agentes" boton="Preguntar" alPulsar={() => ir('/conta/crm/agentes')}>
      {filas.length > 0 && <table className="hp-tabla hp-agentes">
        <thead><tr><th scope="col">Agente</th><th scope="col">Preparado</th><th scope="col">Cuántas</th><th scope="col"><span className="sr-only">Abrir</span></th></tr></thead>
        <tbody>{filas.map((a) => <tr key={a.agente}><th scope="row"><span><img src={caras[a.agente].imagen} alt="" width={22} height={22} />{caras[a.agente].nombre}</span></th><td title={a.que}>{a.que}</td><td><b>{n(a.cuantas)}</b></td><td><button type="button" className="hp-ir" aria-label={`${a.boton}: ${a.que}`} onClick={() => abrir(a)}>{a.boton}</button></td></tr>)}</tbody>
      </table>}
      {mal ? <Nota>No se ha podido leer todo lo de los agentes.</Nota> : leyendo ? <Nota>Leyendo…</Nota> : filas.length === 0 && <Nota>Nada preparado.</Nota>}
    </Panel>
  )
}

export function Proximos({ tareas, ahora }: { tareas: readonly TareaFila[]; ahora: Date }) {
  const ir = useNavigate(), filas = loQueViene(tareas, ahora)
  return (
    <Panel titulo="Próximos 7 días" boton="Abrir" alPulsar={() => ir('/conta/crm/tareas')}>
      {filas.length === 0 ? <Nota>Sin tareas con fecha.</Nota> : <table className="hp-tabla hp-proximos">
        <thead><tr><th scope="col">Tarea</th><th scope="col">Cliente</th><th scope="col">Vence</th></tr></thead>
        <tbody>{filas.slice(0, 8).map((t) => <tr key={t.id}><th scope="row"><button type="button" onClick={() => ir(`/conta/crm/tareas?tarea=${t.id}`)}><span>{t.titulo}</span></button></th><td>{t.registro_titulo}</td><td>{fechaDeFila(t.vence_at, ahora)}</td></tr>)}</tbody>
      </table>}
    </Panel>
  )
}
