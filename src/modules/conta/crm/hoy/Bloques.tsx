// src/modules/conta/crm/hoy/Bloques.tsx
//
// HOY2 · Lo de la derecha de Hoy: un bloque por lo que lleva quien entra, lo principal primero (secciones.ts › bloquesDe). Cada uno lee lo suyo
// cuando la lista ya está pintada, y si falla lo dice él solo. Solo salen datos que Sumied tiene de verdad.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { usePorRevisar } from '@/modules/conta/menu/usePorRevisar'
import { rutaBandeja } from '@/config/navegacion'
import { leerCitas } from '@/modules/conta/crm/embudos/clientes/api'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { Responsabilidad } from '@/modules/conta/crm/equipo/papeles'
import { diaMadrid } from '@/modules/conta/crm/tareas/modelo'
import { leerBaseFiscal } from '@/modules/conta/crm/hoy/api'
import type { FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import { plazosPorModelo, type Bloque } from '@/modules/conta/crm/hoy/secciones'

const RATO = { staleTime: 600_000, refetchOnWindowFocus: false, retry: false } as const
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
const n = (x: number) => x.toLocaleString('es-ES')

interface Parados {
  filas: FilaHoy[]; total: number; error: string | null; cargando: boolean
  mas: () => void; reintentar: () => void; pintar: (f: FilaHoy) => ReactNode
}

export function Bloques({ cuenta, yo, de, lleva, listo, errorPapeles, bloques, ahora, persona, parados }: {
  cuenta: string; yo: string | null
  /** 'yo', 'todos' o el usuario al que mira dirección. */
  de: string
  lleva: readonly Responsabilidad[]; listo: boolean; errorPapeles: boolean; bloques: readonly Bloque[]
  ahora: Date; persona: (u: string | null | undefined) => PersonaEquipo | null; parados: Parados
}) {
  if (!listo) return <aside className="hoy-der" aria-label="Lo que llevas" aria-busy />
  // Dirección ve los plazos de todo el despacho; los demás, los de sus clientes.
  const para = de === 'todos' || (de === 'yo' && lleva.includes('direccion')) ? null : de === 'yo' ? yo : de
  return (
    <aside className="hoy-der" aria-label="Lo que llevas">
      {errorPapeles && <p className="hoy-falla" role="alert">No se ha podido leer lo que llevas en el despacho. Aquí falta lo tuyo; la lista de la izquierda sí está.</p>}
      {bloques.map((b) => {
        if (b === 'plazos') return <Plazos key={b} cuenta={cuenta} para={para} ahora={ahora} />
        if (b === 'revisar') return <PorRevisar key={b} cuenta={cuenta} />
        if (b === 'citas') return <Citas key={b} cuenta={cuenta} de={de === 'yo' ? yo : de} ahora={ahora} persona={persona} />
        return <SinPaso key={b} {...parados} />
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
