// src/modules/conta/prevenir/CartasParecidas.tsx
//
// SIM2 · Cartas parecidas: lo que un organismo está preguntando a varios clientes a la vez, qué comparten y quién más está igual.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { AvisoHecho, Boton } from '@/modules/conta/diseno'
import { fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { leerBuzon } from '@/modules/conta/notificaciones/api'
import { comprobacion, type Simulacro } from './comprobaciones'
import { DIAS, radar, type Racha } from './radar'

export function CartasParecidas({ cuenta, simulacros, alAbrir }: { cuenta: string; simulacros: readonly Simulacro[]; alAbrir: (party: string) => void }) {
  const q = useQuery({ queryKey: ['cyn-buzon', cuenta, true], queryFn: () => leerBuzon(cuenta, true) })
  const r = useMemo(() => radar(q.data?.filas ?? [], simulacros, new Date(q.dataUpdatedAt || 0)), [q.data, q.dataUpdatedAt, simulacros])
  if (q.isLoading) return <p className="s-lista-vacia">Leyendo las notificaciones…</p>
  if (q.isError) return <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>
  return (
    <div className="prv-rachas">
      {!r.rachas.length && <p className="s-lista-vacia"><strong>Ninguna carta repetida.</strong> {r.miradas ? `En los últimos ${DIAS} días han llegado ${r.miradas.toLocaleString('es-ES')} y ninguna pregunta lo mismo a dos clientes.`
        : `En los últimos ${DIAS} días no hay ninguna en el buzón. Cuando un organismo pregunte lo mismo a dos clientes, saldrá aquí.`}</p>}
      {r.rachas.map((x) => <UnaRacha key={x.id} r={x} alAbrir={alAbrir} />)}
      <p className="prv-pie">Se comparan las notificaciones de los últimos {DIAS} días{r.sinTema ? `. ${r.sinTema === 1 ? '1 no dice' : `${r.sinTema.toLocaleString('es-ES')} no dicen`} de qué va en el asunto y no se ha podido comparar` : ''}.{' '}
        <Link to={rutaConta('despacho/notificaciones')}>Ver las notificaciones</Link></p>
    </div>
  )
}

const CORTO = 8
function UnaRacha({ r, alAbrir }: { r: Racha; alAbrir: (party: string) => void }) {
  const [todos, setTodos] = useState(false)
  const ultima = r.cartas[0], primera = r.cartas[r.cartas.length - 1]
  return (
    <section className="prv-bloque" aria-label={`${r.organismo}: ${r.tema}`}>
      <div className="prv-cabeza"><h3>{r.organismo} · {r.tema}</h3><strong>{r.clientes.length} clientes</strong></div>
      <p className="prv-nota">{TIPOS_NOTIFICACION[r.tipo] ?? r.tipo}. {fecha(primera.puesta_at) === fecha(ultima.puesta_at) ? `Todas del ${fecha(ultima.puesta_at)}` : `Del ${fecha(primera.puesta_at)} al ${fecha(ultima.puesta_at)}`}.</p>
      <div className="prv-botones">{r.cartas.map((c) => <Link key={c.id} to={`${rutaConta('despacho/notificaciones')}?n=${c.id}`}>{c.cliente ?? 'Cliente sin nombre'}</Link>)}</div>
      {!r.comunes.length ? <p>El simulacro no encuentra nada que compartan y que no tengan también los demás. Léelas antes de buscar a otros.</p> : <>
        <p><strong>Lo que comparten</strong></p>
        <ul className="prv-lista">{r.comunes.map((c) => <li key={c.clave}>{comprobacion(c.clave)?.titulo ?? c.clave}: {c.tienen} de {r.clientes.length}</li>)}</ul>
        {r.otros.length ? <>
          <p><strong>{r.otros.length === 1 ? 'Otro cliente está igual' : `Otros ${r.otros.length.toLocaleString('es-ES')} clientes están igual`}</strong> y no la {r.otros.length === 1 ? 'ha' : 'han'} recibido. Es un parecido, no una certeza.</p>
          <div>{(todos ? r.otros : r.otros.slice(0, CORTO)).map((o) => (
            <div key={o.s.party_id} className="prv-linea"><span className="prv-dos"><span>{o.s.cliente}</span><small>{o.coincide.map((k) => comprobacion(k)?.titulo ?? k).join(' · ')}</small></span>
              <Boton variante="enlace" aria-label={`Ver el simulacro de ${o.s.cliente}`} onClick={() => alAbrir(o.s.party_id)}>Ver qué le falta</Boton></div>))}</div>
          {r.otros.length > CORTO && !todos && <div><Boton variante="enlace" onClick={() => setTodos(true)}>Ver los {r.otros.length.toLocaleString('es-ES')}</Boton></div>}
        </> : <p>Ningún otro cliente está igual.</p>}
      </>}
    </section>
  )
}
