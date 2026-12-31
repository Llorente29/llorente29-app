// src/modules/conta/notificaciones/ficha/SeccionNotificaciones.tsx
//
// FIC1 · Las notificaciones de un cliente dentro de su ficha: arriba, las que esperan algo, con su plazo; debajo, las cerradas. Al
// pulsar una se ve lo que dice y se bajan sus documentos sin salir de la ficha; contestarla se hace en la propia carta. La misma lectura
// y las mismas palabras que el buzón (conta_cyn_buzon, regla 30), y al final de la lista no se esconde ninguna (regla 7).
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, FileText } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, VacioConAccion, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { enlaceArchivo } from '@/modules/conta/crm/tareas/api'
import { fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { leerBuzon, leerDocumentos } from '../api'
import { delCliente } from './modelo'
import { ESTADO, ORIGEN, pendiente, plazo, type Notificacion, type Prisa } from '../modelo'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import './notificacionesFicha.css'

const TONO: Record<Prisa, TonoChip> = { falta: 'rojo', duda: 'ambar', normal: 'gris', nada: 'gris' }

function Detalle({ n }: { n: Notificacion }) {
  const avisar = useAviso()
  const q = useQuery({ queryKey: ['cyn-documentos', n.id], queryFn: () => leerDocumentos(n.id), enabled: n.documentos > 0 })
  // El enlace del archivo es privado y caduca a los diez minutos: se pide al pulsar.
  const bajar = async (ruta: string, nombre: string) => {
    try {
      const a = document.createElement('a')
      a.href = await enlaceArchivo(ruta, nombre); a.download = nombre; a.click()
      avisar(`Descargado «${nombre}».`)
    } catch (e) { avisar(`No se ha podido descargar: ${(e as Error).message}`, { mal: true }) }
  }
  return (
    <div className="nfi-detalle">
      {n.detalle && <p>{n.detalle}</p>}
      <dl>
        <div><dt>Tipo</dt><dd>{TIPOS_NOTIFICACION[n.tipo] ?? n.tipo}</dd></div>
        <div><dt>A disposición</dt><dd>{fecha(n.puesta_at)}</dd></div>
        {n.referencia && <div><dt>Referencia</dt><dd>{n.referencia}</dd></div>}
        {n.abierta_at && <div><dt>Abierta</dt><dd>{fecha(n.abierta_at)}{n.abierta_por ? `, la apuntó ${n.abierta_por}` : ''}</dd></div>}
        <div><dt>Cómo llegó</dt><dd>{ORIGEN[n.origen]}</dd></div>
        <div><dt>La lleva</dt><dd>{n.responsable ?? 'Nadie todavía'}</dd></div>
      </dl>
      {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
      {n.documentos > 0 && q.isLoading && <Esqueleto filas={1} etiqueta="Leyendo sus documentos…" />}
      <div className="f4-prox-botones">
        <Link className="eq-boton eq-boton-accion" to={rutaConta(`despacho/notificaciones?n=${n.id}`)}>{pendiente(n.estado) ? 'Abrir la carta y contestar' : 'Abrir la carta'}</Link>
        {(q.data ?? []).map((d) => <button key={d.id} type="button" className="eq-boton" onClick={() => void bajar(d.ruta, d.nombre)}><FileText size={14} aria-hidden />{d.nombre}</button>)}
      </div>
    </div>
  )
}

function Lista({ filas, etiqueta, ahora, abierta, alAbrir }: { filas: Notificacion[]; etiqueta: string; ahora: Date; abierta: string | null; alAbrir: (id: string | null) => void }) {
  return (
    <ul className="nfi-lista" aria-label={etiqueta}>
      {filas.map((n) => {
        const p = plazo(n, ahora), esta = abierta === n.id
        return (
          <li key={n.id}>
            <button type="button" aria-expanded={esta} onClick={() => alAbrir(esta ? null : n.id)}>
              <span className="nfi-que"><b>{n.asunto}</b><small>{n.organismo} · {fecha(n.puesta_at)}{n.responsable ? ` · la lleva ${n.responsable}` : ''}</small></span>
              <span className="nfi-plazo">{pendiente(n.estado) && <Chip tono={TONO[p.prisa]}>{ESTADO[n.estado].nombre}</Chip>}<small>{[p.texto, p.detalle].filter(Boolean).join(', ')}</small></span>
              <ChevronDown size={16} aria-hidden />
            </button>
            {esta && <Detalle n={n} />}
          </li>
        )
      })}
    </ul>
  )
}

export default function SeccionNotificaciones({ ctx }: { ctx: ContextoFicha }) {
  const q = useQuery({ queryKey: ['cyn-buzon', ctx.cuenta, true], staleTime: 60_000, queryFn: () => leerBuzon(ctx.cuenta, true) })
  const [abierta, setAbierta] = useState<string | null>(null)
  const d = useMemo(() => (q.data ? delCliente(q.data.filas, ctx.partyId) : null), [q.data, ctx.partyId])
  if (q.isError) return <Tarjeta titulo="Notificaciones"><p className="eq-error" role="alert">No se han podido leer: {(q.error as Error).message}</p></Tarjeta>
  if (!d) return <Tarjeta titulo="Notificaciones"><Esqueleto filas={4} etiqueta="Leyendo sus notificaciones…" /></Tarjeta>
  const nueva = { etiqueta: 'Apuntar una', a: rutaConta('despacho/notificaciones?hacer=nueva') }
  return (
    <div className="fc-cobros">
      <Tarjeta titulo="Esperan algo" sub={d.pendientes.length || undefined} sinCuerpo={d.pendientes.length > 0} derecha={<Link className="cl-enlace" to={nueva.a}>{nueva.etiqueta}</Link>}>
        {d.pendientes.length ? <Lista filas={d.pendientes} etiqueta="Notificaciones que esperan algo" ahora={ctx.ahora} abierta={abierta} alAbrir={setAbierta} />
          : <VacioConAccion texto="No tiene ninguna notificación pendiente." />}
      </Tarjeta>
      {d.cerradas.length > 0 && (
        <Tarjeta titulo="Contestadas y archivadas" sub={d.cerradas.length} sinCuerpo>
          <Lista filas={d.cerradas} etiqueta="Notificaciones cerradas" ahora={ctx.ahora} abierta={abierta} alAbrir={setAbierta} />
        </Tarjeta>
      )}
    </div>
  )
}
