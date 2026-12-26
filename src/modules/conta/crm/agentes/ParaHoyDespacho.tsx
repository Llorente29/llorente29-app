// src/modules/conta/crm/agentes/ParaHoyDespacho.tsx
//
// NOR1 · El parte de la mañana de Nora: una fila por agente con lo que tiene para hoy, y un botón que abre al que toca. Lee los mismos partes
// que ellos (con su misma clave: al abrir a uno no se vuelve a leer) y no gasta IA. Si uno falla, los demás salen igual.
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Cara } from '@/modules/conta/crm/agentes/caras'
import { leerParteClientes } from '@/modules/conta/crm/agentes/parteClientesDatos'
import { leerParteCobros } from '@/modules/conta/crm/agentes/parteCobrosDatos'
import { repartir, resumenClientes, resumenCobros, resumenFiscal, resumenTramites, type Punto, type Resumen } from '@/modules/conta/crm/agentes/parteDespacho'
import { leerParteFiscal } from '@/modules/conta/crm/agentes/parteFiscalDatos'
import { leerParteTramites } from '@/modules/conta/crm/agentes/parteTramitesDatos'
import type { Modos } from '@/modules/conta/crm/agentes/trabajos'
import type { IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'

const una = { staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false } as const
const lista = (ps: Punto[]) => ps.map((p) => p.texto).join(', ')

export function ParaHoyDespacho({ cuenta, nombre, caras, modos, abrir }: { cuenta: string; nombre: string; caras: Record<IdAgente, Cara>; modos: Modos; abrir: (a: IdAgente) => void }) {
  const hoy = hoyEnMadrid()
  const cobros = useQuery({ ...una, queryKey: ['agentes-parte-cobros', cuenta, hoy], queryFn: () => leerParteCobros(cuenta, hoy) })
  const clientes = useQuery({ ...una, queryKey: ['agentes-parte-clientes', cuenta, hoy], queryFn: () => leerParteClientes(cuenta) })
  const tramites = useQuery({ ...una, queryKey: ['agentes-parte-tramites', cuenta, hoy], queryFn: () => leerParteTramites(cuenta) })
  const fiscal = useQuery({ ...una, queryKey: ['agentes-parte-fiscal', cuenta, hoy], queryFn: () => leerParteFiscal(cuenta, hoy) })
  const qs = [cobros, clientes, tramites, fiscal], leyendo = qs.some((q) => q.isFetching)
  const filas: { id: IdAgente; q: Pick<UseQueryResult, 'error'>; r: Resumen | undefined }[] = [
    { id: 'cobros', q: cobros, r: cobros.data && resumenCobros(cobros.data) }, { id: 'fiscal', q: fiscal, r: fiscal.data && resumenFiscal(fiscal.data) },
    { id: 'tramites', q: tramites, r: tramites.data && resumenTramites(tramites.data) }, { id: 'clientes', q: clientes, r: clientes.data && resumenClientes(clientes.data) },
  ]
  return (
    <section className="agt-parte" aria-label={`El parte de hoy de ${nombre}`}>
      <header><h2>Para hoy, en todo el despacho</h2><button type="button" className="agt-enlace" disabled={leyendo} onClick={() => qs.forEach((q) => void q.refetch())}>{leyendo ? 'Comprobando…' : 'Volver a mirar'}</button></header>
      <ul className="agt-equipo">
        {filas.map(({ id, q, r }) => {
          const x = r && repartir(r, modos), nada = r && !r.puntos.length
          return (
            <li key={id}>
              <img src={caras[id].imagen} alt="" />
              <div><b>{caras[id].nombre}</b>
                {!r && !q.error && <p role="status">Repasando lo suyo…</p>}
                {q.error && <p className="agt-mal" role="alert">{q.error.message.replace(/^conta_\w+: /, '')}</p>}
                {nada && <p>Hoy no tiene nada pendiente.</p>}
                {x && x.esperan.length > 0 && <ul>{x.esperan.map((p) => <li key={p.trabajo}>{p.texto}</li>)}</ul>}
                {x && x.solos.length > 0 && <p>Lo hace solo al abrirlo: {lista(x.solos)}.</p>}
                {x && x.apagados.length > 0 && <p>Apagado, sin hacer: {lista(x.apagados)}.</p>}
                {r && r.ojo.length > 0 && <p className="agt-ojo">{r.ojo.join('. ')}.</p>}
              </div>
              <button type="button" className={x?.esperan.length ? 'agt-boton agt-principal' : 'agt-boton'} aria-label={`${x?.esperan.length ? 'Verlo y aprobar' : 'Abrir'}: ${caras[id].nombre}`} onClick={() => abrir(id)}>{x?.esperan.length ? 'Verlo y aprobar' : 'Abrir'}</button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
