// src/modules/conta/crm/hoy/Paneles.tsx
//
// HOY4 · Las tablas de al lado de «Hoy»: el equipo, los cobros del mes y los agentes. Cada una lee lo suyo y, si falla, lo dice ella sola.
// BORRADOR: conta_hoy_cobros_mes y conta_hoy_agentes están por hacer en la base.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rpc } from '@/modules/conta/services/bd'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { AVATARES } from '@/modules/conta/crm/agentes/caras'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { fechaDeFila } from '@/modules/conta/crm/tareas/modelo'
import { loQueViene } from '@/modules/conta/crm/hoy/secciones'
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
    <Panel titulo="Equipo" boton="Repartir" alPulsar={() => alElegir('nadie')}>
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

interface MesCobro { mes: string; cargos: number; cobrado: number; en_camino: number; devuelto: number }
export function CobrosMes({ cuenta }: { cuenta: string }) {
  const ir = useNavigate()
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-cobros-mes'], queryFn: () => rpc<MesCobro[]>('conta_hoy_cobros_mes', { p_cuenta: cuenta }) })
  return (
    <Panel titulo="Cobros" boton="Abrir" alPulsar={() => ir('/conta/cobros')}>
      {q.isPending && <Nota>Leyendo…</Nota>}{q.isError && <Nota>No se han podido leer los cobros.</Nota>}
      {q.data && <table className="hp-tabla hp-cobros">
        <thead><tr><th scope="col">Mes</th><th scope="col">Cobrado</th><th scope="col">En camino</th><th scope="col">Devuelto</th><th scope="col">Total</th></tr></thead>
        <tbody>{q.data.map((m) => <tr key={m.mes}><th scope="row">{m.mes} <small>{n(m.cargos)}</small></th><td data-cero={!m.cobrado}>{eur(m.cobrado)}</td><td data-cero={!m.en_camino}>{eur(m.en_camino)}</td><td data-cero={!m.devuelto} data-mal={m.devuelto > 0}>{eur(m.devuelto)}</td><td><b>{eur(m.cobrado + m.en_camino + m.devuelto)}</b></td></tr>)}</tbody>
      </table>}
    </Panel>
  )
}

interface TrabajoAgente { agente: string; nombre: string; que: string; cuantas: number; boton: string; ruta: string }
export function Agentes({ cuenta }: { cuenta: string }) {
  const ir = useNavigate()
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-agentes'], queryFn: () => rpc<TrabajoAgente[]>('conta_hoy_agentes', { p_cuenta: cuenta }) })
  return (
    <Panel titulo="Agentes" boton="Preguntar" alPulsar={() => ir('/conta/crm/agentes')}>
      {q.isPending && <Nota>Leyendo…</Nota>}{q.isError && <Nota>No se ha podido leer lo de los agentes.</Nota>}
      {q.data && <table className="hp-tabla hp-agentes">
        <thead><tr><th scope="col">Agente</th><th scope="col">Preparado</th><th scope="col">Cuántas</th><th scope="col"><span className="sr-only">Abrir</span></th></tr></thead>
        <tbody>{q.data.map((a) => <tr key={a.agente}><th scope="row"><span><img src={AVATARES[a.agente]} alt="" width={22} height={22} />{a.nombre}</span></th><td>{a.que}</td><td><b>{n(a.cuantas)}</b></td><td><button type="button" className="hp-ir" onClick={() => ir(a.ruta)}>{a.boton}</button></td></tr>)}</tbody>
      </table>}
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
