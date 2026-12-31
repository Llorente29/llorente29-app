// src/modules/conta/notificaciones/trabajo/MiTrabajo.tsx
//
// NOT5 · «Mi trabajo»: la carta que va primero, con lo que Sumied ya ha hecho y lo que le toca a la persona; detrás, las demás por orden y las que
// no lleva nadie. No esconde nada: lo que no cabe se cuenta y se abre con un botón (regla 7).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { Boton } from '@/modules/conta/diseno'
import { diasHasta, fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { asignar, type Hacer } from '../api'
import { dia, plazo, type Notificacion } from '../modelo'
import { leerComprobacion } from '../comprobar/api'
import { claseDe, compararLiquidacion, datosDe, resumenLiquidacion } from '../comprobar/modelo'
import { leerRespuesta } from '../respuesta/api'
import { frasePedidas } from '../respuesta/modelo'
import { cifra, diaCorto, proximos, recientes, toca, type Ausencias, type Cola } from './modelo'

const CORTO = 6
export function MiTrabajo({ filas, cola, todo, fuera, yo, ahora, abrir, hacer, ocupado }: {
  filas: readonly Notificacion[]; cola: Cola; todo: boolean; fuera: Ausencias; yo: string | null; ahora: Date; abrir: (id: string) => void; hacer: Hacer; ocupado: boolean
}) {
  const mias = todo ? cola.todas : cola.mias, [primera, ...resto] = mias, nuevas = recientes(filas, ahora), sin = todo ? [] : cola.sinDueno, solas = todo ? [] : cola.sinSuplente
  // De quién es, si no es suya: la cubre él, o la lleva alguien que hoy está fuera.
  const deQuien = (n: Notificacion) => { const a = n.responsable_id && n.responsable_id !== yo ? fuera.get(n.responsable_id) : undefined; return a ? `La lleva ${n.responsable}. ${a.texto}${todo && !a.cubre ? ', sin suplente' : ''}` : '' }
  const quedarmela = (n: Notificacion) => void hacer(() => asignar(n.id, { responsable: yo! }))
  return (
    <div className="ntt">
      <div className="ntt-cola">
        {primera ? <Ahora key={primera.id} n={primera} deQuien={deQuien(primera)} ahora={ahora} abrir={abrir} />
          : <p className="s-lista-vacia">{sin.length || solas.length ? 'No llevas ninguna. Las de abajo no las lleva nadie ahora: quédate la que te toque.' : <><strong>Todo al día.</strong> Cuando llegue una carta para ti, saldrá aquí la primera.</>}</p>}
        <Lista titulo="Después" filas={resto} ahora={ahora} abrir={abrir} conQuien={todo} deQuien={deQuien} />
        <Lista titulo="De quien está fuera y sin suplente" filas={solas} ahora={ahora} abrir={abrir} deQuien={deQuien} quedarmela={yo ? quedarmela : undefined} ocupado={ocupado} />
        <Lista titulo="Sin nadie que las lleve" filas={sin} ahora={ahora} abrir={abrir} quedarmela={yo ? quedarmela : undefined} ocupado={ocupado} />
      </div>
      <aside className="ntt-lado" aria-label="De un vistazo">
        <section className="ntt-caja">
          <h2>{todo ? 'Los próximos días' : 'Tus próximos días'}</h2>
          <div className="ntt-semana">{proximos(mias, ahora).map((d, i) => (
            <div key={d.dia} className="ntt-dia" data-prisa={d.prisa}><span>{i === 0 && diasHasta(d.dia, ahora) === 0 ? 'Hoy' : diaCorto(d.dia)}</span>
              <b aria-label={d.n === 1 ? 'Vence 1' : `Vencen ${d.n}`}>{d.n || ''}</b></div>))}</div>
          <Link to={rutaConta('despacho/notificaciones?vista=semanas')}>Ver por semanas</Link>
        </section>
        <section className="ntt-caja">
          <h2>Últimas 24 horas</h2>
          <ul className="ntt-numeros">
            <li><b>{nuevas.length}</b>{nuevas.length === 1 ? 'carta nueva en el despacho' : 'cartas nuevas en el despacho'}</li>
            {nuevas.length > 0 && <li><b>{nuevas.filter((f) => !f.party_id).length}</b>sin saber de qué cliente son</li>}
            {nuevas.length > 0 && <li><b>{nuevas.filter((f) => !f.responsable_id).length}</b>sin nadie que las lleve</li>}
          </ul>
        </section>
      </aside>
    </div>
  )
}

/** La primera: es la única que se lee entera, y dice qué hay hecho y qué falta. */
function Ahora({ n, deQuien, ahora, abrir }: { n: Notificacion; deQuien: string; ahora: Date; abrir: (id: string) => void }) {
  // Las mismas lecturas que la carta abierta, con sus mismas claves: al abrirla ya están.
  const c = useQuery({ queryKey: ['cyn-comprobar', n.id, n.party_id], queryFn: () => leerComprobacion(n.id), enabled: !!n.party_id })
  const r = useQuery({ queryKey: ['cyn-respuesta', n.id], queryFn: () => leerRespuesta(n.id), enabled: !!n.party_id })
  const p = plazo(n, ahora), t = toca(n), x = cifra(n.tipo, c.data), d = dia(n)
  const lectura = r.data?.lectura?.estado === 'lista' ? r.data.lectura.datos : null, pedidas = r.data ? frasePedidas(r.data.expediente) : null
  const liquidacion = c.data && claseDe(n.tipo, datosDe(c.data)) === 'liquidacion' ? resumenLiquidacion(compararLiquidacion(datosDe(c.data), c.data.declaraciones)) : null
  const hecho = [
    n.party_id && n.origen !== 'manual' ? `Saber de quién es: ${n.cliente}` : null,
    lectura ? `Leerla${lectura.resumen ? `: ${lectura.resumen}` : ''}` : n.propuesta?.plazo ? `Leer el plazo: «${n.propuesta.plazo}»` : null,
    pedidas ? `Buscar en sus libros. ${pedidas}` : null,
    c.data?.declaraciones.length && liquidacion ? `Compararla con lo presentado. ${liquidacion}` : null,
    x && n.tipo === 'embargo' ? 'Calcular cuánto hay que retener' : null,
    r.data?.respuesta?.borrador ? 'Escribir un borrador de la contestación' : null,
  ].filter((h): h is string => !!h)
  return (
    <section className="ntt-ahora" aria-label="Lo primero">
      <div className="ntt-plazo" data-prisa={p.prisa}>{p.texto}{d && n.estado !== 'caducada' ? `, el ${fecha(d)}` : ''}<span>{n.estado === 'abierta' ? 'para contestarla' : n.estado === 'sin_abrir' ? 'para abrirla' : p.detalle}</span></div>
      <div className="ntt-cuerpo">
        <div className="ntt-que">
          <div><h2>{n.asunto}</h2><p className="ntt-apoyo">{n.cliente ?? (n.notificado ? `Va dirigida a ${n.notificado}` : 'Cliente por identificar')} · {n.organismo} · {TIPOS_NOTIFICACION[n.tipo] ?? n.tipo}</p>{deQuien && <p className="ntt-apoyo">{deQuien}</p>}</div>
          {hecho.length > 0 && <div><h3>Sumied ya ha hecho</h3><ul className="ntt-hecho">{hecho.map((h) => <li key={h}>{h}</li>)}</ul></div>}
        </div>
        <div className="ntt-toca">
          {x && <p className="ntt-cifra">{x.etiqueta}<b>{x.valor}</b>{x.nota}</p>}
          <div><h3>Te toca a ti</h3><strong>{t.que}</strong></div>
          <div><Boton variante="principal" grande onClick={() => abrir(n.id)}>{t.boton}</Boton></div>
        </div>
      </div>
    </section>
  )
}

function Lista({ titulo, filas, ahora, abrir, quedarmela, ocupado = false, conQuien = false, deQuien }: {
  titulo: string; filas: readonly Notificacion[]; ahora: Date; abrir: (id: string) => void; quedarmela?: (n: Notificacion) => void; ocupado?: boolean; conQuien?: boolean; deQuien?: (n: Notificacion) => string
}) {
  const [todas, setTodas] = useState(false)
  if (!filas.length) return null
  return (
    <section aria-label={titulo}>
      <h3>{titulo} · {filas.length.toLocaleString('es-ES')}</h3>
      <ul className="ntt-lista">{(todas ? filas : filas.slice(0, CORTO)).map((n) => { const p = plazo(n, ahora), t = toca(n); return (
        <li key={n.id}>
          <span className="nbz-dos nbz-plazo" data-prisa={p.prisa}><strong>{p.texto}</strong><small>{p.detalle}</small></span>
          <span className="nbz-dos ntt-crece">{n.cliente ? <strong>{n.cliente}</strong> : <strong className="nbz-falta">¿De quién es?</strong>}<small>{n.asunto}{!n.cliente && n.notificado ? ` · Va dirigida a ${n.notificado}` : ''}</small></span>
          <span className="nbz-dos ntt-crece"><span>{t.que}</span>{deQuien?.(n) ? <small>{deQuien(n)}</small> : conQuien && <small>{n.responsable ? `La lleva ${n.responsable}` : 'No la lleva nadie'}</small>}</span>
          <span className="nbz-botones">
            {quedarmela && <Boton disabled={ocupado} aria-label={`Me la quedo: ${n.asunto}`} onClick={() => quedarmela(n)}>Me la quedo</Boton>}
            <Boton variante={quedarmela ? 'fantasma' : 'secundario'} aria-label={`${t.boton}: ${n.asunto}`} onClick={() => abrir(n.id)}>{quedarmela ? 'Verla' : t.boton}</Boton>
          </span>
        </li>) })}</ul>
      {filas.length > CORTO && !todas && <p><Boton variante="enlace" onClick={() => setTodas(true)}>Ver las {filas.length.toLocaleString('es-ES')}</Boton></p>}
    </section>
  )
}
