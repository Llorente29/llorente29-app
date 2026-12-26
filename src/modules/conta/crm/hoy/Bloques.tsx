// src/modules/conta/crm/hoy/Bloques.tsx
//
// HOY2 · Lo de la derecha de Hoy: un bloque por lo que lleva quien entra, lo principal primero (secciones.ts › bloquesDe). Cada uno lee lo suyo
// cuando la lista ya está pintada, y si falla lo dice él solo. Solo salen datos que Sumied tiene de verdad.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { usePorRevisar } from '@/modules/conta/menu/usePorRevisar'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { rutaBandeja } from '@/config/navegacion'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { leerParteCobros } from '@/modules/conta/crm/agentes/parteCobrosDatos'
import { leerCitas } from '@/modules/conta/crm/embudos/clientes/api'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { Responsabilidad } from '@/modules/conta/crm/equipo/papeles'
import { diaMadrid, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { leerBaseFiscal } from '@/modules/conta/crm/hoy/api'
import { dias, euros, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import { loQueViene, plazosPorModelo, porPersona, type Bloque } from '@/modules/conta/crm/hoy/secciones'

const RATO = { staleTime: 600_000, refetchOnWindowFocus: false, retry: false } as const
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
const n = (x: number) => x.toLocaleString('es-ES')

interface Parados {
  filas: FilaHoy[]; total: number; error: string | null; cargando: boolean
  mas: () => void; reintentar: () => void; pintar: (f: FilaHoy) => ReactNode
}
interface Datos { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[] }

export function Bloques({ cuenta, yo, de, lleva, listo, errorPapeles, bloques, tareas, mensajes, elegido, ahora, persona, verPersona, parados }: Datos & {
  cuenta: string; yo: string | null
  /** 'yo', 'todos' o el usuario al que mira dirección. */
  de: string
  lleva: readonly Responsabilidad[]; listo: boolean; errorPapeles: boolean; bloques: readonly Bloque[]; elegido: Datos
  ahora: Date; persona: (u: string | null | undefined) => PersonaEquipo | null; verPersona: (u: string) => void; parados: Parados
}) {
  if (!listo) return <aside className="hoy-der" aria-label="Lo que llevas" aria-busy />
  // Dirección ve los plazos de todo el despacho; los demás, los de sus clientes.
  const para = de === 'todos' || (de === 'yo' && lleva.includes('direccion')) ? null : de === 'yo' ? yo : de
  return (
    <aside className="hoy-der" aria-label="Lo que llevas">
      {errorPapeles && <p className="hoy-falla" role="alert">No se ha podido leer lo que llevas en el despacho. Aquí falta lo tuyo; la lista de la izquierda sí está.</p>}
      {bloques.map((b) => {
        if (b === 'equipo') return <ComoVa key={b} tareas={tareas} mensajes={mensajes} ahora={ahora} persona={persona} verPersona={verPersona} />
        if (b === 'plazos') return <Plazos key={b} cuenta={cuenta} para={para} ahora={ahora} />
        if (b === 'revisar') return <PorRevisar key={b} cuenta={cuenta} />
        if (b === 'citas') return <Citas key={b} cuenta={cuenta} de={de === 'yo' ? yo : de} ahora={ahora} persona={persona} />
        if (b === 'cobros') return <Cobros key={b} cuenta={cuenta} />
        if (b === 'parados') return <SinPaso key={b} {...parados} />
        return <Semana key={b} tareas={elegido.tareas} ahora={ahora} />
      })}
      {!errorPapeles && lleva.length === 0 && <p className="hoy-nota">Aún nadie ha puesto qué llevas en el despacho. Se pone en Equipo, en tu ficha, y aquí saldrá lo tuyo.</p>}
    </aside>
  )
}

function Caja({ titulo, children, pie }: { titulo: string; children: ReactNode; pie?: ReactNode }) {
  return <section className="hoy-caja hoy-bloque" aria-label={titulo}><h2>{titulo}</h2>{children}{pie && <div className="hoy-bloque-pie">{pie}</div>}</section>
}
const Espera = () => <p className="hoy-nota" role="status">Leyendo…</p>
function Fallo({ que, error, otra }: { que: string; error: string; otra?: () => void }) {
  return <p className="hoy-nota" role="alert">No se ha podido leer {que}: {error.replace(/^conta_\w+: /, '').replace(/\.*$/, '.')}{otra && <button type="button" className="hoy-enlace" onClick={otra}>Volver a intentarlo</button>}</p>
}

function ComoVa({ tareas, mensajes, ahora, persona, verPersona }: Datos & { ahora: Date; persona: (u: string) => PersonaEquipo | null; verPersona: (u: string) => void }) {
  const ir = useNavigate()
  const { personas, sinNadie } = porPersona({ tareas, mensajes }, ahora)
  return (
    <Caja titulo="Cómo va el equipo" pie={(sinNadie.tareas > 0 || sinNadie.mensajes > 0) && <>
      {sinNadie.tareas > 0 && <div className="hoy-suelto"><span>{n(sinNadie.tareas)} {sinNadie.tareas === 1 ? 'tarea' : 'tareas'} sin responsable</span><button type="button" className="hoy-boton" onClick={() => ir('/conta/crm/tareas?vista=sin_asignar')}>Repartir</button></div>}
      {sinNadie.mensajes > 0 && <div className="hoy-suelto"><span>{n(sinNadie.mensajes)} {sinNadie.mensajes === 1 ? 'mensaje' : 'mensajes'} sin responsable</span><button type="button" className="hoy-boton" onClick={() => ir('/conta/crm')}>Ver</button></div>}
    </>}>
      {personas.length === 0 ? <p className="hoy-nota">Nadie tiene nada pendiente.</p> : (
        <table className="hoy-tabla">
          <thead><tr><th scope="col">Persona</th><th scope="col">Hoy</th><th scope="col">Atrasado</th><th scope="col">Más antiguo</th></tr></thead>
          <tbody>{personas.map((p) => (
            <tr key={p.usuario}>
              <td><button type="button" className="hoy-enlace" onClick={() => verPersona(p.usuario)}>{persona(p.usuario)?.nombre ?? 'Alguien que ya no está'}</button></td>
              <td>{n(p.hoy)}</td><td data-mal={p.atrasado > 0}>{n(p.atrasado)}</td><td>{p.atrasado ? dias(p.masAntiguo) : ''}</td>
            </tr>))}
            {sinNadie.hoy + sinNadie.atrasado > 0 && <tr><td>Sin responsable</td><td>{n(sinNadie.hoy)}</td><td data-mal={sinNadie.atrasado > 0}>{n(sinNadie.atrasado)}</td><td></td></tr>}</tbody>
          <tfoot><tr><th scope="row">Todo el despacho</th><td>{n(personas.reduce((t, p) => t + p.hoy, sinNadie.hoy))}</td><td>{n(personas.reduce((t, p) => t + p.atrasado, sinNadie.atrasado))}</td><td></td></tr></tfoot>
        </table>)}
    </Caja>
  )
}

function Plazos({ cuenta, para, ahora }: { cuenta: string; para: string | null; ahora: Date }) {
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-plazos'], queryFn: () => leerBaseFiscal(cuenta) })
  const hoy = diaMadrid(ahora)
  const filas = q.data ? plazosPorModelo(q.data, para) : []
  return (
    <Caja titulo={para === null ? 'Modelos por presentar' : 'Lo que vence en tus clientes'}>
      {q.isPending && <Espera />}
      {q.isError && <Fallo que="los modelos" error={q.error.message} otra={() => void q.refetch()} />}
      {q.data && filas.length === 0 && (
        // Sin ningún modelo apuntado en ninguna ficha no hay nada que vencer: eso no es «nada pendiente», es «no se sabe» (26/12: 3.299 clientes, 0 con modelos).
        q.data.modelos.length === 0 && q.data.sin_modelos.length > 0 && (para === null || q.data.clientes > 0)
          ? <p className="hoy-nota">{para === null
              ? `No se puede saber qué modelos vencen: ninguno de los ${n(q.data.sin_modelos.length)} clientes de las fichas tiene sus modelos apuntados.`
              : 'No se puede saber qué vence en tus clientes: ninguno tiene sus modelos apuntados.'}</p>
          : <p className="hoy-nota">{para === null ? 'No hay ningún modelo pendiente cerca.' : 'Ningún cliente tuyo de Fiscal tiene un modelo pendiente cerca.'}</p>)}
      {filas.length > 0 && (
        <table className="hoy-tabla">
          <thead><tr><th scope="col">Modelo</th><th scope="col">Límite</th><th scope="col">Preparados</th></tr></thead>
          <tbody>{filas.map((p) => <tr key={p.clave}><td>{p.modelo}</td><td data-mal={p.limite < hoy}>{ddmm(p.limite)}{p.limite < hoy ? ' · pasado' : ''}</td><td>{n(p.preparados)} de {n(p.pendientes)}</td></tr>)}</tbody>
        </table>)}
    </Caja>
  )
}

function PorRevisar({ cuenta }: { cuenta: string }) {
  const ir = useNavigate()
  const { empresas } = useEmpresas()
  const total = usePorRevisar(cuenta, empresas)
  return (
    <Caja titulo="Por revisar">
      <div className="hoy-suelto">
        <span>{total === null ? 'Lo que Sumied ha preparado y espera tu sí.' : total === 0 ? 'No hay nada esperando tu sí.' : <><b className="hoy-cifra">{n(total)}</b> {total === 1 ? 'propuesta espera' : 'propuestas esperan'} tu sí, de todos los clientes.</>}</span>
        <button type="button" className="hoy-boton" onClick={() => ir(rutaBandeja())}>Ir a Revisar</button>
      </div>
    </Caja>
  )
}

function Citas({ cuenta, de, ahora, persona }: { cuenta: string; de: string | null; ahora: Date; persona: (u: string) => PersonaEquipo | null }) {
  const dia = diaMadrid(ahora)
  // Un día de margen por cada lado y se queda lo de hoy en Madrid.
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-citas', dia], queryFn: () => leerCitas(cuenta, new Date(Date.parse(`${dia}T00:00:00Z`) - 86_400_000).toISOString(), new Date(Date.parse(`${dia}T00:00:00Z`) + 2 * 86_400_000).toISOString()) })
  const citas = (q.data ?? []).filter((c) => !c.anulada_at && diaMadrid(new Date(c.desde)) === dia && (de === 'todos' || c.user_id === de)).sort((a, b) => a.desde.localeCompare(b.desde))
  return (
    <Caja titulo="Citas de hoy">
      {q.isPending && <Espera />}
      {q.isError && <Fallo que="las citas" error={q.error.message} otra={() => void q.refetch()} />}
      {q.data && citas.length === 0 && <p className="hoy-nota">Hoy no hay ninguna.</p>}
      {citas.length > 0 && <ul className="hoy-datos">{citas.map((c) => <li key={c.id}><span>{c.titulo}{de === 'todos' ? ` · ${persona(c.user_id)?.nombre ?? 'sin nombre en el equipo'}` : ''}</span><b>{hora(c.desde)}</b></li>)}</ul>}
    </Caja>
  )
}

function Cobros({ cuenta }: { cuenta: string }) {
  const ir = useNavigate()
  const hoy = hoyEnMadrid()
  // Con su propia clave: Clara lee el suyo al abrirla, para no aprobar con datos de antes.
  const q = useQuery({ ...RATO, queryKey: ['crm', cuenta, 'hoy-cobros', hoy], queryFn: () => leerParteCobros(cuenta, hoy) })
  const partes = (q.data?.empresas ?? []).flatMap((e) => (e.parte ? [e.parte] : []))
  const suma = (f: (p: (typeof partes)[number]) => number) => partes.reduce((s, p) => s + f(p), 0)
  const mal = (q.data?.empresas ?? []).filter((e) => e.error)
  const lineas: [string, string][] = [
    ['Ingresos del banco por confirmar', n(suma((p) => p.ingresos.length))],
    ['Avisos que tocan hoy', n(suma((p) => p.avisos.length))],
    ['Clientes que necesitan a una persona', n(suma((p) => p.personas.length))],
    [`Lo que os deben ${n(suma((p) => p.deben))} clientes`, euros(suma((p) => p.debenCent) / 100)],
  ]
  return (
    <Caja titulo="Cobros" pie={partes.length > 0 && <div className="hoy-suelto"><span>Clara lo tiene preparado; tú lo apruebas.</span><button type="button" className="hoy-boton" onClick={() => ir('/conta/crm/agentes')}>Ver y aprobar</button></div>}>
      {q.isPending && <Espera />}
      {q.isError && <Fallo que="los cobros" error={q.error.message} otra={() => void q.refetch()} />}
      {q.data && q.data.empresas.length === 0 && <p className="hoy-nota">No hay ninguna empresa con recibos que cobrar.</p>}
      {partes.length > 0 && <ul className="hoy-datos">{lineas.map(([que, cuanto]) => <li key={que}><span>{que}</span><b>{cuanto}</b></li>)}</ul>}
      {mal.map((e) => <Fallo key={e.id} que={`lo de ${e.nombre}`} error={e.error!} />)}
    </Caja>
  )
}

function Semana({ tareas, ahora }: { tareas: readonly TareaFila[]; ahora: Date }) {
  const ir = useNavigate()
  const filas = loQueViene(tareas, ahora)
  return (
    <Caja titulo="Los próximos siete días" pie={filas.length > 6 && <button type="button" className="hoy-enlace" onClick={() => ir('/conta/crm/tareas')}>Ver las {n(filas.length)} en Tareas</button>}>
      {filas.length === 0 ? <p className="hoy-nota">No hay ninguna tarea con fecha.</p>
        : <ul className="hoy-datos">{filas.slice(0, 6).map((t) => <li key={t.id}><button type="button" className="hoy-enlace" onClick={() => ir(`/conta/crm/tareas?tarea=${t.id}`)}>{t.titulo}</button><b>{ddmm(diaMadrid(new Date(t.vence_at!)))}</b></li>)}</ul>}
    </Caja>
  )
}

function SinPaso({ filas, total, error, cargando, mas, reintentar, pintar }: Parados) {
  return (
    <Caja titulo={`Sin siguiente paso${total ? ` · ${n(total)}` : ''}`} pie={total > filas.length && !error && (
      <button type="button" className="hoy-enlace" disabled={cargando} onClick={mas}>{cargando ? 'Cargando…' : `Ver más · quedan ${n(total - filas.length)}`}</button>)}>
      {error && <Fallo que="las fichas paradas" error={error} otra={reintentar} />}
      {!error && total === 0 && (cargando ? <Espera /> : <p className="hoy-nota">Todas las fichas tienen su siguiente paso.</p>)}
      {filas.length > 0 && <ul className="hoy-lista hoy-lista-corta">{filas.map(pintar)}</ul>}
    </Caja>
  )
}
