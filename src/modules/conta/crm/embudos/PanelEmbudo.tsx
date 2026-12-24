// src/modules/conta/crm/embudos/PanelEmbudo.tsx
//
// EMB1 · Una tarjeta abierta AL LADO del tablero, sin perderlo: en qué paso está, qué falta para salir de él, quién la lleva,
// sus tareas y la conversación del equipo. Lo propio de cada embudo (los datos de una constitución, la nota de un cobro) entra
// por `children`. Cada cambio dice en pantalla lo que ha pasado (regla 8).
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Check, X } from 'lucide-react'
import { diaYHora } from '@/lib/fechas'
import { rutaConta } from '@/config/navegacion'
import { useHistorial } from '@/modules/conta/crm/useCrm'
import Comentarios, { type PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { Anadir } from '@/modules/conta/crm/tareas/piezasTarea'
import { estaAbierta, fechaDeFila, opcionesDeFecha, plazo, venceElDia } from '@/modules/conta/crm/tareas/modelo'
import { siguientePaso, tiempoAqui, type PasoEmbudo, type TarjetaEmbudo } from './modelo'
import { BotonQuien, type AbrirPersona } from './piezas'

/** Hace algo, dice la frase que devuelva (con «Deshacer» si la trae) y vuelve a leer. Devuelve si ha ido bien. */
export type Hacer = (f: () => Promise<string | { texto: string; deshacer: () => Promise<string> } | void>) => Promise<boolean>

export default function PanelEmbudo({ cuenta, t, pasos, yo, personas, nombreDe, ocupado, hacer, alMover, alMarcar, abrirPersona, toca, bajoSiguiente, datos, children, pie, alCerrar }: {
  cuenta: string; t: TarjetaEmbudo; pasos: readonly PasoEmbudo[]; yo: string | null; personas: PersonaChat[]; nombreDe: (u: string | null) => string; ocupado: boolean; hacer: Hacer
  alMover: ((t: TarjetaEmbudo, a: PasoEmbudo) => void) | null; alMarcar?: (clave: string, hecho: boolean) => void; abrirPersona: AbrirPersona
  /** Encima de «Pasar a…»: en Renta, lo que toca ahora. */
  toca?: ReactNode
  /** Justo debajo de «Pasar a…»: en Renta, volver al paso anterior. */
  bajoSiguiente?: ReactNode
  /** Más filas del resumen (<dt>/<dd>). */
  datos?: ReactNode; children?: ReactNode; pie?: ReactNode; alCerrar: () => void
}) {
  const tareasQ = useQuery({ queryKey: ['crm', 'tareas', cuenta, 'ficha', t.id], queryFn: () => tareas.leerTareas(cuenta, 'ficha', { registro_id: t.id }) })
  const historial = useHistorial(t.id)
  const abiertas = (tareasQ.data ?? []).filter((x) => estaAbierta(x.estado) && !x.padre_id)
  // Las notas que se apuntaron con la pantalla de antes: encabezan la conversación.
  const notas = (historial.data ?? []).filter((x) => x.tipo === 'nota').reverse()
  const camino = pasos.filter((p) => p.cierre !== 'perdido')
  const aqui = camino.findIndex((p) => p.id === t.paso.id)
  const sig = alMover ? siguientePaso(pasos, t.paso) : null
  const faltan = t.puntos.filter((p) => !p.hecho).length

  const crear = (titulo: string) => hacer(async () => {
    const manana = opcionesDeFecha()[1].dia!
    await tareas.crearTarea(cuenta, { titulo, registro_id: t.id, responsable_id: yo ?? undefined, vence_at: venceElDia(null, manana) })
    return `Tarea creada para ti: «${titulo}», mañana.`
  })
  const hecha = (x: { id: string; titulo: string; estado: Parameters<typeof estaAbierta>[0]; repetir: unknown }) => hacer(async () => {
    await tareas.cambiarTarea(x.id, { estado: 'hecha' })
    const texto = `Hecha: «${x.titulo}».`
    // Al cerrar una que se repite nace la siguiente: deshacerlo no la quitaría (como en Tareas).
    return x.repetir ? texto : { texto, deshacer: async () => { await tareas.cambiarTarea(x.id, { estado: x.estado }); return `«${x.titulo}» vuelve a como estaba.` } }
  })

  return (
    <aside className="tp" role="region" aria-label={`${t.nombre}, al lado`}>
      <header className="tp-cabeza emb-cabeza">
        <h2>{t.nombre}</h2>
        <button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar el panel" onClick={alCerrar}><X size={16} /></button>
      </header>
      <div className="tp-datos">
        <section aria-label="Dónde está">
          {alMover && (
            <div className="emb-camino" role="group" aria-label="Pasos">
              {camino.map((p, i) => (
                <button key={p.id} type="button" data-estado={i < aqui ? 'hecho' : i === aqui ? 'aqui' : undefined} aria-current={i === aqui ? 'step' : undefined} disabled={ocupado || i === aqui}
                  title={p.nombre} aria-label={i === aqui ? p.nombre : `Mover a ${p.nombre}`} onClick={() => alMover(t, p)}><i /></button>
              ))}
            </div>
          )}
          <p className="emb-donde">
            <b>{t.paso.nombre}</b>
            {alMover && aqui >= 0 && !t.paso.cierre && <span className="tar-gris">paso {aqui + 1} de {camino.filter((p) => !p.cierre).length}</span>}
            {!t.paso.cierre && (t.parada ? <span className="emb-parada">{tiempoAqui(t)}, lo normal son {t.paso.dias_max}</span> : <span className="tar-gris">{tiempoAqui(t)}</span>)}
          </p>
        </section>

        {t.puntos.length > 0 && (
          <section aria-label="Para salir de este paso">
            <h3>Para salir de este paso<span className="tar-num">{t.puntos.length - faltan} de {t.puntos.length}</span></h3>
            {t.puntos.map((p) => (
              <button key={p.clave} type="button" className="tp-paso" role="checkbox" aria-checked={p.hecho} data-hecho={p.hecho} disabled={ocupado} onClick={() => alMarcar?.(p.clave, !p.hecho)}>
                <span className="tl-circulo" data-hecha={p.hecho} aria-hidden><Check size={12} strokeWidth={3} /></span><span>{p.texto}</span>
              </button>
            ))}
          </section>
        )}
        {toca}
        {sig && <button type="button" className={`tar-boton emb-siguiente${toca ? '' : ' principal'}`} disabled={ocupado} onClick={() => alMover!(t, sig)}>Pasar a {sig.nombre}<ArrowRight size={14} aria-hidden /></button>}
        {bajoSiguiente}

        <dl className="tp-hechos">
          <dt>La lleva</dt><dd><BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /></dd>
          {t.importe && <><dt>Importe</dt><dd>{t.importe}</dd></>}
          {datos}
        </dl>

        <section aria-label="Tareas">
          <h3>Tareas{abiertas.length > 0 && <span className="tar-num">{abiertas.length}</span>}</h3>
          {tareasQ.isError && <p className="tar-error" role="alert">{(tareasQ.error as Error).message}</p>}
          {abiertas.map((x) => (
            <div key={x.id} className="emb-tarea">
              <button type="button" className="tl-circulo" disabled={ocupado} aria-label={`Marcar «${x.titulo}» como hecha`} title="Marcar hecha" onClick={() => void hecha(x)}><Check size={12} strokeWidth={3} aria-hidden /></button>
              <Link className="tar-enlace" to={`${rutaConta('crm/tareas')}?vista=todas&lado=${x.id}`}>{x.titulo}</Link>
              <span className="tl-plazo" data-plazo={plazo(x)}>{fechaDeFila(x.vence_at)}</span>
            </div>
          ))}
          <Anadir placeholder="Nueva tarea para mañana, y pulsar Intro" alAnadir={crear} />
        </section>
        {children}
        {pie}
      </div>
      <section className="tp-chat" aria-label="Conversación">
        <h3>Conversación</h3>
        <div>
          <Comentarios cuenta={cuenta} objeto="registro" id={t.id} personas={personas} yo={yo} placeholder="Escribir al equipo"
            inicio={notas.length > 0 ? <div className="emb-notas" aria-label="Notas de antes">{notas.map((n) => <p key={n.id}>{String(n.datos.texto ?? '')}<span>Nota de {n.autor_id ? nombreDe(n.autor_id) : 'Sumied'}, {diaYHora(n.at)}</span></p>)}</div> : undefined} />
        </div>
      </section>
    </aside>
  )
}
